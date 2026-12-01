/**
 * @file ExchangeRateRepository.test.js
 * @description Unit and persistence tests for ExchangeRateRepository verifying parameterized SQL queries,
 *              atomic transactions with rollback, and rate persistence across database reopen.
 * @standards SRS Alignment: FR-13, FR-14, FR-15, FR-16, FR-30
 */

import {
  saveRate,
  getLatestRate,
  getAll,
  parseDirection,
  ExchangeRateRepository,
} from '../../../src/data/repositories/ExchangeRateRepository';
import { CURRENCIES } from '../../../src/domain/models/schemas';

/**
 * Simulates a persistent SQLCipher backing store that survives closing and reopening DB handles.
 */
function createPersistentBackingStore() {
  const diskRows = new Map();

  function openHandle() {
    let closed = false;
    let txSnapshot = null;

    const assertOpen = () => {
      if (closed) {
        throw new Error('Database handle is closed.');
      }
    };

    return {
      close() {
        closed = true;
      },
      async execAsync(sql) {
        assertOpen();
        const cmd = sql.trim().toUpperCase();
        if (cmd.startsWith('BEGIN TRANSACTION')) {
          txSnapshot = new Map(JSON.parse(JSON.stringify(Array.from(diskRows.entries()))));
        } else if (cmd.startsWith('COMMIT')) {
          txSnapshot = null;
        } else if (cmd.startsWith('ROLLBACK')) {
          if (txSnapshot) {
            diskRows.clear();
            for (const [k, v] of txSnapshot.entries()) {
              diskRows.set(k, v);
            }
            txSnapshot = null;
          }
        }
      },
      async runAsync(sql, params = []) {
        assertOpen();
        const cleanSql = sql.replace(/\s+/g, ' ').trim();
        if (cleanSql.startsWith('INSERT OR REPLACE INTO exchange_rates')) {
          const [id, from_currency, to_currency, rate, source, effective_at, saved_at] = params;
          diskRows.set(id, {
            id,
            from_currency,
            to_currency,
            rate,
            source,
            effective_at,
            saved_at,
          });
          return { changes: 1 };
        }
        throw new Error(`Unsupported SQL in mock store: ${cleanSql}`);
      },
      async getFirstAsync(sql, params = []) {
        assertOpen();
        const cleanSql = sql.replace(/\s+/g, ' ').trim();
        if (cleanSql.includes('FROM exchange_rates') && cleanSql.includes('WHERE from_currency = ? AND to_currency = ?')) {
          const [fromCurrency, toCurrency] = params;
          const matching = Array.from(diskRows.values())
            .filter((r) => r.from_currency === fromCurrency && r.to_currency === toCurrency)
            .sort((a, b) => {
              const effCmp = b.effective_at.localeCompare(a.effective_at);
              return effCmp !== 0 ? effCmp : b.saved_at.localeCompare(a.saved_at);
            });
          return matching[0] || null;
        }
        return null;
      },
      async getAllAsync(sql) {
        assertOpen();
        const cleanSql = sql.replace(/\s+/g, ' ').trim();
        if (cleanSql.includes('FROM exchange_rates')) {
          return Array.from(diskRows.values()).sort((a, b) =>
            b.effective_at.localeCompare(a.effective_at)
          );
        }
        return [];
      },
    };
  }

  return { openHandle };
}

describe('ExchangeRateRepository', () => {
  describe('parseDirection', () => {
    test('parses direction strings and objects accurately', () => {
      expect(parseDirection('USD_TO_NIO')).toEqual({ from_currency: 'USD', to_currency: 'NIO' });
      expect(parseDirection('nio->usd')).toEqual({ from_currency: 'NIO', to_currency: 'USD' });
      expect(parseDirection({ fromCurrency: 'USD', toCurrency: 'NIO' })).toEqual({
        from_currency: 'USD',
        to_currency: 'NIO',
      });
    });

    test('rejects invalid or identical currency directions', () => {
      expect(() => parseDirection('USD_TO_USD')).toThrow();
      expect(() => parseDirection('EUR_TO_USD')).toThrow();
      expect(() => parseDirection('INVALID')).toThrow();
    });
  });

  describe('Parameterized SQL & Atomic Transactions', () => {
    test('saveRate executes parameterized INSERT OR REPLACE inside BEGIN/COMMIT transaction', async () => {
      const mockDb = {
        execAsync: jest.fn().mockResolvedValue(undefined),
        runAsync: jest.fn().mockResolvedValue({ changes: 1 }),
      };

      const saved = await saveRate(36.5, 'USD_TO_NIO', '2026-12-01T10:00:00.000Z', mockDb);

      expect(Object.isFrozen(saved)).toBe(true);
      expect(saved.from_currency).toBe('USD');
      expect(saved.to_currency).toBe('NIO');
      expect(saved.rate).toBe(36.5);
      expect(saved.effective_at).toBe('2026-12-01T10:00:00.000Z');

      expect(mockDb.execAsync).toHaveBeenNthCalledWith(1, 'BEGIN TRANSACTION;');
      expect(mockDb.execAsync).toHaveBeenNthCalledWith(2, 'COMMIT;');
      expect(mockDb.runAsync).toHaveBeenCalledTimes(1);

      const [sql, params] = mockDb.runAsync.mock.calls[0];
      expect(sql).toContain('INSERT OR REPLACE INTO exchange_rates');
      expect(sql).toContain('VALUES (?, ?, ?, ?, ?, ?, ?)');
      expect(params).toHaveLength(7);
      expect(params[1]).toBe('USD');
      expect(params[2]).toBe('NIO');
      expect(params[3]).toBe(36.5);
    });

    test('saveRate rolls back transaction if runAsync fails', async () => {
      const mockDb = {
        execAsync: jest.fn().mockResolvedValue(undefined),
        runAsync: jest.fn().mockRejectedValue(new Error('SQLITE_CONSTRAINT')),
      };

      await expect(
        saveRate(36.5, 'USD_TO_NIO', '2026-12-01T10:00:00.000Z', mockDb)
      ).rejects.toThrow('SQLITE_CONSTRAINT');

      expect(mockDb.execAsync).toHaveBeenNthCalledWith(1, 'BEGIN TRANSACTION;');
      expect(mockDb.execAsync).toHaveBeenNthCalledWith(2, 'ROLLBACK;');
    });

    test('getLatestRate uses parameterized WHERE clause and returns frozen ExchangeRate', async () => {
      const mockDb = {
        getFirstAsync: jest.fn().mockResolvedValue({
          id: 'rate-1',
          from_currency: 'USD',
          to_currency: 'NIO',
          rate: 36.62,
          source: 'manual',
          effective_at: '2026-12-01T14:00:00.000Z',
          saved_at: '2026-12-01T14:00:05.000Z',
        }),
      };

      const latest = await getLatestRate(CURRENCIES.USD, CURRENCIES.NIO, mockDb);

      expect(mockDb.getFirstAsync).toHaveBeenCalledTimes(1);
      const [sql, params] = mockDb.getFirstAsync.mock.calls[0];
      expect(sql).toContain('WHERE from_currency = ? AND to_currency = ?');
      expect(sql).toContain('ORDER BY effective_at DESC');
      expect(params).toEqual(['USD', 'NIO']);

      expect(latest.rate).toBe(36.62);
      expect(Object.isFrozen(latest)).toBe(true);
    });
  });

  describe('Persistence Across Database Reopen', () => {
    test('rate persistence survives database close and reopen', async () => {
      const store = createPersistentBackingStore();

      // Session 1: open DB, save rates, then close DB
      const dbSession1 = store.openHandle();
      const repoSession1 = new ExchangeRateRepository(dbSession1);

      await repoSession1.saveRate(36.4, 'USD_TO_NIO', '2026-11-30T10:00:00.000Z');
      await repoSession1.saveRate(36.5, 'USD_TO_NIO', '2026-12-01T10:00:00.000Z');
      dbSession1.close();

      // Session 2: reopen a fresh DB handle against the same persistent store
      const dbSession2 = store.openHandle();
      const repoSession2 = new ExchangeRateRepository(dbSession2);

      const latest = await repoSession2.getLatestRate(CURRENCIES.USD, CURRENCIES.NIO);
      expect(latest).not.toBeNull();
      expect(latest.rate).toBe(36.5);
      expect(latest.effective_at).toBe('2026-12-01T10:00:00.000Z');

      const allRates = await getAll(dbSession2);
      expect(allRates).toHaveLength(2);
    });
  });
});
