# Event-Based Offline Sync System Design

## Overview

This document describes an event-sourcing based sync system that enables:
- Offline-first operation
- Multi-device synchronization
- Conflict detection and resolution
- Audit trail of all changes

---

## 1. Event Table Schema

### Core Events Table

```sql
CREATE TABLE _sync_events (
  -- Identity
  id              TEXT PRIMARY KEY NOT NULL,
  sequence_num    INTEGER NOT NULL,  -- Local sequence for ordering

  -- Event metadata
  event_type      TEXT NOT NULL,     -- 'INSERT', 'UPDATE', 'DELETE'
  entity_type     TEXT NOT NULL,     -- 'product', 'order', 'employee', etc.
  entity_id       TEXT NOT NULL,     -- ID of the affected record

  -- Payload
  data_before     TEXT,              -- JSON snapshot before change (for UPDATE/DELETE)
  data_after      TEXT,              -- JSON snapshot after change (for INSERT/UPDATE)
  changed_fields  TEXT,              -- JSON array of changed field names (for UPDATE)

  -- Causality tracking
  device_id       TEXT NOT NULL,
  user_id         TEXT,              -- Who made the change (if authenticated)
  session_id      TEXT,              -- Browser/app session

  -- Timestamps
  client_timestamp TEXT NOT NULL,    -- When change occurred on client
  server_timestamp TEXT,             -- When server received (null until synced)

  -- Sync state
  sync_status     TEXT NOT NULL DEFAULT 'pending',  -- 'pending', 'synced', 'conflict', 'rejected'
  sync_attempts   INTEGER DEFAULT 0,
  last_sync_error TEXT,
  synced_at       TEXT,

  -- Vector clock for causality
  vector_clock    TEXT NOT NULL,     -- JSON: {"device1": 5, "device2": 3}

  -- Indexing
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f', 'now'))
);

-- Indexes for efficient querying
CREATE INDEX idx_sync_events_status ON _sync_events(sync_status);
CREATE INDEX idx_sync_events_entity ON _sync_events(entity_type, entity_id);
CREATE INDEX idx_sync_events_device ON _sync_events(device_id);
CREATE INDEX idx_sync_events_sequence ON _sync_events(sequence_num);
CREATE INDEX idx_sync_events_timestamp ON _sync_events(client_timestamp);
```

### Device Registry Table

```sql
CREATE TABLE _sync_devices (
  device_id         TEXT PRIMARY KEY NOT NULL,
  device_name       TEXT,
  device_type       TEXT,            -- 'desktop', 'mobile', 'tablet', 'web'
  platform          TEXT,            -- 'darwin', 'win32', 'linux', 'android', 'ios'
  app_version       TEXT,

  -- Sync state
  last_sequence_num INTEGER DEFAULT 0,
  last_sync_at      TEXT,
  sync_cursor       TEXT,            -- Server-side cursor for pagination

  -- Vector clock state
  vector_clock      TEXT NOT NULL DEFAULT '{}',

  -- Status
  is_active         INTEGER DEFAULT 1,
  registered_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

  -- Server connection
  sync_server_url   TEXT,
  sync_enabled      INTEGER DEFAULT 0,
  auth_token        TEXT              -- Encrypted
);
```

### Sync Checkpoint Table

```sql
CREATE TABLE _sync_checkpoints (
  id              TEXT PRIMARY KEY NOT NULL,
  device_id       TEXT NOT NULL,
  entity_type     TEXT NOT NULL,

  -- Last known state
  last_event_id   TEXT,
  last_sequence   INTEGER,
  checkpoint_at   TEXT NOT NULL,

  -- For partial sync recovery
  sync_state      TEXT,              -- JSON blob for resumable sync

  FOREIGN KEY (device_id) REFERENCES _sync_devices(device_id)
);

CREATE UNIQUE INDEX idx_checkpoint_device_entity
  ON _sync_checkpoints(device_id, entity_type);
```

### Conflict Archive Table

```sql
CREATE TABLE _sync_conflicts (
  id                TEXT PRIMARY KEY NOT NULL,
  event_id          TEXT NOT NULL,

  -- Conflict details
  conflict_type     TEXT NOT NULL,   -- 'update_update', 'update_delete', 'delete_update'
  entity_type       TEXT NOT NULL,
  entity_id         TEXT NOT NULL,

  -- Conflicting data
  local_data        TEXT NOT NULL,   -- JSON
  remote_data       TEXT NOT NULL,   -- JSON
  local_timestamp   TEXT NOT NULL,
  remote_timestamp  TEXT NOT NULL,
  local_device_id   TEXT NOT NULL,
  remote_device_id  TEXT NOT NULL,

  -- Resolution
  resolution        TEXT,            -- 'local_wins', 'remote_wins', 'merged', 'manual'
  resolution_reason TEXT,
  resolved_data     TEXT,            -- Final merged JSON
  resolved_by       TEXT,            -- User who resolved (for manual)
  resolved_at       TEXT,

  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),

  FOREIGN KEY (event_id) REFERENCES _sync_events(id)
);
```

---

## 2. Event Types

### Event Type Enumeration

```typescript
enum SyncEventType {
  // Data mutations
  INSERT = 'INSERT',
  UPDATE = 'UPDATE',
  DELETE = 'DELETE',

  // Batch operations
  BATCH_INSERT = 'BATCH_INSERT',
  BATCH_UPDATE = 'BATCH_UPDATE',
  BATCH_DELETE = 'BATCH_DELETE',

  // Special operations
  RESTORE = 'RESTORE',       // Undo a delete
  MERGE = 'MERGE',           // Combine duplicate records
  ARCHIVE = 'ARCHIVE',       // Soft archive
}

enum SyncEntityType {
  FACTORY = 'factory',
  PRODUCT = 'product',
  MACHINE = 'machine',
  EMPLOYEE = 'employee',
  ORDER = 'order',
  ORDER_ITEM = 'order_item',
  PRODUCTION_LOG = 'production_log',
  SHIFT = 'shift',
  CLIENT = 'client',
  INVENTORY = 'inventory',
}
```

### Event Payload Structure

```typescript
interface SyncEvent<T = unknown> {
  id: string;
  sequenceNum: number;

  eventType: SyncEventType;
  entityType: SyncEntityType;
  entityId: string;

  dataBefore: T | null;
  dataAfter: T | null;
  changedFields: string[] | null;

  deviceId: string;
  userId: string | null;
  sessionId: string | null;

  clientTimestamp: string;
  serverTimestamp: string | null;

  syncStatus: 'pending' | 'synced' | 'conflict' | 'rejected';
  vectorClock: Record<string, number>;
}

// Example INSERT event
const insertEvent: SyncEvent<Product> = {
  id: 'evt_abc123',
  sequenceNum: 42,
  eventType: 'INSERT',
  entityType: 'product',
  entityId: 'prod_xyz789',
  dataBefore: null,
  dataAfter: {
    id: 'prod_xyz789',
    name: 'Steel Rod 10mm',
    sku: 'SR-010',
    unit_price: 150.00,
    // ... full product data
  },
  changedFields: null,
  deviceId: 'dev_factory_floor_1',
  userId: 'usr_operator_5',
  sessionId: 'sess_abc',
  clientTimestamp: '2024-01-15T10:30:00.000Z',
  serverTimestamp: null,
  syncStatus: 'pending',
  vectorClock: { 'dev_factory_floor_1': 42 }
};

// Example UPDATE event
const updateEvent: SyncEvent<Product> = {
  id: 'evt_def456',
  sequenceNum: 43,
  eventType: 'UPDATE',
  entityType: 'product',
  entityId: 'prod_xyz789',
  dataBefore: {
    id: 'prod_xyz789',
    name: 'Steel Rod 10mm',
    unit_price: 150.00,
  },
  dataAfter: {
    id: 'prod_xyz789',
    name: 'Steel Rod 10mm',
    unit_price: 175.00,  // Changed
  },
  changedFields: ['unit_price'],
  deviceId: 'dev_office_1',
  userId: 'usr_manager_1',
  sessionId: 'sess_xyz',
  clientTimestamp: '2024-01-15T10:35:00.000Z',
  serverTimestamp: null,
  syncStatus: 'pending',
  vectorClock: { 'dev_factory_floor_1': 42, 'dev_office_1': 15 }
};
```

---

## 3. Device Identification

### Device ID Generation

```typescript
import { v4 as uuidv4 } from 'uuid';
import * as os from 'os';
import * as crypto from 'crypto';

interface DeviceFingerprint {
  deviceId: string;
  deviceName: string;
  deviceType: 'desktop' | 'mobile' | 'tablet' | 'web';
  platform: string;
  fingerprint: string;
}

function generateDeviceId(): string {
  // Combine hardware identifiers for stability
  const components = [
    os.hostname(),
    os.platform(),
    os.arch(),
    os.cpus()[0]?.model || 'unknown',
    // MAC address (primary network interface)
    Object.values(os.networkInterfaces())
      .flat()
      .find(i => i && !i.internal && i.mac !== '00:00:00:00:00:00')?.mac || 'unknown'
  ];

  // Create deterministic ID from hardware
  const hardwareHash = crypto
    .createHash('sha256')
    .update(components.join('|'))
    .digest('hex')
    .substring(0, 16);

  return `dev_${hardwareHash}`;
}

function getDeviceFingerprint(): DeviceFingerprint {
  const deviceId = generateDeviceId();

  return {
    deviceId,
    deviceName: os.hostname(),
    deviceType: detectDeviceType(),
    platform: os.platform(),
    fingerprint: crypto
      .createHash('sha256')
      .update(JSON.stringify({
        deviceId,
        userAgent: process.versions,
        screen: null, // Add screen info for web
      }))
      .digest('hex')
  };
}

function detectDeviceType(): 'desktop' | 'mobile' | 'tablet' | 'web' {
  const platform = os.platform();
  if (platform === 'android' || platform === 'ios') {
    return 'mobile';
  }
  if (typeof window !== 'undefined') {
    return 'web';
  }
  return 'desktop';
}
```

### Device Registration Flow

```typescript
class DeviceManager {
  private db: Database;
  private deviceId: string | null = null;

  async registerDevice(): Promise<DeviceFingerprint> {
    const fingerprint = getDeviceFingerprint();

    // Check if device already registered
    const existing = this.db.prepare(
      'SELECT * FROM _sync_devices WHERE device_id = ?'
    ).get(fingerprint.deviceId);

    if (existing) {
      // Update last seen
      this.db.prepare(`
        UPDATE _sync_devices
        SET app_version = ?, last_sync_at = datetime('now')
        WHERE device_id = ?
      `).run(APP_VERSION, fingerprint.deviceId);
    } else {
      // Register new device
      this.db.prepare(`
        INSERT INTO _sync_devices (
          device_id, device_name, device_type, platform,
          app_version, vector_clock
        ) VALUES (?, ?, ?, ?, ?, ?)
      `).run(
        fingerprint.deviceId,
        fingerprint.deviceName,
        fingerprint.deviceType,
        fingerprint.platform,
        APP_VERSION,
        JSON.stringify({ [fingerprint.deviceId]: 0 })
      );
    }

    this.deviceId = fingerprint.deviceId;
    return fingerprint;
  }

  getDeviceId(): string {
    if (!this.deviceId) {
      throw new Error('Device not registered');
    }
    return this.deviceId;
  }
}
```

---

## 4. Sync Lifecycle

### State Machine

```
                                    ┌─────────────┐
                                    │   OFFLINE   │
                                    └──────┬──────┘
                                           │
                                           │ Network available
                                           ▼
┌──────────────┐                   ┌─────────────┐
│  CONFLICT    │◄──────────────────│   SYNCING   │
│  RESOLUTION  │   Conflicts       └──────┬──────┘
└──────┬───────┘   detected               │
       │                                  │ Success
       │ Resolved                         ▼
       │                           ┌─────────────┐
       └──────────────────────────►│   SYNCED    │
                                   └──────┬──────┘
                                          │
                                          │ Local change
                                          ▼
                                   ┌─────────────┐
                                   │   PENDING   │──────┐
                                   └─────────────┘      │
                                          ▲             │
                                          │             │
                                          └─────────────┘
                                            More changes
```

### Sync Engine Implementation

```typescript
interface SyncConfig {
  serverUrl: string;
  batchSize: number;
  retryAttempts: number;
  retryDelayMs: number;
  conflictStrategy: 'last-write-wins' | 'first-write-wins' | 'manual';
}

interface SyncResult {
  success: boolean;
  pushed: number;
  pulled: number;
  conflicts: SyncConflict[];
  errors: SyncError[];
  duration: number;
}

class SyncEngine {
  private config: SyncConfig;
  private db: Database;
  private deviceManager: DeviceManager;
  private isRunning = false;

  // =========================================================================
  // Main Sync Flow
  // =========================================================================

  async sync(): Promise<SyncResult> {
    if (this.isRunning) {
      throw new Error('Sync already in progress');
    }

    this.isRunning = true;
    const startTime = Date.now();
    const result: SyncResult = {
      success: false,
      pushed: 0,
      pulled: 0,
      conflicts: [],
      errors: [],
      duration: 0
    };

    try {
      // Phase 1: Push local changes
      result.pushed = await this.pushChanges();

      // Phase 2: Pull remote changes
      const pullResult = await this.pullChanges();
      result.pulled = pullResult.applied;
      result.conflicts = pullResult.conflicts;

      // Phase 3: Resolve conflicts
      if (result.conflicts.length > 0) {
        await this.resolveConflicts(result.conflicts);
      }

      // Phase 4: Update sync checkpoint
      await this.updateCheckpoint();

      result.success = true;
    } catch (error) {
      result.errors.push({
        phase: 'sync',
        message: error.message,
        stack: error.stack
      });
    } finally {
      this.isRunning = false;
      result.duration = Date.now() - startTime;
    }

    return result;
  }

  // =========================================================================
  // Phase 1: Push Local Changes
  // =========================================================================

  private async pushChanges(): Promise<number> {
    const pendingEvents = this.db.prepare(`
      SELECT * FROM _sync_events
      WHERE sync_status = 'pending'
      ORDER BY sequence_num ASC
      LIMIT ?
    `).all(this.config.batchSize) as SyncEvent[];

    if (pendingEvents.length === 0) {
      return 0;
    }

    let pushed = 0;

    for (const event of pendingEvents) {
      try {
        const response = await this.pushEvent(event);

        if (response.accepted) {
          this.db.prepare(`
            UPDATE _sync_events
            SET sync_status = 'synced',
                server_timestamp = ?,
                synced_at = datetime('now')
            WHERE id = ?
          `).run(response.serverTimestamp, event.id);
          pushed++;
        } else if (response.conflict) {
          this.db.prepare(`
            UPDATE _sync_events
            SET sync_status = 'conflict',
                last_sync_error = ?
            WHERE id = ?
          `).run(JSON.stringify(response.conflict), event.id);
        }
      } catch (error) {
        this.db.prepare(`
          UPDATE _sync_events
          SET sync_attempts = sync_attempts + 1,
              last_sync_error = ?
          WHERE id = ?
        `).run(error.message, event.id);

        // Retry logic with exponential backoff
        if (event.syncAttempts < this.config.retryAttempts) {
          await this.delay(this.config.retryDelayMs * Math.pow(2, event.syncAttempts));
        }
      }
    }

    return pushed;
  }

  private async pushEvent(event: SyncEvent): Promise<PushResponse> {
    const response = await fetch(`${this.config.serverUrl}/api/sync/push`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Device-ID': this.deviceManager.getDeviceId(),
      },
      body: JSON.stringify(event)
    });

    if (!response.ok) {
      throw new Error(`Push failed: ${response.statusText}`);
    }

    return response.json();
  }

  // =========================================================================
  // Phase 2: Pull Remote Changes
  // =========================================================================

  private async pullChanges(): Promise<PullResult> {
    const checkpoint = this.getLastCheckpoint();

    const response = await fetch(
      `${this.config.serverUrl}/api/sync/pull?` +
      `since=${checkpoint.lastEventId || ''}&` +
      `device=${this.deviceManager.getDeviceId()}`,
      {
        headers: {
          'X-Device-ID': this.deviceManager.getDeviceId(),
        }
      }
    );

    if (!response.ok) {
      throw new Error(`Pull failed: ${response.statusText}`);
    }

    const { events } = await response.json();
    const conflicts: SyncConflict[] = [];
    let applied = 0;

    for (const remoteEvent of events) {
      const conflict = await this.detectConflict(remoteEvent);

      if (conflict) {
        conflicts.push(conflict);
      } else {
        await this.applyRemoteEvent(remoteEvent);
        applied++;
      }
    }

    return { applied, conflicts };
  }

  private async detectConflict(remoteEvent: SyncEvent): Promise<SyncConflict | null> {
    // Check if we have a local pending change for the same entity
    const localEvent = this.db.prepare(`
      SELECT * FROM _sync_events
      WHERE entity_type = ? AND entity_id = ?
        AND sync_status = 'pending'
        AND client_timestamp > ?
      ORDER BY sequence_num DESC
      LIMIT 1
    `).get(
      remoteEvent.entityType,
      remoteEvent.entityId,
      remoteEvent.clientTimestamp
    ) as SyncEvent | undefined;

    if (!localEvent) {
      return null;
    }

    // Conflict detected - determine type
    let conflictType: string;
    if (localEvent.eventType === 'UPDATE' && remoteEvent.eventType === 'UPDATE') {
      conflictType = 'update_update';
    } else if (localEvent.eventType === 'UPDATE' && remoteEvent.eventType === 'DELETE') {
      conflictType = 'update_delete';
    } else if (localEvent.eventType === 'DELETE' && remoteEvent.eventType === 'UPDATE') {
      conflictType = 'delete_update';
    } else {
      conflictType = 'unknown';
    }

    return {
      type: conflictType,
      localEvent,
      remoteEvent,
      entityType: remoteEvent.entityType,
      entityId: remoteEvent.entityId
    };
  }

  private async applyRemoteEvent(event: SyncEvent): Promise<void> {
    const tableName = this.getTableName(event.entityType);

    this.db.transaction(() => {
      switch (event.eventType) {
        case 'INSERT':
          this.applyInsert(tableName, event.dataAfter);
          break;
        case 'UPDATE':
          this.applyUpdate(tableName, event.entityId, event.dataAfter);
          break;
        case 'DELETE':
          this.applyDelete(tableName, event.entityId);
          break;
      }

      // Record that we've seen this event
      this.db.prepare(`
        INSERT INTO _sync_events (
          id, sequence_num, event_type, entity_type, entity_id,
          data_before, data_after, changed_fields,
          device_id, client_timestamp, server_timestamp,
          sync_status, vector_clock, synced_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'synced', ?, datetime('now'))
      `).run(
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
  }

  // =========================================================================
  // Phase 3: Conflict Resolution
  // =========================================================================

  private async resolveConflicts(conflicts: SyncConflict[]): Promise<void> {
    for (const conflict of conflicts) {
      let resolution: ConflictResolution;

      switch (this.config.conflictStrategy) {
        case 'last-write-wins':
          resolution = this.resolveLastWriteWins(conflict);
          break;
        case 'first-write-wins':
          resolution = this.resolveFirstWriteWins(conflict);
          break;
        case 'manual':
          resolution = { strategy: 'manual', data: null };
          break;
        default:
          resolution = this.resolveLastWriteWins(conflict);
      }

      // Archive the conflict
      this.db.prepare(`
        INSERT INTO _sync_conflicts (
          id, event_id, conflict_type, entity_type, entity_id,
          local_data, remote_data, local_timestamp, remote_timestamp,
          local_device_id, remote_device_id,
          resolution, resolution_reason, resolved_data, resolved_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
      `).run(
        generateId(),
        conflict.localEvent.id,
        conflict.type,
        conflict.entityType,
        conflict.entityId,
        JSON.stringify(conflict.localEvent.dataAfter),
        JSON.stringify(conflict.remoteEvent.dataAfter),
        conflict.localEvent.clientTimestamp,
        conflict.remoteEvent.clientTimestamp,
        conflict.localEvent.deviceId,
        conflict.remoteEvent.deviceId,
        resolution.strategy,
        resolution.reason,
        JSON.stringify(resolution.data)
      );

      // Apply resolution
      if (resolution.strategy !== 'manual' && resolution.data) {
        await this.applyResolution(conflict, resolution);
      }
    }
  }

  private resolveLastWriteWins(conflict: SyncConflict): ConflictResolution {
    const localTime = new Date(conflict.localEvent.clientTimestamp).getTime();
    const remoteTime = new Date(conflict.remoteEvent.clientTimestamp).getTime();

    if (localTime >= remoteTime) {
      return {
        strategy: 'local_wins',
        reason: 'last_write_wins',
        data: conflict.localEvent.dataAfter
      };
    } else {
      return {
        strategy: 'remote_wins',
        reason: 'last_write_wins',
        data: conflict.remoteEvent.dataAfter
      };
    }
  }

  private resolveFirstWriteWins(conflict: SyncConflict): ConflictResolution {
    const localTime = new Date(conflict.localEvent.clientTimestamp).getTime();
    const remoteTime = new Date(conflict.remoteEvent.clientTimestamp).getTime();

    if (localTime <= remoteTime) {
      return {
        strategy: 'local_wins',
        reason: 'first_write_wins',
        data: conflict.localEvent.dataAfter
      };
    } else {
      return {
        strategy: 'remote_wins',
        reason: 'first_write_wins',
        data: conflict.remoteEvent.dataAfter
      };
    }
  }

  // =========================================================================
  // Vector Clock Management
  // =========================================================================

  private incrementVectorClock(): Record<string, number> {
    const deviceId = this.deviceManager.getDeviceId();
    const device = this.db.prepare(
      'SELECT vector_clock FROM _sync_devices WHERE device_id = ?'
    ).get(deviceId) as { vector_clock: string };

    const clock = JSON.parse(device.vector_clock) as Record<string, number>;
    clock[deviceId] = (clock[deviceId] || 0) + 1;

    this.db.prepare(
      'UPDATE _sync_devices SET vector_clock = ? WHERE device_id = ?'
    ).run(JSON.stringify(clock), deviceId);

    return clock;
  }

  private mergeVectorClocks(
    local: Record<string, number>,
    remote: Record<string, number>
  ): Record<string, number> {
    const merged: Record<string, number> = { ...local };

    for (const [device, count] of Object.entries(remote)) {
      merged[device] = Math.max(merged[device] || 0, count);
    }

    return merged;
  }

  // =========================================================================
  // Helpers
  // =========================================================================

  private getNextSequence(): number {
    const result = this.db.prepare(
      'SELECT MAX(sequence_num) as max FROM _sync_events'
    ).get() as { max: number | null };
    return (result.max || 0) + 1;
  }

  private delay(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }
}
```

### Event Capture (Trigger-based)

```typescript
class EventCapture {
  private db: Database;
  private deviceManager: DeviceManager;
  private syncEngine: SyncEngine;

  /**
   * Capture a data change as a sync event
   */
  captureChange<T>(
    eventType: SyncEventType,
    entityType: SyncEntityType,
    entityId: string,
    dataBefore: T | null,
    dataAfter: T | null,
    changedFields?: string[]
  ): string {
    const eventId = generateId();
    const sequenceNum = this.getNextSequence();
    const vectorClock = this.incrementVectorClock();

    this.db.prepare(`
      INSERT INTO _sync_events (
        id, sequence_num, event_type, entity_type, entity_id,
        data_before, data_after, changed_fields,
        device_id, client_timestamp, sync_status, vector_clock
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)
    `).run(
      eventId,
      sequenceNum,
      eventType,
      entityType,
      entityId,
      dataBefore ? JSON.stringify(dataBefore) : null,
      dataAfter ? JSON.stringify(dataAfter) : null,
      changedFields ? JSON.stringify(changedFields) : null,
      this.deviceManager.getDeviceId(),
      new Date().toISOString(),
      JSON.stringify(vectorClock)
    );

    return eventId;
  }
}

// Usage in repository
class ProductRepository {
  private eventCapture: EventCapture;

  create(input: CreateProductInput): Product {
    const id = generateId();
    const product = { id, ...input, created_at: now(), updated_at: now() };

    // Insert into main table
    this.db.prepare(`INSERT INTO products (...) VALUES (...)`).run(...);

    // Capture event for sync
    this.eventCapture.captureChange(
      'INSERT',
      'product',
      id,
      null,
      product
    );

    return product;
  }

  update(id: string, input: UpdateProductInput): Product {
    const before = this.getById(id);

    // Update main table
    this.db.prepare(`UPDATE products SET ... WHERE id = ?`).run(...);

    const after = this.getById(id);
    const changedFields = this.getChangedFields(before, after);

    // Capture event for sync
    this.eventCapture.captureChange(
      'UPDATE',
      'product',
      id,
      before,
      after,
      changedFields
    );

    return after;
  }
}
```

---

## 5. Sync Protocol

### HTTP API Endpoints

```
POST /api/sync/push
  - Push a single event to server
  - Returns: { accepted: boolean, serverTimestamp: string, conflict?: object }

GET /api/sync/pull?since={eventId}&device={deviceId}
  - Pull events since last checkpoint
  - Returns: { events: Event[], cursor: string, hasMore: boolean }

POST /api/sync/batch
  - Push multiple events in one request
  - Returns: { results: PushResult[] }

GET /api/sync/status
  - Get sync status and pending count
  - Returns: { pendingPush: number, pendingPull: number, lastSync: string }

POST /api/sync/resolve
  - Submit manual conflict resolution
  - Returns: { resolved: boolean }
```

### Wire Format

```typescript
// Push request
interface PushRequest {
  event: SyncEvent;
  deviceId: string;
  vectorClock: Record<string, number>;
}

// Push response
interface PushResponse {
  accepted: boolean;
  serverTimestamp: string;
  serverSequence: number;
  conflict?: {
    type: string;
    conflictingEvent: SyncEvent;
  };
}

// Pull response
interface PullResponse {
  events: SyncEvent[];
  cursor: string;
  hasMore: boolean;
  serverVectorClock: Record<string, number>;
}
```

---

## 6. Usage Example

```typescript
// Initialize sync system
const deviceManager = new DeviceManager(db);
await deviceManager.registerDevice();

const syncEngine = new SyncEngine({
  serverUrl: 'https://sync.udyogos.com',
  batchSize: 100,
  retryAttempts: 3,
  retryDelayMs: 1000,
  conflictStrategy: 'last-write-wins'
}, db, deviceManager);

// Manual sync trigger
const result = await syncEngine.sync();
console.log(`Pushed: ${result.pushed}, Pulled: ${result.pulled}`);

if (result.conflicts.length > 0) {
  console.log(`${result.conflicts.length} conflicts need resolution`);
}

// Auto-sync every 30 seconds when online
setInterval(async () => {
  if (navigator.onLine) {
    await syncEngine.sync();
  }
}, 30000);

// Sync on reconnect
window.addEventListener('online', () => {
  syncEngine.sync();
});
```

---

## 7. Domain-Specific Conflict Resolution Rules

Generic strategies like "last-write-wins" don't always produce correct business outcomes. This section defines entity-specific resolution rules that preserve data integrity and business logic.

### 7.1 Inventory Updates

Inventory changes require special handling because they often represent **additive operations** (stock in/out) rather than absolute values.

```typescript
interface InventoryConflictResolver {
  entityType: 'inventory';

  resolve(conflict: SyncConflict): ConflictResolution {
    const local = conflict.localEvent.dataAfter as InventoryRecord;
    const remote = conflict.remoteEvent.dataAfter as InventoryRecord;
    const base = conflict.localEvent.dataBefore as InventoryRecord;

    // Rule 1: Concurrent quantity adjustments are ADDITIVE
    // If base=100, local=90 (consumed 10), remote=95 (consumed 5)
    // Result should be 85 (consumed 15 total), not 90 or 95
    const localDelta = local.quantity - base.quantity;
    const remoteDelta = remote.quantity - base.quantity;
    const mergedQuantity = base.quantity + localDelta + remoteDelta;

    // Rule 2: Quantity can never go negative
    const finalQuantity = Math.max(0, mergedQuantity);

    // Rule 3: Last location wins (physical movement is authoritative)
    const finalLocation = this.getNewerTimestamp(conflict) === 'local'
      ? local.location
      : remote.location;

    // Rule 4: Stock count (physical inventory check) always wins over calculated
    if (local.is_stock_count || remote.is_stock_count) {
      const stockCountRecord = local.is_stock_count ? local : remote;
      return {
        strategy: 'merged',
        reason: 'stock_count_authoritative',
        data: {
          ...stockCountRecord,
          quantity: stockCountRecord.quantity,
          last_count_at: stockCountRecord.updated_at
        }
      };
    }

    return {
      strategy: 'merged',
      reason: 'additive_quantities',
      data: {
        ...local,
        quantity: finalQuantity,
        location: finalLocation,
        updated_at: new Date().toISOString()
      }
    };
  }
}

// Resolution rules summary for inventory:
// ┌─────────────────────────────────────────────────────────────────┐
// │ Scenario                    │ Resolution                       │
// ├─────────────────────────────┼──────────────────────────────────┤
// │ Both adjust quantity        │ Sum deltas from base value       │
// │ One is stock count          │ Stock count wins (physical truth)│
// │ Both update location        │ Last-write-wins                  │
// │ Result would be negative    │ Clamp to zero, flag for review   │
// │ Reserved qty vs available   │ Preserve reservations, adjust    │
// └─────────────────────────────┴──────────────────────────────────┘
```

### 7.2 Production Entries

Production logs represent work done and should preserve all recorded production.

```typescript
interface ProductionConflictResolver {
  entityType: 'production_log';

  resolve(conflict: SyncConflict): ConflictResolution {
    const local = conflict.localEvent.dataAfter as ProductionLog;
    const remote = conflict.remoteEvent.dataAfter as ProductionLog;
    const base = conflict.localEvent.dataBefore as ProductionLog;

    // Rule 1: Production quantities use HIGHER value
    // Rationale: Never lose recorded production; easier to correct overcounting
    const finalQuantityProduced = Math.max(
      local.quantity_produced,
      remote.quantity_produced
    );

    // Rule 2: Defect/reject counts are ADDITIVE
    // Different inspectors may have found different defects
    const localNewDefects = local.defect_count - (base?.defect_count || 0);
    const remoteNewDefects = remote.defect_count - (base?.defect_count || 0);
    const finalDefectCount = (base?.defect_count || 0) + localNewDefects + remoteNewDefects;

    // Rule 3: Status follows progression (cannot regress)
    const statusOrder = ['draft', 'in_progress', 'completed', 'verified', 'closed'];
    const localStatusIdx = statusOrder.indexOf(local.status);
    const remoteStatusIdx = statusOrder.indexOf(remote.status);
    const finalStatus = statusOrder[Math.max(localStatusIdx, remoteStatusIdx)];

    // Rule 4: Notes/comments are concatenated with attribution
    const finalNotes = this.mergeNotes(local.notes, remote.notes, conflict);

    // Rule 5: Timestamps - earliest start, latest end
    const finalStartTime = this.earlier(local.start_time, remote.start_time);
    const finalEndTime = this.later(local.end_time, remote.end_time);

    // Rule 6: Machine/Employee assignment - last-write-wins (represents physical reality)
    const assignmentWinner = this.getNewerTimestamp(conflict);
    const finalMachineId = assignmentWinner === 'local' ? local.machine_id : remote.machine_id;
    const finalEmployeeId = assignmentWinner === 'local' ? local.employee_id : remote.employee_id;

    return {
      strategy: 'merged',
      reason: 'production_merge_rules',
      data: {
        ...local,
        quantity_produced: finalQuantityProduced,
        defect_count: finalDefectCount,
        status: finalStatus,
        notes: finalNotes,
        start_time: finalStartTime,
        end_time: finalEndTime,
        machine_id: finalMachineId,
        employee_id: finalEmployeeId,
        updated_at: new Date().toISOString()
      }
    };
  }

  private mergeNotes(localNotes: string, remoteNotes: string, conflict: SyncConflict): string {
    if (localNotes === remoteNotes) return localNotes;
    if (!localNotes) return remoteNotes;
    if (!remoteNotes) return localNotes;

    // Concatenate with attribution
    return `${localNotes}\n\n---\n[Added from ${conflict.remoteEvent.deviceId} at ${conflict.remoteEvent.clientTimestamp}]\n${remoteNotes}`;
  }
}

// Resolution rules summary for production:
// ┌─────────────────────────────────────────────────────────────────┐
// │ Field                │ Resolution Rule                         │
// ├──────────────────────┼─────────────────────────────────────────┤
// │ quantity_produced    │ MAX (preserve all recorded production)  │
// │ defect_count         │ SUM deltas (additive inspection)        │
// │ status               │ HIGHEST in progression (no regression)  │
// │ notes                │ CONCATENATE with attribution            │
// │ start_time           │ EARLIEST (work started first)           │
// │ end_time             │ LATEST (work finished last)             │
// │ machine_id           │ Last-write-wins (physical assignment)   │
// │ employee_id          │ Last-write-wins (physical assignment)   │
// └──────────────────────┴─────────────────────────────────────────┘
```

### 7.3 Order Status Changes

Orders have a strict state machine that must be respected during conflict resolution.

```typescript
interface OrderConflictResolver {
  entityType: 'order';

  // Order status state machine:
  //
  //   draft → pending → confirmed → in_production → quality_check → ready → shipped → delivered
  //                         ↓              ↓              ↓
  //                      on_hold ←────────────────────────┘
  //                         ↓
  //                     cancelled

  private statusGraph: Record<string, { order: number; canRegressTo: string[] }> = {
    'draft':         { order: 0,  canRegressTo: [] },
    'pending':       { order: 1,  canRegressTo: ['draft'] },
    'confirmed':     { order: 2,  canRegressTo: ['pending'] },
    'in_production': { order: 3,  canRegressTo: ['confirmed', 'on_hold'] },
    'quality_check': { order: 4,  canRegressTo: ['in_production', 'on_hold'] },
    'ready':         { order: 5,  canRegressTo: ['quality_check', 'on_hold'] },
    'shipped':       { order: 6,  canRegressTo: [] },  // Cannot regress once shipped
    'delivered':     { order: 7,  canRegressTo: [] },  // Terminal state
    'on_hold':       { order: 10, canRegressTo: [] },  // Special: can be set from multiple states
    'cancelled':     { order: 99, canRegressTo: [] },  // Terminal state
  };

  resolve(conflict: SyncConflict): ConflictResolution {
    const local = conflict.localEvent.dataAfter as Order;
    const remote = conflict.remoteEvent.dataAfter as Order;
    const base = conflict.localEvent.dataBefore as Order;

    // Rule 1: Terminal states (delivered, cancelled) always win
    if (local.status === 'cancelled' || local.status === 'delivered') {
      return { strategy: 'local_wins', reason: 'terminal_state', data: local };
    }
    if (remote.status === 'cancelled' || remote.status === 'delivered') {
      return { strategy: 'remote_wins', reason: 'terminal_state', data: remote };
    }

    // Rule 2: On-hold status requires MANUAL resolution (business decision)
    if (local.status === 'on_hold' || remote.status === 'on_hold') {
      return {
        strategy: 'manual',
        reason: 'on_hold_requires_review',
        data: null,
        requiresManualResolution: true,
        prompt: `Order ${local.id} has conflicting status: local=${local.status}, remote=${remote.status}. Please resolve.`
      };
    }

    // Rule 3: Higher status in progression wins (work progresses forward)
    const localOrder = this.statusGraph[local.status].order;
    const remoteOrder = this.statusGraph[remote.status].order;

    let statusWinner: 'local' | 'remote';
    if (localOrder !== remoteOrder) {
      statusWinner = localOrder > remoteOrder ? 'local' : 'remote';
    } else {
      // Same status - use timestamp
      statusWinner = this.getNewerTimestamp(conflict);
    }

    const winnerData = statusWinner === 'local' ? local : remote;
    const loserData = statusWinner === 'local' ? remote : local;

    // Rule 4: Quantities - take the CONFIRMED quantity (higher commitment)
    const finalQuantity = Math.max(local.total_quantity, remote.total_quantity);

    // Rule 5: Due date - take EARLIER date (stricter commitment)
    const finalDueDate = this.earlier(local.due_date, remote.due_date);

    // Rule 6: Priority changes - take HIGHER priority
    const priorityOrder = { 'low': 1, 'normal': 2, 'high': 3, 'urgent': 4 };
    const finalPriority = priorityOrder[local.priority] >= priorityOrder[remote.priority]
      ? local.priority
      : remote.priority;

    // Rule 7: Shipping info - last-write-wins (physical logistics)
    const shippingWinner = this.getNewerTimestamp(conflict);
    const finalShipping = shippingWinner === 'local'
      ? local.shipping_address
      : remote.shipping_address;

    return {
      strategy: 'merged',
      reason: 'order_merge_rules',
      data: {
        ...winnerData,
        total_quantity: finalQuantity,
        due_date: finalDueDate,
        priority: finalPriority,
        shipping_address: finalShipping,
        updated_at: new Date().toISOString(),
        _merge_note: `Merged: status from ${statusWinner}, quantities/dates/priority merged`
      }
    };
  }
}

// Resolution rules summary for orders:
// ┌─────────────────────────────────────────────────────────────────┐
// │ Scenario                     │ Resolution                      │
// ├──────────────────────────────┼─────────────────────────────────┤
// │ One is terminal state        │ Terminal state wins             │
// │ One is on_hold               │ MANUAL resolution required      │
// │ Different status progression │ Higher progression wins         │
// │ Same status                  │ Last-write-wins                 │
// │ quantity conflict            │ MAX (higher commitment)         │
// │ due_date conflict            │ EARLIER (stricter commitment)   │
// │ priority conflict            │ HIGHER priority wins            │
// │ shipping_address conflict    │ Last-write-wins                 │
// └──────────────────────────────┴─────────────────────────────────┘
```

### 7.4 Employee-Machine Assignments

Assignments represent physical reality and have mutual exclusivity constraints.

```typescript
interface AssignmentConflictResolver {
  entityType: 'employee_assignment' | 'machine_assignment';

  resolve(conflict: SyncConflict): ConflictResolution {
    const local = conflict.localEvent.dataAfter as Assignment;
    const remote = conflict.remoteEvent.dataAfter as Assignment;
    const base = conflict.localEvent.dataBefore as Assignment;

    // Rule 1: Unassignment (null) vs assignment - assignment wins
    // Rationale: Someone actively assigned work should be preserved
    if (!local.machine_id && remote.machine_id) {
      return { strategy: 'remote_wins', reason: 'assignment_over_unassignment', data: remote };
    }
    if (local.machine_id && !remote.machine_id) {
      return { strategy: 'local_wins', reason: 'assignment_over_unassignment', data: local };
    }

    // Rule 2: Both assigned to DIFFERENT machines - MANUAL resolution
    // Cannot auto-resolve: employee can't be in two places
    if (local.machine_id !== remote.machine_id) {
      return {
        strategy: 'manual',
        reason: 'conflicting_physical_assignment',
        data: null,
        requiresManualResolution: true,
        prompt: `Employee ${local.employee_id} has conflicting assignments: Machine ${local.machine_id} vs ${remote.machine_id}`
      };
    }

    // Rule 3: Same machine, different roles - merge if compatible
    if (local.role !== remote.role) {
      const compatibleRoles = this.areRolesCompatible(local.role, remote.role);
      if (compatibleRoles) {
        return {
          strategy: 'merged',
          reason: 'compatible_roles_merged',
          data: {
            ...local,
            role: this.higherRole(local.role, remote.role),
            updated_at: new Date().toISOString()
          }
        };
      }
      // Incompatible roles - manual resolution
      return {
        strategy: 'manual',
        reason: 'incompatible_roles',
        data: null,
        requiresManualResolution: true
      };
    }

    // Rule 4: Shift conflicts - assignments with overlapping shifts need resolution
    if (this.shiftsOverlap(local.shift, remote.shift)) {
      // Take the longer shift (more work planned)
      const localDuration = this.shiftDuration(local.shift);
      const remoteDuration = this.shiftDuration(remote.shift);

      return {
        strategy: localDuration >= remoteDuration ? 'local_wins' : 'remote_wins',
        reason: 'longer_shift_wins',
        data: localDuration >= remoteDuration ? local : remote
      };
    }

    // Rule 5: Non-overlapping shifts - both valid, merge into extended assignment
    return {
      strategy: 'merged',
      reason: 'non_overlapping_shifts_merged',
      data: {
        ...local,
        shift_start: this.earlier(local.shift_start, remote.shift_start),
        shift_end: this.later(local.shift_end, remote.shift_end),
        updated_at: new Date().toISOString()
      }
    };
  }

  // Role hierarchy for conflict resolution
  private roleHierarchy: Record<string, number> = {
    'trainee': 1,
    'operator': 2,
    'senior_operator': 3,
    'supervisor': 4,
    'lead': 5
  };

  private areRolesCompatible(role1: string, role2: string): boolean {
    // Same category roles are compatible (can upgrade)
    const operatorRoles = ['trainee', 'operator', 'senior_operator'];
    const supervisorRoles = ['supervisor', 'lead'];

    return (operatorRoles.includes(role1) && operatorRoles.includes(role2)) ||
           (supervisorRoles.includes(role1) && supervisorRoles.includes(role2));
  }

  private higherRole(role1: string, role2: string): string {
    return this.roleHierarchy[role1] >= this.roleHierarchy[role2] ? role1 : role2;
  }
}

// Resolution rules summary for assignments:
// ┌─────────────────────────────────────────────────────────────────┐
// │ Scenario                        │ Resolution                   │
// ├─────────────────────────────────┼──────────────────────────────┤
// │ Assign vs unassign              │ Assignment wins              │
// │ Different machines              │ MANUAL (physical conflict)   │
// │ Same machine, compatible roles  │ Higher role wins             │
// │ Same machine, incompatible roles│ MANUAL resolution            │
// │ Overlapping shifts              │ Longer shift wins            │
// │ Non-overlapping shifts          │ Merge into extended shift    │
// └─────────────────────────────────┴──────────────────────────────┘
```

### 7.5 Conflict Resolver Registry

```typescript
type EntityConflictResolver =
  | InventoryConflictResolver
  | ProductionConflictResolver
  | OrderConflictResolver
  | AssignmentConflictResolver;

class ConflictResolverRegistry {
  private resolvers: Map<string, EntityConflictResolver> = new Map();

  constructor() {
    // Register domain-specific resolvers
    this.register('inventory', new InventoryConflictResolver());
    this.register('production_log', new ProductionConflictResolver());
    this.register('order', new OrderConflictResolver());
    this.register('employee_assignment', new AssignmentConflictResolver());
    this.register('machine_assignment', new AssignmentConflictResolver());
  }

  register(entityType: string, resolver: EntityConflictResolver): void {
    this.resolvers.set(entityType, resolver);
  }

  resolve(conflict: SyncConflict, defaultStrategy: string): ConflictResolution {
    const resolver = this.resolvers.get(conflict.entityType);

    if (resolver) {
      return resolver.resolve(conflict);
    }

    // Fallback to generic strategy for unregistered entity types
    switch (defaultStrategy) {
      case 'last-write-wins':
        return this.lastWriteWins(conflict);
      case 'first-write-wins':
        return this.firstWriteWins(conflict);
      default:
        return { strategy: 'manual', reason: 'no_resolver', data: null };
    }
  }

  private lastWriteWins(conflict: SyncConflict): ConflictResolution {
    const localTime = new Date(conflict.localEvent.clientTimestamp).getTime();
    const remoteTime = new Date(conflict.remoteEvent.clientTimestamp).getTime();

    return localTime >= remoteTime
      ? { strategy: 'local_wins', reason: 'last_write_wins', data: conflict.localEvent.dataAfter }
      : { strategy: 'remote_wins', reason: 'last_write_wins', data: conflict.remoteEvent.dataAfter };
  }

  private firstWriteWins(conflict: SyncConflict): ConflictResolution {
    const localTime = new Date(conflict.localEvent.clientTimestamp).getTime();
    const remoteTime = new Date(conflict.remoteEvent.clientTimestamp).getTime();

    return localTime <= remoteTime
      ? { strategy: 'local_wins', reason: 'first_write_wins', data: conflict.localEvent.dataAfter }
      : { strategy: 'remote_wins', reason: 'first_write_wins', data: conflict.remoteEvent.dataAfter };
  }
}

// Usage in SyncEngine
class SyncEngine {
  private conflictRegistry = new ConflictResolverRegistry();

  private async resolveConflicts(conflicts: SyncConflict[]): Promise<void> {
    for (const conflict of conflicts) {
      const resolution = this.conflictRegistry.resolve(
        conflict,
        this.config.conflictStrategy
      );

      if (resolution.requiresManualResolution) {
        // Queue for manual resolution
        this.queueForManualResolution(conflict, resolution);
      } else {
        // Apply automatic resolution
        await this.applyResolution(conflict, resolution);
      }
    }
  }
}
```

---

## 8. Summary

| Component | Purpose |
|-----------|---------|
| `_sync_events` | Immutable log of all data changes |
| `_sync_devices` | Registry of all devices in the sync network |
| `_sync_checkpoints` | Track sync progress per device/entity |
| `_sync_conflicts` | Archive of detected and resolved conflicts |
| `SyncEngine` | Orchestrates push/pull/resolve lifecycle |
| `EventCapture` | Hooks into repositories to capture changes |
| `DeviceManager` | Handles device identification and registration |
| `VectorClock` | Provides causality tracking across devices |
