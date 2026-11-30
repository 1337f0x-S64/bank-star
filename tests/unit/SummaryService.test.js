/**
 * @file SummaryService.test.js
 * @description Unit tests for SummaryService verifying multi-period summaries and strict USD/NIO separation.
 * @standards SRS Alignment: FR-07, FR-08, FR-09, FR-10, FR-11, TC-01, TC-02, TC-03
 */

import {
  SummaryService,
  aggregateByCurrency,
} from '../../src/domain/services/SummaryService';
import { CURRENCIES, PERIOD_TYPES } from '../../src/domain/models/schemas';

describe('SummaryService (FR-07, FR-08, FR-09, FR-10, FR-11, TC-01, TC-02, TC-03)', () => {
  let mockExpenseRepo;
  let summaryService;

  beforeEach(() => {
    jest.clearAllMocks();

    mockExpenseRepo = {
      getByDateRange: jest.fn().mockResolvedValue([]),
    };

    summaryService = new SummaryService(mockExpenseRepo);
  });

  describe('Core Currency Aggregation & Separation (TC-01, TC-02, TC-03)', () => {
    it('TC-01: Add USD 10.25 and USD 4.75 -> USD 15.00 (1500 minor units)', async () => {
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([
        {
          id: 'exp-1',
          amount_minor: 1025, // $10.25
          currency_code: CURRENCIES.USD,
          expense_date: '2026-11-30',
        },
        {
          id: 'exp-2',
          amount_minor: 475, // $4.75
          currency_code: CURRENCIES.USD,
          expense_date: '2026-11-30',
        },
      ]);

      const summary = await summaryService.getDailySummary('2026-11-30');

      expect(summary.totalUSDMinor).toBe(1500);
      expect(summary.totalUSDMajor).toBe('15.00');
      expect(summary.totalNIOMinor).toBe(0);
      expect(summary.totalNIOMajor).toBe('0.00');
      expect(summary.usdCount).toBe(2);
      expect(summary.nioCount).toBe(0);
      expect(summary.count).toBe(2);
      expect(Object.isFrozen(summary)).toBe(true);
    });

    it('TC-02: Add NIO 100.00 and NIO 50.00 -> NIO 150.00 (15000 minor units)', async () => {
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([
        {
          id: 'exp-3',
          amount_minor: 10000, // C$100.00
          currency_code: CURRENCIES.NIO,
          expense_date: '2026-11-30',
        },
        {
          id: 'exp-4',
          amount_minor: 5000, // C$50.00
          currency_code: CURRENCIES.NIO,
          expense_date: '2026-11-30',
        },
      ]);

      const summary = await summaryService.getDailySummary('2026-11-30');

      expect(summary.totalNIOMinor).toBe(15000);
      expect(summary.totalNIOMajor).toBe('150.00');
      expect(summary.totalUSDMinor).toBe(0);
      expect(summary.totalUSDMajor).toBe('0.00');
      expect(summary.nioCount).toBe(2);
      expect(summary.usdCount).toBe(0);
      expect(summary.count).toBe(2);
    });

    it('TC-03: Combined USD & NIO expenses return two separate subtotals with zero leakage', async () => {
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([
        {
          id: 'exp-usd-1',
          amount_minor: 1025, // USD 10.25
          currency_code: CURRENCIES.USD,
          expense_date: '2026-11-30',
        },
        {
          id: 'exp-nio-1',
          amount_minor: 10000, // NIO 100.00
          currency_code: CURRENCIES.NIO,
          expense_date: '2026-11-30',
        },
        {
          id: 'exp-usd-2',
          amount_minor: 475, // USD 4.75
          currency_code: CURRENCIES.USD,
          expense_date: '2026-11-30',
        },
        {
          id: 'exp-nio-2',
          amount_minor: 5000, // NIO 50.00
          currency_code: CURRENCIES.NIO,
          expense_date: '2026-11-30',
        },
      ]);

      const summary = await summaryService.getDailySummary('2026-11-30');

      expect(summary.totalUSDMinor).toBe(1500);
      expect(summary.totalUSDMajor).toBe('15.00');
      expect(summary.totalNIOMinor).toBe(15000);
      expect(summary.totalNIOMajor).toBe('150.00');
      expect(summary.usdCount).toBe(2);
      expect(summary.nioCount).toBe(2);
      expect(summary.count).toBe(4);
    });

    it('returns zero totals when no expenses exist in period', async () => {
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([]);

      const summary = await summaryService.getDailySummary('2026-11-30');

      expect(summary.totalUSDMinor).toBe(0);
      expect(summary.totalNIOMinor).toBe(0);
      expect(summary.count).toBe(0);
    });
  });

  describe('Multi-Period Boundary Queries (FR-07, FR-08, FR-09, FR-10)', () => {
    it('getDailySummary queries expenses for the exact local calendar day', async () => {
      const summary = await summaryService.getDailySummary('2026-11-30');

      expect(mockExpenseRepo.getByDateRange).toHaveBeenCalledWith(
        '2026-11-30',
        '2026-11-30T23:59:59.999Z'
      );
      expect(summary.period).toBe(PERIOD_TYPES.DAILY);
      expect(summary.startDate).toBe('2026-11-30');
      expect(summary.endDate).toBe('2026-11-30');
    });

    it('getWeeklySummary queries expenses for Monday 00:00 to Sunday 23:59 (mid-week input)', async () => {
      // 2026-12-02 is a Wednesday; Monday is 2026-11-30, Sunday is 2026-12-06
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([
        { id: 'w1', amount_minor: 2000, currency_code: CURRENCIES.USD, expense_date: '2026-11-30' },
        { id: 'w2', amount_minor: 3500, currency_code: CURRENCIES.NIO, expense_date: '2026-12-06' },
      ]);

      const summary = await summaryService.getWeeklySummary('2026-12-02');

      expect(mockExpenseRepo.getByDateRange).toHaveBeenCalledWith(
        '2026-11-30',
        '2026-12-06T23:59:59.999Z'
      );
      expect(summary.period).toBe(PERIOD_TYPES.WEEKLY);
      expect(summary.startDate).toBe('2026-11-30');
      expect(summary.endDate).toBe('2026-12-06');
      expect(summary.totalUSDMinor).toBe(2000);
      expect(summary.totalNIOMinor).toBe(3500);
    });

    it('getWeeklySummary handles Sunday boundary accurately (Monday-Sunday week)', async () => {
      // 2026-12-06 is a Sunday; week is 2026-11-30 to 2026-12-06
      const summary = await summaryService.getWeeklySummary('2026-12-06');

      expect(mockExpenseRepo.getByDateRange).toHaveBeenCalledWith(
        '2026-11-30',
        '2026-12-06T23:59:59.999Z'
      );
      expect(summary.startDate).toBe('2026-11-30');
      expect(summary.endDate).toBe('2026-12-06');
    });

    it('getMonthlySummary queries expenses for the full calendar month (including leap Feb)', async () => {
      // Leap year February 2024
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([
        { id: 'm1', amount_minor: 500, currency_code: CURRENCIES.USD, expense_date: '2024-02-29' },
      ]);

      const summary = await summaryService.getMonthlySummary(2024, 2);

      expect(mockExpenseRepo.getByDateRange).toHaveBeenCalledWith(
        '2024-02-01',
        '2024-02-29T23:59:59.999Z'
      );
      expect(summary.period).toBe(PERIOD_TYPES.MONTHLY);
      expect(summary.startDate).toBe('2024-02-01');
      expect(summary.endDate).toBe('2024-02-29');
      expect(summary.totalUSDMinor).toBe(500);
    });

    it('getYearlySummary queries expenses from Jan 1 to Dec 31', async () => {
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([
        { id: 'y1', amount_minor: 12000, currency_code: CURRENCIES.NIO, expense_date: '2026-01-01' },
        { id: 'y2', amount_minor: 8000, currency_code: CURRENCIES.NIO, expense_date: '2026-12-31' },
      ]);

      const summary = await summaryService.getYearlySummary(2026);

      expect(mockExpenseRepo.getByDateRange).toHaveBeenCalledWith(
        '2026-01-01',
        '2026-12-31T23:59:59.999Z'
      );
      expect(summary.period).toBe(PERIOD_TYPES.YEARLY);
      expect(summary.startDate).toBe('2026-01-01');
      expect(summary.endDate).toBe('2026-12-31');
      expect(summary.totalNIOMinor).toBe(20000);
      expect(summary.totalUSDMinor).toBe(0);
    });
  });

  describe('Defensive Validation & Error Guards', () => {
    it('rejects unsupported currencies without combining amounts', () => {
      expect(() =>
        aggregateByCurrency([
          { amount_minor: 100, currency_code: 'EUR' },
        ])
      ).toThrow("Unsupported currency_code 'EUR'");
    });

    it('rejects floating-point or negative amount_minor values', () => {
      expect(() =>
        aggregateByCurrency([
          { amount_minor: 10.25, currency_code: CURRENCIES.USD },
        ])
      ).toThrow('Amount must be a non-negative integer minor unit');

      expect(() =>
        aggregateByCurrency([
          { amount_minor: -50, currency_code: CURRENCIES.NIO },
        ])
      ).toThrow('Amount must be a non-negative integer minor unit');
    });

    it('rejects non-array input to aggregateByCurrency', () => {
      expect(() => aggregateByCurrency(null)).toThrow('expenses must be an array.');
    });

    it('rejects invalid year or month in getMonthlySummary and getYearlySummary', async () => {
      await expect(summaryService.getMonthlySummary(2026, 0)).rejects.toThrow('Invalid month');
      await expect(summaryService.getMonthlySummary(2026, 13)).rejects.toThrow('Invalid month');
      await expect(summaryService.getMonthlySummary('2026', 1)).rejects.toThrow('Invalid year');
      await expect(summaryService.getYearlySummary(1969)).rejects.toThrow('Invalid year');
      await expect(summaryService.getYearlySummary(2026.5)).rejects.toThrow('Invalid year');
    });
  });
});
