/**
 * Employees Repository
 */

import { BaseRepository } from './base';
import type {
  Employee,
  CreateEmployeeInput,
  UpdateEmployeeInput,
} from '@shared/types';

export class EmployeeRepository extends BaseRepository<
  Employee,
  CreateEmployeeInput,
  UpdateEmployeeInput
> {
  protected tableName = 'employees';

  protected columns = [
    'id',
    'factory_id',
    'employee_code',
    'name',
    'phone',
    'role',
    'department',
    'join_date',
    'hourly_rate',
    'status',
    'can_login',
    'notes',
    'is_deleted',
    'created_at',
    'updated_at',
  ];

  protected get searchColumns(): string[] {
    return ['name', 'employee_code', 'phone'];
  }

  create(input: CreateEmployeeInput): Employee {
    const id = this.generateId();
    const timestamp = this.now();

    this.db
      .prepare(
        `INSERT INTO employees (
          id, factory_id, employee_code, name, phone, role, department,
          join_date, hourly_rate, status, can_login, notes,
          is_deleted, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        id,
        input.factory_id,
        input.employee_code,
        input.name,
        input.phone || null,
        input.role || 'operator',
        input.department || null,
        input.join_date || null,
        input.hourly_rate || null,
        input.status || 'active',
        input.can_login ? 1 : 0,
        input.notes || null,
        0,
        timestamp,
        timestamp
      );

    return this.getById(id)!;
  }

  update(id: string, input: UpdateEmployeeInput): Employee {
    const updates: string[] = [];
    const values: unknown[] = [];

    const fields: (keyof UpdateEmployeeInput)[] = [
      'employee_code',
      'name',
      'phone',
      'role',
      'department',
      'join_date',
      'hourly_rate',
      'status',
      'notes',
    ];

    for (const field of fields) {
      if (input[field] !== undefined) {
        updates.push(`${field} = ?`);
        values.push(input[field]);
      }
    }

    if (input.can_login !== undefined) {
      updates.push('can_login = ?');
      values.push(input.can_login ? 1 : 0);
    }

    if (updates.length === 0) {
      return this.getById(id)!;
    }

    updates.push('updated_at = ?');
    values.push(this.now());
    values.push(id);

    this.db
      .prepare(`UPDATE employees SET ${updates.join(', ')} WHERE id = ?`)
      .run(...values);

    return this.getById(id)!;
  }

  getActive(): Employee[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM employees
         WHERE is_deleted = 0 AND status = 'active'
         ORDER BY name`
      )
      .all() as Employee[];
  }

  getByRole(role: string): Employee[] {
    return this.db
      .prepare(
        `SELECT ${this.columnList}
         FROM employees
         WHERE is_deleted = 0 AND status = 'active' AND role = ?
         ORDER BY name`
      )
      .all(role) as Employee[];
  }
}
