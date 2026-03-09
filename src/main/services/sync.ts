/**
 * Background Sync Service
 *
 * Handles offline-first data synchronization with:
 * - Network detection
 * - Exponential backoff retry logic
 * - Partial sync with checkpointing
 * - Comprehensive error recovery
 */

import * as fs from 'fs';
import * as path from 'path';
import { app, net } from 'electron';
import { EventEmitter } from 'events';
import { getDatabase } from '../database';
import { getMainWindow } from '../window';
import type {
  SyncStatus,
  SyncResult,
  SyncConfig,
  SyncState,
  SyncError,
  SyncErrorCode,
  SyncProgress,
  SyncCheckpoint,
  SyncEvent,
} from '@shared/types';

// ============================================================================
// Constants
// ============================================================================

const DEFAULT_CONFIG: SyncConfig = {
  serverUrl: '',
  enabled: false,
  autoSync: true,
  syncInterval: 30000, // 30 seconds
  maxRetries: 5,
  baseRetryDelay: 1000, // 1 second
  maxRetryDelay: 60000, // 1 minute
  batchSize: 100,
  requestTimeout: 30000, // 30 seconds
  syncTimeout: 300000, // 5 minutes
};

// ============================================================================
// Types
// ============================================================================

interface RetryState {
  attempt: number;
  nextRetryAt: number | null;
  lastError: SyncError | null;
}

interface NetworkState {
  isOnline: boolean;
  lastCheck: number;
  consecutiveFailures: number;
}

// ============================================================================
// Sync Service
// ============================================================================

export class SyncService extends EventEmitter {
  private config: SyncConfig = { ...DEFAULT_CONFIG };
  private state: SyncState = 'idle';
  private syncInterval: NodeJS.Timeout | null = null;
  private retryTimeout: NodeJS.Timeout | null = null;
  private networkCheckInterval: NodeJS.Timeout | null = null;
  private abortController: AbortController | null = null;
  private isSyncing = false;
  private currentProgress: SyncProgress | null = null;

  private retryState: RetryState = {
    attempt: 0,
    nextRetryAt: null,
    lastError: null,
  };

  private networkState: NetworkState = {
    isOnline: true,
    lastCheck: 0,
    consecutiveFailures: 0,
  };

  private get db() {
    return getDatabase();
  }

  // ==========================================================================
  // Public API
  // ==========================================================================

  /**
   * Get current sync status
   */
  getStatus(): SyncStatus {
    const device = this.getDeviceInfo();
    const pendingCount = this.getPendingChangesCount();

    return {
      enabled: device?.sync_enabled === 1,
      serverUrl: device?.sync_server_url || null,
      lastSyncAt: device?.last_sync_at || null,
      pendingChanges: pendingCount,
      isOnline: this.networkState.isOnline,
      state: this.state,
      currentPhase: this.currentProgress?.phase,
      progress: this.currentProgress || undefined,
      lastError: this.retryState.lastError || undefined,
    };
  }

  /**
   * Get count of pending changes
   */
  getPendingChangesCount(): number {
    try {
      const result = this.db
        .prepare(
          `SELECT COUNT(*) as count FROM _sync_events WHERE sync_status = 'pending'`
        )
        .get() as { count: number };
      return result?.count || 0;
    } catch {
      // Fallback to change_log table if _sync_events doesn't exist
      try {
        const result = this.db
          .prepare('SELECT COUNT(*) as count FROM _change_log WHERE synced = 0')
          .get() as { count: number };
        return result?.count || 0;
      } catch {
        return 0;
      }
    }
  }

  /**
   * Trigger manual sync
   */
  async sync(): Promise<SyncResult> {
    // Check preconditions
    const preconditionResult = this.checkPreconditions();
    if (preconditionResult) {
      return preconditionResult;
    }

    // Reset retry state for manual sync
    this.retryState.attempt = 0;
    this.retryState.lastError = null;

    return this.executeSync();
  }

  /**
   * Configure sync settings
   */
  configure(config: Partial<SyncConfig>): void {
    this.config = { ...this.config, ...config };

    // Persist to database
    this.db
      .prepare(
        `UPDATE _sync_devices
         SET sync_server_url = ?,
             sync_enabled = ?
         WHERE 1=1`
      )
      .run(this.config.serverUrl, this.config.enabled ? 1 : 0);

    // Restart auto-sync with new settings
    if (this.config.autoSync && this.config.enabled) {
      this.startAutoSync();
    } else {
      this.stopAutoSync();
    }

    this.emit('configured', this.config);
  }

  /**
   * Start the background sync service
   */
  start(): void {
    console.log('[Sync] Starting background sync service');

    // Load config from database
    this.loadConfig();

    // Start network monitoring
    this.startNetworkMonitoring();

    // Start auto-sync if enabled
    if (this.config.enabled && this.config.autoSync) {
      this.startAutoSync();
    }

    this.emit('started');
  }

  /**
   * Stop the background sync service
   */
  stop(): void {
    console.log('[Sync] Stopping background sync service');

    this.stopAutoSync();
    this.stopNetworkMonitoring();
    this.cancelCurrentSync();

    this.emit('stopped');
  }

  /**
   * Pause sync (e.g., during heavy operations)
   */
  pause(): void {
    if (this.state !== 'paused') {
      this.setState('paused');
      this.stopAutoSync();
      this.emit('paused');
    }
  }

  /**
   * Resume sync
   */
  resume(): void {
    if (this.state === 'paused') {
      this.setState('idle');
      if (this.config.enabled && this.config.autoSync) {
        this.startAutoSync();
      }
      this.emit('resumed');
    }
  }

  /**
   * Check server connectivity
   */
  async checkConnection(serverUrl: string): Promise<boolean> {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${serverUrl}/api/health`, {
        method: 'GET',
        signal: controller.signal,
      });

      clearTimeout(timeout);
      return response.ok;
    } catch {
      return false;
    }
  }

  /**
   * List available backups
   */
  listBackups(): string[] {
    const backupDir = path.join(app.getPath('userData'), 'data', 'backups');

    if (!fs.existsSync(backupDir)) {
      return [];
    }

    return fs
      .readdirSync(backupDir)
      .filter((f) => f.startsWith('factory_backup_') && f.endsWith('.db'))
      .sort()
      .reverse();
  }

  /**
   * Resume sync from a checkpoint (for partial sync recovery)
   */
  async resumeFromCheckpoint(checkpointId: string): Promise<SyncResult> {
    const checkpoint = this.getCheckpoint(checkpointId);

    if (!checkpoint) {
      return this.createErrorResult('Checkpoint not found', 'UNKNOWN');
    }

    return this.executeSync(checkpoint);
  }

  // ==========================================================================
  // Network Detection
  // ==========================================================================

  private startNetworkMonitoring(): void {
    // Initial check
    this.checkNetworkStatus();

    // Periodic check every 10 seconds
    this.networkCheckInterval = setInterval(() => {
      this.checkNetworkStatus();
    }, 10000);

    // Listen for Electron's online/offline events
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.handleOnline());
      window.addEventListener('offline', () => this.handleOffline());
    }
  }

  private stopNetworkMonitoring(): void {
    if (this.networkCheckInterval) {
      clearInterval(this.networkCheckInterval);
      this.networkCheckInterval = null;
    }
  }

  private async checkNetworkStatus(): Promise<boolean> {
    const wasOnline = this.networkState.isOnline;

    try {
      // Use Electron's net module for reliable check
      const isOnline = net.isOnline();

      // Also ping the server if configured
      if (isOnline && this.config.serverUrl) {
        const serverReachable = await this.pingServer();
        this.networkState.isOnline = serverReachable;

        if (serverReachable) {
          this.networkState.consecutiveFailures = 0;
        } else {
          this.networkState.consecutiveFailures++;
        }
      } else {
        this.networkState.isOnline = isOnline;
      }
    } catch {
      this.networkState.isOnline = false;
      this.networkState.consecutiveFailures++;
    }

    this.networkState.lastCheck = Date.now();

    // Handle state transitions
    if (!wasOnline && this.networkState.isOnline) {
      this.handleOnline();
    } else if (wasOnline && !this.networkState.isOnline) {
      this.handleOffline();
    }

    return this.networkState.isOnline;
  }

  private async pingServer(): Promise<boolean> {
    if (!this.config.serverUrl) return false;

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 5000);

      const response = await fetch(`${this.config.serverUrl}/api/health`, {
        method: 'HEAD',
        signal: controller.signal,
      });

      clearTimeout(timeout);
      return response.ok;
    } catch {
      return false;
    }
  }

  private handleOnline(): void {
    console.log('[Sync] Network is online');
    this.networkState.isOnline = true;

    if (this.state === 'offline') {
      this.setState('idle');
    }

    // Trigger sync if we have pending changes
    if (
      this.config.enabled &&
      this.getPendingChangesCount() > 0 &&
      !this.isSyncing
    ) {
      this.scheduleRetry(0); // Immediate retry
    }

    this.notifyRenderer('sync:online');
    this.emit('online');
  }

  private handleOffline(): void {
    console.log('[Sync] Network is offline');
    this.networkState.isOnline = false;
    this.setState('offline');

    // Cancel any in-progress sync
    this.cancelCurrentSync();

    this.notifyRenderer('sync:offline');
    this.emit('offline');
  }

  // ==========================================================================
  // Retry Logic with Exponential Backoff
  // ==========================================================================

  private scheduleRetry(delayOverride?: number): void {
    if (this.retryTimeout) {
      clearTimeout(this.retryTimeout);
    }

    if (this.retryState.attempt >= this.config.maxRetries) {
      console.log('[Sync] Max retries reached, giving up');
      this.setState('error');
      this.notifyRenderer('sync:maxRetriesReached', {
        error: this.retryState.lastError,
      });
      return;
    }

    const delay =
      delayOverride !== undefined
        ? delayOverride
        : this.calculateBackoffDelay();

    this.retryState.nextRetryAt = Date.now() + delay;

    console.log(
      `[Sync] Scheduling retry ${this.retryState.attempt + 1}/${this.config.maxRetries} in ${delay}ms`
    );

    this.retryTimeout = setTimeout(async () => {
      this.retryState.attempt++;
      await this.executeSync();
    }, delay);
  }

  private calculateBackoffDelay(): number {
    // Exponential backoff with jitter
    const exponentialDelay =
      this.config.baseRetryDelay * Math.pow(2, this.retryState.attempt);
    const cappedDelay = Math.min(exponentialDelay, this.config.maxRetryDelay);

    // Add random jitter (±25%)
    const jitter = cappedDelay * 0.25 * (Math.random() * 2 - 1);

    return Math.round(cappedDelay + jitter);
  }

  private resetRetryState(): void {
    this.retryState = {
      attempt: 0,
      nextRetryAt: null,
      lastError: null,
    };

    if (this.retryTimeout) {
      clearTimeout(this.retryTimeout);
      this.retryTimeout = null;
    }
  }

  // ==========================================================================
  // Core Sync Logic
  // ==========================================================================

  private async executeSync(
    checkpoint?: SyncCheckpoint
  ): Promise<SyncResult> {
    if (this.isSyncing) {
      return this.createErrorResult('Sync already in progress', 'UNKNOWN');
    }

    this.isSyncing = true;
    this.setState('syncing');
    this.abortController = new AbortController();

    const startTime = Date.now();
    let pushed = 0;
    let pulled = 0;
    let conflicts = 0;
    let partialSync = !!checkpoint;

    // Set up sync timeout
    const syncTimeout = setTimeout(() => {
      this.abortController?.abort();
    }, this.config.syncTimeout);

    try {
      this.notifyRenderer('sync:started', { checkpoint });
      this.emit('syncStarted', { checkpoint });

      // Phase 1: Push local changes
      this.updateProgress('push', 0, 1);
      pushed = await this.pushChanges(checkpoint);
      this.updateProgress('push', 1, 1);

      // Phase 2: Pull remote changes
      this.updateProgress('pull', 0, 1);
      const pullResult = await this.pullChanges(checkpoint);
      pulled = pullResult.pulled;
      conflicts = pullResult.conflicts;
      this.updateProgress('pull', 1, 1);

      // Phase 3: Resolve any conflicts
      if (conflicts > 0) {
        this.updateProgress('resolve', 0, conflicts);
        await this.resolveConflicts();
        this.updateProgress('resolve', conflicts, conflicts);
      }

      // Update last sync timestamp
      this.updateLastSyncTime();

      // Clear checkpoint on successful complete sync
      if (!partialSync) {
        this.clearCheckpoint();
      }

      // Reset retry state on success
      this.resetRetryState();
      this.setState('idle');

      const result: SyncResult = {
        success: true,
        pushed,
        pulled,
        conflicts,
        duration: Date.now() - startTime,
        retryCount: this.retryState.attempt,
        partialSync,
      };

      this.notifyRenderer('sync:completed', result);
      this.emit('syncCompleted', result);

      return result;
    } catch (error) {
      const syncError = this.handleSyncError(error);

      // Save checkpoint for partial sync recovery
      const currentCheckpoint = this.saveCheckpoint();

      const result: SyncResult = {
        success: false,
        pushed,
        pulled,
        conflicts,
        error: syncError.message,
        duration: Date.now() - startTime,
        retryCount: this.retryState.attempt,
        partialSync: true,
        checkpoint: currentCheckpoint,
      };

      // Schedule retry if error is retryable
      if (syncError.retryable && this.networkState.isOnline) {
        this.scheduleRetry();
      } else {
        this.setState('error');
      }

      this.notifyRenderer('sync:failed', { error: syncError, result });
      this.emit('syncFailed', { error: syncError, result });

      return result;
    } finally {
      clearTimeout(syncTimeout);
      this.isSyncing = false;
      this.abortController = null;
      this.currentProgress = null;
    }
  }

  private async pushChanges(checkpoint?: SyncCheckpoint): Promise<number> {
    const startSequence = checkpoint?.lastSequence || 0;

    // Get pending events
    const events = this.db
      .prepare(
        `SELECT * FROM _sync_events
         WHERE sync_status = 'pending'
           AND sequence_num > ?
         ORDER BY sequence_num ASC
         LIMIT ?`
      )
      .all(startSequence, this.config.batchSize) as SyncEvent[];

    if (events.length === 0) {
      return 0;
    }

    let pushed = 0;
    const total = events.length;

    for (let i = 0; i < events.length; i++) {
      const event = events[i];

      // Check for abort
      if (this.abortController?.signal.aborted) {
        throw new Error('Sync aborted');
      }

      try {
        await this.pushEvent(event);

        // Mark as synced
        this.db
          .prepare(
            `UPDATE _sync_events
             SET sync_status = 'synced',
                 synced_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
             WHERE id = ?`
          )
          .run(event.id);

        pushed++;
        this.updateProgress('push', i + 1, total);
      } catch (error) {
        // Mark as failed but continue with others
        this.db
          .prepare(
            `UPDATE _sync_events
             SET sync_attempts = sync_attempts + 1,
                 last_sync_error = ?
             WHERE id = ?`
          )
          .run(
            error instanceof Error ? error.message : 'Unknown error',
            event.id
          );

        // Re-throw if it's a network error
        if (this.isNetworkError(error)) {
          throw error;
        }
      }
    }

    return pushed;
  }

  private async pushEvent(event: SyncEvent): Promise<void> {
    const response = await fetch(`${this.config.serverUrl}/api/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-ID': this.getDeviceId(),
      },
      body: JSON.stringify(event),
      signal: this.abortController?.signal,
    });

    if (!response.ok) {
      const errorText = await response.text();
      throw new Error(`Push failed: ${response.status} - ${errorText}`);
    }
  }

  private async pullChanges(
    checkpoint?: SyncCheckpoint
  ): Promise<{ pulled: number; conflicts: number }> {
    const lastEventId = checkpoint?.lastEventId || this.getLastPulledEventId();

    let pulled = 0;
    let conflicts = 0;
    let cursor = lastEventId;
    let hasMore = true;

    while (hasMore) {
      // Check for abort
      if (this.abortController?.signal.aborted) {
        throw new Error('Sync aborted');
      }

      const url = new URL(`${this.config.serverUrl}/api/sync/pull`);
      if (cursor) {
        url.searchParams.set('since', cursor);
      }
      url.searchParams.set('limit', String(this.config.batchSize));

      const response = await fetch(url.toString(), {
        headers: {
          'X-Device-ID': this.getDeviceId(),
        },
        signal: this.abortController?.signal,
      });

      if (!response.ok) {
        throw new Error(`Pull failed: ${response.statusText}`);
      }

      const result = (await response.json()) as {
        events: SyncEvent[];
        cursor: string;
        hasMore: boolean;
      };

      // Apply each event
      for (const event of result.events) {
        const hasConflict = await this.applyRemoteEvent(event);
        if (hasConflict) conflicts++;
        pulled++;
      }

      cursor = result.cursor;
      hasMore = result.hasMore;

      // Save progress
      this.updateLastPulledEventId(cursor);
    }

    return { pulled, conflicts };
  }

  private async applyRemoteEvent(event: SyncEvent): Promise<boolean> {
    // Check for conflict with local pending changes
    const localConflict = this.db
      .prepare(
        `SELECT * FROM _sync_events
         WHERE entity_type = ? AND entity_id = ?
           AND sync_status = 'pending'
           AND client_timestamp > ?
         ORDER BY sequence_num DESC
         LIMIT 1`
      )
      .get(event.entityType, event.entityId, event.clientTimestamp);

    if (localConflict) {
      // Record conflict for resolution
      this.recordConflict(localConflict as SyncEvent, event);
      return true;
    }

    // Apply the change
    this.db.transaction(() => {
      this.applyEventToTable(event);

      // Record that we've seen this event
      this.db
        .prepare(
          `INSERT OR REPLACE INTO _sync_events (
            id, sequence_num, event_type, entity_type, entity_id,
            data_before, data_after, changed_fields,
            device_id, client_timestamp, server_timestamp,
            sync_status, vector_clock, synced_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, datetime('now'))`
        )
        .run(
          event.id,
          this.getNextSequence(),
          event.eventType,
          event.entityType,
          event.entityId,
          JSON.stringify(event.dataBefore),
          JSON.stringify(event.dataAfter),
          JSON.stringify(event.changedFields),
          event.deviceId,
          event.clientTimestamp,
          event.serverTimestamp,
          JSON.stringify(event.vectorClock)
        );
    })();

    return false;
  }

  private applyEventToTable(event: SyncEvent): void {
    const tableName = this.getTableName(event.entityType);

    switch (event.eventType) {
      case 'INSERT':
        if (event.dataAfter) {
          const data = event.dataAfter as Record<string, unknown>;
          const columns = Object.keys(data).join(', ');
          const placeholders = Object.keys(data)
            .map(() => '?')
            .join(', ');
          this.db
            .prepare(
              `INSERT OR REPLACE INTO ${tableName} (${columns}) VALUES (${placeholders})`
            )
            .run(...Object.values(data));
        }
        break;

      case 'UPDATE':
        if (event.dataAfter && event.changedFields) {
          const data = event.dataAfter as Record<string, unknown>;
          const setClauses = event.changedFields
            .map((field) => `${field} = ?`)
            .join(', ');
          const values = event.changedFields.map((field) => data[field]);
          this.db
            .prepare(`UPDATE ${tableName} SET ${setClauses} WHERE id = ?`)
            .run(...values, event.entityId);
        }
        break;

      case 'DELETE':
        this.db
          .prepare(`DELETE FROM ${tableName} WHERE id = ?`)
          .run(event.entityId);
        break;
    }
  }

  private recordConflict(localEvent: SyncEvent, remoteEvent: SyncEvent): void {
    const conflictType =
      localEvent.eventType === 'DELETE'
        ? 'delete_update'
        : remoteEvent.eventType === 'DELETE'
          ? 'update_delete'
          : 'update_update';

    this.db
      .prepare(
        `INSERT INTO _sync_conflicts (
          id, event_id, conflict_type, entity_type, entity_id,
          local_data, remote_data, local_timestamp, remote_timestamp,
          local_device_id, remote_device_id, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
      )
      .run(
        this.generateId(),
        localEvent.id,
        conflictType,
        remoteEvent.entityType,
        remoteEvent.entityId,
        JSON.stringify(localEvent.dataAfter),
        JSON.stringify(remoteEvent.dataAfter),
        localEvent.clientTimestamp,
        remoteEvent.clientTimestamp,
        localEvent.deviceId,
        remoteEvent.deviceId
      );

    // Mark local event as in conflict
    this.db
      .prepare(`UPDATE _sync_events SET sync_status = 'conflict' WHERE id = ?`)
      .run(localEvent.id);
  }

  private async resolveConflicts(): Promise<void> {
    const conflicts = this.db
      .prepare(
        `SELECT * FROM _sync_conflicts WHERE resolution IS NULL ORDER BY created_at`
      )
      .all() as Array<{
      id: string;
      entity_type: string;
      entity_id: string;
      local_data: string;
      remote_data: string;
      local_timestamp: string;
      remote_timestamp: string;
    }>;

    for (const conflict of conflicts) {
      // Default: last-write-wins
      const localTime = new Date(conflict.local_timestamp).getTime();
      const remoteTime = new Date(conflict.remote_timestamp).getTime();

      const winner = remoteTime >= localTime ? 'remote_wins' : 'local_wins';
      const winningData =
        winner === 'remote_wins' ? conflict.remote_data : conflict.local_data;

      // Apply winning data
      const data = JSON.parse(winningData);
      const tableName = this.getTableName(conflict.entity_type);

      const columns = Object.keys(data).join(', ');
      const placeholders = Object.keys(data)
        .map(() => '?')
        .join(', ');
      this.db
        .prepare(
          `INSERT OR REPLACE INTO ${tableName} (${columns}) VALUES (${placeholders})`
        )
        .run(...Object.values(data));

      // Mark conflict as resolved
      this.db
        .prepare(
          `UPDATE _sync_conflicts
           SET resolution = ?,
               resolution_reason = 'last_write_wins',
               resolved_data = ?,
               resolved_at = datetime('now')
           WHERE id = ?`
        )
        .run(winner, winningData, conflict.id);
    }
  }

  // ==========================================================================
  // Error Handling & Recovery
  // ==========================================================================

  private handleSyncError(error: unknown): SyncError {
    const syncError = this.classifyError(error);
    this.retryState.lastError = syncError;

    console.error('[Sync] Error:', syncError.message, syncError.code);

    return syncError;
  }

  private classifyError(error: unknown): SyncError {
    const message = error instanceof Error ? error.message : 'Unknown error';
    const timestamp = new Date().toISOString();

    // Network errors
    if (this.isNetworkError(error)) {
      return {
        code: 'NETWORK_UNAVAILABLE',
        message: 'Network connection lost',
        phase: 'network',
        timestamp,
        retryable: true,
      };
    }

    // Timeout errors
    if (message.includes('timeout') || message.includes('aborted')) {
      return {
        code: 'TIMEOUT',
        message: 'Request timed out',
        phase: 'unknown',
        timestamp,
        retryable: true,
      };
    }

    // Server errors (5xx)
    if (message.includes('500') || message.includes('502') || message.includes('503')) {
      return {
        code: 'SERVER_UNREACHABLE',
        message: 'Server temporarily unavailable',
        phase: 'unknown',
        timestamp,
        retryable: true,
      };
    }

    // Auth errors (401, 403)
    if (message.includes('401') || message.includes('403')) {
      return {
        code: 'AUTH_FAILED',
        message: 'Authentication failed',
        phase: 'unknown',
        timestamp,
        retryable: false,
      };
    }

    // Quota exceeded
    if (message.includes('quota') || message.includes('429')) {
      return {
        code: 'QUOTA_EXCEEDED',
        message: 'Rate limit exceeded',
        phase: 'unknown',
        timestamp,
        retryable: true,
        details: { retryAfter: 60000 },
      };
    }

    // Default: unknown error
    return {
      code: 'UNKNOWN',
      message,
      phase: 'unknown',
      timestamp,
      retryable: true,
    };
  }

  private isNetworkError(error: unknown): boolean {
    if (error instanceof TypeError && error.message.includes('fetch')) {
      return true;
    }
    const message = error instanceof Error ? error.message : '';
    return (
      message.includes('network') ||
      message.includes('ECONNREFUSED') ||
      message.includes('ENOTFOUND') ||
      message.includes('ETIMEDOUT')
    );
  }

  // ==========================================================================
  // Checkpointing (Partial Sync)
  // ==========================================================================

  private saveCheckpoint(): SyncCheckpoint {
    const checkpoint: SyncCheckpoint = {
      id: this.generateId(),
      phase: this.currentProgress?.phase || 'push',
      entityType: this.currentProgress?.entityType || 'unknown',
      lastEventId: this.getLastPulledEventId(),
      lastSequence: this.getLastProcessedSequence(),
      timestamp: new Date().toISOString(),
      state: {
        retryAttempt: this.retryState.attempt,
        progress: this.currentProgress,
      },
    };

    this.db
      .prepare(
        `INSERT OR REPLACE INTO _sync_checkpoints (
          id, device_id, entity_type, last_event_id, last_sequence,
          checkpoint_at, sync_state
        ) VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        checkpoint.id,
        this.getDeviceId(),
        checkpoint.entityType,
        checkpoint.lastEventId,
        checkpoint.lastSequence,
        checkpoint.timestamp,
        JSON.stringify(checkpoint.state)
      );

    return checkpoint;
  }

  private getCheckpoint(checkpointId: string): SyncCheckpoint | null {
    const row = this.db
      .prepare(`SELECT * FROM _sync_checkpoints WHERE id = ?`)
      .get(checkpointId) as
      | {
          id: string;
          entity_type: string;
          last_event_id: string;
          last_sequence: number;
          checkpoint_at: string;
          sync_state: string;
        }
      | undefined;

    if (!row) return null;

    return {
      id: row.id,
      phase: 'push', // Will be determined from state
      entityType: row.entity_type,
      lastEventId: row.last_event_id,
      lastSequence: row.last_sequence,
      timestamp: row.checkpoint_at,
      state: JSON.parse(row.sync_state || '{}'),
    };
  }

  private clearCheckpoint(): void {
    this.db
      .prepare(`DELETE FROM _sync_checkpoints WHERE device_id = ?`)
      .run(this.getDeviceId());
  }

  // ==========================================================================
  // Helper Methods
  // ==========================================================================

  private checkPreconditions(): SyncResult | null {
    const status = this.getStatus();

    if (!status.enabled || !status.serverUrl) {
      return this.createErrorResult('Sync is not configured', 'UNKNOWN');
    }

    if (!this.networkState.isOnline) {
      return this.createErrorResult('No internet connection', 'NETWORK_UNAVAILABLE');
    }

    if (this.isSyncing) {
      return this.createErrorResult('Sync already in progress', 'UNKNOWN');
    }

    if (this.state === 'paused') {
      return this.createErrorResult('Sync is paused', 'UNKNOWN');
    }

    return null;
  }

  private createErrorResult(message: string, code: SyncErrorCode): SyncResult {
    return {
      success: false,
      pushed: 0,
      pulled: 0,
      conflicts: 0,
      error: message,
      duration: 0,
      retryCount: this.retryState.attempt,
      partialSync: false,
    };
  }

  private setState(state: SyncState): void {
    const previousState = this.state;
    this.state = state;

    if (previousState !== state) {
      this.notifyRenderer('sync:stateChanged', { from: previousState, to: state });
      this.emit('stateChanged', { from: previousState, to: state });
    }
  }

  private updateProgress(
    phase: 'push' | 'pull' | 'resolve',
    current: number,
    total: number,
    entityType?: string
  ): void {
    this.currentProgress = { phase, current, total, entityType };
    this.notifyRenderer('sync:progress', this.currentProgress);
    this.emit('progress', this.currentProgress);
  }

  private notifyRenderer(channel: string, data?: unknown): void {
    const mainWindow = getMainWindow();
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send(channel, data);
    }
  }

  private startAutoSync(): void {
    this.stopAutoSync();

    console.log(
      `[Sync] Starting auto-sync with interval ${this.config.syncInterval}ms`
    );

    this.syncInterval = setInterval(async () => {
      if (!this.isSyncing && this.networkState.isOnline && this.state === 'idle') {
        await this.executeSync();
      }
    }, this.config.syncInterval);
  }

  private stopAutoSync(): void {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
  }

  private cancelCurrentSync(): void {
    if (this.abortController) {
      this.abortController.abort();
    }
  }

  private loadConfig(): void {
    const device = this.getDeviceInfo();

    if (device) {
      this.config.serverUrl = device.sync_server_url || '';
      this.config.enabled = device.sync_enabled === 1;
    }
  }

  private getDeviceInfo(): {
    device_id: string;
    sync_server_url: string | null;
    last_sync_at: string | null;
    sync_enabled: number;
  } | null {
    try {
      return this.db
        .prepare(
          `SELECT device_id, sync_server_url, last_sync_at, sync_enabled
           FROM _sync_devices
           LIMIT 1`
        )
        .get() as {
        device_id: string;
        sync_server_url: string | null;
        last_sync_at: string | null;
        sync_enabled: number;
      } | null;
    } catch {
      return null;
    }
  }

  private getDeviceId(): string {
    const device = this.getDeviceInfo();
    return device?.device_id || 'unknown';
  }

  private getLastPulledEventId(): string | null {
    try {
      const result = this.db
        .prepare(
          `SELECT last_event_id FROM _sync_checkpoints
           WHERE device_id = ?
           ORDER BY checkpoint_at DESC
           LIMIT 1`
        )
        .get(this.getDeviceId()) as { last_event_id: string } | undefined;
      return result?.last_event_id || null;
    } catch {
      return null;
    }
  }

  private updateLastPulledEventId(eventId: string): void {
    try {
      this.db
        .prepare(
          `INSERT OR REPLACE INTO _sync_checkpoints (
            id, device_id, entity_type, last_event_id, checkpoint_at
          ) VALUES (?, ?, 'all', ?, datetime('now'))`
        )
        .run(this.generateId(), this.getDeviceId(), eventId);
    } catch {
      // Ignore if table doesn't exist
    }
  }

  private updateLastSyncTime(): void {
    this.db
      .prepare(
        `UPDATE _sync_devices
         SET last_sync_at = strftime('%Y-%m-%dT%H:%M:%SZ', 'now')
         WHERE 1=1`
      )
      .run();
  }

  private getLastProcessedSequence(): number {
    try {
      const result = this.db
        .prepare(`SELECT MAX(sequence_num) as max FROM _sync_events`)
        .get() as { max: number | null };
      return result?.max || 0;
    } catch {
      return 0;
    }
  }

  private getNextSequence(): number {
    return this.getLastProcessedSequence() + 1;
  }

  private getTableName(entityType: string): string {
    const tableMap: Record<string, string> = {
      factory: 'factories',
      product: 'products',
      machine: 'machines',
      employee: 'employees',
      order: 'orders',
      order_item: 'order_items',
      production_log: 'production_logs',
      shift: 'shifts',
      client: 'clients',
      inventory: 'inventory',
    };
    return tableMap[entityType] || entityType;
  }

  private generateId(): string {
    return `${Date.now().toString(36)}_${Math.random().toString(36).substring(2, 9)}`;
  }
}
