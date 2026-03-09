/**
 * Machines Repository
 */

import { BaseRepository } from './base';
import type {
  Machine,
  CreateMachineInput,
  UpdateMachineInput,
} from '@shared/types';

export class MachineRepository extends BaseRepository<
  Machine,
  CreateMachineInput,
  UpdateMachineInput
> {
  protected tableName = 'machines';

  protected columns = [
    'id',
    'factory_id',
    'code',
    'name',
    'type',
    'manufacturer',
    'model',
    'serial_number',
    'location',
    'capacity_per_hour',
    'capacity_unit',
    'status',
    'purchase_date',
    'notes',
    'is_deleted',
    'created_at',
    'updated_at',
  ];

  protected get searchColumns(): string[] {
    return ['name', 'code', 'type', 'location'];
  }

  create(input: CreateMachineInput): Machine {
    const id = this.generateId();
    const timestamp = this.now();

    this.db
      .prepare(
        `INSERT INTO machines (
          id, factory_id, code, name, type, manufacturer, model,
          serial_number, location, capacity_per_hour, capacity_unit,
          status, purchase_date, notes, is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.factory_id,
        input.code,
        input.name,
        input.type || null,
        input.manufacturer || null,
        input.model || null,
        input.serial_number || null,
        input.location || null,
        input.capacity_per_hour || null,
        input.capacity_unit || null,
        input.status || 'active',
        input.purchase_date || null,
        input.notes || null,
        0,
        timestamp,
        timestamp
      );

    return this.getById(id)!;
  }

  update(id: string, input: UpdateMachineInput): Machine {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateMachineInput)[] = [
      'code',
      'name',
      'type',
      'manufacturer',
      'model',
      'serial_number',
      'location',
      'capacity_per_hour',
      'capacity_unit',
      'status',
      'purchase_date',
      'notes',
    ];

    for (const field of fields) {
      if (input[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(input[field]);
      }
    }

    if (updates.length === 0) {
      return this.getById(id)!;
    }

    updates.push('updated_at = ?');
    values.push(this.now());
    values.push(id);

    this.db
      .prepare(`UPDATE machines SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.getById(id)!;
  }

  getActive(): Machine[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM machines
         WHERE is_deleted = 0 AND status = 'active'
         ORDER BY code`
      )
      .all() as Machine[];
  }

  getByCode(factoryId: string, code: string): Machine | null {
    const row = this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM machines
         WHERE factory_id = ? AND code = ? AND is_deleted = 0`
      )
      .get(factoryId, code) as Machine | undefined;

    return row || null;
  }
}
