/**
 * @file CurrencyService.js
 * @description Domain service providing bidirectional USD/NIO currency conversion using exact
 *              integer minor-unit arithmetic, local SQLCipher rate caching, and stale timestamp detection.
 * @standards SRS Alignment: FR-13, FR-14, FR-15, FR-16, TC-04, TC-05
 * @constitutional-mandates
 *   1. Integer Minor-Unit Math: All monetary inputs and outputs are strictly integer minor units (cents / centavos).
 *   2. Zero Floating-Point Drift: Minor-unit conversions use Math.round() and MoneyMath precondition checks.
 *   3. Frozen Data Contracts: Conversion results and freshness descriptors are returned as frozen objects.
 */

'use strict';

import defaultExchangeRateRepository from '../../data/repositories/ExchangeRateRepository';
import { CURRENCIES, isValidIsoDate } from '../models/schemas';
import { add, assertIntegerMinor, toMajorUnits } from '../calculations/MoneyMath';

const SUPPORTED_CURRENCIES = Object.values(CURRENCIES);

/**
 * Default threshold after which a cached exchange rate timestamp is considered stale (24 hours).
 */
export const DEFAULT_STALE_THRESHOLD_MS = 24 * 60 * 60 * 1000;
export const DEFAULT_FALLBACK_USD_TO_NIO_RATE = 36.5;

/**
 * Validates that a currency code is supported ('USD' or 'NIO').
 *
 * @param {unknown} currency
 * @param {string} label
 * @throws {Error}
 */
function assertSupportedCurrency(currency, label) {
  if (!SUPPORTED_CURRENCIES.includes(currency)) {
    throw new Error(
      `${label} must be one of [${SUPPORTED_CURRENCIES.join(', ')}], received: ${currency}.`
    );
  }
}

/**
 * Validates that an exchange rate multiplier is a positive finite number.
 *
 * @param {unknown} rate
 * @throws {Error}
 */
function assertValidRate(rate) {
  if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0) {
    throw new Error(`Exchange rate must be a positive finite number, received: ${rate}.`);
  }
}

/**
 * Determines whether a rate timestamp is stale relative to a reference time and threshold.
 * Missing or invalid timestamps are treated as stale.
 *
 * @param {string|null|undefined} timestamp - ISO 8601 timestamp string
 * @param {number} [maxAgeMs=DEFAULT_STALE_THRESHOLD_MS] - Maximum age in milliseconds before stale
 * @param {number} [nowMs=Date.now()] - Reference epoch milliseconds
 * @returns {boolean}
 */
export function isRateStale(
  timestamp,
  maxAgeMs = DEFAULT_STALE_THRESHOLD_MS,
  nowMs = Date.now()
) {
  if (!timestamp || !isValidIsoDate(timestamp)) {
    return true;
  }
  const parsedMs = Date.parse(timestamp);
  if (!Number.isFinite(parsedMs)) {
    return true;
  }
  return nowMs - parsedMs > maxAgeMs;
}

/**
 * Computes freshness metadata for a cached exchange rate timestamp.
 *
 * @param {string|null|undefined} timestamp - ISO 8601 timestamp
 * @param {number} [maxAgeMs=DEFAULT_STALE_THRESHOLD_MS] - Stale threshold in milliseconds
 * @param {number} [nowMs=Date.now()] - Reference epoch milliseconds
 * @returns {Readonly<{ timestamp: string|null, isStale: boolean, ageMs: number|null }>}
 */
export function getRateFreshness(
  timestamp,
  maxAgeMs = DEFAULT_STALE_THRESHOLD_MS,
  nowMs = Date.now()
) {
  if (!timestamp || !isValidIsoDate(timestamp)) {
    return Object.freeze({
      timestamp: null,
      isStale: true,
      ageMs: null,
    });
  }
  const parsedMs = Date.parse(timestamp);
  const ageMs = Math.max(0, nowMs - parsedMs);
  return Object.freeze({
    timestamp,
    isStale: nowMs - parsedMs > maxAgeMs,
    ageMs,
  });
}

/**
 * Converts an integer minor-unit monetary amount from one currency to another using exact
 * Math.round() minor-unit arithmetic.
 *
 * @param {number} amountMinor - Non-negative integer minor units
 * @param {import('../models/schemas').CurrencyCode} fromCurrency - Source currency ('USD' or 'NIO')
 * @param {import('../models/schemas').CurrencyCode} toCurrency - Target currency ('USD' or 'NIO')
 * @param {number} rate - Direct conversion multiplier from fromCurrency to toCurrency (> 0)
 * @param {string|null} [timestamp=null] - Optional ISO 8601 timestamp of the active rate
 * @param {{ maxAgeMs?: number, nowMs?: number }} [options={}] - Optional staleness check options
 * @returns {Readonly<{
 *   amountMinor: number,
 *   convertedMinor: number,
 *   convertedMajor: string,
 *   fromCurrency: import('../models/schemas').CurrencyCode,
 *   toCurrency: import('../models/schemas').CurrencyCode,
 *   rate: number,
 *   timestamp: string|null,
 *   isStale: boolean
 * }>}
 */
export function convert(
  amountMinor,
  fromCurrency,
  toCurrency,
  rate,
  timestamp = null,
  options = {}
) {
  assertIntegerMinor(amountMinor);
  assertSupportedCurrency(fromCurrency, 'fromCurrency');
  assertSupportedCurrency(toCurrency, 'toCurrency');

  if (fromCurrency === toCurrency) {
    return Object.freeze({
      amountMinor,
      convertedMinor: amountMinor,
      convertedMajor: toMajorUnits(amountMinor),
      fromCurrency,
      toCurrency,
      rate: 1,
      timestamp: timestamp || null,
      isStale: timestamp ? isRateStale(timestamp, options.maxAgeMs, options.nowMs) : false,
    });
  }

  assertValidRate(rate);

  const convertedMinor = Math.round(amountMinor * rate) + 0;
  if (!Number.isSafeInteger(convertedMinor)) {
    throw new Error(`Converted minor amount exceeds safe integer bounds: ${convertedMinor}`);
  }
  assertIntegerMinor(convertedMinor);

  const stale = timestamp ? isRateStale(timestamp, options.maxAgeMs, options.nowMs) : false;

  return Object.freeze({
    amountMinor,
    convertedMinor,
    convertedMajor: toMajorUnits(convertedMinor),
    fromCurrency,
    toCurrency,
    rate,
    timestamp: timestamp || null,
    isStale: stale,
  });
}

/**
 * Performs bidirectional USD <-> NIO conversion given a canonical 1 USD = X NIO rate.
 * Multiplies when converting USD -> NIO and divides when converting NIO -> USD.
 *
 * @param {number} amountMinor - Non-negative integer minor units
 * @param {import('../models/schemas').CurrencyCode} fromCurrency
 * @param {import('../models/schemas').CurrencyCode} toCurrency
 * @param {number} usdToNioRate - Canonical 1 USD = X NIO rate (> 0)
 * @param {string|null} [timestamp=null]
 * @param {{ maxAgeMs?: number, nowMs?: number }} [options={}]
 * @returns {Readonly<object>}
 */
export function convertBidirectional(
  amountMinor,
  fromCurrency,
  toCurrency,
  usdToNioRate,
  timestamp = null,
  options = {}
) {
  assertIntegerMinor(amountMinor);
  assertSupportedCurrency(fromCurrency, 'fromCurrency');
  assertSupportedCurrency(toCurrency, 'toCurrency');

  if (fromCurrency === toCurrency) {
    return convert(amountMinor, fromCurrency, toCurrency, 1, timestamp, options);
  }

  assertValidRate(usdToNioRate);

  if (fromCurrency === CURRENCIES.USD && toCurrency === CURRENCIES.NIO) {
    return convert(amountMinor, fromCurrency, toCurrency, usdToNioRate, timestamp, options);
  }

  // NIO -> USD using exact division before rounding to avoid reciprocal truncation drift
  const convertedMinor = Math.round(amountMinor / usdToNioRate) + 0;
  if (!Number.isSafeInteger(convertedMinor)) {
    throw new Error(`Converted minor amount exceeds safe integer bounds: ${convertedMinor}`);
  }
  assertIntegerMinor(convertedMinor);

  const stale = timestamp ? isRateStale(timestamp, options.maxAgeMs, options.nowMs) : false;

  return Object.freeze({
    amountMinor,
    convertedMinor,
    convertedMajor: toMajorUnits(convertedMinor),
    fromCurrency,
    toCurrency,
    rate: 1 / usdToNioRate,
    timestamp: timestamp || null,
    isStale: stale,
  });
}

/**
 * Combines separated USD and NIO integer minor-unit totals into overall combined totals
 * in both USD and NIO using an explicit exchange rate.
 * Strictly enforces integer minor-unit arithmetic with zero floating-point drift.
 *
 * @param {number} usdMinor - Non-negative integer USD cents
 * @param {number} nioMinor - Non-negative integer NIO centavos
 * @param {object|null} exchangeRate - { rate, from_currency, to_currency, effective_at, isFallback? }
 * @returns {Readonly<{
 *   targetCurrency: 'USD'|'NIO',
 *   combinedMinor: number,
 *   combinedFormatted: string,
 *   totalUSDMinor: number,
 *   totalUSDFormatted: string,
 *   totalNIOMinor: number,
 *   totalNIOFormatted: string,
 *   rateLabel: string,
 *   effectiveAt: string|null,
 *   isFallback: boolean,
 * }>|null}
 */
export function combineDualCurrencyTotals(usdMinor, nioMinor, exchangeRate) {
  assertIntegerMinor(usdMinor);
  assertIntegerMinor(nioMinor);

  if (
    !exchangeRate ||
    typeof exchangeRate.rate !== 'number' ||
    !Number.isFinite(exchangeRate.rate) ||
    exchangeRate.rate <= 0
  ) {
    return null;
  }

  const fromCurrency = exchangeRate.from_currency || exchangeRate.fromCurrency;
  const toCurrency = exchangeRate.to_currency || exchangeRate.toCurrency;
  const effectiveAt = exchangeRate.effective_at || exchangeRate.effectiveAt || null;
  const rate = exchangeRate.rate;

  let canonicalUsdToNioRate;
  if (fromCurrency === CURRENCIES.USD && toCurrency === CURRENCIES.NIO) {
    canonicalUsdToNioRate = rate;
  } else if (fromCurrency === CURRENCIES.NIO && toCurrency === CURRENCIES.USD) {
    canonicalUsdToNioRate = 1 / rate;
  } else {
    return null;
  }

  const usdToNio = convertBidirectional(
    usdMinor,
    CURRENCIES.USD,
    CURRENCIES.NIO,
    canonicalUsdToNioRate,
    effectiveAt
  );
  const nioToUsd = convertBidirectional(
    nioMinor,
    CURRENCIES.NIO,
    CURRENCIES.USD,
    canonicalUsdToNioRate,
    effectiveAt
  );

  const totalCombinedNIOMinor = add(nioMinor, usdToNio.convertedMinor);
  const totalCombinedUSDMinor = add(usdMinor, nioToUsd.convertedMinor);
  const isUsdToNioPrimary = fromCurrency === CURRENCIES.USD && toCurrency === CURRENCIES.NIO;

  return Object.freeze({
    targetCurrency: isUsdToNioPrimary ? CURRENCIES.NIO : CURRENCIES.USD,
    combinedMinor: isUsdToNioPrimary ? totalCombinedNIOMinor : totalCombinedUSDMinor,
    combinedFormatted: isUsdToNioPrimary
      ? `C$${toMajorUnits(totalCombinedNIOMinor)}`
      : `$${toMajorUnits(totalCombinedUSDMinor)}`,
    totalUSDMinor: totalCombinedUSDMinor,
    totalUSDFormatted: `$${toMajorUnits(totalCombinedUSDMinor)}`,
    totalNIOMinor: totalCombinedNIOMinor,
    totalNIOFormatted: `C$${toMajorUnits(totalCombinedNIOMinor)}`,
    rateLabel: isUsdToNioPrimary
      ? `1 USD = ${rate.toFixed(2)} NIO`
      : `1 NIO = ${rate.toFixed(4)} USD`,
    effectiveAt,
    isFallback: Boolean(exchangeRate.isFallback),
  });
}

/**
 * Domain service coordinating currency conversion, SQLCipher rate caching, and freshness checks.
 */
export class CurrencyService {
  /**
   * @param {object} [exchangeRateRepository=defaultExchangeRateRepository]
   * @param {number} [staleThresholdMs=DEFAULT_STALE_THRESHOLD_MS]
   */
  constructor(
    exchangeRateRepository = defaultExchangeRateRepository,
    staleThresholdMs = DEFAULT_STALE_THRESHOLD_MS
  ) {
    this.exchangeRateRepository = exchangeRateRepository;
    this.staleThresholdMs = staleThresholdMs;
  }

  /**
   * Converts an integer minor-unit amount using an explicit rate.
   *
   * @param {number} amountMinor
   * @param {import('../models/schemas').CurrencyCode} fromCurrency
   * @param {import('../models/schemas').CurrencyCode} toCurrency
   * @param {number} rate
   * @param {string|null} [timestamp=null]
   * @param {{ maxAgeMs?: number, nowMs?: number }} [options={}]
   * @returns {Readonly<object>}
   */
  convert(amountMinor, fromCurrency, toCurrency, rate, timestamp = null, options = {}) {
    return convert(amountMinor, fromCurrency, toCurrency, rate, timestamp, {
      maxAgeMs: this.staleThresholdMs,
      ...options,
    });
  }

  /**
   * Converts bidirectionally using a canonical 1 USD = X NIO rate.
   *
   * @param {number} amountMinor
   * @param {import('../models/schemas').CurrencyCode} fromCurrency
   * @param {import('../models/schemas').CurrencyCode} toCurrency
   * @param {number} usdToNioRate
   * @param {string|null} [timestamp=null]
   * @param {{ maxAgeMs?: number, nowMs?: number }} [options={}]
   * @returns {Readonly<object>}
   */
  convertBidirectional(amountMinor, fromCurrency, toCurrency, usdToNioRate, timestamp = null, options = {}) {
    return convertBidirectional(amountMinor, fromCurrency, toCurrency, usdToNioRate, timestamp, {
      maxAgeMs: this.staleThresholdMs,
      ...options,
    });
  }

  /**
   * Persists an exchange rate to local SQLCipher storage.
   *
   * @param {number|object} rateOrInput
   * @param {string|object|null} [direction=null]
   * @param {string|null} [timestamp=null]
   * @returns {Promise<import('../models/schemas').ExchangeRate>}
   */
  async saveRate(rateOrInput, direction = null, timestamp = null) {
    if (rateOrInput && typeof rateOrInput === 'object' && !Array.isArray(rateOrInput)) {
      return await this.exchangeRateRepository.saveRate(rateOrInput);
    }
    return await this.exchangeRateRepository.saveRate(rateOrInput, direction, timestamp);
  }

  /**
   * Retrieves the latest cached rate for fromCurrency -> toCurrency.
   * Falls back to inverting the reverse pair (toCurrency -> fromCurrency) if no direct rate is stored.
   *
   * @param {import('../models/schemas').CurrencyCode} fromCurrency
   * @param {import('../models/schemas').CurrencyCode} toCurrency
   * @returns {Promise<Readonly<object>|null>}
   */
  async getLatestRate(fromCurrency, toCurrency) {
    assertSupportedCurrency(fromCurrency, 'fromCurrency');
    assertSupportedCurrency(toCurrency, 'toCurrency');

    const direct = await this.exchangeRateRepository.getLatestRate(fromCurrency, toCurrency);
    if (direct) {
      return Object.freeze({
        ...direct,
        isInverted: false,
        isStale: isRateStale(direct.effective_at, this.staleThresholdMs),
      });
    }

    if (fromCurrency === toCurrency) {
      return null;
    }

    const inverse = await this.exchangeRateRepository.getLatestRate(toCurrency, fromCurrency);
    if (!inverse) {
      return null;
    }

    return Object.freeze({
      id: inverse.id,
      from_currency: fromCurrency,
      to_currency: toCurrency,
      rate: 1 / inverse.rate,
      source: inverse.source,
      effective_at: inverse.effective_at,
      saved_at: inverse.saved_at,
      isInverted: true,
      isStale: isRateStale(inverse.effective_at, this.staleThresholdMs),
    });
  }

  /**
   * Converts an amount using the latest cached rate in SQLCipher.
   *
   * @param {number} amountMinor
   * @param {import('../models/schemas').CurrencyCode} fromCurrency
   * @param {import('../models/schemas').CurrencyCode} toCurrency
   * @param {{ maxAgeMs?: number, nowMs?: number }} [options={}]
   * @returns {Promise<Readonly<object>>}
   */
  async convertWithCachedRate(amountMinor, fromCurrency, toCurrency, options = {}) {
    assertIntegerMinor(amountMinor);
    assertSupportedCurrency(fromCurrency, 'fromCurrency');
    assertSupportedCurrency(toCurrency, 'toCurrency');

    if (fromCurrency === toCurrency) {
      return this.convert(amountMinor, fromCurrency, toCurrency, 1, null, options);
    }

    const cached = await this.getLatestRate(fromCurrency, toCurrency);
    if (!cached) {
      throw new Error(`No cached exchange rate available for ${fromCurrency} -> ${toCurrency}.`);
    }

    return this.convert(
      amountMinor,
      fromCurrency,
      toCurrency,
      cached.rate,
      cached.effective_at,
      options
    );
  }

  /**
   * Checks whether a given timestamp is stale relative to the service threshold.
   *
   * @param {string|null|undefined} timestamp
   * @param {number} [maxAgeMs=this.staleThresholdMs]
   * @param {number} [nowMs=Date.now()]
   * @returns {boolean}
   */
  isRateStale(timestamp, maxAgeMs = this.staleThresholdMs, nowMs = Date.now()) {
    return isRateStale(timestamp, maxAgeMs, nowMs);
  }
}

export default new CurrencyService();
