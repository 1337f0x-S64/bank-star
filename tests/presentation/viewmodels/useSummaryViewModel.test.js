/**
 * @file useSummaryViewModel.test.js
 * @description Unit tests for useSummaryViewModel verifying period switching, date stepping,
 *              database change subscription lifecycle, and optional exchange rate conversion.
 * @standards SRS Alignment: FR-07, FR-08, FR-09, FR-10, FR-11, FR-12
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import {
  useSummaryViewModel,
  formatDateRangeLabel,
  stepReferenceDate,
  computeConvertedTotal,
} from '../../../src/presentation/viewmodels/useSummaryViewModel';
import { PERIOD_TYPES, VIEW_STATES, CURRENCIES } from '../../../src/domain/models/schemas';

/**
 * Helper component to test the useSummaryViewModel hook cleanly via react-test-renderer.
 */
function HookHarness({ options, onRender }) {
  const vm = useSummaryViewModel(options);
  onRender(vm);
  return null;
}

describe('useSummaryViewModel (FR-07–FR-12)', () => {
  let mockSummaryService;
  let mockExpenseRepo;
  let subscribedCallback;
  let unsubscribeMock;

  beforeEach(() => {
    jest.clearAllMocks();
    subscribedCallback = null;
    unsubscribeMock = jest.fn();

    mockSummaryService = {
      getDailySummary: jest.fn().mockResolvedValue({
        period: PERIOD_TYPES.DAILY,
        startDate: '2026-11-30',
        endDate: '2026-11-30',
        totalUSDMinor: 1500,
        totalNIOMinor: 15000,
        totalUSDMajor: '15.00',
        totalNIOMajor: '150.00',
        usdCount: 2,
        nioCount: 2,
        count: 4,
      }),
      getWeeklySummary: jest.fn().mockResolvedValue({
        period: PERIOD_TYPES.WEEKLY,
        startDate: '2026-11-23',
        endDate: '2026-11-29',
        totalUSDMinor: 4200,
        totalNIOMinor: 30000,
        totalUSDMajor: '42.00',
        totalNIOMajor: '300.00',
        usdCount: 3,
        nioCount: 2,
        count: 5,
      }),
      getMonthlySummary: jest.fn().mockResolvedValue({
        period: PERIOD_TYPES.MONTHLY,
        startDate: '2026-11-01',
        endDate: '2026-11-30',
        totalUSDMinor: 12050,
        totalNIOMinor: 85000,
        totalUSDMajor: '120.50',
        totalNIOMajor: '850.00',
        usdCount: 6,
        nioCount: 4,
        count: 10,
      }),
      getYearlySummary: jest.fn().mockResolvedValue({
        period: PERIOD_TYPES.YEARLY,
        startDate: '2026-01-01',
        endDate: '2026-12-31',
        totalUSDMinor: 50000,
        totalNIOMinor: 200000,
        totalUSDMajor: '500.00',
        totalNIOMajor: '2000.00',
        usdCount: 20,
        nioCount: 15,
        count: 35,
      }),
    };

    mockExpenseRepo = {
      subscribe: jest.fn((cb) => {
        subscribedCallback = cb;
        return unsubscribeMock;
      }),
    };
  });

  describe('Helper utilities', () => {
    it('formats daily and multi-day date ranges accurately', () => {
      expect(formatDateRangeLabel('2026-11-30', '2026-11-30')).toBe('Nov 30, 2026');
      expect(formatDateRangeLabel('2026-11-23', '2026-11-29')).toBe('Nov 23, 2026 — Nov 29, 2026');
    });

    it('steps reference date accurately for daily, weekly, monthly, and yearly periods', () => {
      const base = new Date(2026, 10, 30); // Nov 30, 2026
      expect(stepReferenceDate(base, PERIOD_TYPES.DAILY, -1).getDate()).toBe(29);
      expect(stepReferenceDate(base, PERIOD_TYPES.WEEKLY, -1).getDate()).toBe(23);
      expect(stepReferenceDate(base, PERIOD_TYPES.MONTHLY, 1).getMonth()).toBe(11); // Dec
      expect(stepReferenceDate(base, PERIOD_TYPES.YEARLY, -1).getFullYear()).toBe(2025);
    });

    it('computes optional converted total only when valid exchangeRate is provided', () => {
      expect(computeConvertedTotal(1000, 36500, null)).toBeNull();
      const converted = computeConvertedTotal(1000, 36500, {
        from_currency: CURRENCIES.USD,
        to_currency: CURRENCIES.NIO,
        rate: 36.5,
        effective_at: '2026-11-30T10:00:00Z',
      });
      expect(converted.targetCurrency).toBe(CURRENCIES.NIO);
      expect(converted.combinedMinor).toBe(73000);
      expect(converted.combinedFormatted).toBe('C$730.00');
      expect(converted.rateLabel).toBe('1 USD = 36.50 NIO');
    });
  });

  describe('Period Switching & Immediate Recalculation', () => {
    it('loads daily summary initially and recalculates immediately across Day, Week, Month, and Year', async () => {
      let latestVm;

      await act(async () => {
        renderer.create(
          <HookHarness
            options={{
              summaryService: mockSummaryService,
              expenseRepository: mockExpenseRepo,
              initialDate: '2026-11-30',
            }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      expect(latestVm.activePeriod).toBe(PERIOD_TYPES.DAILY);
      expect(latestVm.usdFormatted).toBe('$15.00');
      expect(latestVm.nioFormatted).toBe('C$150.00');
      expect(latestVm.dateRangeLabel).toBe('Nov 30, 2026');
      expect(latestVm.screenState).toBe(VIEW_STATES.SUCCESS);

      // Switch to Week
      await act(async () => {
        latestVm.setActivePeriod(PERIOD_TYPES.WEEKLY);
      });
      expect(mockSummaryService.getWeeklySummary).toHaveBeenCalled();
      expect(latestVm.usdFormatted).toBe('$42.00');
      expect(latestVm.nioFormatted).toBe('C$300.00');
      expect(latestVm.dateRangeLabel).toBe('Nov 23, 2026 — Nov 29, 2026');

      // Switch to Month
      await act(async () => {
        latestVm.setActivePeriod(PERIOD_TYPES.MONTHLY);
      });
      expect(mockSummaryService.getMonthlySummary).toHaveBeenCalledWith(2026, 11);
      expect(latestVm.usdFormatted).toBe('$120.50');
      expect(latestVm.nioFormatted).toBe('C$850.00');

      // Switch to Year
      await act(async () => {
        latestVm.setActivePeriod(PERIOD_TYPES.YEARLY);
      });
      expect(mockSummaryService.getYearlySummary).toHaveBeenCalledWith(2026);
      expect(latestVm.usdFormatted).toBe('$500.00');
      expect(latestVm.nioFormatted).toBe('C$2000.00');
    });
  });

  describe('Date Stepper Navigation & Database Subscriptions', () => {
    it('steps to previous and next periods', async () => {
      let latestVm;

      await act(async () => {
        renderer.create(
          <HookHarness
            options={{
              summaryService: mockSummaryService,
              expenseRepository: mockExpenseRepo,
              initialDate: '2026-11-30',
            }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      await act(async () => {
        latestVm.goToPreviousPeriod();
      });
      expect(latestVm.referenceDate.getDate()).toBe(29);
      expect(mockSummaryService.getDailySummary).toHaveBeenCalledTimes(2);

      await act(async () => {
        latestVm.goToNextPeriod();
      });
      expect(latestVm.referenceDate.getDate()).toBe(30);
      expect(mockSummaryService.getDailySummary).toHaveBeenCalledTimes(3);
    });

    it('subscribes to ExpenseRepository updates, refreshes on change, and unsubscribes on unmount', async () => {
      let tree;

      await act(async () => {
        tree = renderer.create(
          <HookHarness
            options={{
              summaryService: mockSummaryService,
              expenseRepository: mockExpenseRepo,
              initialDate: '2026-11-30',
            }}
            onRender={() => {}}
          />
        );
      });

      expect(mockExpenseRepo.subscribe).toHaveBeenCalledTimes(1);
      expect(typeof subscribedCallback).toBe('function');
      expect(mockSummaryService.getDailySummary).toHaveBeenCalledTimes(1);

      // Simulate expense added/modified notification
      await act(async () => {
        subscribedCallback({ type: 'create', id: 'new-exp' });
      });

      expect(mockSummaryService.getDailySummary).toHaveBeenCalledTimes(2);

      // Unmount and verify cleanup
      act(() => {
        tree.unmount();
      });
      expect(unsubscribeMock).toHaveBeenCalledTimes(1);
    });

    it('transitions to ERROR state if summaryService throws', async () => {
      mockSummaryService.getDailySummary.mockRejectedValueOnce(new Error('DB failure'));
      let latestVm;

      await act(async () => {
        renderer.create(
          <HookHarness
            options={{
              summaryService: mockSummaryService,
              expenseRepository: mockExpenseRepo,
              initialDate: '2026-11-30',
            }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      expect(latestVm.screenState).toBe(VIEW_STATES.ERROR);
      expect(latestVm.errorMessage).toBe('DB failure');
    });
  });
});
