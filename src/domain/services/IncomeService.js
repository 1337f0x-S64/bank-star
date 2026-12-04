/**
 * @file IncomeService.js
 * @description Domain service coordinating income workflows, validation, and category spending vs. income calculations.
 * @constitutional-mandates
 *   1. Integer Minor-Unit Math: All monetary values and ratios are derived strictly from integer minor units.
 *   2. Defensive Safety: Validates numeric preconditions, currency codes, and ISO dates.
 *   3. Frozen Data Contracts: Returned allocation breakdowns are frozen.
 */

'use strict';

import defaultIncomeRepository from '../../data/repositories/IncomeRepository';
import defaultExpenseRepository from '../../data/repositories/ExpenseRepository';
import defaultCategoryRepository from '../../data/repositories/CategoryRepository';
import {
  createIncome,
  isValidIsoDate,
  CURRENCIES,
  DEFAULT_CATEGORIES,
  PERIOD_TYPES,
  MIN_AMOUNT_MINOR,
  MAX_AMOUNT_MINOR,
} from '../models/schemas';
import {
  assertIntegerMinor,
  subtract,
  toMajorUnits,
} from '../calculations/MoneyMath';
import { generateId } from './ExpenseService';
import { aggregateByCurrency, aggregateByCategory } from './SummaryService';
import {
  DEFAULT_FALLBACK_USD_TO_NIO_RATE,
  combineDualCurrencyTotals,
} from './CurrencyService';
import {
  getDailyBoundary,
  getWeeklyBoundary,
  getMonthlyBoundary,
  getYearlyBoundary,
  parseLocalDate,
} from '../../utils/calendar';

const DEFAULT_FALLBACK_RATE = Object.freeze({
  from_currency: CURRENCIES.USD,
  to_currency: CURRENCIES.NIO,
  rate: DEFAULT_FALLBACK_USD_TO_NIO_RATE || 36.5,
  effective_at: null,
  isFallback: true,
});

/**
 * Formats a monetary minor-unit amount with the appropriate currency symbol.
 *
 * @param {number} amountMinor
 * @param {'USD'|'NIO'} currency
 * @returns {string}
 */
function formatMoney(amountMinor, currency) {
  assertIntegerMinor(amountMinor);
  const prefix = currency === CURRENCIES.NIO ? 'C$' : '$';
  return `${prefix}${toMajorUnits(amountMinor)}`;
}

/**
 * Computes percentage of income spent to 1 decimal place (e.g., 24.5).
 * Returns 0 when incomeMinor <= 0.
 *
 * @param {number} spentMinor
 * @param {number} incomeMinor
 * @returns {number}
 */
function computePercentOfIncome(spentMinor, incomeMinor) {
  assertIntegerMinor(spentMinor);
  assertIntegerMinor(incomeMinor);
  if (incomeMinor === 0) {
    return 0;
  }
  return Math.round((spentMinor * 1000) / incomeMinor) / 10;
}

/**
 * Pure domain calculation mapping incomes, expenses, and defined categories into
 * an overall income-vs-spending summary and per-category income share allocations.
 *
 * @param {object} params
 * @param {Array<import('../models/schemas').Income>} [params.incomes=[]]
 * @param {Array<import('../models/schemas').Expense>} [params.expenses=[]]
 * @param {ReadonlyArray<{ id: string|number, name: string }>} [params.categories=DEFAULT_CATEGORIES]
 * @param {object|null} [params.exchangeRate=null]
 * @param {'USD'|'NIO'} [params.preferredCurrency=CURRENCIES.USD]
 * @returns {Readonly<object>}
 */
export function calculateIncomeCategoryBreakdown({
  incomes = [],
  expenses = [],
  categories = DEFAULT_CATEGORIES,
  exchangeRate = null,
  preferredCurrency = CURRENCIES.USD,
} = {}) {
  const safeIncomes = Array.isArray(incomes) ? incomes : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const safeCategories =
    Array.isArray(categories) && categories.length > 0 ? categories : DEFAULT_CATEGORIES;

  const effectiveRate =
    exchangeRate && typeof exchangeRate.rate === 'number' && exchangeRate.rate > 0
      ? exchangeRate
      : DEFAULT_FALLBACK_RATE;

  const isNioPrimary = preferredCurrency === CURRENCIES.NIO;
  const primaryCurrency = isNioPrimary ? CURRENCIES.NIO : CURRENCIES.USD;
  const altCurrency = isNioPrimary ? CURRENCIES.USD : CURRENCIES.NIO;

  const incomeTotals = aggregateByCurrency(safeIncomes);
  const expenseTotals = aggregateByCurrency(safeExpenses);
  const rawCategoryTotals = aggregateByCategory(safeExpenses, safeCategories);

  const combinedIncome = combineDualCurrencyTotals(
    incomeTotals.totalUSDMinor,
    incomeTotals.totalNIOMinor,
    effectiveRate
  );
  const combinedSpent = combineDualCurrencyTotals(
    expenseTotals.totalUSDMinor,
    expenseTotals.totalNIOMinor,
    effectiveRate
  );

  const incomeOverallMinor = isNioPrimary
    ? combinedIncome?.totalNIOMinor ?? incomeTotals.totalNIOMinor
    : combinedIncome?.totalUSDMinor ?? incomeTotals.totalUSDMinor;
  const incomeAltMinor = isNioPrimary
    ? combinedIncome?.totalUSDMinor ?? incomeTotals.totalUSDMinor
    : combinedIncome?.totalNIOMinor ?? incomeTotals.totalNIOMinor;

  const spentOverallMinor = isNioPrimary
    ? combinedSpent?.totalNIOMinor ?? expenseTotals.totalNIOMinor
    : combinedSpent?.totalUSDMinor ?? expenseTotals.totalUSDMinor;
  const spentAltMinor = isNioPrimary
    ? combinedSpent?.totalUSDMinor ?? expenseTotals.totalUSDMinor
    : combinedSpent?.totalNIOMinor ?? expenseTotals.totalNIOMinor;

  const hasIncome = incomeOverallMinor > 0;
  const isOverspent = spentOverallMinor > incomeOverallMinor;
  const remainingMinor = isOverspent ? 0 : subtract(incomeOverallMinor, spentOverallMinor);
  const overspentMinor = isOverspent ? subtract(spentOverallMinor, incomeOverallMinor) : 0;

  const spentPercentOfIncome = hasIncome
    ? computePercentOfIncome(spentOverallMinor, incomeOverallMinor)
    : null;
  const spentBarPercent = hasIncome
    ? Math.min(100, Math.round((spentOverallMinor / incomeOverallMinor) * 100))
    : 0;

  const remainingPercentOfIncome = hasIncome && !isOverspent
    ? computePercentOfIncome(remainingMinor, incomeOverallMinor)
    : 0;

  // Map raw category totals by stringified categoryId so every defined category appears
  const bucketById = new Map();
  for (const bucket of rawCategoryTotals) {
    bucketById.set(String(bucket.categoryId), bucket);
  }

  const allocations = safeCategories.map((cat) => {
    const key = String(cat.id);
    const bucket = bucketById.get(key);
    const usdMinor = bucket ? bucket.totalUSDMinor : 0;
    const nioMinor = bucket ? bucket.totalNIOMinor : 0;
    const combinedCat = combineDualCurrencyTotals(usdMinor, nioMinor, effectiveRate);

    const catSpentMinor = isNioPrimary
      ? combinedCat?.totalNIOMinor ?? nioMinor
      : combinedCat?.totalUSDMinor ?? usdMinor;
    const catAltMinor = isNioPrimary
      ? combinedCat?.totalUSDMinor ?? usdMinor
      : combinedCat?.totalNIOMinor ?? nioMinor;

    const percentOfIncome = hasIncome
      ? computePercentOfIncome(catSpentMinor, incomeOverallMinor)
      : 0;
    const barPercent = hasIncome
      ? Math.min(100, Math.round((catSpentMinor / incomeOverallMinor) * 100))
      : 0;

    return Object.freeze({
      categoryId: cat.id,
      categoryName: cat.name,
      spentMinor: catSpentMinor,
      spentFormatted: formatMoney(catSpentMinor, primaryCurrency),
      spentAltFormatted: formatMoney(catAltMinor, altCurrency),
      usdMinor,
      nioMinor,
      usdFormatted: formatMoney(usdMinor, CURRENCIES.USD),
      nioFormatted: formatMoney(nioMinor, CURRENCIES.NIO),
      count: bucket ? bucket.count : 0,
      percentOfIncome,
      barPercent,
    });
  });

  // Sort by highest spending first, keeping preset ID order for ties
  allocations.sort((a, b) => {
    if (b.spentMinor !== a.spentMinor) {
      return b.spentMinor - a.spentMinor;
    }
    return Number(a.categoryId) - Number(b.categoryId);
  });

  return Object.freeze({
    preferredCurrency: primaryCurrency,
    altCurrency,
    hasIncome,
    incomeCount: incomeTotals.count,
    expenseCount: expenseTotals.count,
    incomeUSDMinor: incomeTotals.totalUSDMinor,
    incomeNIOMinor: incomeTotals.totalNIOMinor,
    incomeUSDFormatted: formatMoney(incomeTotals.totalUSDMinor, CURRENCIES.USD),
    incomeNIOFormatted: formatMoney(incomeTotals.totalNIOMinor, CURRENCIES.NIO),
    incomeOverallMinor,
    incomeFormatted: formatMoney(incomeOverallMinor, primaryCurrency),
    incomeAltFormatted: formatMoney(incomeAltMinor, altCurrency),
    spentOverallMinor,
    spentFormatted: formatMoney(spentOverallMinor, primaryCurrency),
    spentAltFormatted: formatMoney(spentAltMinor, altCurrency),
    remainingMinor,
    remainingFormatted: formatMoney(remainingMinor, primaryCurrency),
    overspentMinor,
    overspentFormatted: formatMoney(overspentMinor, primaryCurrency),
    isOverspent,
    spentPercentOfIncome,
    spentBarPercent,
    remainingPercentOfIncome,
    rateLabel: combinedIncome?.rateLabel || `1 USD = ${effectiveRate.rate.toFixed(2)} NIO`,
    isFallbackRate: Boolean(effectiveRate.isFallback),
    categoryAllocations: Object.freeze(allocations),
  });
}

/**
 * Resolves calendar boundary { startDate, endDate } for a period and reference date.
 *
 * @param {string} period
 * @param {Date|string|number} [referenceDate=new Date()]
 * @returns {{ startDate: string, endDate: string }}
 */
export function getPeriodBoundary(period, referenceDate = new Date()) {
  const date = parseLocalDate(referenceDate);
  if (period === PERIOD_TYPES.DAILY) {
    return getDailyBoundary(date);
  }
  if (period === PERIOD_TYPES.WEEKLY) {
    return getWeeklyBoundary(date);
  }
  if (period === PERIOD_TYPES.YEARLY) {
    return getYearlyBoundary(new Date(date.getFullYear(), 0, 1, 0, 0, 0, 0));
  }
  return getMonthlyBoundary(new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0));
}

/**
 * Domain service coordinating income CRUD and income-vs-category analytics.
 */
export class IncomeService {
  /**
   * @param {object} [incomeRepository=defaultIncomeRepository]
   * @param {object} [expenseRepository=defaultExpenseRepository]
   * @param {object} [categoryRepository=defaultCategoryRepository]
   */
  constructor(
    incomeRepository = defaultIncomeRepository,
    expenseRepository = defaultExpenseRepository,
    categoryRepository = defaultCategoryRepository
  ) {
    this.incomeRepository = incomeRepository;
    this.expenseRepository = expenseRepository;
    this.categoryRepository = categoryRepository;
  }

  /**
   * Creates a new income entry after enforcing domain business rules.
   *
   * @param {object} input
   * @returns {Promise<import('../models/schemas').Income>}
   */
  async createIncome(input) {
    if (!input || typeof input !== 'object') {
      throw new Error('Income input must be a non-null object.');
    }

    assertIntegerMinor(input.amount_minor);
    if (input.amount_minor < MIN_AMOUNT_MINOR || input.amount_minor > MAX_AMOUNT_MINOR) {
      throw new Error(
        `amount_minor must be between ${MIN_AMOUNT_MINOR} and ${MAX_AMOUNT_MINOR}, received: ${input.amount_minor}.`
      );
    }

    if (!input.currency_code || !Object.values(CURRENCIES).includes(input.currency_code)) {
      throw new Error(
        `Invalid currency_code: ${input.currency_code}. Must be one of [${Object.values(CURRENCIES).join(', ')}].`
      );
    }

    if (!input.income_date || !isValidIsoDate(input.income_date)) {
      throw new Error(
        `income_date must be a valid ISO 8601 date, received: ${input.income_date}.`
      );
    }

    const id = input.id || generateId();
    const now = new Date().toISOString();
    const income = createIncome({
      id,
      amount_minor: input.amount_minor,
      currency_code: input.currency_code,
      income_date: input.income_date,
      source: typeof input.source === 'string' ? input.source.trim() : '',
      created_at: input.created_at || now,
      updated_at: input.updated_at || now,
    });

    return await this.incomeRepository.create(income);
  }

  /**
   * Updates an existing income entry.
   *
   * @param {string|number} id
   * @param {object} updates
   * @returns {Promise<import('../models/schemas').Income>}
   */
  async updateIncome(id, updates) {
    if (!id) {
      throw new Error('Income ID is required for update.');
    }
    if (!updates || typeof updates !== 'object') {
      throw new Error('Updates payload must be a non-null object.');
    }

    const existing = await this.incomeRepository.getById(id);
    if (!existing) {
      throw new Error(`Income with ID '${id}' not found.`);
    }

    const nextAmount =
      updates.amount_minor !== undefined ? updates.amount_minor : existing.amount_minor;
    const nextCurrency =
      updates.currency_code !== undefined ? updates.currency_code : existing.currency_code;
    const nextDate =
      updates.income_date !== undefined ? updates.income_date : existing.income_date;
    const nextSource =
      updates.source !== undefined ? updates.source : existing.source;

    assertIntegerMinor(nextAmount);
    if (nextAmount < MIN_AMOUNT_MINOR || nextAmount > MAX_AMOUNT_MINOR) {
      throw new Error(
        `amount_minor must be between ${MIN_AMOUNT_MINOR} and ${MAX_AMOUNT_MINOR}, received: ${nextAmount}.`
      );
    }
    if (!Object.values(CURRENCIES).includes(nextCurrency)) {
      throw new Error(`Invalid currency_code: ${nextCurrency}.`);
    }
    if (!isValidIsoDate(nextDate)) {
      throw new Error(`income_date must be a valid ISO 8601 date, received: ${nextDate}.`);
    }

    const updated = createIncome({
      id: existing.id,
      amount_minor: nextAmount,
      currency_code: nextCurrency,
      income_date: nextDate,
      source: typeof nextSource === 'string' ? nextSource.trim() : '',
      created_at: existing.created_at,
      updated_at: new Date().toISOString(),
    });

    return await this.incomeRepository.update(updated);
  }

  /**
   * Deletes an income entry with explicit confirmation matching ID.
   *
   * @param {string|number} id
   * @param {string|number} confirmationId
   * @returns {Promise<boolean>}
   */
  async deleteIncome(id, confirmationId) {
    if (!id) {
      throw new Error('Income ID is required for deletion.');
    }
    if (String(id) !== String(confirmationId)) {
      throw new Error('Deletion cancelled: confirmation ID does not match.');
    }
    return await this.incomeRepository.delete(id);
  }

  /**
   * Retrieves chronological incomes.
   *
   * @param {number} [limit=50]
   * @param {number} [offset=0]
   * @returns {Promise<Array<import('../models/schemas').Income>>}
   */
  async getAllIncomes(limit = 50, offset = 0) {
    return await this.incomeRepository.getAllChronological(limit, offset);
  }

  /**
   * Retrieves incomes within an inclusive ISO date range.
   *
   * @param {string} startDate
   * @param {string} endDate
   * @returns {Promise<Array<import('../models/schemas').Income>>}
   */
  async getIncomesByDateRange(startDate, endDate) {
    return await this.incomeRepository.getByDateRange(startDate, endDate);
  }

  /**
   * Aggregates incomes, expenses, and per-category income shares for a period boundary.
   *
   * @param {object} [options]
   * @param {string} [options.period=PERIOD_TYPES.MONTHLY]
   * @param {Date|string|number} [options.referenceDate=new Date()]
   * @param {object|null} [options.exchangeRate=null]
   * @param {'USD'|'NIO'} [options.preferredCurrency=CURRENCIES.USD]
   * @returns {Promise<Readonly<object>>}
   */
  async getPeriodIncomeBreakdown({
    period = PERIOD_TYPES.MONTHLY,
    referenceDate = new Date(),
    exchangeRate = null,
    preferredCurrency = CURRENCIES.USD,
  } = {}) {
    const boundary = getPeriodBoundary(period, referenceDate);
    const startParam = boundary.startDate;
    const endParam = `${boundary.endDate}T23:59:59.999Z`;

    const [incomes, expenses, categories] = await Promise.all([
      this.incomeRepository.getByDateRange(startParam, endParam),
      this.expenseRepository.getByDateRange(startParam, endParam),
      typeof this.categoryRepository?.getAll === 'function'
        ? this.categoryRepository.getAll().catch(() => [...DEFAULT_CATEGORIES])
        : Promise.resolve([...DEFAULT_CATEGORIES]),
    ]);

    const safeIncomes = Array.isArray(incomes) ? incomes : [];
    const breakdown = calculateIncomeCategoryBreakdown({
      incomes: safeIncomes,
      expenses: Array.isArray(expenses) ? expenses : [],
      categories:
        Array.isArray(categories) && categories.length > 0
          ? categories
          : [...DEFAULT_CATEGORIES],
      exchangeRate,
      preferredCurrency,
    });

    return Object.freeze({
      period,
      startDate: boundary.startDate,
      endDate: boundary.endDate,
      incomes: Object.freeze(safeIncomes),
      ...breakdown,
    });
  }
}

export default new IncomeService();
