/**
 * @file seedBenchmark.js
 * @description Benchmark seed utility and SQLite performance runner generating 1,000 realistic
 *              USD and NIO expense transactions over a 12-month span.
 * @standards SRS Alignment: NFR-06 (< 2.0s multi-period aggregation), NFR-07, TC-06, TC-10
 * @usage node scripts/seedBenchmark.js
 */

'use strict';

const { DatabaseSync } = require('node:sqlite');
const { performance } = require('node:perf_hooks');

const BENCHMARK_RECORD_COUNT = 1000;
const DASHBOARD_LOAD_THRESHOLD_MS = 500;
const MULTI_PERIOD_SUMMARY_THRESHOLD_MS = 2000;

const DEFAULT_CATEGORIES = Object.freeze([
  { id: 1, name: 'Food', is_default: 1 },
  { id: 2, name: 'Transportation', is_default: 1 },
  { id: 3, name: 'Shopping', is_default: 1 },
  { id: 4, name: 'Bills', is_default: 1 },
  { id: 5, name: 'Health', is_default: 1 },
  { id: 6, name: 'Entertainment', is_default: 1 },
  { id: 7, name: 'Other', is_default: 1 },
]);

const DESCRIPTIONS_BY_CATEGORY = Object.freeze({
  1: ['Grocery market', 'Morning coffee', 'Lunch combo', 'Bakery bread', 'Dinner takeout'],
  2: ['City bus fare', 'Fuel station refill', 'Taxi ride', 'Tire service', 'Toll pass'],
  3: ['Household supplies', 'Clothing store', 'Electronics cable', 'Home goods', 'Bookstore'],
  4: ['Electricity bill', 'Water utility', 'Fiber internet', 'Mobile top-up', 'Rent installment'],
  5: ['Pharmacy prescription', 'Dental checkup', 'Vitamins & care', 'Clinic visit', 'Optometry'],
  6: ['Cinema tickets', 'Streaming subscription', 'Concert pass', 'Weekend bowling', 'Museum entry'],
  7: ['Hardware repair', 'Gift purchase', 'Courier shipping', 'Stationery', 'Misc expense'],
});

/**
 * Deterministic pseudo-random generator (LCG) for reproducible benchmark datasets.
 *
 * @param {number} [initialSeed=20261201]
 * @returns {() => number}
 */
function createDeterministicRng(initialSeed = 20261201) {
  let state = initialSeed >>> 0;
  return () => {
    state = (1664525 * state + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

/**
 * Formats a local Date instance as 'YYYY-MM-DD'.
 *
 * @param {Date} date
 * @returns {string}
 */
function formatLocalDateString(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Wraps Node's built-in DatabaseSync with an async expo-sqlite-compatible interface.
 * Supports execAsync, runAsync, getFirstAsync, getAllAsync, and closeAsync.
 *
 * @param {string} [dbPath=':memory:'] - File path or ':memory:'
 * @returns {object} Async SQLite adapter compatible with repository classes
 */
function createNodeSqliteAdapter(dbPath = ':memory:') {
  const nativeDb = new DatabaseSync(dbPath);
  let closed = false;

  return {
    async execAsync(sql) {
      if (closed) throw new Error('Database is closed.');
      nativeDb.exec(sql);
    },

    async runAsync(sql, params = []) {
      if (closed) throw new Error('Database is closed.');
      const stmt = nativeDb.prepare(sql);
      const result = stmt.run(...params);
      return {
        changes: Number(result.changes || 0),
        lastInsertRowId: Number(result.lastInsertRowid || 0),
      };
    },

    async getFirstAsync(sql, params = []) {
      if (closed) throw new Error('Database is closed.');
      const stmt = nativeDb.prepare(sql);
      const row = stmt.get(...params);
      return row ? { ...row } : null;
    },

    async getAllAsync(sql, params = []) {
      if (closed) throw new Error('Database is closed.');
      const stmt = nativeDb.prepare(sql);
      const rows = stmt.all(...params);
      return rows.map((row) => ({ ...row }));
    },

    async closeAsync() {
      if (!closed) {
        nativeDb.close();
        closed = true;
      }
    },

    isClosed() {
      return closed;
    },
  };
}

/**
 * Applies the exact production V1 schema and seeds the 7 default categories.
 *
 * @param {object} db - Async SQLite adapter
 * @returns {Promise<void>}
 */
async function initializeBenchmarkSchema(db) {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await db.execAsync('PRAGMA journal_mode = WAL;');

  await db.execAsync(`
    CREATE TABLE IF NOT EXISTS categories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE,
      is_default INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS expenses (
      id TEXT PRIMARY KEY NOT NULL,
      amount_minor INTEGER NOT NULL CHECK (amount_minor > 0 AND amount_minor <= 999999999),
      currency_code TEXT NOT NULL CHECK (currency_code IN ('USD', 'NIO')),
      expense_date TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      category_id INTEGER NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (category_id) REFERENCES categories (id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_expenses_date ON expenses (expense_date);
    CREATE INDEX IF NOT EXISTS idx_expenses_category ON expenses (category_id);
    CREATE INDEX IF NOT EXISTS idx_expenses_currency ON expenses (currency_code);

    CREATE TABLE IF NOT EXISTS exchange_rates (
      id TEXT PRIMARY KEY NOT NULL,
      from_currency TEXT NOT NULL CHECK (from_currency IN ('USD', 'NIO')),
      to_currency TEXT NOT NULL CHECK (to_currency IN ('USD', 'NIO')),
      rate REAL NOT NULL CHECK (rate > 0),
      source TEXT NOT NULL DEFAULT 'manual',
      effective_at TEXT NOT NULL,
      saved_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY NOT NULL,
      value TEXT NOT NULL
    );
  `);

  for (const cat of DEFAULT_CATEGORIES) {
    await db.runAsync(
      'INSERT OR IGNORE INTO categories (id, name, is_default) VALUES (?, ?, ?);',
      [cat.id, cat.name, cat.is_default]
    );
  }
  await db.execAsync('PRAGMA user_version = 1;');
}

/**
 * Generates realistic USD and NIO expense records distributed over a 12-month (365-day) span.
 * All monetary amounts are strictly positive integers in minor units (cents / centavos).
 *
 * @param {number} [count=1000] - Number of expense records to generate
 * @param {Date} [referenceDate=new Date()] - Anchor date (end of 12-month window)
 * @returns {Array<object>}
 */
function generateBenchmarkExpenses(count = BENCHMARK_RECORD_COUNT, referenceDate = new Date()) {
  if (!Number.isInteger(count) || count <= 0) {
    throw new Error(`count must be a positive integer, received: ${count}`);
  }

  const rng = createDeterministicRng(20261201);
  const anchor = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
    12,
    0,
    0,
    0
  );

  const records = [];

  for (let i = 0; i < count; i += 1) {
    // Ensure first 10 records land on "today" so Dashboard daily totals are non-trivial,
    // and distribute the rest uniformly across the past 365 days (12-month span).
    const daysAgo = i < 10 ? 0 : Math.floor(rng() * 365);
    const txDate = new Date(anchor.getTime());
    txDate.setDate(txDate.getDate() - daysAgo);

    const isUsd = i % 2 === 0;
    const currencyCode = isUsd ? 'USD' : 'NIO';

    // Integer minor units: USD ($1.50 - $250.00), NIO (C$35.00 - C$8,500.00)
    const amountMinor = isUsd
      ? 150 + Math.floor(rng() * 24850)
      : 3500 + Math.floor(rng() * 846500);

    if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
      throw new Error(`Generated non-integer or non-positive minor unit: ${amountMinor}`);
    }

    const categoryId = (i % DEFAULT_CATEGORIES.length) + 1;
    const pool = DESCRIPTIONS_BY_CATEGORY[categoryId];
    const description = pool[Math.floor(rng() * pool.length)];

    const dateStr = formatLocalDateString(txDate);
    const hour = String(8 + (i % 12)).padStart(2, '0');
    const minute = String((i * 7) % 60).padStart(2, '0');
    const isoTimestamp = `${dateStr}T${hour}:${minute}:00.000Z`;

    records.push({
      id: `bench-exp-${String(i + 1).padStart(4, '0')}`,
      amount_minor: amountMinor,
      currency_code: currencyCode,
      expense_date: dateStr,
      description,
      category_id: categoryId,
      created_at: isoTimestamp,
      updated_at: isoTimestamp,
    });
  }

  return records;
}

/**
 * Inserts generated benchmark expenses atomically inside a single SQLite transaction.
 * Rolls back automatically if any record fails validation or constraints.
 *
 * @param {object} db - Async SQLite adapter
 * @param {number} [count=1000]
 * @param {Date} [referenceDate=new Date()]
 * @returns {Promise<{ insertedCount: number, durationMs: number, records: Array<object> }>}
 */
async function seedBenchmarkDatabase(db, count = BENCHMARK_RECORD_COUNT, referenceDate = new Date()) {
  const records = generateBenchmarkExpenses(count, referenceDate);
  const start = performance.now();

  await db.execAsync('BEGIN TRANSACTION;');
  try {
    for (const rec of records) {
      await db.runAsync(
        `INSERT INTO expenses (
          id, amount_minor, currency_code, expense_date, description, category_id, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          rec.id,
          rec.amount_minor,
          rec.currency_code,
          rec.expense_date,
          rec.description,
          rec.category_id,
          rec.created_at,
          rec.updated_at,
        ]
      );
    }
    await db.execAsync('COMMIT;');
  } catch (error) {
    await db.execAsync('ROLLBACK;').catch(() => {});
    throw error;
  }

  const durationMs = performance.now() - start;
  return {
    insertedCount: records.length,
    durationMs,
    records,
  };
}

/**
 * Aggregates rows strictly in integer minor units separated by USD and NIO.
 *
 * @param {Array<object>} rows
 * @returns {{ totalUSDMinor: number, totalNIOMinor: number, count: number }}
 */
function aggregateIntegerTotals(rows) {
  let totalUSDMinor = 0;
  let totalNIOMinor = 0;

  for (const row of rows) {
    if (!Number.isInteger(row.amount_minor)) {
      throw new Error(`Non-integer amount_minor encountered: ${row.amount_minor}`);
    }
    if (row.currency_code === 'USD') {
      totalUSDMinor += row.amount_minor;
    } else if (row.currency_code === 'NIO') {
      totalNIOMinor += row.amount_minor;
    }
  }

  return { totalUSDMinor, totalNIOMinor, count: rows.length };
}

/**
 * Executes the full 1,000-record performance benchmark (Dashboard + Multi-Period Aggregations).
 *
 * @param {object} [options]
 * @param {string} [options.dbPath=':memory:']
 * @param {number} [options.recordCount=1000]
 * @param {Date} [options.referenceDate=new Date()]
 * @returns {Promise<object>} Benchmark metrics and threshold verification
 */
async function runBenchmark({
  dbPath = ':memory:',
  recordCount = BENCHMARK_RECORD_COUNT,
  referenceDate = new Date(),
} = {}) {
  const db = createNodeSqliteAdapter(dbPath);

  try {
    await initializeBenchmarkSchema(db);
    const seedStats = await seedBenchmarkDatabase(db, recordCount, referenceDate);

    const todayStr = formatLocalDateString(referenceDate);

    // 1. Dashboard Initial Load Query (target < 500ms)
    const dashStart = performance.now();
    const recentPage = await db.getAllAsync(
      `SELECT id, amount_minor, currency_code, expense_date, description, category_id, created_at, updated_at
       FROM expenses
       ORDER BY expense_date DESC, created_at DESC
       LIMIT ? OFFSET ?;`,
      [20, 0]
    );
    const todayRows = await db.getAllAsync(
      `SELECT id, amount_minor, currency_code, expense_date
       FROM expenses
       WHERE expense_date >= ? AND expense_date <= ?;`,
      [todayStr, `${todayStr}T23:59:59.999Z`]
    );
    const dashboardTotals = aggregateIntegerTotals(todayRows);
    const dashboardLoadMs = performance.now() - dashStart;

    // 2. Multi-Period Summary Aggregations (Daily, Weekly, Monthly, Yearly; target < 2,000ms)
    const weekStartDate = new Date(referenceDate.getTime());
    const dayOfWeek = weekStartDate.getDay();
    const diffToMon = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    weekStartDate.setDate(weekStartDate.getDate() + diffToMon);

    const monthStartDate = new Date(referenceDate.getFullYear(), referenceDate.getMonth(), 1);
    const yearStartDate = new Date(referenceDate.getFullYear() - 1, referenceDate.getMonth(), referenceDate.getDate());

    const summaryStart = performance.now();
    const [dailyRows, weeklyRows, monthlyRows, yearlyRows] = await Promise.all([
      db.getAllAsync(
        'SELECT amount_minor, currency_code FROM expenses WHERE expense_date >= ? AND expense_date <= ?;',
        [todayStr, `${todayStr}T23:59:59.999Z`]
      ),
      db.getAllAsync(
        'SELECT amount_minor, currency_code FROM expenses WHERE expense_date >= ? AND expense_date <= ?;',
        [formatLocalDateString(weekStartDate), `${todayStr}T23:59:59.999Z`]
      ),
      db.getAllAsync(
        'SELECT amount_minor, currency_code FROM expenses WHERE expense_date >= ? AND expense_date <= ?;',
        [formatLocalDateString(monthStartDate), `${todayStr}T23:59:59.999Z`]
      ),
      db.getAllAsync(
        'SELECT amount_minor, currency_code FROM expenses WHERE expense_date >= ? AND expense_date <= ?;',
        [formatLocalDateString(yearStartDate), `${todayStr}T23:59:59.999Z`]
      ),
    ]);

    const summaries = {
      daily: aggregateIntegerTotals(dailyRows),
      weekly: aggregateIntegerTotals(weeklyRows),
      monthly: aggregateIntegerTotals(monthlyRows),
      yearly: aggregateIntegerTotals(yearlyRows),
    };
    const summaryAggregationsMs = performance.now() - summaryStart;

    const integrityRow = await db.getFirstAsync('PRAGMA integrity_check;');
    const integrityOk = integrityRow && integrityRow.integrity_check === 'ok';

    const dashboardPassed = dashboardLoadMs < DASHBOARD_LOAD_THRESHOLD_MS;
    const summaryPassed = summaryAggregationsMs < MULTI_PERIOD_SUMMARY_THRESHOLD_MS;

    return {
      seededCount: seedStats.insertedCount,
      seedDurationMs: Number(seedStats.durationMs.toFixed(2)),
      recentPageCount: recentPage.length,
      dashboardTotals,
      dashboardLoadMs: Number(dashboardLoadMs.toFixed(2)),
      summaryAggregationsMs: Number(summaryAggregationsMs.toFixed(2)),
      totalBenchmarkMs: Number((dashboardLoadMs + summaryAggregationsMs).toFixed(2)),
      summaries,
      integrityOk,
      thresholds: {
        dashboardLimitMs: DASHBOARD_LOAD_THRESHOLD_MS,
        summaryLimitMs: MULTI_PERIOD_SUMMARY_THRESHOLD_MS,
      },
      passed: dashboardPassed && summaryPassed && integrityOk,
    };
  } finally {
    await db.closeAsync();
  }
}

if (require.main === module) {
  runBenchmark()
    .then((report) => {
      console.log('=== BankStar PFM 1,000-Record SQLite Benchmark ===');
      console.log(`Seeded records        : ${report.seededCount} (${report.seedDurationMs} ms)`);
      console.log(`Dashboard initial load: ${report.dashboardLoadMs} ms (target < ${report.thresholds.dashboardLimitMs} ms)`);
      console.log(`Multi-period summaries: ${report.summaryAggregationsMs} ms (target < ${report.thresholds.summaryLimitMs} ms)`);
      console.log(`PRAGMA integrity_check: ${report.integrityOk ? 'ok' : 'FAILED'}`);
      console.log(`Overall status        : ${report.passed ? 'PASS' : 'FAIL'}`);
      if (!report.passed) {
        process.exitCode = 1;
      }
    })
    .catch((err) => {
      console.error('Benchmark failed:', err);
      process.exitCode = 1;
    });
}

module.exports = {
  BENCHMARK_RECORD_COUNT,
  DASHBOARD_LOAD_THRESHOLD_MS,
  MULTI_PERIOD_SUMMARY_THRESHOLD_MS,
  DEFAULT_CATEGORIES,
  createNodeSqliteAdapter,
  initializeBenchmarkSchema,
  generateBenchmarkExpenses,
  seedBenchmarkDatabase,
  aggregateIntegerTotals,
  runBenchmark,
};
