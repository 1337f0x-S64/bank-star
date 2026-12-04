/**
 * @file useExpensesViewModel.js
 * @description ViewModel for expense listing, pagination, today's totals, and deletion coordination.
 * @standards SRS Alignment: FR-03 (View), FR-05 (Delete), FR-06 (Date filtering), Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Zero database or network logic in UI views; all data fetching lives here.
 *   2. Integer Minor-Unit Math: All monetary calculations (today's subtotals) strictly use integer minor units (cents / centavos).
 *   3. Defensive Safety: Runtime type validation, fail-safe fallbacks, try/catch on every async call.
 *   4. Lifecycle Disposal: isMountedRef guards against memory leaks and unmounted state updates.
 */

'use strict';

import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import defaultExpenseService from '../../domain/services/ExpenseService';
import defaultIncomeService from '../../domain/services/IncomeService';
import defaultCategoryRepository from '../../data/repositories/CategoryRepository';
import defaultCurrencyService, {
  DEFAULT_FALLBACK_USD_TO_NIO_RATE,
  combineDualCurrencyTotals,
} from '../../domain/services/CurrencyService';
import defaultAppSettingsRepository from '../../data/repositories/AppSettingsRepository';
import { addMinor, toMajorUnits } from '../../domain/calculations/MoneyMath';
import {
  CURRENCIES,
  DEFAULT_CATEGORIES,
  PERIOD_TYPES,
  VIEW_STATES,
} from '../../domain/models/schemas';
import { formatLocalDate } from '../../utils/calendar';
import { useOptionalAppLifecycle } from '../context/AppLifecycleContext';

const DEFAULT_PAGE_SIZE = 20;

const FALLBACK_EXCHANGE_RATE = Object.freeze({
  from_currency: CURRENCIES.USD,
  to_currency: CURRENCIES.NIO,
  rate: DEFAULT_FALLBACK_USD_TO_NIO_RATE || 36.5,
  effective_at: null,
  isFallback: true,
});

/**
 * Aggregates a list of expenses into separated USD/NIO totals plus combined overall totals
 * strictly in integer minor units.
 *
 * @param {Array<object>} items
 * @param {object} exchangeRate
 * @param {'USD'|'NIO'} preferredCurrency
 * @returns {object}
 */
function buildTotalsSummary(items, exchangeRate, preferredCurrency) {
  let usdMinor = 0;
  let nioMinor = 0;

  for (const item of items || []) {
    if (item?.currency_code === CURRENCIES.USD && Number.isInteger(item.amount_minor)) {
      usdMinor = addMinor(usdMinor, item.amount_minor);
    } else if (item?.currency_code === CURRENCIES.NIO && Number.isInteger(item.amount_minor)) {
      nioMinor = addMinor(nioMinor, item.amount_minor);
    }
  }

  const usdFormatted = `$${toMajorUnits(usdMinor)}`;
  const nioFormatted = `C$${toMajorUnits(nioMinor)}`;
  const combined =
    typeof combineDualCurrencyTotals === 'function'
      ? combineDualCurrencyTotals(usdMinor, nioMinor, exchangeRate)
      : null;

  const isNioPrimary = preferredCurrency === CURRENCIES.NIO;
  const combinedUsdFormatted = combined?.totalUSDFormatted || usdFormatted;
  const combinedNioFormatted = combined?.totalNIOFormatted || nioFormatted;

  return {
    usdMinor,
    nioMinor,
    usdFormatted,
    nioFormatted,
    combinedUsdMinor: combined?.totalUSDMinor ?? usdMinor,
    combinedNioMinor: combined?.totalNIOMinor ?? nioMinor,
    combinedUsdFormatted,
    combinedNioFormatted,
    overallFormatted: isNioPrimary ? combinedNioFormatted : combinedUsdFormatted,
    overallAltFormatted: isNioPrimary ? combinedUsdFormatted : combinedNioFormatted,
    preferredCurrency: isNioPrimary ? CURRENCIES.NIO : CURRENCIES.USD,
    rateLabel: combined?.rateLabel || `1 USD = ${(exchangeRate?.rate || 36.5).toFixed(2)} NIO`,
    isFallbackRate: Boolean(combined?.isFallback ?? exchangeRate?.isFallback),
    count: Array.isArray(items) ? items.length : 0,
  };
}

/**
 * ViewModel hook for managing expense history list, today's totals, and deletion.
 *
 * @param {object} [options]
 * @param {object} [options.expenseService=defaultExpenseService]
 * @param {object} [options.categoryRepository=defaultCategoryRepository]
 * @param {object} [options.currencyService=defaultCurrencyService]
 * @param {object} [options.settingsRepository=defaultAppSettingsRepository]
 * @param {number} [options.pageSize=20]
 * @returns {object} ViewModel state and actions
 */
export function useExpensesViewModel({
  expenseService = defaultExpenseService,
  incomeService = defaultIncomeService,
  categoryRepository = defaultCategoryRepository,
  currencyService = defaultCurrencyService,
  settingsRepository = defaultAppSettingsRepository,
  pageSize = DEFAULT_PAGE_SIZE,
} = {}) {
  const [expenses, setExpenses] = useState([]);
  const [todayExpenses, setTodayExpenses] = useState([]);
  const [categories, setCategories] = useState([...DEFAULT_CATEGORIES]);
  const [activeExchangeRate, setActiveExchangeRate] = useState(FALLBACK_EXCHANGE_RATE);
  const [preferredCurrency, setPreferredCurrency] = useState(CURRENCIES.USD);
  const [monthlyIncomeSummary, setMonthlyIncomeSummary] = useState(null);
  const [screenState, setScreenState] = useState(VIEW_STATES.SUCCESS);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState(null);

  const filteredExpenses = useMemo(() => {
    if (selectedCategoryId === null || selectedCategoryId === undefined) {
      return expenses;
    }
    return expenses.filter(
      (item) => String(item.category_id ?? 7) === String(selectedCategoryId)
    );
  }, [expenses, selectedCategoryId]);

  const isMountedRef = useRef(true);
  const countRef = useRef(0);
  const activeExchangeRateRef = useRef(FALLBACK_EXCHANGE_RATE);
  const preferredCurrencyRef = useRef(CURRENCIES.USD);
  const lifecycle = useOptionalAppLifecycle();
  const resumeCount = lifecycle?.resumeCount ?? 0;
  const lastResumeCountRef = useRef(resumeCount);

  /**
   * Helper to look up a category display name from ID.
   */
  const getCategoryName = useCallback(
    (categoryId) => {
      if (categoryId === null || categoryId === undefined) {
        return 'Other';
      }
      const found = categories.find((c) => String(c.id) === String(categoryId));
      return found ? found.name : 'Other';
    },
    [categories]
  );

  /**
   * Loads categories from the repository with static fallback.
   */
  const loadCategories = useCallback(async () => {
    try {
      const list = await categoryRepository.getAll();
      if (!isMountedRef.current) return;
      if (Array.isArray(list) && list.length > 0) {
        setCategories(list);
      } else {
        setCategories([...DEFAULT_CATEGORIES]);
      }
    } catch {
      if (!isMountedRef.current) return;
      setCategories([...DEFAULT_CATEGORIES]);
    }
  }, [categoryRepository]);

  /**
   * Loads cached USD -> NIO exchange rate and preferred currency safely with offline fallbacks.
   */
  const loadConversionPreferences = useCallback(async () => {
    try {
      const [cachedRate, savedCurrency] = await Promise.all([
        typeof currencyService?.getLatestRate === 'function'
          ? currencyService.getLatestRate(CURRENCIES.USD, CURRENCIES.NIO).catch(() => null)
          : Promise.resolve(null),
        typeof settingsRepository?.getPreferredCurrency === 'function'
          ? settingsRepository.getPreferredCurrency().catch(() => CURRENCIES.USD)
          : Promise.resolve(CURRENCIES.USD),
      ]);

      if (!isMountedRef.current) return { effectiveRate: FALLBACK_EXCHANGE_RATE, prefCurrency: CURRENCIES.USD };

      const effectiveRate =
        cachedRate && typeof cachedRate.rate === 'number' && cachedRate.rate > 0
          ? { ...cachedRate, isFallback: false }
          : FALLBACK_EXCHANGE_RATE;
      const prefCurrency =
        savedCurrency === CURRENCIES.NIO ? CURRENCIES.NIO : CURRENCIES.USD;

      activeExchangeRateRef.current = effectiveRate;
      preferredCurrencyRef.current = prefCurrency;

      setActiveExchangeRate((prev) => {
        if (
          prev.rate === effectiveRate.rate &&
          prev.from_currency === effectiveRate.from_currency &&
          prev.to_currency === effectiveRate.to_currency &&
          prev.effective_at === effectiveRate.effective_at &&
          prev.isFallback === effectiveRate.isFallback
        ) {
          return prev;
        }
        return effectiveRate;
      });
      setPreferredCurrency(prefCurrency);
      return { effectiveRate, prefCurrency };
    } catch {
      if (!isMountedRef.current) return { effectiveRate: FALLBACK_EXCHANGE_RATE, prefCurrency: CURRENCIES.USD };
      activeExchangeRateRef.current = FALLBACK_EXCHANGE_RATE;
      preferredCurrencyRef.current = CURRENCIES.USD;
      setActiveExchangeRate(FALLBACK_EXCHANGE_RATE);
      setPreferredCurrency(CURRENCIES.USD);
      return { effectiveRate: FALLBACK_EXCHANGE_RATE, prefCurrency: CURRENCIES.USD };
    }
  }, [currencyService, settingsRepository]);

  /**
   * Loads current month's income vs. category spending summary safely for Dashboard.
   */
  const loadMonthlyIncomeOverview = useCallback(
    async (
      effectiveRate = activeExchangeRateRef.current,
      prefCurrency = preferredCurrencyRef.current
    ) => {
      try {
        if (typeof incomeService?.getPeriodIncomeBreakdown !== 'function') {
          return;
        }
        const summary = await incomeService.getPeriodIncomeBreakdown({
          period: PERIOD_TYPES.MONTHLY,
          referenceDate: new Date(),
          exchangeRate: effectiveRate,
          preferredCurrency: prefCurrency,
        });
        if (!isMountedRef.current) return;
        setMonthlyIncomeSummary(summary || null);
      } catch {
        // Keep existing or null overview silently when incomes table / DB is unavailable
      }
    },
    [incomeService]
  );

  /**
   * Loads today's expenses for Dashboard totals calculation.
   */
  const loadTodayTotals = useCallback(async () => {
    try {
      const todayStr = formatLocalDate(new Date());
      let todayRows = [];

      try {
        todayRows = await expenseService.getExpensesByDateRange(
          todayStr,
          `${todayStr}T23:59:59.999Z`
        );
      } catch {
        try {
          todayRows = await expenseService.getExpensesByDateRange(
            todayStr,
            todayStr
          );
        } catch {
          todayRows = [];
        }
      }

      if (!isMountedRef.current) return;
      setTodayExpenses(Array.isArray(todayRows) ? todayRows : []);
    } catch {
      if (!isMountedRef.current) return;
      // Keep existing totals on transient error
    }
  }, [expenseService]);

  const todayTotals = useMemo(
    () => buildTotalsSummary(todayExpenses, activeExchangeRate, preferredCurrency),
    [todayExpenses, activeExchangeRate, preferredCurrency]
  );

  const filteredTotals = useMemo(
    () => buildTotalsSummary(filteredExpenses, activeExchangeRate, preferredCurrency),
    [filteredExpenses, activeExchangeRate, preferredCurrency]
  );

  /**
   * Loads chronological expenses with pagination support.
   */
  const loadExpenses = useCallback(
    async ({ refresh = false } = {}) => {
      if (refresh) {
        setIsRefreshing(true);
      } else {
        setIsLoadingMore(true);
      }
      setErrorMessage(null);

      try {
        const offset = refresh ? 0 : countRef.current;
        const result = await expenseService.getAllExpenses(pageSize, offset);

        if (!isMountedRef.current) return;

        const safeResult = Array.isArray(result) ? result : [];

        if (refresh) {
          countRef.current = safeResult.length;
          setExpenses(safeResult);
          setHasMore(safeResult.length >= pageSize);
        } else {
          setExpenses((prev) => {
            const existingIds = new Set(prev.map((e) => String(e.id)));
            const deduplicated = safeResult.filter(
              (e) => !existingIds.has(String(e.id))
            );
            const combined = [...prev, ...deduplicated];
            countRef.current = combined.length;
            return combined;
          });
          setHasMore(safeResult.length >= pageSize);
        }

        setScreenState(VIEW_STATES.SUCCESS);
      } catch (err) {
        if (!isMountedRef.current) return;
        const msg =
          err instanceof Error ? err.message : 'Failed to retrieve expenses.';
        setErrorMessage(msg);
        if (countRef.current === 0) {
          setScreenState(VIEW_STATES.ERROR);
        }
      } finally {
        if (isMountedRef.current) {
          setIsRefreshing(false);
          setIsLoadingMore(false);
        }
      }
    },
    [expenseService, pageSize]
  );

  /**
   * Full refresh: loads first page of expenses, today's totals, categories, and conversion rate.
   */
  const refresh = useCallback(async () => {
    const [, , , prefs] = await Promise.all([
      loadExpenses({ refresh: true }),
      loadTodayTotals(),
      loadCategories(),
      loadConversionPreferences(),
    ]);
    await loadMonthlyIncomeOverview(prefs?.effectiveRate, prefs?.prefCurrency);
  }, [loadExpenses, loadTodayTotals, loadCategories, loadConversionPreferences, loadMonthlyIncomeOverview]);

  /**
   * Pagination: loads next page if more items are available.
   */
  const loadMore = useCallback(async () => {
    if (isLoadingMore || isRefreshing || !hasMore) {
      return;
    }
    await loadExpenses({ refresh: false });
  }, [isLoadingMore, isRefreshing, hasMore, loadExpenses]);

  /**
   * Deletes an expense with mandatory confirmation matching ID.
   * Complies with SRS FR-05 and updates UI instantly.
   *
   * @param {string|number} id - Target expense ID
   * @returns {Promise<boolean>} True if deleted successfully
   */
  const deleteExpense = useCallback(
    async (id) => {
      if (!id) return false;
      setIsDeleting(true);

      try {
        // Enforce matching confirmationId per SRS FR-05 mandate
        await expenseService.deleteExpense(id, id);

        if (!isMountedRef.current) return true;

        // Instant UI update (Acceptance Criteria)
        setExpenses((prev) => {
          const updated = prev.filter((item) => String(item.id) !== String(id));
          countRef.current = updated.length;
          return updated;
        });

        // Recompute today's totals and monthly income overview after deletion
        await Promise.all([loadTodayTotals(), loadMonthlyIncomeOverview()]);
        return true;
      } catch (err) {
        if (!isMountedRef.current) return false;
        const msg =
          err instanceof Error ? err.message : 'Failed to delete expense.';
        setErrorMessage(msg);
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsDeleting(false);
        }
      }
    },
    [expenseService, loadTodayTotals, loadMonthlyIncomeOverview]
  );

  /**
   * Component lifecycle: track mount status and abort pending work on unmount.
   */
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * Refresh dataset whenever root AppLifecycleProvider signals a foreground resume.
   */
  useEffect(() => {
    if (resumeCount <= lastResumeCountRef.current) {
      return undefined;
    }
    lastResumeCountRef.current = resumeCount;
    let active = true;
    Promise.resolve().then(() => {
      if (active && isMountedRef.current) {
        refresh();
      }
    });
    return () => {
      active = false;
    };
  }, [resumeCount, refresh]);

  return {
    expenses,
    filteredExpenses,
    filteredTotals,
    selectedCategoryId,
    setSelectedCategoryId,
    categories,
    todayTotals,
    monthlyIncomeSummary,
    preferredCurrency,
    screenState,
    setScreenState,
    isRefreshing,
    isLoadingMore,
    hasMore,
    isDeleting,
    errorMessage,
    refresh,
    loadMore,
    deleteExpense,
    getCategoryName,
  };
}

export default useExpensesViewModel;
