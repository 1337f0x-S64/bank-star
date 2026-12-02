/**
 * @file PerformanceBenchmark.integration.test.js
 * @description Integration benchmark and SQLite stress test for Issue #17:
 *              1,000-record realistic dataset, <500ms dashboard load, <2,000ms multi-period summaries,
 *              TC-06 process-kill persistence recovery, and interrupted transaction rollback safety.
 * @standards SRS Alignment: NFR-06, NFR-07, TC-06, TC-10
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { performance } from 'node:perf_hooks';

import { migrateDatabase } from '../../src/data/migrations/index';
import {
  ExpenseRepository,
  withTransaction,
} from '../../src/data/repositories/ExpenseRepository';
import { CategoryRepository } from '../../src/data/repositories/CategoryRepository';
import { ExpenseService } from '../../src/domain/services/ExpenseService';
import { SummaryService } from '../../src/domain/services/SummaryService';
import {
  BENCHMARK_RECORD_COUNT,
  DASHBOARD_LOAD_THRESHOLD_MS,
  MULTI_PERIOD_SUMMARY_THRESHOLD_MS,
  createNodeSqliteAdapter,
  generateBenchmarkExpenses,
  seedBenchmarkDatabase,
  runBenchmark,
} from '../../scripts/seedBenchmark';

describe('Issue #17: 1,000-Record Performance Benchmark & SQLite Stress Test (NFR-06, NFR-07, TC-06)', () => {
  let tempDir;

  beforeEach(() => {
    tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bankstar-bench-'));
  });

  afterEach(() => {
    if (tempDir && fs.existsSync(tempDir)) {
      fs.rmSync(tempDir, { recursive: true, force: true });
    }
  });

  it('generates 1,000 realistic USD and NIO transactions spanning 12 months with strict integer minor units', () => {
    const referenceDate = new Date(2026, 11, 1, 12, 0, 0);
    const records = generateBenchmarkExpenses(BENCHMARK_RECORD_COUNT, referenceDate);

    expect(records).toHaveLength(1000);

    const usdCount = records.filter((r) => r.currency_code === 'USD').length;
    const nioCount = records.filter((r) => r.currency_code === 'NIO').length;
    expect(usdCount).toBe(500);
    expect(nioCount).toBe(500);

    const uniqueCategories = new Set(records.map((r) => r.category_id));
    expect(uniqueCategories.size).toBe(7);

    const dates = records.map((r) => r.expense_date).sort();
    const minDate = new Date(`${dates[0]}T00:00:00Z`);
    const maxDate = new Date(`${dates[dates.length - 1]}T00:00:00Z`);
    const spanDays = (maxDate.getTime() - minDate.getTime()) / (1000 * 60 * 60 * 24);
    expect(spanDays).toBeGreaterThanOrEqual(350);

    for (const rec of records) {
      expect(Number.isInteger(rec.amount_minor)).toBe(true);
      expect(rec.amount_minor).toBeGreaterThan(0);
      expect(rec.amount_minor).toBeLessThanOrEqual(999999999);
    }
  });

  it('runs scripts/seedBenchmark.js runBenchmark() under NFR-06 thresholds', async () => {
    const dbPath = path.join(tempDir, 'cli-benchmark.sqlite');
    const report = await runBenchmark({
      dbPath,
      recordCount: 1000,
      referenceDate: new Date(2026, 11, 1, 12, 0, 0),
    });

    expect(report.seededCount).toBe(1000);
    expect(report.recentPageCount).toBe(20);
    expect(report.dashboardLoadMs).toBeLessThan(DASHBOARD_LOAD_THRESHOLD_MS);
    expect(report.summaryAggregationsMs).toBeLessThan(MULTI_PERIOD_SUMMARY_THRESHOLD_MS);
    expect(report.integrityOk).toBe(true);
    expect(report.passed).toBe(true);
  });

  it('benchmarks ExpenseService & SummaryService over 1,000 SQLite records under 500ms / 2,000ms targets', async () => {
    const dbPath = path.join(tempDir, 'domain-benchmark.sqlite');
    const db = createNodeSqliteAdapter(dbPath);
    const referenceDate = new Date(2026, 11, 1, 12, 0, 0);

    try {
      await db.execAsync('PRAGMA journal_mode = WAL;');
      const migrationResult = await migrateDatabase(db);
      expect(migrationResult.finalVersion).toBe(1);

      await seedBenchmarkDatabase(db, 1000, referenceDate);

      const expenseRepo = new ExpenseRepository(db);
      const categoryRepo = new CategoryRepository(db);
      const expenseService = new ExpenseService(expenseRepo, categoryRepo);
      const summaryService = new SummaryService(expenseRepo);

      // 1. Dashboard Initial Load (< 500ms)
      const dashStart = performance.now();
      const [recentExpenses, dailySummary] = await Promise.all([
        expenseService.getAllExpenses(20, 0),
        summaryService.getDailySummary(referenceDate),
      ]);
      const dashboardElapsedMs = performance.now() - dashStart;

      expect(recentExpenses).toHaveLength(20);
      expect(dailySummary.count).toBeGreaterThanOrEqual(10);
      expect(Number.isInteger(dailySummary.totalUSDMinor)).toBe(true);
      expect(Number.isInteger(dailySummary.totalNIOMinor)).toBe(true);
      expect(dashboardElapsedMs).toBeLessThan(DASHBOARD_LOAD_THRESHOLD_MS);

      // 2. Multi-Period Summary Aggregations (< 2,000ms)
      const summaryStart = performance.now();
      const [daily, weekly, monthly, yearly] = await Promise.all([
        summaryService.getDailySummary(referenceDate),
        summaryService.getWeeklySummary(referenceDate),
        summaryService.getMonthlySummary(2026, 12),
        summaryService.getYearlySummary(2026),
      ]);
      const summaryElapsedMs = performance.now() - summaryStart;

      expect(summaryElapsedMs).toBeLessThan(MULTI_PERIOD_SUMMARY_THRESHOLD_MS);
      expect(daily.count).toBeGreaterThanOrEqual(10);
      expect(weekly.count).toBeGreaterThanOrEqual(daily.count);
      expect(monthly.count).toBeGreaterThanOrEqual(daily.count);
      expect(yearly.count).toBeGreaterThan(0);
      expect(yearly.totalUSDMinor).toBeGreaterThan(0);
      expect(yearly.totalNIOMinor).toBeGreaterThan(0);
    } finally {
      await db.closeAsync();
    }
  });

  it('TC-06: persists committed expense & 1,000-record summaries across forced OS process termination and reopen', async () => {
    const dbPath = path.join(tempDir, 'tc06-process-kill.sqlite');
    const seedScriptPath = require.resolve('../../scripts/seedBenchmark.js');

    // Step 1: Child process seeds 1,000 records, commits a new expense, then immediately exits abruptly
    const childCode = `
      const { createNodeSqliteAdapter, initializeBenchmarkSchema, seedBenchmarkDatabase } = require(${JSON.stringify(seedScriptPath)});
      (async () => {
        const db = createNodeSqliteAdapter(${JSON.stringify(dbPath)});
        await initializeBenchmarkSchema(db);
        const refDate = new Date(2026, 11, 1, 12, 0, 0);
        await seedBenchmarkDatabase(db, 1000, refDate);
        await db.execAsync('BEGIN TRANSACTION;');
        await db.runAsync(
          'INSERT INTO expenses (id, amount_minor, currency_code, expense_date, description, category_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
          ['tc06-committed-exp', 4321, 'USD', '2026-12-01', 'TC-06 Crash Recovery Test', 1, '2026-12-01T15:00:00.000Z', '2026-12-01T15:00:00.000Z']
        );
        await db.execAsync('COMMIT;');
        // Simulate abrupt OS process kill without calling db.closeAsync()
        process.kill(process.pid, 'SIGKILL');
      })();
    `;

    let processKilled = false;
    try {
      execFileSync(process.execPath, ['-e', childCode], { stdio: 'pipe' });
    } catch (err) {
      processKilled = Boolean(err);
    }
    expect(processKilled).toBe(true);

    // Step 2: Reopen database in parent process and verify zero data loss and intact integrity
    const reopenedDb = createNodeSqliteAdapter(dbPath);
    try {
      const integrity = await reopenedDb.getFirstAsync('PRAGMA integrity_check;');
      expect(integrity.integrity_check).toBe('ok');

      const countRow = await reopenedDb.getFirstAsync('SELECT COUNT(*) AS cnt FROM expenses;');
      expect(countRow.cnt).toBe(1001);

      const expenseRepo = new ExpenseRepository(reopenedDb);
      const summaryService = new SummaryService(expenseRepo);

      const recovered = await expenseRepo.getById('tc06-committed-exp');
      expect(recovered).not.toBeNull();
      expect(recovered.amount_minor).toBe(4321);
      expect(recovered.currency_code).toBe('USD');
      expect(recovered.description).toBe('TC-06 Crash Recovery Test');

      const daily = await summaryService.getDailySummary(new Date(2026, 11, 1, 12, 0, 0));
      expect(daily.count).toBeGreaterThanOrEqual(11);
      expect(Number.isInteger(daily.totalUSDMinor)).toBe(true);
    } finally {
      await reopenedDb.closeAsync();
    }
  });

  it('rolls back simulated interrupted transaction without corrupting SQLite database', async () => {
    const dbPath = path.join(tempDir, 'interrupted-tx.sqlite');
    const db = createNodeSqliteAdapter(dbPath);

    try {
      await migrateDatabase(db);
      const expenseRepo = new ExpenseRepository(db);
      const categoryRepo = new CategoryRepository(db);
      const expenseService = new ExpenseService(expenseRepo, categoryRepo);

      const safeBaseline = await expenseService.createExpense({
        amount_minor: 2500,
        currency_code: 'USD',
        expense_date: '2026-12-01',
        description: 'Baseline Safe Record',
        category_id: 1,
      });

      // Attempt multi-write transaction that gets interrupted mid-flight
      await expect(
        withTransaction(db, async () => {
          await db.runAsync(
            'INSERT INTO expenses (id, amount_minor, currency_code, expense_date, description, category_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
            ['partial-tx-1', 9900, 'NIO', '2026-12-01', 'Partial Step 1', 2, '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z']
          );
          // Second step triggers constraint failure / simulated mid-transaction crash
          await db.runAsync(
            'INSERT INTO expenses (id, amount_minor, currency_code, expense_date, description, category_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
            ['partial-tx-2', -500, 'NIO', '2026-12-01', 'Invalid Negative', 2, '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z']
          );
        })
      ).rejects.toThrow();

      // Verify neither partial write persisted and database passes integrity check
      const partialRow = await expenseRepo.getById('partial-tx-1');
      expect(partialRow).toBeNull();

      const allExpenses = await expenseService.getAllExpenses();
      expect(allExpenses).toHaveLength(1);
      expect(allExpenses[0].id).toBe(safeBaseline.id);

      const integrity = await db.getFirstAsync('PRAGMA integrity_check;');
      expect(integrity.integrity_check).toBe('ok');
    } finally {
      await db.closeAsync();
    }
  });

  it('discards uncommitted in-flight writes if process terminates abruptly mid-transaction', async () => {
    const dbPath = path.join(tempDir, 'uncommitted-kill.sqlite');
    const seedScriptPath = require.resolve('../../scripts/seedBenchmark.js');

    // Initialize baseline DB with 1 committed record
    const initDb = createNodeSqliteAdapter(dbPath);
    await migrateDatabase(initDb);
    await initDb.runAsync(
      'INSERT INTO expenses (id, amount_minor, currency_code, expense_date, description, category_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
      ['committed-base', 1000, 'USD', '2026-12-01', 'Committed', 1, '2026-12-01T09:00:00.000Z', '2026-12-01T09:00:00.000Z']
    );
    await initDb.closeAsync();

    // Child opens transaction, inserts row WITHOUT committing, then gets SIGKILLed
    const crashCode = `
      const { createNodeSqliteAdapter } = require(${JSON.stringify(seedScriptPath)});
      (async () => {
        const db = createNodeSqliteAdapter(${JSON.stringify(dbPath)});
        await db.execAsync('BEGIN TRANSACTION;');
        await db.runAsync(
          'INSERT INTO expenses (id, amount_minor, currency_code, expense_date, description, category_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?);',
          ['uncommitted-orphan', 7777, 'USD', '2026-12-01', 'Uncommitted Orphan', 1, '2026-12-01T10:00:00.000Z', '2026-12-01T10:00:00.000Z']
        );
        process.kill(process.pid, 'SIGKILL');
      })();
    `;

    try {
      execFileSync(process.execPath, ['-e', crashCode], { stdio: 'pipe' });
    } catch {
      // Expected SIGKILL exit
    }

    const reopenedDb = createNodeSqliteAdapter(dbPath);
    try {
      const integrity = await reopenedDb.getFirstAsync('PRAGMA integrity_check;');
      expect(integrity.integrity_check).toBe('ok');

      const orphan = await reopenedDb.getFirstAsync(
        'SELECT id FROM expenses WHERE id = ?;',
        ['uncommitted-orphan']
      );
      expect(orphan).toBeNull();

      const countRow = await reopenedDb.getFirstAsync('SELECT COUNT(*) AS cnt FROM expenses;');
      expect(countRow.cnt).toBe(1);
    } finally {
      await reopenedDb.closeAsync();
    }
  });
});
