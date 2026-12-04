/**
 * @file IncomeRepository.js
 * @description Data access repository for Income entities executing parameterized SQL queries with atomic transaction rollback.
 * @constitutional-mandates
 *   1. Parameterized Queries: All operations strictly execute parameterized statements (?) to prevent SQL injection.
 *   2. Atomic Transactions: All write operations (create, update, delete) execute inside atomic transactions with rollback handlers.
 *   3. Integer Minor-Unit Math: All amounts are strictly integer minor units (cents / centavos).
 *   4. Immutable Contracts: Returned income entities are frozen domain models.
 */

'use strict';

import * as SqlCipherClient from '../database/SqlCipherClient';
import {
  createIncome,
  validateIncome,
  isValidIsoDate,
} from '../../domain/models/schemas';

/**
 * Normalizes a raw SQLite result row into an immutable Income domain model.
 *
 * @param {Record<string, unknown>|null} row
 * @returns {import('../../domain/models/schemas').Income|null}
 */
export function mapRowToIncome(row) {
  if (!row || typeof row !== 'object') {
    return null;
  }
  return createIncome({
    id: row.id,
    amount_minor: Number(row.amount_minor),
    currency_code: row.currency_code,
    income_date: row.income_date,
    source: typeof row.source === 'string' ? row.source : '',
    created_at: row.created_at,
    updated_at: row.updated_at,
  });
}

const changeListeners = new Set();

/**
 * Registers a listener invoked whenever an income entry is created, updated, or deleted.
 * Returns an unsubscribe cleanup function.
 *
 * @param {(event: { type: 'create'|'update'|'delete', id: string|number }) => void} listener
 * @returns {() => void}
 */
export function subscribe(listener) {
  if (typeof listener !== 'function') {
    throw new Error('Subscription listener must be a function.');
  }
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

/**
 * Notifies all registered listeners of a committed income write.
 *
 * @param {{ type: 'create'|'update'|'delete', id: string|number }} event
 */
function notifyChange(event) {
  for (const listener of changeListeners) {
    try {
      listener(event);
    } catch {
      // Isolate listener errors from repository write path
    }
  }
}

/**
 * Public helper allowing batch operations to notify income subscribers.
 *
 * @param {{ type: 'create'|'update'|'delete', id: string|number }} [event]
 */
export function notifyIncomesChanged(event = { type: 'create', id: 'batch' }) {
  notifyChange(event);
}

/**
 * Resolves the database instance to use (injected or singleton).
 *
 * @param {object} [db]
 * @returns {object}
 */
function resolveDb(db) {
  if (db) {
    return db;
  }
  return SqlCipherClient.getDatabase();
}

/**
 * Executes a callback inside an atomic SQLite transaction with an automatic rollback handler on failure.
 *
 * @template T
 * @param {object} db
 * @param {() => Promise<T>} operation
 * @returns {Promise<T>}
 */
export async function withTransaction(db, operation) {
  await db.execAsync('BEGIN TRANSACTION;');
  try {
    const result = await operation();
    await db.execAsync('COMMIT;');
    return result;
  } catch (error) {
    await db.execAsync('ROLLBACK;').catch(() => {});
    throw error;
  }
}

/**
 * Inserts a new income entity using a parameterized INSERT within an atomic transaction.
 *
 * @param {import('../../domain/models/schemas').IncomeInput} income
 * @param {object} [db]
 * @returns {Promise<import('../../domain/models/schemas').Income>}
 */
export async function create(income, db = null) {
  validateIncome(income);

  const database = resolveDb(db);
  const now = new Date().toISOString();
  const id =
    income.id ||
    (typeof crypto !== 'undefined' && crypto.randomUUID
      ? crypto.randomUUID()
      : String(Date.now()));
  const createdAt = income.created_at || now;
  const updatedAt = income.updated_at || now;
  const source = typeof income.source === 'string' ? income.source.trim() : '';

  await withTransaction(database, async () => {
    await database.runAsync(
      `INSERT INTO incomes (
        id,
        amount_minor,
        currency_code,
        income_date,
        source,
        created_at,
        updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        id,
        income.amount_minor,
        income.currency_code,
        income.income_date,
        source,
        createdAt,
        updatedAt,
      ]
    );
  });

  const created = createIncome({
    id,
    amount_minor: income.amount_minor,
    currency_code: income.currency_code,
    income_date: income.income_date,
    source,
    created_at: createdAt,
    updated_at: updatedAt,
  });

  notifyChange({ type: 'create', id });
  return created;
}

/**
 * Retrieves a single income entry by ID using a parameterized query.
 *
 * @param {string|number} id
 * @param {object} [db]
 * @returns {Promise<import('../../domain/models/schemas').Income|null>}
 */
export async function getById(id, db = null) {
  if (id === null || id === undefined) {
    return null;
  }
  const database = resolveDb(db);
  const row = await database.getFirstAsync(
    `SELECT id, amount_minor, currency_code, income_date, source, created_at, updated_at
     FROM incomes
     WHERE id = ?;`,
    [id]
  );
  return mapRowToIncome(row);
}

/**
 * Retrieves income entries in chronological order (newest first).
 *
 * @param {number} [limit=50]
 * @param {number} [offset=0]
 * @param {object} [db]
 * @returns {Promise<Array<import('../../domain/models/schemas').Income>>}
 */
export async function getAllChronological(limit = 50, offset = 0, db = null) {
  const safeLimit = Number.isInteger(limit) && limit > 0 ? limit : 50;
  const safeOffset = Number.isInteger(offset) && offset >= 0 ? offset : 0;

  const database = resolveDb(db);
  const rows = await database.getAllAsync(
    `SELECT id, amount_minor, currency_code, income_date, source, created_at, updated_at
     FROM incomes
     ORDER BY income_date DESC, created_at DESC
     LIMIT ? OFFSET ?;`,
    [safeLimit, safeOffset]
  );
  return (rows || []).map(mapRowToIncome).filter(Boolean);
}

/**
 * Retrieves income entries falling within an inclusive ISO date range.
 *
 * @param {string} startDate
 * @param {string} endDate
 * @param {object} [db]
 * @returns {Promise<Array<import('../../domain/models/schemas').Income>>}
 */
export async function getByDateRange(startDate, endDate, db = null) {
  if (!isValidIsoDate(startDate)) {
    throw new Error(`startDate must be a valid ISO 8601 date, received: ${startDate}`);
  }
  if (!isValidIsoDate(endDate)) {
    throw new Error(`endDate must be a valid ISO 8601 date, received: ${endDate}`);
  }
  if (startDate > endDate) {
    throw new Error(`startDate (${startDate}) cannot be after endDate (${endDate}).`);
  }

  const database = resolveDb(db);
  const rows = await database.getAllAsync(
    `SELECT id, amount_minor, currency_code, income_date, source, created_at, updated_at
     FROM incomes
     WHERE income_date >= ? AND income_date <= ?
     ORDER BY income_date DESC, created_at DESC;`,
    [startDate, endDate]
  );
  return (rows || []).map(mapRowToIncome).filter(Boolean);
}

/**
 * Updates an existing income entry inside an atomic transaction.
 *
 * @param {import('../../domain/models/schemas').Income} income
 * @param {object} [db]
 * @returns {Promise<import('../../domain/models/schemas').Income>}
 */
export async function update(income, db = null) {
  validateIncome(income);
  if (!income.id) {
    throw new Error('Income ID is required for update.');
  }

  const database = resolveDb(db);
  const updatedAt = income.updated_at || new Date().toISOString();
  const source = typeof income.source === 'string' ? income.source.trim() : '';

  await withTransaction(database, async () => {
    const existing = await database.getFirstAsync(
      'SELECT id, created_at FROM incomes WHERE id = ?;',
      [income.id]
    );
    if (!existing) {
      throw new Error(`Income with ID '${income.id}' not found.`);
    }

    await database.runAsync(
      `UPDATE incomes
       SET amount_minor = ?,
           currency_code = ?,
           income_date = ?,
           source = ?,
           updated_at = ?
       WHERE id = ?;`,
      [
        income.amount_minor,
        income.currency_code,
        income.income_date,
        source,
        updatedAt,
        income.id,
      ]
    );
  });

  const updated = createIncome({
    ...income,
    source,
    updated_at: updatedAt,
  });

  notifyChange({ type: 'update', id: income.id });
  return updated;
}

/**
 * Deletes an income entry by ID inside an atomic transaction.
 *
 * @param {string|number} id
 * @param {object} [db]
 * @returns {Promise<boolean>}
 */
export async function deleteIncome(id, db = null) {
  if (id === null || id === undefined || String(id).trim() === '') {
    throw new Error('A valid income ID is required for deletion.');
  }

  const database = resolveDb(db);

  const deleted = await withTransaction(database, async () => {
    const existing = await database.getFirstAsync(
      'SELECT id FROM incomes WHERE id = ?;',
      [id]
    );
    if (!existing) {
      throw new Error(`Income with ID '${id}' not found.`);
    }

    await database.runAsync('DELETE FROM incomes WHERE id = ?;', [id]);
    return true;
  });

  notifyChange({ type: 'delete', id });
  return deleted;
}

/**
 * IncomeRepository class for dependency injection.
 */
export class IncomeRepository {
  /**
   * @param {object} [db]
   */
  constructor(db = null) {
    this.db = db;
  }

  async create(income) {
    return create(income, this.db);
  }

  async getById(id) {
    return getById(id, this.db);
  }

  async getAllChronological(limit = 50, offset = 0) {
    return getAllChronological(limit, offset, this.db);
  }

  async getByDateRange(startDate, endDate) {
    return getByDateRange(startDate, endDate, this.db);
  }

  async update(income) {
    return update(income, this.db);
  }

  async delete(id) {
    return deleteIncome(id, this.db);
  }

  subscribe(listener) {
    return subscribe(listener);
  }
}

export default {
  create,
  getById,
  getAllChronological,
  getByDateRange,
  update,
  delete: deleteIncome,
  subscribe,
  notifyIncomesChanged,
  withTransaction,
  mapRowToIncome,
  IncomeRepository,
};
