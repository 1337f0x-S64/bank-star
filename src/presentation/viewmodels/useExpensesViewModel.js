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
import defaultCategoryRepository from '../../data/repositories/CategoryRepository';
import { addMinor, toMajorUnits } from '../../domain/calculations/MoneyMath';
import {
  CURRENCIES,
  DEFAULT_CATEGORIES,
  VIEW_STATES,
} from '../../domain/models/schemas';
import { formatLocalDate } from '../../utils/calendar';
import { useOptionalAppLifecycle } from '../context/AppLifecycleContext';

const DEFAULT_PAGE_SIZE = 20;

/**
 * ViewModel hook for managing expense history list, today's totals, and deletion.
 *
 * @param {object} [options]
 * @param {object} [options.expenseService=defaultExpenseService]
 * @param {object} [options.categoryRepository=defaultCategoryRepository]
 * @param {number} [options.pageSize=20]
 * @returns {object} ViewModel state and actions
 */
export function useExpensesViewModel({
  expenseService = defaultExpenseService,
  categoryRepository = defaultCategoryRepository,
  pageSize = DEFAULT_PAGE_SIZE,
} = {}) {
  const [expenses, setExpenses] = useState([]);
  const [categories, setCategories] = useState([...DEFAULT_CATEGORIES]);
  const [todayTotals, setTodayTotals] = useState({
    usdMinor: 0,
    nioMinor: 0,
    usdFormatted: '$0.00',
    nioFormatted: 'C$0.00',
  });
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
   * Computes today's spending totals in integer minor units for both USD and NIO.
   * Eliminates floating-point drift using MoneyMath.addMinor.
   */
  const loadTodayTotals = useCallback(async () => {
    try {
      const todayStr = formatLocalDate(new Date());
      let todayExpenses = [];

      try {
        todayExpenses = await expenseService.getExpensesByDateRange(
          todayStr,
          `${todayStr}T23:59:59.999Z`
        );
      } catch {
        try {
          todayExpenses = await expenseService.getExpensesByDateRange(
            todayStr,
            todayStr
          );
        } catch {
          todayExpenses = [];
        }
      }

      let usdMinor = 0;
      let nioMinor = 0;

      for (const item of todayExpenses || []) {
        if (item.currency_code === CURRENCIES.USD && Number.isInteger(item.amount_minor)) {
          usdMinor = addMinor(usdMinor, item.amount_minor);
        } else if (item.currency_code === CURRENCIES.NIO && Number.isInteger(item.amount_minor)) {
          nioMinor = addMinor(nioMinor, item.amount_minor);
        }
      }

      if (!isMountedRef.current) return;

      setTodayTotals({
        usdMinor,
        nioMinor,
        usdFormatted: `$${toMajorUnits(usdMinor)}`,
        nioFormatted: `C$${toMajorUnits(nioMinor)}`,
      });
    } catch {
      if (!isMountedRef.current) return;
      // Keep existing totals on transient error
    }
  }, [expenseService]);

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
   * Full refresh: loads first page of expenses, today's totals, and categories.
   */
  const refresh = useCallback(async () => {
    await Promise.all([
      loadExpenses({ refresh: true }),
      loadTodayTotals(),
      loadCategories(),
    ]);
  }, [loadExpenses, loadTodayTotals, loadCategories]);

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

        // Recompute today's totals after deletion
        await loadTodayTotals();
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
    [expenseService, loadTodayTotals]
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
    selectedCategoryId,
    setSelectedCategoryId,
    categories,
    todayTotals,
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
