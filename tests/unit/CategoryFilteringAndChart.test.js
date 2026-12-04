/**
 * @file CategoryFilteringAndChart.test.js
 * @description Tests for Issue #21 (Stretch): SummaryService category aggregations,
 *              ExpenseHistoryScreen category filter chips, and ReportsScreen separated USD/NIO bar chart.
 * @standards SRS Alignment: FR-06, FR-20, FR-21, FR-22, Section 9.2
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import {
  SummaryService,
  aggregateByCategory,
} from '../../src/domain/services/SummaryService';
import { useExpensesViewModel } from '../../src/presentation/viewmodels/useExpensesViewModel';
import { useSummaryViewModel } from '../../src/presentation/viewmodels/useSummaryViewModel';
import ReportsScreen from '../../src/presentation/screens/ReportsScreen';
import { CURRENCIES, PERIOD_TYPES, VIEW_STATES } from '../../src/domain/models/schemas';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  const ReactModule = require('react');
  return {
    ...actualNav,
    useFocusEffect: (effect) => {
      ReactModule.useEffect(effect, [effect]);
    },
  };
});

function ExpensesHarness({ options, onRender }) {
  const vm = useExpensesViewModel(options);
  onRender(vm);
  return null;
}

function SummaryHarness({ options, onRender }) {
  const vm = useSummaryViewModel(options);
  onRender(vm);
  return null;
}

describe('Issue #21: Preset Category Filtering & Bar Chart', () => {
  describe('SummaryService Category Aggregations', () => {
    test('aggregateByCategory strictly separates USD and NIO per category in integer minor units', () => {
      const expenses = [
        { id: '1', amount_minor: 1025, currency_code: CURRENCIES.USD, category_id: 1, expense_date: '2026-12-02' },
        { id: '2', amount_minor: 475, currency_code: CURRENCIES.USD, category_id: 1, expense_date: '2026-12-02' },
        { id: '3', amount_minor: 10000, currency_code: CURRENCIES.NIO, category_id: 1, expense_date: '2026-12-02' },
        { id: '4', amount_minor: 5000, currency_code: CURRENCIES.NIO, category_id: 2, expense_date: '2026-12-02' },
      ];

      const breakdown = aggregateByCategory(expenses);
      expect(breakdown).toHaveLength(2);

      const food = breakdown.find((b) => b.categoryId === 1);
      expect(food.categoryName).toBe('Food');
      expect(food.totalUSDMinor).toBe(1500);
      expect(food.totalUSDMajor).toBe('15.00');
      expect(food.totalNIOMinor).toBe(10000);
      expect(food.totalNIOMajor).toBe('100.00');
      expect(food.count).toBe(3);

      const transport = breakdown.find((b) => b.categoryId === 2);
      expect(transport.categoryName).toBe('Transportation');
      expect(transport.totalUSDMinor).toBe(0);
      expect(transport.totalNIOMinor).toBe(5000);
      expect(transport.totalNIOMajor).toBe('50.00');
    });

    test('SummaryService.getCategorySummary returns categoryBreakdown matching overall totals', async () => {
      const mockRepo = {
        getByDateRange: jest.fn().mockResolvedValue([
          { id: '1', amount_minor: 1000, currency_code: CURRENCIES.USD, category_id: 1, expense_date: '2026-12-02' },
          { id: '2', amount_minor: 36500, currency_code: CURRENCIES.NIO, category_id: 3, expense_date: '2026-12-02' },
        ]),
      };

      const service = new SummaryService(mockRepo);
      const summary = await service.getCategorySummary('2026-12-01', '2026-12-02');

      expect(summary.totalUSDMinor).toBe(1000);
      expect(summary.totalNIOMinor).toBe(36500);
      expect(summary.categoryBreakdown).toHaveLength(2);
    });
  });

  describe('useExpensesViewModel Category Filtering', () => {
    test('filters expenses reactively by selectedCategoryId and resets with null', async () => {
      const mockExpenseService = {
        getAllExpenses: jest.fn().mockResolvedValue([
          { id: 'e1', amount_minor: 500, currency_code: 'USD', category_id: 1, expense_date: '2026-12-02' },
          { id: 'e2', amount_minor: 800, currency_code: 'USD', category_id: 2, expense_date: '2026-12-02' },
          { id: 'e3', amount_minor: 2000, currency_code: 'NIO', category_id: 1, expense_date: '2026-12-02' },
        ]),
        getExpensesByDateRange: jest.fn().mockResolvedValue([]),
      };
      const mockCategoryRepo = {
        getAll: jest.fn().mockResolvedValue([
          { id: 1, name: 'Food', is_default: true },
          { id: 2, name: 'Transportation', is_default: true },
        ]),
      };

      let latestVm;
      let tree;
      await act(async () => {
        tree = renderer.create(
          <ExpensesHarness
            options={{ expenseService: mockExpenseService, categoryRepository: mockCategoryRepo }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      await act(async () => {
        await latestVm.refresh();
      });

      expect(latestVm.filteredExpenses).toHaveLength(3);

      await act(async () => {
        latestVm.setSelectedCategoryId(1);
      });
      expect(latestVm.selectedCategoryId).toBe(1);
      expect(latestVm.filteredExpenses.map((e) => e.id)).toEqual(['e1', 'e3']);

      await act(async () => {
        latestVm.setSelectedCategoryId(null);
      });
      expect(latestVm.filteredExpenses).toHaveLength(3);

      await act(async () => {
        tree.unmount();
      });
    });
  });

  describe('ReportsScreen & useSummaryViewModel Separated USD/NIO Bar Chart', () => {
    test('derives separate usdBars and nioBars from SummaryService categoryBreakdown', async () => {
      const mockSummaryService = {
        getDailySummary: jest.fn().mockResolvedValue({
          period: PERIOD_TYPES.DAILY,
          startDate: '2026-12-02',
          endDate: '2026-12-02',
          totalUSDMinor: 1500,
          totalNIOMinor: 15000,
          totalUSDMajor: '15.00',
          totalNIOMajor: '150.00',
          usdCount: 2,
          nioCount: 2,
          count: 4,
          categoryBreakdown: [
            {
              categoryId: 1,
              categoryName: 'Food',
              totalUSDMinor: 1000,
              totalNIOMinor: 5000,
              totalUSDMajor: '10.00',
              totalNIOMajor: '50.00',
            },
            {
              categoryId: 2,
              categoryName: 'Transportation',
              totalUSDMinor: 500,
              totalNIOMinor: 10000,
              totalUSDMajor: '5.00',
              totalNIOMajor: '100.00',
            },
          ],
        }),
      };

      let latestVm;
      let tree;
      await act(async () => {
        tree = renderer.create(
          <SummaryHarness
            options={{ summaryService: mockSummaryService, expenseRepository: null }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      expect(latestVm.chartData.usdBars).toEqual([
        { categoryId: 1, categoryName: 'Food', amountMinor: 1000, amountFormatted: '$10.00', percent: 100 },
        { categoryId: 2, categoryName: 'Transportation', amountMinor: 500, amountFormatted: '$5.00', percent: 50 },
      ]);
      expect(latestVm.chartData.nioBars).toEqual([
        { categoryId: 1, categoryName: 'Food', amountMinor: 5000, amountFormatted: 'C$50.00', percent: 50 },
        { categoryId: 2, categoryName: 'Transportation', amountMinor: 10000, amountFormatted: 'C$100.00', percent: 100 },
      ]);
      expect(latestVm.chartData.overallBars).toHaveLength(2);
      expect(latestVm.chartData.overallBars[0]).toMatchObject({
        categoryId: 1,
        categoryName: 'Food',
        amountMinor: 1137,
        amountFormatted: '$11.37',
        percent: 100,
      });

      await act(async () => {
        tree.unmount();
      });
    });

    test('ReportsScreen renders category-bar-chart with USD and NIO bars', async () => {
      const mockVm = {
        activePeriod: PERIOD_TYPES.DAILY,
        setActivePeriod: jest.fn(),
        dateRangeLabel: 'Dec 2, 2026',
        goToPreviousPeriod: jest.fn(),
        goToNextPeriod: jest.fn(),
        goToCurrentPeriod: jest.fn(),
        summary: { totalUSDMinor: 1000, totalNIOMinor: 5000, usdCount: 1, nioCount: 1, count: 2 },
        usdFormatted: '$10.00',
        nioFormatted: 'C$50.00',
        convertedSummary: null,
        chartData: {
          usdBars: [{ categoryId: 1, categoryName: 'Food', amountMinor: 1000, amountFormatted: '$10.00', percent: 100 }],
          nioBars: [{ categoryId: 2, categoryName: 'Transportation', amountMinor: 5000, amountFormatted: 'C$50.00', percent: 100 }],
          overallBars: [{ categoryId: 1, categoryName: 'Food', amountMinor: 1000, amountFormatted: '$10.00', altFormatted: 'C$365.00', percent: 100 }],
        },
        screenState: VIEW_STATES.SUCCESS,
        errorMessage: null,
        refresh: jest.fn(),
      };

      let tree;
      await act(async () => {
        tree = renderer.create(
          <ReportsScreen navigation={{ goBack: jest.fn() }} viewModel={mockVm} />
        );
      });

      expect(tree.root.findByProps({ testID: 'category-bar-chart' })).toBeTruthy();
      expect(tree.root.findByProps({ testID: 'overall-category-section' })).toBeTruthy();
      expect(tree.root.findByProps({ testID: 'overall-bar-1' })).toBeTruthy();
      expect(tree.root.findByProps({ testID: 'usd-bar-1' })).toBeTruthy();
      expect(tree.root.findByProps({ testID: 'nio-bar-2' })).toBeTruthy();

      await act(async () => {
        tree.unmount();
      });
    });
  });
});
