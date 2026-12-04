/**
 * @file useExpensesViewModel.test.js
 * @description Unit tests for useExpensesViewModel verifying list state, pagination, today's totals, and deletion.
 * @standards SRS Alignment: FR-03, FR-05, FR-06, Section 4.1, Section 7.1
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { useExpensesViewModel } from '../../../src/presentation/viewmodels/useExpensesViewModel';
import { VIEW_STATES } from '../../../src/domain/models/schemas';

describe('useExpensesViewModel (FR-03, FR-05, FR-06)', () => {
  let mockExpenseService;
  let mockCategoryRepo;

  const sampleExpenseUsd = {
    id: 'exp-1',
    amount_minor: 2550, // $25.50
    currency_code: 'USD',
    expense_date: '2026-11-29',
    description: 'Groceries',
    category_id: 1,
    created_at: '2026-11-29T10:00:00.000Z',
    updated_at: '2026-11-29T10:00:00.000Z',
  };

  const sampleExpenseNio = {
    id: 'exp-2',
    amount_minor: 50000, // C$500.00
    currency_code: 'NIO',
    expense_date: '2026-11-29',
    description: 'Gasoline',
    category_id: 2,
    created_at: '2026-11-29T11:00:00.000Z',
    updated_at: '2026-11-29T11:00:00.000Z',
  };

  const mockCategories = [
    { id: 1, name: 'Food', is_default: true },
    { id: 2, name: 'Transportation', is_default: true },
    { id: 7, name: 'Other', is_default: true },
  ];

  function TestHookConsumer({ options, hookRef }) {
    const vm = useExpensesViewModel(options);
    hookRef.current = vm;
    return null;
  }

  beforeEach(() => {
    jest.clearAllMocks();

    mockExpenseService = {
      getAllExpenses: jest.fn().mockResolvedValue([sampleExpenseUsd, sampleExpenseNio]),
      getExpensesByDateRange: jest.fn().mockResolvedValue([sampleExpenseUsd, sampleExpenseNio]),
      deleteExpense: jest.fn().mockResolvedValue(true),
    };

    mockCategoryRepo = {
      getAll: jest.fn().mockResolvedValue(mockCategories),
    };
  });

  it('loads expenses and calculates today totals correctly', async () => {
    const hookRef = { current: null };

    act(() => {
      renderer.create(
        <TestHookConsumer
          options={{
            expenseService: mockExpenseService,
            categoryRepository: mockCategoryRepo,
          }}
          hookRef={hookRef}
        />
      );
    });

    await act(async () => {
      await hookRef.current.refresh();
    });

    expect(hookRef.current.expenses).toHaveLength(2);
    expect(hookRef.current.screenState).toBe(VIEW_STATES.SUCCESS);

    // Today's totals in integer minor units (separated + combined overall)
    expect(hookRef.current.todayTotals.usdMinor).toBe(2550);
    expect(hookRef.current.todayTotals.usdFormatted).toBe('$25.50');
    expect(hookRef.current.todayTotals.nioMinor).toBe(50000);
    expect(hookRef.current.todayTotals.nioFormatted).toBe('C$500.00');
    expect(hookRef.current.todayTotals.combinedUsdMinor).toBe(3920);
    expect(hookRef.current.todayTotals.combinedUsdFormatted).toBe('$39.20');
    expect(hookRef.current.todayTotals.overallFormatted).toBe('$39.20');
    expect(hookRef.current.filteredTotals.overallFormatted).toBe('$39.20');
  });

  it('resolves category names accurately using getCategoryName', async () => {
    const hookRef = { current: null };

    act(() => {
      renderer.create(
        <TestHookConsumer
          options={{
            expenseService: mockExpenseService,
            categoryRepository: mockCategoryRepo,
          }}
          hookRef={hookRef}
        />
      );
    });

    await act(async () => {
      await hookRef.current.refresh();
    });

    expect(hookRef.current.getCategoryName(1)).toBe('Food');
    expect(hookRef.current.getCategoryName(2)).toBe('Transportation');
    expect(hookRef.current.getCategoryName(999)).toBe('Other');
    expect(hookRef.current.getCategoryName(null)).toBe('Other');
  });

  it('deletes an expense and removes it from the UI list instantly', async () => {
    const hookRef = { current: null };

    act(() => {
      renderer.create(
        <TestHookConsumer
          options={{
            expenseService: mockExpenseService,
            categoryRepository: mockCategoryRepo,
          }}
          hookRef={hookRef}
        />
      );
    });

    await act(async () => {
      await hookRef.current.refresh();
    });

    expect(hookRef.current.expenses).toHaveLength(2);

    let deleteSuccess;
    await act(async () => {
      deleteSuccess = await hookRef.current.deleteExpense('exp-1');
    });

    expect(deleteSuccess).toBe(true);
    // Verified delete was called with matching confirmationId
    expect(mockExpenseService.deleteExpense).toHaveBeenCalledWith('exp-1', 'exp-1');

    // UI updated instantly
    expect(hookRef.current.expenses).toHaveLength(1);
    expect(hookRef.current.expenses[0].id).toBe('exp-2');
  });

  it('supports pagination via loadMore appending new records', async () => {
    const page2Expense = {
      id: 'exp-3',
      amount_minor: 1200,
      currency_code: 'USD',
      expense_date: '2026-11-28',
      description: 'Coffee',
      category_id: 1,
      created_at: '2026-11-28T09:00:00.000Z',
      updated_at: '2026-11-28T09:00:00.000Z',
    };

    mockExpenseService.getAllExpenses
      .mockResolvedValueOnce([sampleExpenseUsd, sampleExpenseNio])
      .mockResolvedValueOnce([page2Expense]);

    const hookRef = { current: null };

    act(() => {
      renderer.create(
        <TestHookConsumer
          options={{
            expenseService: mockExpenseService,
            categoryRepository: mockCategoryRepo,
            pageSize: 2,
          }}
          hookRef={hookRef}
        />
      );
    });

    await act(async () => {
      await hookRef.current.refresh();
    });

    expect(hookRef.current.expenses).toHaveLength(2);
    expect(hookRef.current.hasMore).toBe(true);

    await act(async () => {
      await hookRef.current.loadMore();
    });

    expect(hookRef.current.expenses).toHaveLength(3);
    expect(hookRef.current.expenses[2].id).toBe('exp-3');
  });
});
