/**
 * @file DummyDataSeeder.js
 * @description Idempotent dummy data seeder providing realistic USD and NIO expenses
 *              and a cached exchange rate for offline demoing and testing.
 * @constitutional-mandates
 *   1. Integer Minor-Unit Math: All monetary amounts are strictly positive integer minor units (cents/centavos).
 *   2. Parameterized Queries: All SQL statements use placeholders (?) inside atomic transactions.
 *   3. Domain Contract Validation: All generated expenses and exchange rates pass schema factory validation.
 */

'use strict';

import * as SqlCipherClient from '../database/SqlCipherClient';
import {
  withTransaction,
  notifyExpensesChanged,
} from '../repositories/ExpenseRepository';
import {
  CURRENCIES,
  createExchangeRate,
  createExpense,
} from '../../domain/models/schemas';
import { addDays, formatLocalDate } from '../../utils/calendar';

export const DEMO_EXPENSE_ID_PREFIX = 'demo-exp-';
export const DEMO_RATE_ID = 'demo-rate-usd-nio';
export const DEMO_SEEDED_SETTING_KEY = 'demo_data_seeded';
export const DEFAULT_DEMO_EXCHANGE_RATE = 36.62;

/**
 * Curated realistic expense templates spanning today, this week, this month, and earlier months
 * across all 7 preset categories in both USD and NIO.
 * Amounts are strictly integer minor units (cents / centavos).
 */
const DUMMY_EXPENSE_TEMPLATES = Object.freeze([
  // Today (daysAgo: 0) - shows immediately in Dashboard & Reports Day tab
  { daysAgo: 0, amount_minor: 475, currency_code: CURRENCIES.USD, category_id: 1, description: 'Morning espresso & croissant', hour: 8, minute: 20 },
  { daysAgo: 0, amount_minor: 24500, currency_code: CURRENCIES.NIO, category_id: 1, description: 'Lunch combo at local cafe', hour: 12, minute: 35 },
  { daysAgo: 0, amount_minor: 1500, currency_code: CURRENCIES.NIO, category_id: 2, description: 'City bus & taxi fare', hour: 9, minute: 10 },
  { daysAgo: 0, amount_minor: 1850, currency_code: CURRENCIES.USD, category_id: 5, description: 'Pharmacy vitamins & care', hour: 15, minute: 45 },

  // Earlier this week (daysAgo: 1..3)
  { daysAgo: 1, amount_minor: 6420, currency_code: CURRENCIES.USD, category_id: 1, description: 'Weekly grocery market run', hour: 17, minute: 15 },
  { daysAgo: 1, amount_minor: 85000, currency_code: CURRENCIES.NIO, category_id: 2, description: 'Fuel station refill', hour: 18, minute: 5 },
  { daysAgo: 2, amount_minor: 3299, currency_code: CURRENCIES.USD, category_id: 3, description: 'USB-C charger & accessories', hour: 14, minute: 30 },
  { daysAgo: 2, amount_minor: 42000, currency_code: CURRENCIES.NIO, category_id: 6, description: 'Cinema tickets & popcorn', hour: 19, minute: 40 },
  { daysAgo: 3, amount_minor: 1250, currency_code: CURRENCIES.USD, category_id: 1, description: 'Bakery bread & pastries', hour: 10, minute: 0 },

  // Earlier this month (daysAgo: 5..20)
  { daysAgo: 5, amount_minor: 145000, currency_code: CURRENCIES.NIO, category_id: 4, description: 'Electricity utility bill', hour: 11, minute: 10 },
  { daysAgo: 6, amount_minor: 4500, currency_code: CURRENCIES.USD, category_id: 4, description: 'Fiber internet monthly plan', hour: 9, minute: 50 },
  { daysAgo: 8, amount_minor: 68000, currency_code: CURRENCIES.NIO, category_id: 3, description: 'Household cleaning supplies', hour: 16, minute: 20 },
  { daysAgo: 10, amount_minor: 5500, currency_code: CURRENCIES.USD, category_id: 5, description: 'Dental hygiene checkup', hour: 11, minute: 30 },
  { daysAgo: 12, amount_minor: 36000, currency_code: CURRENCIES.NIO, category_id: 2, description: 'Airport shuttle ride', hour: 7, minute: 45 },
  { daysAgo: 14, amount_minor: 1599, currency_code: CURRENCIES.USD, category_id: 6, description: 'Streaming & music bundle', hour: 20, minute: 0 },
  { daysAgo: 16, amount_minor: 28000, currency_code: CURRENCIES.NIO, category_id: 7, description: 'Courier package delivery', hour: 13, minute: 25 },
  { daysAgo: 19, amount_minor: 2740, currency_code: CURRENCIES.USD, category_id: 1, description: 'Dinner takeout with friends', hour: 20, minute: 15 },

  // Previous month & earlier this year (daysAgo: 32..95)
  { daysAgo: 32, amount_minor: 12000, currency_code: CURRENCIES.USD, category_id: 4, description: 'Monthly apartment utilities', hour: 10, minute: 0 },
  { daysAgo: 40, amount_minor: 95000, currency_code: CURRENCIES.NIO, category_id: 3, description: 'Running shoes & apparel', hour: 15, minute: 10 },
  { daysAgo: 55, amount_minor: 3900, currency_code: CURRENCIES.USD, category_id: 7, description: 'Birthday gift & wrapping', hour: 12, minute: 0 },
  { daysAgo: 72, amount_minor: 54000, currency_code: CURRENCIES.NIO, category_id: 5, description: 'Optometry exam & drops', hour: 14, minute: 0 },
  { daysAgo: 90, amount_minor: 2250, currency_code: CURRENCIES.USD, category_id: 6, description: 'Weekend concert pass', hour: 19, minute: 30 },
]);

/**
 * Resolves the database instance to use (injected or singleton).
 *
 * @param {object|null} [db]
 * @returns {object}
 */
function resolveDb(db) {
  if (db) {
    return db;
  }
  return SqlCipherClient.getDatabase();
}

/**
 * Generates validated, frozen dummy Expense models anchored to referenceDate.
 *
 * @param {Date} [referenceDate=new Date()]
 * @returns {Array<import('../../domain/models/schemas').Expense>}
 */
export function generateDummyExpenses(referenceDate = new Date()) {
  const anchor = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );

  return DUMMY_EXPENSE_TEMPLATES.map((tpl, index) => {
    const txDate = addDays(anchor, -tpl.daysAgo);
    const dateStr = formatLocalDate(txDate);
    const hh = String(tpl.hour).padStart(2, '0');
    const mm = String(tpl.minute).padStart(2, '0');
    const isoTimestamp = `${dateStr}T${hh}:${mm}:00.000Z`;

    return createExpense({
      id: `${DEMO_EXPENSE_ID_PREFIX}${String(index + 1).padStart(3, '0')}`,
      amount_minor: tpl.amount_minor,
      currency_code: tpl.currency_code,
      expense_date: dateStr,
      description: tpl.description,
      category_id: tpl.category_id,
      created_at: isoTimestamp,
      updated_at: isoTimestamp,
    });
  });
}

/**
 * Generates the default demo USD -> NIO exchange rate record.
 *
 * @param {Date} [referenceDate=new Date()]
 * @returns {import('../../domain/models/schemas').ExchangeRate}
 */
export function generateDummyExchangeRate(referenceDate = new Date()) {
  const isoNow = referenceDate.toISOString();
  return createExchangeRate({
    id: DEMO_RATE_ID,
    from_currency: CURRENCIES.USD,
    to_currency: CURRENCIES.NIO,
    rate: DEFAULT_DEMO_EXCHANGE_RATE,
    source: 'bcn',
    effective_at: isoNow,
    saved_at: isoNow,
  });
}

/**
 * Inserts curated dummy expenses and exchange rate idempotently inside an atomic transaction.
 * Existing user records and already-present demo records are preserved.
 *
 * @param {object|null} [db=null]
 * @param {Date} [referenceDate=new Date()]
 * @returns {Promise<{ insertedCount: number, totalDummyCount: number }>}
 */
export async function seedDummyData(db = null, referenceDate = new Date()) {
  const database = resolveDb(db);
  const expenses = generateDummyExpenses(referenceDate);
  const demoRate = generateDummyExchangeRate(referenceDate);
  let insertedCount = 0;

  await withTransaction(database, async () => {
    for (const expense of expenses) {
      const result = await database.runAsync(
        `INSERT OR IGNORE INTO expenses (
          id,
          amount_minor,
          currency_code,
          expense_date,
          description,
          category_id,
          created_at,
          updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          expense.id,
          expense.amount_minor,
          expense.currency_code,
          expense.expense_date,
          expense.description,
          expense.category_id,
          expense.created_at,
          expense.updated_at,
        ]
      );
      if (result && Number.isInteger(result.changes) && result.changes > 0) {
        insertedCount += result.changes;
      }
    }

    await database.runAsync(
      `INSERT OR IGNORE INTO exchange_rates (
        id,
        from_currency,
        to_currency,
        rate,
        source,
        effective_at,
        saved_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [
        demoRate.id,
        demoRate.from_currency,
        demoRate.to_currency,
        demoRate.rate,
        demoRate.source,
        demoRate.effective_at,
        demoRate.saved_at,
      ]
    );

    await database.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
      [DEMO_SEEDED_SETTING_KEY, 'true']
    );
  });

  notifyExpensesChanged({ type: 'create', id: 'demo-seed' });

  return {
    insertedCount,
    totalDummyCount: expenses.length,
  };
}

/**
 * Seeds dummy data automatically on first launch only when the expenses table is empty
 * and demo seeding has not previously run or been explicitly cleared.
 *
 * @param {object|null} [db=null]
 * @param {Date} [referenceDate=new Date()]
 * @returns {Promise<{ seeded: boolean, insertedCount: number }>}
 */
export async function seedDummyDataIfNeeded(db = null, referenceDate = new Date()) {
  const database = resolveDb(db);

  const flagRow = await database.getFirstAsync(
    'SELECT value FROM app_settings WHERE key = ?;',
    [DEMO_SEEDED_SETTING_KEY]
  );
  if (flagRow && flagRow.value !== undefined && flagRow.value !== null) {
    return { seeded: false, insertedCount: 0 };
  }

  const countRow = await database.getFirstAsync(
    'SELECT COUNT(*) AS count FROM expenses;'
  );
  const existingCount = countRow && countRow.count !== undefined ? Number(countRow.count) : 0;
  if (existingCount > 0) {
    await withTransaction(database, async () => {
      await database.runAsync(
        'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
        [DEMO_SEEDED_SETTING_KEY, 'true']
      );
    });
    return { seeded: false, insertedCount: 0 };
  }

  const { insertedCount } = await seedDummyData(database, referenceDate);
  return { seeded: true, insertedCount };
}

/**
 * Removes only the seeded dummy records (preserving any user-created expenses or rates)
 * and marks demo_data_seeded = 'false' so it will not auto-reseed on next launch.
 *
 * @param {object|null} [db=null]
 * @returns {Promise<{ deletedCount: number }>}
 */
export async function clearDummyData(db = null) {
  const database = resolveDb(db);
  let deletedCount = 0;

  await withTransaction(database, async () => {
    const expResult = await database.runAsync(
      'DELETE FROM expenses WHERE id LIKE ?;',
      [`${DEMO_EXPENSE_ID_PREFIX}%`]
    );
    if (expResult && Number.isInteger(expResult.changes)) {
      deletedCount = expResult.changes;
    }

    await database.runAsync(
      'DELETE FROM exchange_rates WHERE id = ?;',
      [DEMO_RATE_ID]
    );

    await database.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
      [DEMO_SEEDED_SETTING_KEY, 'false']
    );
  });

  notifyExpensesChanged({ type: 'delete', id: 'demo-clear' });

  return { deletedCount };
}

export default {
  DEMO_EXPENSE_ID_PREFIX,
  DEMO_RATE_ID,
  DEMO_SEEDED_SETTING_KEY,
  DEFAULT_DEMO_EXCHANGE_RATE,
  generateDummyExpenses,
  generateDummyExchangeRate,
  seedDummyData,
  seedDummyDataIfNeeded,
  clearDummyData,
};
