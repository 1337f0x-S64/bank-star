/**
 * @file ExchangeRateRepository.js
 * @description Data access repository for ExchangeRate entities executing parameterized SQL queries
 *              with atomic transaction rollback for local SQLCipher rate caching.
 * @standards SRS Alignment: FR-13, FR-14, FR-15, FR-16, FR-30, Section 6.1 (Core Data Entities)
 * @constitutional-mandates
 *   1. Parameterized Queries: All operations strictly execute parameterized statements (?) to prevent SQL injection.
 *   2. Atomic Transactions: All write operations execute inside atomic transactions with rollback handlers.
 *   3. Immutable Contracts: Returned exchange rate entities are frozen domain models.
 */

'use strict';

import * as SqlCipherClient from '../database/SqlCipherClient';
import {
  CURRENCIES,
  createExchangeRate,
  isValidIsoDate,
} from '../../domain/models/schemas';

const SUPPORTED_CURRENCIES = Object.values(CURRENCIES);

/**
 * Generates a unique identifier for an exchange rate record.
 *
 * @returns {string}
 */
function generateRateId() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto && typeof globalThis.crypto.randomUUID === 'function') {
    return globalThis.crypto.randomUUID();
  }
  return `rate_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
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
 * Complies with SRS FR-30 (Safe writes).
 *
 * @template T
 * @param {object} db - SQLite database handle
 * @param {() => Promise<T>} operation - Transactional operation
 * @returns {Promise<T>} Result of the operation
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
 * Parses a direction descriptor into validated { from_currency, to_currency }.
 * Accepts strings like 'USD_TO_NIO', 'USD->NIO', 'NIO_TO_USD' or objects { fromCurrency, toCurrency }.
 *
 * @param {string|{ fromCurrency?: string, toCurrency?: string, from_currency?: string, to_currency?: string }} direction
 * @returns {{ from_currency: string, to_currency: string }}
 */
export function parseDirection(direction) {
  let fromCurrency;
  let toCurrency;

  if (typeof direction === 'string') {
    const normalized = direction.trim().toUpperCase();
    const match = normalized.match(/^([A-Z]{3})(?:_TO_|->|-|\/)([A-Z]{3})$/);
    if (!match) {
      throw new Error(
        `Invalid exchange rate direction '${direction}'. Expected format like 'USD_TO_NIO' or 'NIO_TO_USD'.`
      );
    }
    [, fromCurrency, toCurrency] = match;
  } else if (direction && typeof direction === 'object' && !Array.isArray(direction)) {
    fromCurrency = direction.from_currency || direction.fromCurrency;
    toCurrency = direction.to_currency || direction.toCurrency;
  } else {
    throw new Error('Exchange rate direction must be a direction string or { fromCurrency, toCurrency } object.');
  }

  if (!SUPPORTED_CURRENCIES.includes(fromCurrency)) {
    throw new Error(
      `from_currency must be one of [${SUPPORTED_CURRENCIES.join(', ')}], received: ${fromCurrency}.`
    );
  }
  if (!SUPPORTED_CURRENCIES.includes(toCurrency)) {
    throw new Error(
      `to_currency must be one of [${SUPPORTED_CURRENCIES.join(', ')}], received: ${toCurrency}.`
    );
  }
  if (fromCurrency === toCurrency) {
    throw new Error(`Exchange rate direction must convert between distinct currencies, received: ${fromCurrency} -> ${toCurrency}.`);
  }

  return {
    from_currency: fromCurrency,
    to_currency: toCurrency,
  };
}

/**
 * Normalizes a raw SQLite result row into an immutable ExchangeRate domain model.
 *
 * @param {Record<string, unknown>|null} row
 * @returns {import('../../domain/models/schemas').ExchangeRate|null}
 */
export function mapRowToExchangeRate(row) {
  if (!row || typeof row !== 'object') {
    return null;
  }
  return createExchangeRate({
    id: row.id,
    from_currency: row.from_currency,
    to_currency: row.to_currency,
    rate: Number(row.rate),
    source: typeof row.source === 'string' && row.source.trim() !== '' ? row.source : 'manual',
    effective_at: row.effective_at,
    saved_at: row.saved_at,
  });
}

/**
 * Saves an exchange rate record to SQLCipher using a parameterized INSERT OR REPLACE inside an atomic transaction.
 * Supports both:
 *   - saveRate(rate, direction, timestamp, db)
 *   - saveRate(exchangeRateObject, db)
 *
 * @param {number|object} rateOrInput - Numeric positive rate or ExchangeRate input object
 * @param {string|object|null} [directionOrDb=null] - Direction ('USD_TO_NIO' | 'NIO_TO_USD' | { fromCurrency, toCurrency }) or db handle when first arg is an object
 * @param {string|null} [timestamp=null] - ISO 8601 effective timestamp
 * @param {object|null} [db=null] - Optional SQLite database handle
 * @returns {Promise<import('../../domain/models/schemas').ExchangeRate>} Frozen persisted ExchangeRate model
 */
export async function saveRate(rateOrInput, directionOrDb = null, timestamp = null, db = null) {
  const now = new Date().toISOString();
  let modelInput;
  let database;

  if (rateOrInput && typeof rateOrInput === 'object' && !Array.isArray(rateOrInput)) {
    database = resolveDb(directionOrDb);
    const fromCurrency = rateOrInput.from_currency || rateOrInput.fromCurrency;
    const toCurrency = rateOrInput.to_currency || rateOrInput.toCurrency;
    const { from_currency, to_currency } = parseDirection({ from_currency: fromCurrency, to_currency: toCurrency });
    const effectiveAt = rateOrInput.effective_at || rateOrInput.timestamp || now;
    if (!isValidIsoDate(effectiveAt)) {
      throw new Error(`effective_at must be a valid ISO 8601 date string, received: ${effectiveAt}.`);
    }
    modelInput = {
      id: rateOrInput.id || generateRateId(),
      from_currency,
      to_currency,
      rate: rateOrInput.rate,
      source: rateOrInput.source || 'manual',
      effective_at: effectiveAt,
      saved_at: rateOrInput.saved_at || now,
    };
  } else {
    database = resolveDb(db);
    const { from_currency, to_currency } = parseDirection(directionOrDb);
    const effectiveAt = timestamp || now;
    if (!isValidIsoDate(effectiveAt)) {
      throw new Error(`timestamp must be a valid ISO 8601 date string, received: ${effectiveAt}.`);
    }
    modelInput = {
      id: generateRateId(),
      from_currency,
      to_currency,
      rate: rateOrInput,
      source: 'manual',
      effective_at: effectiveAt,
      saved_at: now,
    };
  }

  const exchangeRate = createExchangeRate(modelInput);

  await withTransaction(database, async () => {
    await database.runAsync(
      `INSERT OR REPLACE INTO exchange_rates (
        id,
        from_currency,
        to_currency,
        rate,
        source,
        effective_at,
        saved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        exchangeRate.id,
        exchangeRate.from_currency,
        exchangeRate.to_currency,
        exchangeRate.rate,
        exchangeRate.source,
        exchangeRate.effective_at,
        exchangeRate.saved_at,
      ]
    );
  });

  return exchangeRate;
}

/**
 * Fetches the most recent cached exchange rate for the given currency pair using a parameterized query.
 *
 * @param {import('../../domain/models/schemas').CurrencyCode} fromCurrency - Source currency ('USD' or 'NIO')
 * @param {import('../../domain/models/schemas').CurrencyCode} toCurrency - Target currency ('USD' or 'NIO')
 * @param {object|null} [db=null] - Optional SQLite database handle
 * @returns {Promise<import('../../domain/models/schemas').ExchangeRate|null>} Most recent rate or null if none cached
 */
export async function getLatestRate(fromCurrency, toCurrency, db = null) {
  if (!SUPPORTED_CURRENCIES.includes(fromCurrency)) {
    throw new Error(
      `fromCurrency must be one of [${SUPPORTED_CURRENCIES.join(', ')}], received: ${fromCurrency}.`
    );
  }
  if (!SUPPORTED_CURRENCIES.includes(toCurrency)) {
    throw new Error(
      `toCurrency must be one of [${SUPPORTED_CURRENCIES.join(', ')}], received: ${toCurrency}.`
    );
  }

  const database = resolveDb(db);
  const row = await database.getFirstAsync(
    `SELECT id, from_currency, to_currency, rate, source, effective_at, saved_at
     FROM exchange_rates
     WHERE from_currency = ? AND to_currency = ?
     ORDER BY effective_at DESC, saved_at DESC
     LIMIT 1;`,
    [fromCurrency, toCurrency]
  );

  return mapRowToExchangeRate(row);
}

/**
 * Retrieves all stored exchange rate records ordered from newest to oldest.
 *
 * @param {object|null} [db=null] - Optional SQLite database handle
 * @returns {Promise<Array<import('../../domain/models/schemas').ExchangeRate>>}
 */
export async function getAll(db = null) {
  const database = resolveDb(db);
  const rows = await database.getAllAsync(
    `SELECT id, from_currency, to_currency, rate, source, effective_at, saved_at
     FROM exchange_rates
     ORDER BY effective_at DESC, saved_at DESC;`,
    []
  );

  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.map(mapRowToExchangeRate).filter(Boolean);
}

/**
 * Repository class wrapper supporting dependency injection for unit and integration testing.
 */
export class ExchangeRateRepository {
  /**
   * @param {object|null} [db=null] - Optional injected SQLite database handle
   */
  constructor(db = null) {
    this.db = db;
  }

  async saveRate(rateOrInput, direction = null, timestamp = null) {
    if (rateOrInput && typeof rateOrInput === 'object' && !Array.isArray(rateOrInput)) {
      return saveRate(rateOrInput, this.db);
    }
    return saveRate(rateOrInput, direction, timestamp, this.db);
  }

  async getLatestRate(fromCurrency, toCurrency) {
    return getLatestRate(fromCurrency, toCurrency, this.db);
  }

  async getAll() {
    return getAll(this.db);
  }
}

export default {
  saveRate,
  getLatestRate,
  getAll,
  mapRowToExchangeRate,
  parseDirection,
  withTransaction,
  ExchangeRateRepository,
};
