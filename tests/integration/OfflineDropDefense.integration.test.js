/**
 * @file OfflineDropDefense.integration.test.js
 * @description Automated TC-07 Airplane Mode / Live Offline Drop Defense E2E integration test suite.
 *              Simulates complete network isolation (fetch, XMLHttpRequest, WebSocket disabled) and
 *              executes the full 6-step user journey across biometric unlock, dual-currency expense CRUD,
 *              multi-period summaries, cached currency conversion, and offline UI badge rendering.
 * @standards SRS Alignment: FR-16, NFR-04, TC-07, Capstone Section 6.0
 */

import React from 'react';
import { Text } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import * as LocalAuthentication from 'expo-local-authentication';
import { authenticateAsync } from '../../src/data/security/BiometricAuth';
import { ExpenseRepository } from '../../src/data/repositories/ExpenseRepository';
import { CategoryRepository } from '../../src/data/repositories/CategoryRepository';
import { ExchangeRateRepository } from '../../src/data/repositories/ExchangeRateRepository';
import { ExpenseService } from '../../src/domain/services/ExpenseService';
import { SummaryService } from '../../src/domain/services/SummaryService';
import { CurrencyService } from '../../src/domain/services/CurrencyService';
import ScreenStateWrapper from '../../src/presentation/components/ScreenStateWrapper';
import { CURRENCIES, VIEW_STATES } from '../../src/domain/models/schemas';

/**
 * Creates a self-contained in-memory SQLite engine supporting categories, expenses,
 * and exchange_rates with parameterized queries and atomic transactions.
 */
function createOfflineDatabase() {
  const categories = [
    { id: 1, name: 'Food', is_default: 1 },
    { id: 2, name: 'Transportation', is_default: 1 },
    { id: 3, name: 'Shopping', is_default: 1 },
    { id: 4, name: 'Bills', is_default: 1 },
    { id: 5, name: 'Health', is_default: 1 },
    { id: 6, name: 'Entertainment', is_default: 1 },
    { id: 7, name: 'Other', is_default: 1 },
  ];
  let expenses = [];
  let exchangeRates = [];
  let txSnapshot = null;

  return {
    async execAsync(sql) {
      const cmd = sql.trim().toUpperCase();
      if (cmd.startsWith('BEGIN TRANSACTION')) {
        txSnapshot = {
          expenses: JSON.parse(JSON.stringify(expenses)),
          exchangeRates: JSON.parse(JSON.stringify(exchangeRates)),
        };
      } else if (cmd.startsWith('COMMIT')) {
        txSnapshot = null;
      } else if (cmd.startsWith('ROLLBACK')) {
        if (txSnapshot) {
          expenses = txSnapshot.expenses;
          exchangeRates = txSnapshot.exchangeRates;
          txSnapshot = null;
        }
      }
    },

    async runAsync(sql, params = []) {
      const clean = sql.replace(/\s+/g, ' ').trim();

      if (clean.startsWith('INSERT INTO expenses')) {
        const [
          id,
          amount_minor,
          currency_code,
          expense_date,
          description,
          category_id,
          created_at,
          updated_at,
        ] = params;
        expenses.push({
          id,
          amount_minor,
          currency_code,
          expense_date,
          description: description || '',
          category_id,
          created_at,
          updated_at,
        });
        return { changes: 1 };
      }

      if (clean.startsWith('UPDATE expenses')) {
        const [amount_minor, currency_code, expense_date, description, category_id, updated_at, id] =
          params;
        const idx = expenses.findIndex((e) => e.id === id);
        if (idx === -1) {
          return { changes: 0 };
        }
        expenses[idx] = {
          ...expenses[idx],
          amount_minor,
          currency_code,
          expense_date,
          description: description || '',
          category_id,
          updated_at,
        };
        return { changes: 1 };
      }

      if (clean.startsWith('DELETE FROM expenses WHERE id = ?')) {
        const [id] = params;
        const before = expenses.length;
        expenses = expenses.filter((e) => e.id !== id);
        return { changes: before - expenses.length };
      }

      if (clean.startsWith('INSERT OR REPLACE INTO exchange_rates')) {
        const [id, from_currency, to_currency, rate, source, effective_at, saved_at] = params;
        exchangeRates = exchangeRates.filter((r) => r.id !== id);
        exchangeRates.push({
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

      throw new Error(`Unsupported SQL in offline mock DB: ${clean}`);
    },

    async getFirstAsync(sql, params = []) {
      const clean = sql.replace(/\s+/g, ' ').trim();

      if (clean.includes('FROM categories WHERE id = ?')) {
        return categories.find((c) => c.id === params[0]) || null;
      }

      if (clean.includes('FROM expenses WHERE id = ?')) {
        return expenses.find((e) => e.id === params[0]) || null;
      }

      if (
        clean.includes('FROM exchange_rates') &&
        clean.includes('WHERE from_currency = ? AND to_currency = ?')
      ) {
        const [fromCurrency, toCurrency] = params;
        return (
          exchangeRates
            .filter((r) => r.from_currency === fromCurrency && r.to_currency === toCurrency)
            .sort((a, b) => b.effective_at.localeCompare(a.effective_at))[0] || null
        );
      }

      return null;
    },

    async getAllAsync(sql, params = []) {
      const clean = sql.replace(/\s+/g, ' ').trim();

      if (clean.includes('FROM categories')) {
        return [...categories];
      }

      if (clean.includes('FROM expenses') && clean.includes('expense_date >= ? AND expense_date <= ?')) {
        const [startDate, endDate] = params;
        return expenses
          .filter((e) => e.expense_date >= startDate && e.expense_date <= endDate)
          .sort((a, b) => b.expense_date.localeCompare(a.expense_date));
      }

      if (clean.includes('FROM expenses')) {
        const [limit = 50, offset = 0] = params;
        return [...expenses]
          .sort((a, b) => b.expense_date.localeCompare(a.expense_date))
          .slice(offset, offset + limit);
      }

      if (clean.includes('FROM exchange_rates')) {
        return [...exchangeRates];
      }

      return [];
    },
  };
}

describe('TC-07: Live Offline Drop Defense & Airplane Mode Full User Journey', () => {
  let originalFetch;
  let originalXHR;
  let originalWebSocket;

  beforeAll(() => {
    originalFetch = global.fetch;
    originalXHR = global.XMLHttpRequest;
    originalWebSocket = global.WebSocket;

    const offlineError = () => {
      throw new Error('NetworkError: Airplane Mode enabled (Wi-Fi and Cellular disabled)');
    };

    global.fetch = jest.fn().mockImplementation(async () => offlineError());
    global.XMLHttpRequest = jest.fn().mockImplementation(offlineError);
    global.WebSocket = jest.fn().mockImplementation(offlineError);
  });

  afterAll(() => {
    global.fetch = originalFetch;
    global.XMLHttpRequest = originalXHR;
    global.WebSocket = originalWebSocket;
  });

  it('executes the complete 6-step Airplane Mode journey with zero crashes and zero network calls', async () => {
    const db = createOfflineDatabase();
    const expenseRepo = new ExpenseRepository(db);
    const categoryRepo = new CategoryRepository(db);
    const rateRepo = new ExchangeRateRepository(db);

    const expenseService = new ExpenseService(expenseRepo, categoryRepo);
    const summaryService = new SummaryService(expenseRepo);
    const currencyService = new CurrencyService(rateRepo);

    // Step 1: Cold boot and unlock via biometric / fallback gate (offline hardware check)
    const authSpy = jest
      .spyOn(LocalAuthentication, 'authenticateAsync')
      .mockResolvedValueOnce({ success: true });
    const authResult = await authenticateAsync();
    expect(authResult.success).toBe(true);
    authSpy.mockRestore();

    // Step 2: Add USD expense ($10.25) and NIO expense (C$100.00) with categories
    const targetDate = '2026-12-02'; // Wednesday in Mon Nov 30 - Sun Dec 6, 2026
    const usdExpense = await expenseService.createExpense({
      amount_minor: 1025,
      currency_code: CURRENCIES.USD,
      expense_date: targetDate,
      description: 'Offline lunch',
      category_id: 1,
    });
    const nioExpense = await expenseService.createExpense({
      amount_minor: 10000,
      currency_code: CURRENCIES.NIO,
      expense_date: targetDate,
      description: 'Bus fare',
      category_id: 2,
    });

    expect(usdExpense.amount_minor).toBe(1025);
    expect(nioExpense.amount_minor).toBe(10000);

    // Step 3: Dashboard updates with strictly separated USD and NIO subtotals
    const dashboardDaily = await summaryService.getDailySummary(new Date(2026, 11, 2, 12, 0, 0));
    expect(dashboardDaily.totalUSDMinor).toBe(1025);
    expect(dashboardDaily.totalUSDMajor).toBe('10.25');
    expect(dashboardDaily.totalNIOMinor).toBe(10000);
    expect(dashboardDaily.totalNIOMajor).toBe('100.00');

    // Step 4: Navigate to Reports; verify Daily, Mon-Sun Weekly, Monthly, and Yearly calculations
    const weekly = await summaryService.getWeeklySummary(new Date(2026, 11, 2, 12, 0, 0));
    expect(weekly.startDate).toBe('2026-11-30');
    expect(weekly.endDate).toBe('2026-12-06');
    expect(weekly.totalUSDMinor).toBe(1025);
    expect(weekly.totalNIOMinor).toBe(10000);

    const monthly = await summaryService.getMonthlySummary(2026, 12);
    expect(monthly.totalUSDMinor).toBe(1025);
    expect(monthly.totalNIOMinor).toBe(10000);

    const yearly = await summaryService.getYearlySummary(2026);
    expect(yearly.totalUSDMinor).toBe(1025);
    expect(yearly.totalNIOMinor).toBe(10000);

    // Step 5: Convert currency using cached SQLCipher rate in Airplane Mode & verify offline badge
    await currencyService.saveRate(36.5, 'USD_TO_NIO', '2026-12-02T09:00:00.000Z');
    const converted = await currencyService.convertWithCachedRate(
      1000,
      CURRENCIES.USD,
      CURRENCIES.NIO,
      { nowMs: Date.parse('2026-12-02T10:00:00.000Z') }
    );
    expect(converted.convertedMinor).toBe(36500);
    expect(converted.convertedMajor).toBe('365.00');
    expect(converted.isStale).toBe(false);

    // Verify ScreenStateWrapper renders Offline Mode banner cleanly
    let wrapperTree;
    await act(async () => {
      wrapperTree = renderer.create(
        <ScreenStateWrapper
          state={VIEW_STATES.OFFLINE}
          offlineMessage="Offline Mode: Using cached exchange rate from local storage."
        >
          <Text>Offline Content</Text>
        </ScreenStateWrapper>
      );
    });
    const bannerTexts = wrapperTree.root
      .findAllByType(Text)
      .map((n) => (Array.isArray(n.props.children) ? n.props.children.join('') : n.props.children));
    expect(bannerTexts.some((t) => String(t).includes('Offline Mode'))).toBe(true);
    await act(async () => {
      wrapperTree.unmount();
    });

    // Step 6: Edit and delete an expense; verify immediate consistency
    const updatedUsd = await expenseService.updateExpense({
      ...usdExpense,
      amount_minor: 1550,
      description: 'Updated offline lunch',
    });
    expect(updatedUsd.amount_minor).toBe(1550);

    const deleted = await expenseService.deleteExpense(nioExpense.id, nioExpense.id);
    expect(deleted).toBe(true);

    const remaining = await expenseRepo.getAllChronological(50, 0);
    expect(remaining).toHaveLength(1);
    expect(remaining[0].amount_minor).toBe(1550);

    const postEditDaily = await summaryService.getDailySummary(new Date(2026, 11, 2, 12, 0, 0));
    expect(postEditDaily.totalUSDMinor).toBe(1550);
    expect(postEditDaily.totalNIOMinor).toBe(0);

    // Confirm zero outbound network attempts occurred during the entire journey
    expect(global.fetch).not.toHaveBeenCalled();
    expect(global.XMLHttpRequest).not.toHaveBeenCalled();
    expect(global.WebSocket).not.toHaveBeenCalled();
  });
});
