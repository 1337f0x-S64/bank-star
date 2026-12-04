/**
 * @file useSummaryViewModel.js
 * @description ViewModel for ReportsScreen managing period selection, date stepping,
 *              real-time database change subscriptions, and dual-currency summary state.
 * @standards SRS Alignment: FR-07, FR-08, FR-09, FR-10, FR-11, FR-12, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Zero SQL or repository queries in JSX views; all data coordination lives here.
 *   2. Integer Minor-Unit Math: Subtotals strictly remain integer minor units; zero floating-point drift.
 *   3. Currency Isolation: USD and NIO subtotals remain strictly separated; optional combined conversion
 *      only occurs when an explicit saved exchange rate is supplied.
 *   4. Lifecycle Disposal: Unsubscribes from repository listeners and guards async updates with isMountedRef.
 */

'use strict';

import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import defaultSummaryService from '../../domain/services/SummaryService';
import defaultExpenseRepository from '../../data/repositories/ExpenseRepository';
import defaultCurrencyService, {
  DEFAULT_FALLBACK_USD_TO_NIO_RATE,
  combineDualCurrencyTotals,
} from '../../domain/services/CurrencyService';
import defaultAppSettingsRepository from '../../data/repositories/AppSettingsRepository';
import { PERIOD_TYPES, VIEW_STATES, CURRENCIES } from '../../domain/models/schemas';
import { toMajorUnits } from '../../domain/calculations/MoneyMath';
import { parseLocalDate } from '../../utils/calendar';
import { useOptionalAppLifecycle } from '../context/AppLifecycleContext';

const FALLBACK_EXCHANGE_RATE = Object.freeze({
  from_currency: CURRENCIES.USD,
  to_currency: CURRENCIES.NIO,
  rate: DEFAULT_FALLBACK_USD_TO_NIO_RATE || 36.5,
  effective_at: null,
  isFallback: true,
});

const MONTH_NAMES_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/**
 * Formats a 'YYYY-MM-DD' local date string as 'Mon D, YYYY' (e.g., 'Nov 23, 2026').
 *
 * @param {string} isoDateStr
 * @returns {string}
 */
export function formatDisplayDate(isoDateStr) {
  if (!isoDateStr || typeof isoDateStr !== 'string') {
    return '';
  }
  const d = parseLocalDate(isoDateStr);
  return `${MONTH_NAMES_SHORT[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;
}

/**
 * Formats a period's startDate and endDate into a human-readable header string.
 *
 * @param {string} startDate - 'YYYY-MM-DD'
 * @param {string} endDate - 'YYYY-MM-DD'
 * @returns {string}
 */
export function formatDateRangeLabel(startDate, endDate) {
  if (!startDate || !endDate) {
    return '';
  }
  if (startDate === endDate) {
    return formatDisplayDate(startDate);
  }
  return `${formatDisplayDate(startDate)} — ${formatDisplayDate(endDate)}`;
}

/**
 * Computes the next or previous reference Date for a given period and step direction (-1 or +1).
 *
 * @param {Date} currentDate
 * @param {string} period - One of PERIOD_TYPES
 * @param {-1|1} direction
 * @returns {Date}
 */
export function stepReferenceDate(currentDate, period, direction) {
  const d = parseLocalDate(currentDate);
  const step = direction >= 0 ? 1 : -1;

  if (period === PERIOD_TYPES.DAILY) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + step, 0, 0, 0, 0);
  }
  if (period === PERIOD_TYPES.WEEKLY) {
    return new Date(d.getFullYear(), d.getMonth(), d.getDate() + step * 7, 0, 0, 0, 0);
  }
  if (period === PERIOD_TYPES.MONTHLY) {
    return new Date(d.getFullYear(), d.getMonth() + step, 1, 0, 0, 0, 0);
  }
  if (period === PERIOD_TYPES.YEARLY) {
    return new Date(d.getFullYear() + step, 0, 1, 0, 0, 0, 0);
  }
  return d;
}

/**
 * Computes an optional combined converted total using an explicit saved ExchangeRate.
 * Returns null if no valid positive exchange rate is available.
 *
 * @param {number} totalUSDMinor
 * @param {number} totalNIOMinor
 * @param {object|null} exchangeRate - { rate, from_currency, to_currency, effective_at }
 * @returns {object|null}
 */
export function computeConvertedTotal(totalUSDMinor, totalNIOMinor, exchangeRate) {
  if (typeof combineDualCurrencyTotals === 'function') {
    return combineDualCurrencyTotals(totalUSDMinor, totalNIOMinor, exchangeRate);
  }
  return null;
}

/**
 * ViewModel hook for ReportsScreen.
 *
 * @param {object} [options]
 * @param {object} [options.summaryService=defaultSummaryService]
 * @param {object} [options.expenseRepository=defaultExpenseRepository]
 * @param {object} [options.currencyService=defaultCurrencyService]
 * @param {object} [options.settingsRepository=defaultAppSettingsRepository]
 * @param {string} [options.initialPeriod=PERIOD_TYPES.DAILY]
 * @param {Date|string} [options.initialDate]
 * @param {object|null} [options.activeExchangeRate=null]
 * @returns {object} Reactive state and command handlers
 */
export function useSummaryViewModel({
  summaryService = defaultSummaryService,
  expenseRepository = defaultExpenseRepository,
  currencyService = defaultCurrencyService,
  settingsRepository = defaultAppSettingsRepository,
  initialPeriod = PERIOD_TYPES.DAILY,
  initialDate = new Date(),
  activeExchangeRate = null,
} = {}) {
  const [activePeriod, setActivePeriodState] = useState(
    Object.values(PERIOD_TYPES).includes(initialPeriod) ? initialPeriod : PERIOD_TYPES.DAILY
  );
  const [referenceDate, setReferenceDate] = useState(() => parseLocalDate(initialDate));
  const [summary, setSummary] = useState({
    period: activePeriod,
    startDate: '',
    endDate: '',
    totalUSDMinor: 0,
    totalNIOMinor: 0,
    totalUSDMajor: '0.00',
    totalNIOMajor: '0.00',
    usdCount: 0,
    nioCount: 0,
    count: 0,
  });
  const [screenState, setScreenState] = useState(VIEW_STATES.LOADING);
  const [errorMessage, setErrorMessage] = useState(null);
  const [loadedExchangeRate, setLoadedExchangeRate] = useState(FALLBACK_EXCHANGE_RATE);
  const [preferredCurrency, setPreferredCurrency] = useState(CURRENCIES.USD);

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
   * Fetches and aggregates the summary for the current activePeriod and referenceDate.
   */
  const loadSummary = useCallback(async () => {
    try {
      const ratePromise =
        activeExchangeRate
          ? Promise.resolve(activeExchangeRate)
          : typeof currencyService?.getLatestRate === 'function'
          ? currencyService.getLatestRate(CURRENCIES.USD, CURRENCIES.NIO).catch(() => null)
          : Promise.resolve(null);

      const prefPromise =
        typeof settingsRepository?.getPreferredCurrency === 'function'
          ? settingsRepository.getPreferredCurrency().catch(() => CURRENCIES.USD)
          : Promise.resolve(CURRENCIES.USD);

      let summaryPromise;
      if (activePeriod === PERIOD_TYPES.DAILY) {
        summaryPromise = summaryService.getDailySummary(referenceDate);
      } else if (activePeriod === PERIOD_TYPES.WEEKLY) {
        summaryPromise = summaryService.getWeeklySummary(referenceDate);
      } else if (activePeriod === PERIOD_TYPES.MONTHLY) {
        summaryPromise = summaryService.getMonthlySummary(
          referenceDate.getFullYear(),
          referenceDate.getMonth() + 1
        );
      } else if (activePeriod === PERIOD_TYPES.YEARLY) {
        summaryPromise = summaryService.getYearlySummary(referenceDate.getFullYear());
      } else {
        summaryPromise = Promise.resolve(null);
      }

      const [result, fetchedRate, savedCurrency] = await Promise.all([
        summaryPromise,
        ratePromise,
        prefPromise,
      ]);

      if (!isMountedRef.current) return;

      if (fetchedRate && typeof fetchedRate.rate === 'number' && fetchedRate.rate > 0) {
        setLoadedExchangeRate(fetchedRate);
      } else {
        setLoadedExchangeRate(FALLBACK_EXCHANGE_RATE);
      }
      setPreferredCurrency(
        savedCurrency === CURRENCIES.NIO ? CURRENCIES.NIO : CURRENCIES.USD
      );

      setErrorMessage(null);
      if (result) {
        setSummary(result);
      }
      setScreenState(VIEW_STATES.SUCCESS);
    } catch (error) {
      if (!isMountedRef.current) return;
      setErrorMessage(error?.message || 'Failed to calculate period summary.');
      setScreenState(VIEW_STATES.ERROR);
    }
  }, [activePeriod, referenceDate, summaryService, activeExchangeRate, currencyService, settingsRepository]);

  // Recalculate immediately when activePeriod or referenceDate changes
  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active) {
        loadSummary();
      }
    });
    return () => {
      active = false;
    };
  }, [loadSummary]);

  // Subscribe to database updates when an expense is added, modified, or deleted
  useEffect(() => {
    if (!expenseRepository || typeof expenseRepository.subscribe !== 'function') {
      return undefined;
    }
    const unsubscribe = expenseRepository.subscribe(() => {
      loadSummary();
    });
    return () => {
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [expenseRepository, loadSummary]);

  // Refresh active summary dataset when root provider signals foreground resume
  useEffect(() => {
    if (resumeCount <= lastResumeCountRef.current) {
      return undefined;
    }
    lastResumeCountRef.current = resumeCount;
    let active = true;
    Promise.resolve().then(() => {
      if (active && isMountedRef.current) {
        loadSummary();
      }
    });
    return () => {
      active = false;
    };
  }, [resumeCount, loadSummary]);

  /**
   * Updates the active period selector (Day, Week, Month, Year).
   *
   * @param {string} period
   */
  const setActivePeriod = useCallback((period) => {
    if (Object.values(PERIOD_TYPES).includes(period)) {
      setActivePeriodState(period);
    }
  }, []);

  /**
   * Steps backward by one period unit (1 day, 1 week, 1 month, or 1 year).
   */
  const goToPreviousPeriod = useCallback(() => {
    setReferenceDate((prev) => stepReferenceDate(prev, activePeriod, -1));
  }, [activePeriod]);

  /**
   * Steps forward by one period unit (1 day, 1 week, 1 month, or 1 year).
   */
  const goToNextPeriod = useCallback(() => {
    setReferenceDate((prev) => stepReferenceDate(prev, activePeriod, 1));
  }, [activePeriod]);

  /**
   * Resets referenceDate back to today.
   */
  const goToCurrentPeriod = useCallback(() => {
    setReferenceDate(parseLocalDate(new Date()));
  }, []);

  const dateRangeLabel = useMemo(
    () => formatDateRangeLabel(summary.startDate, summary.endDate),
    [summary.startDate, summary.endDate]
  );

  const usdFormatted = useMemo(
    () => `$${summary.totalUSDMajor || toMajorUnits(summary.totalUSDMinor || 0)}`,
    [summary.totalUSDMajor, summary.totalUSDMinor]
  );

  const nioFormatted = useMemo(
    () => `C$${summary.totalNIOMajor || toMajorUnits(summary.totalNIOMinor || 0)}`,
    [summary.totalNIOMajor, summary.totalNIOMinor]
  );

  const effectiveExchangeRate = activeExchangeRate || loadedExchangeRate;

  const convertedSummary = useMemo(
    () =>
      computeConvertedTotal(
        summary.totalUSDMinor || 0,
        summary.totalNIOMinor || 0,
        effectiveExchangeRate
      ),
    [summary.totalUSDMinor, summary.totalNIOMinor, effectiveExchangeRate]
  );

  const categoryBreakdown = useMemo(
    () => (Array.isArray(summary.categoryBreakdown) ? summary.categoryBreakdown : []),
    [summary.categoryBreakdown]
  );

  const chartData = useMemo(() => {
    const usdItems = categoryBreakdown.filter((c) => c.totalUSDMinor > 0);
    const nioItems = categoryBreakdown.filter((c) => c.totalNIOMinor > 0);

    const maxUsdMinor = usdItems.reduce((max, c) => Math.max(max, c.totalUSDMinor), 0);
    const maxNioMinor = nioItems.reduce((max, c) => Math.max(max, c.totalNIOMinor), 0);

    const usdBars = usdItems.map((c) =>
      Object.freeze({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        amountMinor: c.totalUSDMinor,
        amountFormatted: `$${c.totalUSDMajor || toMajorUnits(c.totalUSDMinor)}`,
        percent: maxUsdMinor > 0 ? Math.round((c.totalUSDMinor / maxUsdMinor) * 100) : 0,
      })
    );

    const nioBars = nioItems.map((c) =>
      Object.freeze({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        amountMinor: c.totalNIOMinor,
        amountFormatted: `C$${c.totalNIOMajor || toMajorUnits(c.totalNIOMinor)}`,
        percent: maxNioMinor > 0 ? Math.round((c.totalNIOMinor / maxNioMinor) * 100) : 0,
      })
    );

    const overallItems = categoryBreakdown
      .map((c) => {
        const usdMinor = Number.isInteger(c.totalUSDMinor) ? c.totalUSDMinor : 0;
        const nioMinor = Number.isInteger(c.totalNIOMinor) ? c.totalNIOMinor : 0;
        const combined = computeConvertedTotal(usdMinor, nioMinor, effectiveExchangeRate);
        const isNioPrimary = preferredCurrency === CURRENCIES.NIO;

        const amountMinor = isNioPrimary
          ? combined?.totalNIOMinor ?? nioMinor
          : combined?.totalUSDMinor ?? usdMinor;
        const amountFormatted = isNioPrimary
          ? combined?.totalNIOFormatted || `C$${toMajorUnits(nioMinor)}`
          : combined?.totalUSDFormatted || `$${toMajorUnits(usdMinor)}`;
        const altFormatted = isNioPrimary
          ? combined?.totalUSDFormatted || `$${toMajorUnits(usdMinor)}`
          : combined?.totalNIOFormatted || `C$${toMajorUnits(nioMinor)}`;

        return {
          categoryId: c.categoryId,
          categoryName: c.categoryName,
          amountMinor,
          amountFormatted,
          altFormatted,
        };
      })
      .filter((c) => c.amountMinor > 0)
      .sort((a, b) => b.amountMinor - a.amountMinor);

    const maxOverallMinor = overallItems.reduce((max, c) => Math.max(max, c.amountMinor), 0);

    const overallBars = overallItems.map((c) =>
      Object.freeze({
        categoryId: c.categoryId,
        categoryName: c.categoryName,
        amountMinor: c.amountMinor,
        amountFormatted: c.amountFormatted,
        altFormatted: c.altFormatted,
        percent: maxOverallMinor > 0 ? Math.round((c.amountMinor / maxOverallMinor) * 100) : 0,
      })
    );

    return Object.freeze({ usdBars, nioBars, overallBars });
  }, [categoryBreakdown, effectiveExchangeRate, preferredCurrency]);

  return {
    activePeriod,
    setActivePeriod,
    referenceDate,
    dateRangeLabel,
    goToPreviousPeriod,
    goToNextPeriod,
    goToCurrentPeriod,
    summary,
    usdFormatted,
    nioFormatted,
    preferredCurrency,
    convertedSummary,
    categoryBreakdown,
    chartData,
    screenState,
    setScreenState,
    errorMessage,
    refresh: loadSummary,
  };
}

export default useSummaryViewModel;
