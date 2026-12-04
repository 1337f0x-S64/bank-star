/**
 * @file DummyDataSeeder.test.js
 * @description Integration and unit tests for DummyDataSeeder verifying integer minor-unit math,
 *              idempotent first-run seeding, manual load, and non-destructive clear.
 */

'use strict';

import {
  DEMO_EXPENSE_ID_PREFIX,
  DEMO_RATE_ID,
  DEMO_SEEDED_SETTING_KEY,
  generateDummyExpenses,
  generateDummyExchangeRate,
  seedDummyData,
  seedDummyDataIfNeeded,
  clearDummyData,
} from '../../../src/data/seed/DummyDataSeeder';
import { migrateDatabase } from '../../../src/data/migrations/index';
import {
  create as createExpenseRecord,
  getAllChronological,
  subscribe,
} from '../../../src/data/repositories/ExpenseRepository';
import { getLatestRate } from '../../../src/data/repositories/ExchangeRateRepository';
import { CURRENCIES } from '../../../src/domain/models/schemas';
import { formatLocalDate } from '../../../src/utils/calendar';
import { createNodeSqliteAdapter } from '../../../scripts/seedBenchmark';

describe('DummyDataSeeder', () => {
  let db;

  beforeEach(async () => {
    db = createNodeSqliteAdapter(':memory:');
    await migrateDatabase(db);
  });

  afterEach(async () => {
    if (db && !db.isClosed()) {
      await db.closeAsync();
    }
  });

  it('generates validated USD and NIO expenses with integer minor units across all 7 categories and today', () => {
    const refDate = new Date(2026, 11, 4, 10, 30, 0);
    const todayStr = formatLocalDate(refDate);
    const records = generateDummyExpenses(refDate);

    expect(records.length).toBe(22);

    const todayRecords = records.filter((r) => r.expense_date === todayStr);
    expect(todayRecords.some((r) => r.currency_code === CURRENCIES.USD)).toBe(true);
    expect(todayRecords.some((r) => r.currency_code === CURRENCIES.NIO)).toBe(true);

    const categories = new Set(records.map((r) => r.category_id));
    expect(categories.size).toBe(7);

    for (const exp of records) {
      expect(String(exp.id).startsWith(DEMO_EXPENSE_ID_PREFIX)).toBe(true);
      expect(Number.isInteger(exp.amount_minor)).toBe(true);
      expect(exp.amount_minor).toBeGreaterThan(0);
      expect([CURRENCIES.USD, CURRENCIES.NIO]).toContain(exp.currency_code);
    }

    const rate = generateDummyExchangeRate(refDate);
    expect(rate.id).toBe(DEMO_RATE_ID);
    expect(rate.from_currency).toBe(CURRENCIES.USD);
    expect(rate.to_currency).toBe(CURRENCIES.NIO);
    expect(rate.rate).toBeGreaterThan(0);
  });

  it('seedDummyDataIfNeeded seeds once on empty DB and does not re-seed on subsequent launches', async () => {
    const first = await seedDummyDataIfNeeded(db);
    expect(first.seeded).toBe(true);
    expect(first.insertedCount).toBe(22);

    const loaded = await getAllChronological(50, 0, db);
    expect(loaded).toHaveLength(22);

    const cachedRate = await getLatestRate(CURRENCIES.USD, CURRENCIES.NIO, db);
    expect(cachedRate).not.toBeNull();
    expect(cachedRate.id).toBe(DEMO_RATE_ID);

    const second = await seedDummyDataIfNeeded(db);
    expect(second.seeded).toBe(false);
    expect(second.insertedCount).toBe(0);
  });

  it('seedDummyDataIfNeeded skips seeding if user expenses already exist', async () => {
    await createExpenseRecord(
      {
        id: 'user-exp-1',
        amount_minor: 1500,
        currency_code: CURRENCIES.USD,
        expense_date: '2026-12-04',
        description: 'Existing user expense',
        category_id: 1,
      },
      db
    );

    const result = await seedDummyDataIfNeeded(db);
    expect(result.seeded).toBe(false);
    expect(result.insertedCount).toBe(0);

    const loaded = await getAllChronological(50, 0, db);
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('user-exp-1');
  });

  it('seedDummyData is idempotent and notifies subscribers', async () => {
    const listener = jest.fn();
    const unsubscribe = subscribe(listener);

    try {
      const first = await seedDummyData(db);
      expect(first.insertedCount).toBe(22);
      expect(listener).toHaveBeenCalledTimes(1);

      const second = await seedDummyData(db);
      expect(second.insertedCount).toBe(0);
      expect(listener).toHaveBeenCalledTimes(2);
    } finally {
      unsubscribe();
    }
  });

  it('clearDummyData deletes only demo records while preserving user-created expenses', async () => {
    await seedDummyData(db);
    await createExpenseRecord(
      {
        id: 'user-exp-keep',
        amount_minor: 999,
        currency_code: CURRENCIES.USD,
        expense_date: '2026-12-04',
        description: 'User personal entry',
        category_id: 2,
      },
      db
    );

    const cleared = await clearDummyData(db);
    expect(cleared.deletedCount).toBe(22);

    const remaining = await getAllChronological(50, 0, db);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].id).toBe('user-exp-keep');

    const rate = await getLatestRate(CURRENCIES.USD, CURRENCIES.NIO, db);
    expect(rate).toBeNull();

    const flagRow = await db.getFirstAsync(
      'SELECT value FROM app_settings WHERE key = ?;',
      [DEMO_SEEDED_SETTING_KEY]
    );
    expect(flagRow.value).toBe('false');

    // Should not auto-reseed after explicit clear
    const relaunch = await seedDummyDataIfNeeded(db);
    expect(relaunch.seeded).toBe(false);
  });
});
