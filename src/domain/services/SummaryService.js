/**
 * @file SummaryService.js
 * @description Domain service calculating daily, weekly (Mon-Sun), monthly, and yearly spending totals
 *              with strict currency separation between USD and NIO.
 * @standards SRS Alignment: FR-07, FR-08, FR-09, FR-10, FR-11, TC-01, TC-02, TC-03
 * @constitutional-mandates
 *   1. Integer Minor-Unit Math: All monetary totals are calculated strictly in integer minor units (cents / centavos).
 *   2. Zero Floating-Point Drift: Uses MoneyMath.add and assertIntegerMinor; no floating-point arithmetic.
 *   3. Currency Isolation: USD and NIO subtotals are computed separately; raw cross-currency addition is prohibited.
 *   4. Frozen Data Contracts: Returned summary objects are frozen.
 */

'use strict';

import defaultExpenseRepository from '../../data/repositories/ExpenseRepository';
import { CURRENCIES, DEFAULT_CATEGORIES, PERIOD_TYPES } from '../models/schemas';
import { add, assertIntegerMinor, toMajorUnits } from '../calculations/MoneyMath';
import {
  getDailyBoundary,
  getWeeklyBoundary,
  getMonthlyBoundary,
  getYearlyBoundary,
} from '../../utils/calendar';

/**
 * Aggregates a list of expenses into strictly separated USD and NIO integer minor-unit totals.
 * Prevents raw cross-currency addition by isolating USD and NIO accumulators.
 *
 * @param {Array<import('../models/schemas').Expense>} expenses - List of expense records
 * @returns {Readonly<{
 *   totalUSDMinor: number,
 *   totalNIOMinor: number,
 *   totalUSDMajor: string,
 *   totalNIOMajor: string,
 *   usdCount: number,
 *   nioCount: number,
 *   count: number
 * }>}
 */
export function aggregateByCurrency(expenses) {
  if (!Array.isArray(expenses)) {
    throw new Error('expenses must be an array.');
  }

  let totalUSDMinor = 0;
  let totalNIOMinor = 0;
  let usdCount = 0;
  let nioCount = 0;

  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') {
      throw new Error('Each expense entry must be a non-null object.');
    }

    assertIntegerMinor(expense.amount_minor);

    if (expense.currency_code === CURRENCIES.USD) {
      totalUSDMinor = add(totalUSDMinor, expense.amount_minor);
      usdCount += 1;
    } else if (expense.currency_code === CURRENCIES.NIO) {
      totalNIOMinor = add(totalNIOMinor, expense.amount_minor);
      nioCount += 1;
    } else {
      throw new Error(
        `Unsupported currency_code '${expense.currency_code}'. Expected '${CURRENCIES.USD}' or '${CURRENCIES.NIO}'.`
      );
    }
  }

  return Object.freeze({
    totalUSDMinor,
    totalNIOMinor,
    totalUSDMajor: toMajorUnits(totalUSDMinor),
    totalNIOMajor: toMajorUnits(totalNIOMinor),
    usdCount,
    nioCount,
    count: expenses.length,
  });
}

/**
 * Aggregates expenses by category with strict USD and NIO currency separation.
 * Never performs cross-currency addition; all sums use MoneyMath.add in integer minor units.
 *
 * @param {Array<import('../models/schemas').Expense>} expenses - List of expense records
 * @param {ReadonlyArray<{ id: string|number, name: string }>} [categories=DEFAULT_CATEGORIES] - Category lookup list
 * @returns {ReadonlyArray<Readonly<{
 *   categoryId: string|number,
 *   categoryName: string,
 *   totalUSDMinor: number,
 *   totalNIOMinor: number,
 *   totalUSDMajor: string,
 *   totalNIOMajor: string,
 *   usdCount: number,
 *   nioCount: number,
 *   count: number
 * }>>}
 */
export function aggregateByCategory(expenses, categories = DEFAULT_CATEGORIES) {
  if (!Array.isArray(expenses)) {
    throw new Error('expenses must be an array.');
  }

  const nameById = new Map();
  for (const cat of categories || DEFAULT_CATEGORIES) {
    if (cat && cat.id !== undefined && cat.id !== null) {
      nameById.set(String(cat.id), cat.name);
    }
  }

  const buckets = new Map();

  for (const expense of expenses) {
    if (!expense || typeof expense !== 'object') {
      throw new Error('Each expense entry must be a non-null object.');
    }

    assertIntegerMinor(expense.amount_minor);

    const catId =
      expense.category_id !== undefined && expense.category_id !== null
        ? expense.category_id
        : 7;
    const key = String(catId);

    if (!buckets.has(key)) {
      buckets.set(key, {
        categoryId: catId,
        categoryName: nameById.get(key) || 'Other',
        totalUSDMinor: 0,
        totalNIOMinor: 0,
        usdCount: 0,
        nioCount: 0,
        count: 0,
      });
    }

    const bucket = buckets.get(key);
    if (expense.currency_code === CURRENCIES.USD) {
      bucket.totalUSDMinor = add(bucket.totalUSDMinor, expense.amount_minor);
      bucket.usdCount += 1;
    } else if (expense.currency_code === CURRENCIES.NIO) {
      bucket.totalNIOMinor = add(bucket.totalNIOMinor, expense.amount_minor);
      bucket.nioCount += 1;
    } else {
      throw new Error(
        `Unsupported currency_code '${expense.currency_code}'. Expected '${CURRENCIES.USD}' or '${CURRENCIES.NIO}'.`
      );
    }
    bucket.count += 1;
  }

  const result = Array.from(buckets.values())
    .sort((a, b) => Number(a.categoryId) - Number(b.categoryId))
    .map((bucket) =>
      Object.freeze({
        ...bucket,
        totalUSDMajor: toMajorUnits(bucket.totalUSDMinor),
        totalNIOMajor: toMajorUnits(bucket.totalNIOMinor),
      })
    );

  return Object.freeze(result);
}

/**
 * Domain service for multi-period spending summaries.
 */
export class SummaryService {
  /**
   * @param {object} [expenseRepository=defaultExpenseRepository] - Repository providing getByDateRange
   */
  constructor(expenseRepository = defaultExpenseRepository) {
    this.expenseRepository = expenseRepository;
  }

  /**
   * Queries expenses within a calendar boundary and returns a frozen period summary.
   *
   * @private
   * @param {string} period - Period type from PERIOD_TYPES
   * @param {object} boundary - Calendar boundary object { startDate, endDate }
   * @returns {Promise<Readonly<object>>}
   */
  async _summarizeBoundary(period, boundary) {
    const startParam = boundary.startDate;
    const endParam = `${boundary.endDate}T23:59:59.999Z`;
    const expenses = await this.expenseRepository.getByDateRange(startParam, endParam);
    const safeExpenses = expenses || [];
    const totals = aggregateByCurrency(safeExpenses);
    const categoryBreakdown = aggregateByCategory(safeExpenses);

    return Object.freeze({
      period,
      startDate: boundary.startDate,
      endDate: boundary.endDate,
      ...totals,
      categoryBreakdown,
    });
  }

  /**
   * Calculates category-based spending totals for an explicit date range with strict USD/NIO separation.
   *
   * @param {string} startDate - Inclusive ISO date start
   * @param {string} endDate - Inclusive ISO date end
   * @param {ReadonlyArray<{ id: string|number, name: string }>} [categories=DEFAULT_CATEGORIES]
   * @returns {Promise<Readonly<object>>}
   */
  async getCategorySummary(startDate, endDate, categories = DEFAULT_CATEGORIES) {
    const expenses = (await this.expenseRepository.getByDateRange(startDate, endDate)) || [];
    const totals = aggregateByCurrency(expenses);
    const categoryBreakdown = aggregateByCategory(expenses, categories);

    return Object.freeze({
      startDate,
      endDate,
      ...totals,
      categoryBreakdown,
    });
  }

  /**
   * Calculates spending totals for a single local calendar day (00:00:00 to 23:59:59).
   * Complies with SRS FR-07.
   *
   * @param {Date|number|string} [date=new Date()] - Target local calendar date
   * @returns {Promise<Readonly<object>>}
   */
  async getDailySummary(date = new Date()) {
    const boundary = getDailyBoundary(date);
    return await this._summarizeBoundary(PERIOD_TYPES.DAILY, boundary);
  }

  /**
   * Calculates spending totals for a local calendar week (Monday 00:00 to Sunday 23:59).
   * Complies with SRS FR-08.
   *
   * @param {Date|number|string} [date=new Date()] - Any date within the target week
   * @returns {Promise<Readonly<object>>}
   */
  async getWeeklySummary(date = new Date()) {
    const boundary = getWeeklyBoundary(date);
    return await this._summarizeBoundary(PERIOD_TYPES.WEEKLY, boundary);
  }

  /**
   * Calculates spending totals for a local calendar month.
   * Complies with SRS FR-09.
   *
   * @param {number} year - Four-digit calendar year (e.g. 2026)
   * @param {number} month - 1-indexed month (1 = January, 12 = December)
   * @returns {Promise<Readonly<object>>}
   */
  async getMonthlySummary(year, month) {
    if (!Number.isInteger(year) || year < 1970 || year > 9999) {
      throw new Error(`Invalid year: ${year}. Expected an integer between 1970 and 9999.`);
    }
    if (!Number.isInteger(month) || month < 1 || month > 12) {
      throw new Error(`Invalid month: ${month}. Expected an integer between 1 and 12.`);
    }

    const referenceDate = new Date(year, month - 1, 1, 0, 0, 0, 0);
    const boundary = getMonthlyBoundary(referenceDate);
    return await this._summarizeBoundary(PERIOD_TYPES.MONTHLY, boundary);
  }

  /**
   * Calculates spending totals for a local calendar year (Jan 1 to Dec 31).
   * Complies with SRS FR-10.
   *
   * @param {number} year - Four-digit calendar year (e.g. 2026)
   * @returns {Promise<Readonly<object>>}
   */
  async getYearlySummary(year) {
    if (!Number.isInteger(year) || year < 1970 || year > 9999) {
      throw new Error(`Invalid year: ${year}. Expected an integer between 1970 and 9999.`);
    }

    const referenceDate = new Date(year, 0, 1, 0, 0, 0, 0);
    const boundary = getYearlyBoundary(referenceDate);
    return await this._summarizeBoundary(PERIOD_TYPES.YEARLY, boundary);
  }
}

export default new SummaryService();
