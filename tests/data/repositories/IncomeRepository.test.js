/**
 * @file IncomeRepository.test.js
 * @description Integration tests for IncomeRepository executing real SQLite queries after migrationV2.
 */

import { migrateDatabase } from '../../../src/data/migrations/index';
import { IncomeRepository } from '../../../src/data/repositories/IncomeRepository';
import { createNodeSqliteAdapter } from '../../../scripts/seedBenchmark';
import { CURRENCIES } from '../../../src/domain/models/schemas';

describe('IncomeRepository (SQLite Integration)', () => {
  let db;
  let repo;

  beforeEach(async () => {
    db = createNodeSqliteAdapter(':memory:');
    await migrateDatabase(db);
    repo = new IncomeRepository(db);
  });

  afterEach(async () => {
    await db.closeAsync();
  });

  it('creates, retrieves by ID and date range, updates, and deletes income atomically', async () => {
    const created = await repo.create({
      id: 'inc-repo-1',
      amount_minor: 150000,
      currency_code: CURRENCIES.USD,
      income_date: '2026-12-01',
      source: 'Monthly Salary',
    });

    expect(created.id).toBe('inc-repo-1');
    expect(created.amount_minor).toBe(150000);

    const fetched = await repo.getById('inc-repo-1');
    expect(fetched.source).toBe('Monthly Salary');

    const inRange = await repo.getByDateRange('2026-12-01', '2026-12-31T23:59:59.999Z');
    expect(inRange).toHaveLength(1);

    const updated = await repo.update({
      ...fetched,
      amount_minor: 175000,
      source: 'Updated Salary',
    });
    expect(updated.amount_minor).toBe(175000);
    expect(updated.source).toBe('Updated Salary');

    const deleted = await repo.delete('inc-repo-1');
    expect(deleted).toBe(true);
    expect(await repo.getById('inc-repo-1')).toBeNull();
  });
});
