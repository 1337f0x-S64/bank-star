/**
 * @file useCurrencyViewModel.js
 * @description Reactive MVVM ViewModel for ConverterScreen — manages bidirectional USD/NIO
 *              conversion, manual exchange rate editing, local SQLCipher rate persistence,
 *              and cached rate timestamp freshness indicators.
 * @standards SRS Alignment: FR-13, FR-14, FR-16, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Zero direct SQL or repository imports in Views; all persistence delegates to CurrencyService.
 *   2. Integer Minor-Unit Math: Input major-unit strings are converted to integer minor units via toMinorUnits()
 *      before delegating to CurrencyService.convertBidirectional().
 *   3. Zero Floating-Point Drift: All monetary outputs are integer minor units formatted via MoneyMath.
 */

'use strict';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import defaultCurrencyService from '../../domain/services/CurrencyService';
import { toMinorUnits, toMajorUnits } from '../../domain/calculations/MoneyMath';
import { CURRENCIES, VIEW_STATES, MAX_AMOUNT_MINOR } from '../../domain/models/schemas';
import { useOptionalAppLifecycle } from '../context/AppLifecycleContext';

export const DIRECTIONS = Object.freeze({
  USD_TO_NIO: 'USD_TO_NIO',
  NIO_TO_USD: 'NIO_TO_USD',
});

export const DEFAULT_FALLBACK_RATE = '36.50';

const AMOUNT_PATTERN = /^\d+(\.\d{0,2})?$/;
const RATE_PATTERN = /^\d+(\.\d{0,6})?$/;

/**
 * Formats a currency minor-unit amount with its display symbol.
 *
 * @param {number} amountMinor
 * @param {string} currencyCode
 * @returns {string}
 */
export function formatCurrencyDisplay(amountMinor, currencyCode) {
  const major = toMajorUnits(amountMinor);
  return currencyCode === CURRENCIES.NIO ? `C$${major}` : `$${major}`;
}

/**
 * Parses and validates the user-entered amount string into integer minor units.
 * Empty string evaluates to 0 minor units without error for clean live typing.
 *
 * @param {string} raw
 * @returns {{ amountMinor: number|null, error: string|null }}
 */
export function parseAmountInput(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed === '') {
    return { amountMinor: 0, error: null };
  }
  if (!AMOUNT_PATTERN.test(trimmed)) {
    return { amountMinor: null, error: 'Enter a valid amount (up to 2 decimals).' };
  }
  const num = Number(trimmed);
  if (!Number.isFinite(num) || num < 0) {
    return { amountMinor: null, error: 'Amount must be non-negative.' };
  }
  try {
    const minor = toMinorUnits(num);
    if (minor > MAX_AMOUNT_MINOR) {
      return {
        amountMinor: null,
        error: `Amount must not exceed ${(MAX_AMOUNT_MINOR / 100).toFixed(2)}.`,
      };
    }
    return { amountMinor: minor, error: null };
  } catch {
    return { amountMinor: null, error: 'Invalid monetary amount.' };
  }
}

/**
 * Parses and validates the user-entered exchange rate string (1 USD = X NIO).
 *
 * @param {string} raw
 * @returns {{ rate: number|null, error: string|null }}
 */
export function parseRateInput(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (trimmed === '') {
    return { rate: null, error: 'Exchange rate is required.' };
  }
  if (!RATE_PATTERN.test(trimmed)) {
    return { rate: null, error: 'Enter a valid positive rate (e.g. 36.50).' };
  }
  const rate = Number(trimmed);
  if (!Number.isFinite(rate) || rate <= 0) {
    return { rate: null, error: 'Exchange rate must be greater than zero.' };
  }
  return { rate, error: null };
}

/**
 * ViewModel hook for ConverterScreen.
 *
 * @param {object} [options]
 * @param {object} [options.currencyService=defaultCurrencyService] - Injected CurrencyService for testing
 * @param {string} [options.initialAmount=''] - Initial amount string
 * @param {string} [options.initialDirection=DIRECTIONS.USD_TO_NIO] - Initial conversion direction
 * @returns {object} Reactive ViewModel state and actions
 */
export function useCurrencyViewModel({
  currencyService = defaultCurrencyService,
  initialAmount = '',
  initialDirection = DIRECTIONS.USD_TO_NIO,
} = {}) {
  const [inputAmount, setInputAmountState] = useState(initialAmount);
  const [direction, setDirection] = useState(
    initialDirection === DIRECTIONS.NIO_TO_USD ? DIRECTIONS.NIO_TO_USD : DIRECTIONS.USD_TO_NIO
  );
  const [customRate, setCustomRateState] = useState(DEFAULT_FALLBACK_RATE);
  const [savedRateTimestamp, setSavedRateTimestamp] = useState(null);
  const [screenState, setScreenState] = useState(VIEW_STATES.LOADING);
  const [errorMessage, setErrorMessage] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [saveStatusMessage, setSaveStatusMessage] = useState(null);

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

  const fromCurrency = direction === DIRECTIONS.USD_TO_NIO ? CURRENCIES.USD : CURRENCIES.NIO;
  const toCurrency = direction === DIRECTIONS.USD_TO_NIO ? CURRENCIES.NIO : CURRENCIES.USD;

  /**
   * Loads the latest cached USD -> NIO exchange rate from SQLCipher.
   */
  const refresh = useCallback(async () => {
    setScreenState(VIEW_STATES.LOADING);
    setErrorMessage(null);
    try {
      const cached = await currencyService.getLatestRate(CURRENCIES.USD, CURRENCIES.NIO);
      if (!isMountedRef.current) {
        return;
      }
      if (cached && typeof cached.rate === 'number' && cached.rate > 0) {
        setCustomRateState(cached.rate.toFixed(2));
        setSavedRateTimestamp(cached.effective_at || cached.saved_at || null);
      } else {
        setSavedRateTimestamp(null);
      }
      setScreenState(VIEW_STATES.SUCCESS);
    } catch (err) {
      if (!isMountedRef.current) {
        return;
      }
      setErrorMessage(err?.message || 'Failed to load cached exchange rate.');
      setScreenState(VIEW_STATES.ERROR);
    }
  }, [currencyService]);

  useEffect(() => {
    let active = true;
    Promise.resolve().then(() => {
      if (active && isMountedRef.current) {
        refresh();
      }
    });
    return () => {
      active = false;
    };
  }, [refresh]);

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

  const setInputAmount = useCallback((value) => {
    setInputAmountState(value);
    setSaveStatusMessage(null);
  }, []);

  const setCustomRate = useCallback((value) => {
    setCustomRateState(value);
    setSaveStatusMessage(null);
  }, []);

  const swapDirection = useCallback(() => {
    setDirection((prev) =>
      prev === DIRECTIONS.USD_TO_NIO ? DIRECTIONS.NIO_TO_USD : DIRECTIONS.USD_TO_NIO
    );
    setSaveStatusMessage(null);
  }, []);

  const parsedAmount = useMemo(() => parseAmountInput(inputAmount), [inputAmount]);
  const parsedRate = useMemo(() => parseRateInput(customRate), [customRate]);

  /**
   * Synchronously recalculates convertedResult whenever inputAmount, customRate, or direction changes.
   */
  const convertedResult = useMemo(() => {
    if (parsedAmount.error || parsedAmount.amountMinor === null) {
      return null;
    }
    if (parsedRate.error || parsedRate.rate === null) {
      return null;
    }

    try {
      const conversion = currencyService.convertBidirectional(
        parsedAmount.amountMinor,
        fromCurrency,
        toCurrency,
        parsedRate.rate,
        savedRateTimestamp
      );

      return Object.freeze({
        ...conversion,
        formattedInput: formatCurrencyDisplay(parsedAmount.amountMinor, fromCurrency),
        formattedOutput: formatCurrencyDisplay(conversion.convertedMinor, toCurrency),
        rateLabel: `1 USD = ${parsedRate.rate.toFixed(2)} NIO`,
      });
    } catch {
      return null;
    }
  }, [
    currencyService,
    fromCurrency,
    toCurrency,
    parsedAmount.amountMinor,
    parsedAmount.error,
    parsedRate.error,
    parsedRate.rate,
    savedRateTimestamp,
  ]);

  const isStale = useMemo(
    () => currencyService.isRateStale(savedRateTimestamp),
    [currencyService, savedRateTimestamp]
  );

  /**
   * Persists the current customRate (1 USD = X NIO) to SQLCipher as the default cached rate.
   */
  const saveDefaultRate = useCallback(async () => {
    if (parsedRate.error || parsedRate.rate === null) {
      setSaveStatusMessage(null);
      return { ok: false, error: parsedRate.error || 'Invalid exchange rate.' };
    }

    setIsSaving(true);
    setSaveStatusMessage(null);
    try {
      const nowIso = new Date().toISOString();
      const saved = await currencyService.saveRate(parsedRate.rate, DIRECTIONS.USD_TO_NIO, nowIso);
      if (!isMountedRef.current) {
        return { ok: true, saved };
      }
      setSavedRateTimestamp(saved?.effective_at || nowIso);
      setCustomRateState(parsedRate.rate.toFixed(2));
      setSaveStatusMessage('Default exchange rate saved.');
      return { ok: true, saved };
    } catch (err) {
      const message = err?.message || 'Failed to save exchange rate.';
      if (isMountedRef.current) {
        setErrorMessage(message);
        setSaveStatusMessage(null);
      }
      return { ok: false, error: message };
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  }, [currencyService, parsedRate.error, parsedRate.rate]);

  return {
    inputAmount,
    setInputAmount,
    direction,
    fromCurrency,
    toCurrency,
    swapDirection,
    customRate,
    setCustomRate,
    convertedResult,
    savedRateTimestamp,
    isStale,
    amountError: parsedAmount.error,
    rateError: parsedRate.error,
    isSaving,
    saveStatusMessage,
    saveDefaultRate,
    screenState,
    errorMessage,
    refresh,
  };
}

export default useCurrencyViewModel;
