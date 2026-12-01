/**
 * @file CurrencyService.test.js
 * @description Unit tests for CurrencyService bidirectional USD/NIO conversion, exact minor-unit
 *              arithmetic, cached rate lookup, and stale timestamp indicators.
 * @standards SRS Alignment: FR-13, FR-14, FR-15, FR-16, TC-04, TC-05
 */

import currencyService, {
  CurrencyService,
  convert,
  convertBidirectional,
  isRateStale,
  getRateFreshness,
  DEFAULT_STALE_THRESHOLD_MS,
} from '../../src/domain/services/CurrencyService';
import { CURRENCIES } from '../../src/domain/models/schemas';

describe('CurrencyService Unit Tests', () => {
  describe('TC-04 & TC-05: Bidirectional Conversion with Exact Minor-Unit Arithmetic', () => {
    test('TC-04: 1 USD = 36.50 NIO; converts USD 10.00 (1000 minor) -> NIO 365.00 (36500 minor)', () => {
      const timestamp = '2026-12-01T12:00:00.000Z';
      const result = convert(1000, CURRENCIES.USD, CURRENCIES.NIO, 36.5, timestamp, {
        nowMs: Date.parse('2026-12-01T12:30:00.000Z'),
      });

      expect(result.amountMinor).toBe(1000);
      expect(result.convertedMinor).toBe(36500);
      expect(result.convertedMajor).toBe('365.00');
      expect(result.fromCurrency).toBe('USD');
      expect(result.toCurrency).toBe('NIO');
      expect(result.rate).toBe(36.5);
      expect(result.timestamp).toBe(timestamp);
      expect(result.isStale).toBe(false);
      expect(Object.isFrozen(result)).toBe(true);
    });

    test('TC-05: 1 USD = 36.50 NIO; converts NIO 730.00 (73000 minor) -> USD 20.00 (2000 minor)', () => {
      const timestamp = '2026-12-01T12:00:00.000Z';

      // Direct reciprocal rate
      const directResult = convert(73000, CURRENCIES.NIO, CURRENCIES.USD, 1 / 36.5, timestamp, {
        nowMs: Date.parse('2026-12-01T12:30:00.000Z'),
      });
      expect(directResult.convertedMinor).toBe(2000);
      expect(directResult.convertedMajor).toBe('20.00');
      expect(directResult.fromCurrency).toBe('NIO');
      expect(directResult.toCurrency).toBe('USD');
      expect(directResult.timestamp).toBe(timestamp);

      // Bidirectional helper with canonical 1 USD = 36.50 NIO rate
      const bidirectionalResult = convertBidirectional(
        73000,
        CURRENCIES.NIO,
        CURRENCIES.USD,
        36.5,
        timestamp,
        { nowMs: Date.parse('2026-12-01T12:30:00.000Z') }
      );
      expect(bidirectionalResult.convertedMinor).toBe(2000);
      expect(bidirectionalResult.convertedMajor).toBe('20.00');
      expect(bidirectionalResult.fromCurrency).toBe('NIO');
      expect(bidirectionalResult.toCurrency).toBe('USD');
      expect(bidirectionalResult.timestamp).toBe(timestamp);
    });

    test('rounds fractional minor units using Math.round() without floating-point drift', () => {
      // 100 minor USD * 36.555 = 3655.5 -> 3656 minor NIO
      const roundedUp = convert(100, CURRENCIES.USD, CURRENCIES.NIO, 36.555);
      expect(roundedUp.convertedMinor).toBe(3656);
      expect(Number.isInteger(roundedUp.convertedMinor)).toBe(true);

      // 100 minor USD * 36.554 = 3655.4 -> 3655 minor NIO
      const roundedDown = convert(100, CURRENCIES.USD, CURRENCIES.NIO, 36.554);
      expect(roundedDown.convertedMinor).toBe(3655);
      expect(Number.isInteger(roundedDown.convertedMinor)).toBe(true);
    });

    test('returns identical minor amount with rate 1 when fromCurrency equals toCurrency', () => {
      const result = convert(1525, CURRENCIES.USD, CURRENCIES.USD, 36.5);
      expect(result.convertedMinor).toBe(1525);
      expect(result.convertedMajor).toBe('15.25');
      expect(result.rate).toBe(1);
    });

    test('handles zero minor units safely', () => {
      const result = convert(0, CURRENCIES.USD, CURRENCIES.NIO, 36.5);
      expect(result.convertedMinor).toBe(0);
      expect(result.convertedMajor).toBe('0.00');
    });
  });

  describe('Input Validation & Error Guards', () => {
    test('rejects non-integer or negative minor amounts', () => {
      expect(() => convert(10.5, CURRENCIES.USD, CURRENCIES.NIO, 36.5)).toThrow(/integer/i);
      expect(() => convert(-100, CURRENCIES.USD, CURRENCIES.NIO, 36.5)).toThrow(/integer/i);
      expect(() => convert('1000', CURRENCIES.USD, CURRENCIES.NIO, 36.5)).toThrow(/integer/i);
    });

    test('rejects unsupported currencies', () => {
      expect(() => convert(1000, 'EUR', CURRENCIES.NIO, 36.5)).toThrow(/fromCurrency/i);
      expect(() => convert(1000, CURRENCIES.USD, 'CRC', 36.5)).toThrow(/toCurrency/i);
    });

    test('rejects zero, negative, NaN, or infinite exchange rates', () => {
      expect(() => convert(1000, CURRENCIES.USD, CURRENCIES.NIO, 0)).toThrow(/rate/i);
      expect(() => convert(1000, CURRENCIES.USD, CURRENCIES.NIO, -36.5)).toThrow(/rate/i);
      expect(() => convert(1000, CURRENCIES.USD, CURRENCIES.NIO, Number.NaN)).toThrow(/rate/i);
      expect(() => convert(1000, CURRENCIES.USD, CURRENCIES.NIO, Infinity)).toThrow(/rate/i);
    });
  });

  describe('Stale Timestamp Indicators', () => {
    test('marks timestamps older than threshold as stale and recent timestamps as fresh', () => {
      const nowMs = Date.parse('2026-12-02T12:00:00.000Z');
      const freshTs = '2026-12-02T00:00:00.000Z'; // 12 hours old
      const staleTs = '2026-12-01T11:59:59.000Z'; // > 24 hours old

      expect(isRateStale(freshTs, DEFAULT_STALE_THRESHOLD_MS, nowMs)).toBe(false);
      expect(isRateStale(staleTs, DEFAULT_STALE_THRESHOLD_MS, nowMs)).toBe(true);
      expect(isRateStale(null, DEFAULT_STALE_THRESHOLD_MS, nowMs)).toBe(true);
      expect(isRateStale('not-a-date', DEFAULT_STALE_THRESHOLD_MS, nowMs)).toBe(true);

      const freshness = getRateFreshness(staleTs, DEFAULT_STALE_THRESHOLD_MS, nowMs);
      expect(freshness.isStale).toBe(true);
      expect(freshness.timestamp).toBe(staleTs);
      expect(freshness.ageMs).toBeGreaterThan(DEFAULT_STALE_THRESHOLD_MS);
      expect(Object.isFrozen(freshness)).toBe(true);
    });

    test('convert flags isStale=true when supplied timestamp exceeds maxAgeMs', () => {
      const result = convert(1000, CURRENCIES.USD, CURRENCIES.NIO, 36.5, '2026-11-29T10:00:00.000Z', {
        maxAgeMs: 60 * 60 * 1000,
        nowMs: Date.parse('2026-12-01T10:00:00.000Z'),
      });
      expect(result.isStale).toBe(true);
    });
  });

  describe('CurrencyService Class & Repository Integration', () => {
    test('convertWithCachedRate uses direct cached rate when available', async () => {
      const mockRepo = {
        getLatestRate: jest.fn().mockResolvedValue({
          id: 'rate-1',
          from_currency: 'USD',
          to_currency: 'NIO',
          rate: 36.5,
          source: 'manual',
          effective_at: '2026-12-01T10:00:00.000Z',
          saved_at: '2026-12-01T10:00:00.000Z',
        }),
        saveRate: jest.fn(),
      };

      const service = new CurrencyService(mockRepo);
      const result = await service.convertWithCachedRate(1000, CURRENCIES.USD, CURRENCIES.NIO, {
        nowMs: Date.parse('2026-12-01T11:00:00.000Z'),
      });

      expect(result.convertedMinor).toBe(36500);
      expect(result.rate).toBe(36.5);
      expect(result.timestamp).toBe('2026-12-01T10:00:00.000Z');
      expect(result.isStale).toBe(false);
    });

    test('convertWithCachedRate falls back to inverting reverse pair when direct pair is absent', async () => {
      const mockRepo = {
        getLatestRate: jest.fn().mockImplementation(async (from, to) => {
          if (from === 'USD' && to === 'NIO') {
            return {
              id: 'rate-usd-nio',
              from_currency: 'USD',
              to_currency: 'NIO',
              rate: 36.5,
              source: 'manual',
              effective_at: '2026-12-01T10:00:00.000Z',
              saved_at: '2026-12-01T10:00:00.000Z',
            };
          }
          return null;
        }),
      };

      const service = new CurrencyService(mockRepo);
      const result = await service.convertWithCachedRate(73000, CURRENCIES.NIO, CURRENCIES.USD, {
        nowMs: Date.parse('2026-12-01T11:00:00.000Z'),
      });

      expect(result.convertedMinor).toBe(2000);
      expect(result.convertedMajor).toBe('20.00');
      expect(result.timestamp).toBe('2026-12-01T10:00:00.000Z');
      expect(result.isStale).toBe(false);
    });

    test('throws descriptive error when no cached rate exists for pair', async () => {
      const mockRepo = {
        getLatestRate: jest.fn().mockResolvedValue(null),
      };
      const service = new CurrencyService(mockRepo);

      await expect(
        service.convertWithCachedRate(1000, CURRENCIES.USD, CURRENCIES.NIO)
      ).rejects.toThrow(/No cached exchange rate/i);
    });

    test('default singleton export exposes CurrencyService methods', () => {
      expect(currencyService).toBeInstanceOf(CurrencyService);
      expect(typeof currencyService.saveRate).toBe('function');
      expect(typeof currencyService.convertWithCachedRate).toBe('function');
    });
  });
});
