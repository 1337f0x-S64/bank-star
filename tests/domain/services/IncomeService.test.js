/**
 * @file IncomeService.test.js
 * @description Unit tests for IncomeService CRUD, validation, and category spending vs. income calculations.
 */

import {
  IncomeService,
  calculateIncomeCategoryBreakdown,
} from '../../../src/domain/services/IncomeService';
import { CURRENCIES, DEFAULT_CATEGORIES, PERIOD_TYPES } from '../../../src/domain/models/schemas';

describe('IncomeService & Category Income Share Calculations', () => {
  describe('calculateIncomeCategoryBreakdown', () => {
    it('calculates overall income, spent, remaining, and percentage spent per defined category', () => {
      const incomes = [
        {
          id: 'inc-1',
          amount_minor: 100000, // $1,000.00
          currency_code: CURRENCIES.USD,
          income_date: '2026-12-01',
          source: 'Monthly Salary',
        },
      ];
      const expenses = [
        {
          id: 'exp-1',
          amount_minor: 15000, // $150.00 (15.0% of $1000)
          currency_code: CURRENCIES.USD,
          category_id: 1, // Food
          expense_date: '2026-12-02',
        },
        {
          id: 'exp-2',
          amount_minor: 365000, // C$3,650.00 = $100.00 at 36.50 (10.0% of $1000)
          currency_code: CURRENCIES.NIO,
          category_id: 2, // Transportation
          expense_date: '2026-12-03',
        },
      ];

      const result = calculateIncomeCategoryBreakdown({
        incomes,
        expenses,
        categories: DEFAULT_CATEGORIES,
        exchangeRate: {
          from_currency: CURRENCIES.USD,
          to_currency: CURRENCIES.NIO,
          rate: 36.5,
        },
        preferredCurrency: CURRENCIES.USD,
      });

      expect(result.hasIncome).toBe(true);
      expect(result.incomeOverallMinor).toBe(100000);
      expect(result.incomeFormatted).toBe('$1000.00');
      expect(result.spentOverallMinor).toBe(25000);
      expect(result.spentFormatted).toBe('$250.00');
      expect(result.remainingMinor).toBe(75000);
      expect(result.remainingFormatted).toBe('$750.00');
      expect(result.isOverspent).toBe(false);
      expect(result.spentPercentOfIncome).toBe(25);
      expect(result.remainingPercentOfIncome).toBe(75);
      expect(result.categoryAllocations).toHaveLength(DEFAULT_CATEGORIES.length);

      const food = result.categoryAllocations.find((c) => c.categoryId === 1);
      expect(food.spentFormatted).toBe('$150.00');
      expect(food.percentOfIncome).toBe(15);

      const transport = result.categoryAllocations.find((c) => c.categoryId === 2);
      expect(transport.spentFormatted).toBe('$100.00');
      expect(transport.nioFormatted).toBe('C$3650.00');
      expect(transport.percentOfIncome).toBe(10);

      const shopping = result.categoryAllocations.find((c) => c.categoryId === 3);
      expect(shopping.spentMinor).toBe(0);
      expect(shopping.percentOfIncome).toBe(0);
    });

    it('detects overspent state when expenses exceed income', () => {
      const result = calculateIncomeCategoryBreakdown({
        incomes: [
          { id: 'i1', amount_minor: 5000, currency_code: CURRENCIES.USD, income_date: '2026-12-01' },
        ],
        expenses: [
          { id: 'e1', amount_minor: 7500, currency_code: CURRENCIES.USD, category_id: 4, expense_date: '2026-12-02' },
        ],
        preferredCurrency: CURRENCIES.USD,
      });

      expect(result.isOverspent).toBe(true);
      expect(result.remainingMinor).toBe(0);
      expect(result.overspentMinor).toBe(2500);
      expect(result.overspentFormatted).toBe('$25.00');
      expect(result.spentPercentOfIncome).toBe(150);
      expect(result.spentBarPercent).toBe(100);
    });

    it('handles zero income gracefully without division by zero', () => {
      const result = calculateIncomeCategoryBreakdown({
        incomes: [],
        expenses: [
          { id: 'e1', amount_minor: 2000, currency_code: CURRENCIES.USD, category_id: 1, expense_date: '2026-12-02' },
        ],
      });

      expect(result.hasIncome).toBe(false);
      expect(result.spentPercentOfIncome).toBeNull();
      expect(result.spentFormatted).toBe('$20.00');
    });
  });

  describe('IncomeService CRUD & Period Aggregation', () => {
    let mockIncomeRepo;
    let mockExpenseRepo;
    let mockCategoryRepo;
    let service;

    beforeEach(() => {
      mockIncomeRepo = {
        create: jest.fn(async (inc) => inc),
        getById: jest.fn(),
        getAllChronological: jest.fn().mockResolvedValue([]),
        getByDateRange: jest.fn().mockResolvedValue([]),
        update: jest.fn(async (inc) => inc),
        delete: jest.fn().mockResolvedValue(true),
      };
      mockExpenseRepo = {
        getByDateRange: jest.fn().mockResolvedValue([]),
      };
      mockCategoryRepo = {
        getAll: jest.fn().mockResolvedValue([...DEFAULT_CATEGORIES]),
      };
      service = new IncomeService(mockIncomeRepo, mockExpenseRepo, mockCategoryRepo);
    });

    it('validates and creates an income entry with integer minor units', async () => {
      const created = await service.createIncome({
        amount_minor: 250000,
        currency_code: CURRENCIES.USD,
        income_date: '2026-12-01',
        source: '  Salary  ',
      });

      expect(mockIncomeRepo.create).toHaveBeenCalledTimes(1);
      expect(created.amount_minor).toBe(250000);
      expect(created.source).toBe('Salary');
      expect(Object.isFrozen(created)).toBe(true);
    });

    it('rejects non-integer or invalid income inputs', async () => {
      await expect(
        service.createIncome({
          amount_minor: 12.5,
          currency_code: CURRENCIES.USD,
          income_date: '2026-12-01',
        })
      ).rejects.toThrow(/integer/i);

      await expect(
        service.createIncome({
          amount_minor: 1000,
          currency_code: 'EUR',
          income_date: '2026-12-01',
        })
      ).rejects.toThrow(/currency_code/i);
    });

    it('requires matching confirmationId when deleting income', async () => {
      await expect(service.deleteIncome('inc-1', 'wrong-id')).rejects.toThrow(/confirmation/i);
      const ok = await service.deleteIncome('inc-1', 'inc-1');
      expect(ok).toBe(true);
      expect(mockIncomeRepo.delete).toHaveBeenCalledWith('inc-1');
    });

    it('getPeriodIncomeBreakdown queries matching date range for monthly period', async () => {
      mockIncomeRepo.getByDateRange.mockResolvedValueOnce([
        { id: 'inc-1', amount_minor: 50000, currency_code: CURRENCIES.USD, income_date: '2026-12-01', source: 'Bonus' },
      ]);
      mockExpenseRepo.getByDateRange.mockResolvedValueOnce([
        { id: 'exp-1', amount_minor: 10000, currency_code: CURRENCIES.USD, category_id: 1, expense_date: '2026-12-04' },
      ]);

      const breakdown = await service.getPeriodIncomeBreakdown({
        period: PERIOD_TYPES.MONTHLY,
        referenceDate: '2026-12-04',
        preferredCurrency: CURRENCIES.USD,
      });

      expect(mockIncomeRepo.getByDateRange).toHaveBeenCalledWith('2026-12-01', '2026-12-31T23:59:59.999Z');
      expect(mockExpenseRepo.getByDateRange).toHaveBeenCalledWith('2026-12-01', '2026-12-31T23:59:59.999Z');
      expect(breakdown.incomeFormatted).toBe('$500.00');
      expect(breakdown.spentFormatted).toBe('$100.00');
      expect(breakdown.spentPercentOfIncome).toBe(20);
    });
  });
});
