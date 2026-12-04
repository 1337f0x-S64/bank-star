/**
 * @file useIncomeViewModel.js
 * @description Reactive MVVM ViewModel for IncomeScreen managing period selection, income CRUD,
 *              real-time subscriptions to income & expense updates, and per-category income spend share.
 * @constitutional-mandates
 *   1. Reactive MVVM: Zero SQL or network calls inside JSX views; all coordination lives here.
 *   2. Integer Minor-Unit Math: Validates inputs via MoneyMath.toMinorUnits and delegates math to IncomeService.
 *   3. Lifecycle Disposal: Cleans up repository subscriptions and guards async state updates via isMountedRef.
 */

'use strict';

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import defaultIncomeService, {
  calculateIncomeCategoryBreakdown,
} from '../../domain/services/IncomeService';
import defaultIncomeRepository from '../../data/repositories/IncomeRepository';
import defaultExpenseRepository from '../../data/repositories/ExpenseRepository';
import defaultCurrencyService, {
  DEFAULT_FALLBACK_USD_TO_NIO_RATE,
} from '../../domain/services/CurrencyService';
import defaultAppSettingsRepository from '../../data/repositories/AppSettingsRepository';
import {
  CURRENCIES,
  DEFAULT_CATEGORIES,
  MAX_AMOUNT_MINOR,
  MIN_AMOUNT_MINOR,
  PERIOD_TYPES,
  VIEW_STATES,
  isValidIsoDate,
} from '../../domain/models/schemas';
import { toMajorUnits, toMinorUnits } from '../../domain/calculations/MoneyMath';
import { formatLocalDate, parseLocalDate } from '../../utils/calendar';
import {
  formatDateRangeLabel,
  stepReferenceDate,
} from './useSummaryViewModel';
import { useOptionalAppLifecycle } from '../context/AppLifecycleContext';

const FALLBACK_EXCHANGE_RATE = Object.freeze({
  from_currency: CURRENCIES.USD,
  to_currency: CURRENCIES.NIO,
  rate: DEFAULT_FALLBACK_USD_TO_NIO_RATE || 36.5,
  effective_at: null,
  isFallback: true,
});

const EMPTY_BREAKDOWN = calculateIncomeCategoryBreakdown({
  incomes: [],
  expenses: [],
  categories: DEFAULT_CATEGORIES,
  exchangeRate: FALLBACK_EXCHANGE_RATE,
  preferredCurrency: CURRENCIES.USD,
});

/**
 * ViewModel hook for IncomeScreen.
 *
 * @param {object} [options]
 * @returns {object}
 */
export function useIncomeViewModel({
  incomeService = defaultIncomeService,
  incomeRepository = defaultIncomeRepository,
  expenseRepository = defaultExpenseRepository,
  currencyService = defaultCurrencyService,
  settingsRepository = defaultAppSettingsRepository,
  initialPeriod = PERIOD_TYPES.MONTHLY,
  initialDate = new Date(),
} = {}) {
  const [activePeriod, setActivePeriodState] = useState(
    Object.values(PERIOD_TYPES).includes(initialPeriod)
      ? initialPeriod
      : PERIOD_TYPES.MONTHLY
  );
  const [referenceDate, setReferenceDate] = useState(() => parseLocalDate(initialDate));
  const [breakdown, setBreakdown] = useState(() => ({
    period: activePeriod,
    startDate: '',
    endDate: '',
    incomes: [],
    ...EMPTY_BREAKDOWN,
  }));
  const [preferredCurrency, setPreferredCurrency] = useState(CURRENCIES.USD);
  const [screenState, setScreenState] = useState(VIEW_STATES.LOADING);
  const [errorMessage, setErrorMessage] = useState(null);
  const [statusMessage, setStatusMessage] = useState(null);

  // Add / Edit Income Form State
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingIncome, setEditingIncome] = useState(null);
  const [currency, setCurrency] = useState(CURRENCIES.USD);
  const [amountInput, setAmountInput] = useState('');
  const [sourceInput, setSourceInput] = useState('');
  const [incomeDate, setIncomeDate] = useState(() => formatLocalDate(new Date()));
  const [amountError, setAmountError] = useState(null);
  const [dateError, setDateError] = useState(null);
  const [formError, setFormError] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const isMountedRef = useRef(true);
  const lifecycle = useOptionalAppLifecycle();
  const resumeCount = lifecycle?.resumeCount ?? 0;
  const lastResumeCountRef = useRef(resumeCount);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  /**
   * Loads incomes, expenses, categories, exchange rate, and preferred currency for the active period.
   */
  const loadBreakdown = useCallback(async () => {
    try {
      const [fetchedRate, savedCurrency] = await Promise.all([
        typeof currencyService?.getLatestRate === 'function'
          ? currencyService.getLatestRate(CURRENCIES.USD, CURRENCIES.NIO).catch(() => null)
          : Promise.resolve(null),
        typeof settingsRepository?.getPreferredCurrency === 'function'
          ? settingsRepository.getPreferredCurrency().catch(() => CURRENCIES.USD)
          : Promise.resolve(CURRENCIES.USD),
      ]);

      const effectiveRate =
        fetchedRate && typeof fetchedRate.rate === 'number' && fetchedRate.rate > 0
          ? { ...fetchedRate, isFallback: false }
          : FALLBACK_EXCHANGE_RATE;
      const safePreferred =
        savedCurrency === CURRENCIES.NIO ? CURRENCIES.NIO : CURRENCIES.USD;

      const result = await incomeService.getPeriodIncomeBreakdown({
        period: activePeriod,
        referenceDate,
        exchangeRate: effectiveRate,
        preferredCurrency: safePreferred,
      });

      if (!isMountedRef.current) return;

      setPreferredCurrency(safePreferred);
      if (result) {
        setBreakdown(result);
      }
      setErrorMessage(null);
      setScreenState(VIEW_STATES.SUCCESS);
    } catch (error) {
      if (!isMountedRef.current) return;
      setErrorMessage(error?.message || 'Failed to load income and category breakdown.');
      setScreenState(VIEW_STATES.ERROR);
    }
  }, [
    activePeriod,
    referenceDate,
    incomeService,
    currencyService,
    settingsRepository,
  ]);

  // Recalculate when period or referenceDate changes
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadBreakdown();
      }
    });
    return () => {
      active = false;
    };
  }, [loadBreakdown]);

  // Subscribe to both income and expense repository updates
  useEffect(() => {
    const unsubIncome =
      incomeRepository && typeof incomeRepository.subscribe === 'function'
        ? incomeRepository.subscribe(() => {
            loadBreakdown();
          })
        : null;
    const unsubExpense =
      expenseRepository && typeof expenseRepository.subscribe === 'function'
        ? expenseRepository.subscribe(() => {
            loadBreakdown();
          })
        : null;

    return () => {
      if (typeof unsubIncome === 'function') {
        unsubIncome();
      }
      if (typeof unsubExpense === 'function') {
        unsubExpense();
      }
    };
  }, [incomeRepository, expenseRepository, loadBreakdown]);

  // Refresh when app returns from background
  useEffect(() => {
    if (resumeCount <= lastResumeCountRef.current) {
      return undefined;
    }
    lastResumeCountRef.current = resumeCount;
    let active = true;
    Promise.resolve().then(() => {
      if (active && isMountedRef.current) {
        loadBreakdown();
      }
    });
    return () => {
      active = false;
    };
  }, [resumeCount, loadBreakdown]);

  const setActivePeriod = useCallback((period) => {
    if (Object.values(PERIOD_TYPES).includes(period)) {
      setActivePeriodState(period);
    }
  }, []);

  const goToPreviousPeriod = useCallback(() => {
    setReferenceDate((prev) => stepReferenceDate(prev, activePeriod, -1));
  }, [activePeriod]);

  const goToNextPeriod = useCallback(() => {
    setReferenceDate((prev) => stepReferenceDate(prev, activePeriod, 1));
  }, [activePeriod]);

  const goToCurrentPeriod = useCallback(() => {
    setReferenceDate(parseLocalDate(new Date()));
  }, []);

  const dateRangeLabel = useMemo(
    () => formatDateRangeLabel(breakdown.startDate, breakdown.endDate),
    [breakdown.startDate, breakdown.endDate]
  );

  const openAddForm = useCallback(() => {
    setEditingIncome(null);
    setCurrency(preferredCurrency);
    setAmountInput('');
    setSourceInput('');
    setIncomeDate(formatLocalDate(new Date()));
    setAmountError(null);
    setDateError(null);
    setFormError(null);
    setStatusMessage(null);
    setIsFormOpen(true);
  }, [preferredCurrency]);

  const openEditForm = useCallback((income) => {
    if (!income) return;
    setEditingIncome(income);
    setCurrency(income.currency_code === CURRENCIES.NIO ? CURRENCIES.NIO : CURRENCIES.USD);
    setAmountInput(
      Number.isInteger(income.amount_minor) ? toMajorUnits(income.amount_minor) : ''
    );
    setSourceInput(income.source || '');
    setIncomeDate(
      typeof income.income_date === 'string' && income.income_date.length >= 10
        ? income.income_date.slice(0, 10)
        : formatLocalDate(new Date())
    );
    setAmountError(null);
    setDateError(null);
    setFormError(null);
    setStatusMessage(null);
    setIsFormOpen(true);
  }, []);

  const closeForm = useCallback(() => {
    setIsFormOpen(false);
    setEditingIncome(null);
    setAmountError(null);
    setDateError(null);
    setFormError(null);
  }, []);

  /**
   * Validates and persists a new or updated income entry in integer minor units.
   *
   * @returns {Promise<boolean>}
   */
  const saveIncome = useCallback(async () => {
    setAmountError(null);
    setDateError(null);
    setFormError(null);
    setStatusMessage(null);

    const trimmedAmount = typeof amountInput === 'string' ? amountInput.trim() : '';
    let amountMinor;
    if (!trimmedAmount) {
      setAmountError('Please enter an income amount.');
      return false;
    }

    try {
      amountMinor = toMinorUnits(trimmedAmount);
    } catch {
      setAmountError('Enter a valid positive number (e.g., 1500.00).');
      return false;
    }

    if (!Number.isInteger(amountMinor) || amountMinor < MIN_AMOUNT_MINOR) {
      setAmountError('Income amount must be greater than 0.');
      return false;
    }
    if (amountMinor > MAX_AMOUNT_MINOR) {
      setAmountError(`Amount cannot exceed ${toMajorUnits(MAX_AMOUNT_MINOR)}.`);
      return false;
    }

    const trimmedDate = typeof incomeDate === 'string' ? incomeDate.trim() : '';
    if (!trimmedDate || !isValidIsoDate(trimmedDate)) {
      setDateError('Enter a valid date (YYYY-MM-DD).');
      return false;
    }

    setIsSaving(true);
    try {
      const payload = {
        amount_minor: amountMinor,
        currency_code: currency === CURRENCIES.NIO ? CURRENCIES.NIO : CURRENCIES.USD,
        income_date: trimmedDate,
        source: typeof sourceInput === 'string' ? sourceInput.trim() : '',
      };

      if (editingIncome && editingIncome.id) {
        await incomeService.updateIncome(editingIncome.id, payload);
        if (!isMountedRef.current) return true;
        setStatusMessage('Income updated.');
      } else {
        await incomeService.createIncome(payload);
        if (!isMountedRef.current) return true;
        setStatusMessage('Income saved.');
      }

      setIsFormOpen(false);
      setEditingIncome(null);
      await loadBreakdown();
      return true;
    } catch (err) {
      if (!isMountedRef.current) return false;
      setFormError(err instanceof Error ? err.message : 'Failed to save income.');
      return false;
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  }, [
    amountInput,
    currency,
    incomeDate,
    sourceInput,
    editingIncome,
    incomeService,
    loadBreakdown,
  ]);

  /**
   * Deletes an income entry with matching confirmationId.
   *
   * @param {string|number} id
   * @returns {Promise<boolean>}
   */
  const deleteIncome = useCallback(
    async (id) => {
      if (!id) return false;
      setIsDeleting(true);
      try {
        await incomeService.deleteIncome(id, id);
        if (!isMountedRef.current) return true;
        setStatusMessage('Income deleted.');
        await loadBreakdown();
        return true;
      } catch (err) {
        if (!isMountedRef.current) return false;
        setErrorMessage(err instanceof Error ? err.message : 'Failed to delete income.');
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsDeleting(false);
        }
      }
    },
    [incomeService, loadBreakdown]
  );

  return {
    activePeriod,
    setActivePeriod,
    referenceDate,
    dateRangeLabel,
    goToPreviousPeriod,
    goToNextPeriod,
    goToCurrentPeriod,
    breakdown,
    incomes: breakdown.incomes || [],
    categoryAllocations: breakdown.categoryAllocations || [],
    preferredCurrency,
    screenState,
    setScreenState,
    errorMessage,
    statusMessage,
    isFormOpen,
    editingIncome,
    currency,
    setCurrency,
    amountInput,
    setAmountInput,
    sourceInput,
    setSourceInput,
    incomeDate,
    setIncomeDate,
    amountError,
    dateError,
    formError,
    isSaving,
    isDeleting,
    openAddForm,
    openEditForm,
    closeForm,
    saveIncome,
    deleteIncome,
    refresh: loadBreakdown,
  };
}

export default useIncomeViewModel;
