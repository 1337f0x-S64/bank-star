/**
 * @file useCurrencyViewModel.test.js
 * @description Unit tests for useCurrencyViewModel verifying reactive bidirectional USD/NIO
 *              conversion, manual rate updates, cached rate loading, and rate persistence.
 * @standards SRS Alignment: FR-13, FR-14, FR-16, Section 4.1, Section 7.1
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import {
  useCurrencyViewModel,
  DIRECTIONS,
  parseAmountInput,
  parseRateInput,
} from '../../../src/presentation/viewmodels/useCurrencyViewModel';
import { convertBidirectional, isRateStale } from '../../../src/domain/services/CurrencyService';
import { VIEW_STATES } from '../../../src/domain/models/schemas';

function HookHarness({ options, onRender }) {
  const vm = useCurrencyViewModel(options);
  onRender(vm);
  return null;
}

describe('useCurrencyViewModel (FR-13, FR-14, FR-16)', () => {
  let mockCurrencyService;

  beforeEach(() => {
    jest.clearAllMocks();
    mockCurrencyService = {
      getLatestRate: jest.fn().mockResolvedValue({
        id: 'rate-1',
        from_currency: 'USD',
        to_currency: 'NIO',
        rate: 36.5,
        source: 'manual',
        effective_at: '2026-12-01T08:00:00.000Z',
        saved_at: '2026-12-01T08:00:00.000Z',
      }),
      saveRate: jest.fn().mockImplementation(async (rate, direction, timestamp) => ({
        id: 'rate-saved',
        from_currency: 'USD',
        to_currency: 'NIO',
        rate,
        source: 'manual',
        effective_at: timestamp,
        saved_at: timestamp,
      })),
      convertBidirectional: jest.fn((...args) => convertBidirectional(...args)),
      isRateStale: jest.fn((ts) => isRateStale(ts, 24 * 60 * 60 * 1000, Date.parse('2026-12-01T10:00:00.000Z'))),
    };
  });

  describe('Input Parsers', () => {
    test('parseAmountInput handles empty, valid decimals, and invalid strings', () => {
      expect(parseAmountInput('')).toEqual({ amountMinor: 0, error: null });
      expect(parseAmountInput('10.25')).toEqual({ amountMinor: 1025, error: null });
      expect(parseAmountInput('abc').error).toMatch(/valid amount/i);
      expect(parseAmountInput('10.123').error).toMatch(/valid amount/i);
    });

    test('parseRateInput validates positive exchange rates', () => {
      expect(parseRateInput('36.50')).toEqual({ rate: 36.5, error: null });
      expect(parseRateInput('').error).toMatch(/required/i);
      expect(parseRateInput('0').error).toMatch(/greater than zero/i);
      expect(parseRateInput('-5').error).toMatch(/valid positive rate/i);
    });
  });

  describe('Reactive Calculation & Direction Swap', () => {
    test('loads cached rate on mount and updates convertedResult reactively on amount/rate/direction changes', async () => {
      let latestVm;
      let tree;

      await act(async () => {
        tree = renderer.create(
          <HookHarness
            options={{ currencyService: mockCurrencyService }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      expect(mockCurrencyService.getLatestRate).toHaveBeenCalledWith('USD', 'NIO');
      expect(latestVm.screenState).toBe(VIEW_STATES.SUCCESS);
      expect(latestVm.customRate).toBe('36.50');
      expect(latestVm.savedRateTimestamp).toBe('2026-12-01T08:00:00.000Z');
      expect(latestVm.isStale).toBe(false);

      // Update inputAmount to 10.00 USD -> 365.00 NIO
      await act(async () => {
        latestVm.setInputAmount('10.00');
      });
      expect(latestVm.convertedResult.convertedMinor).toBe(36500);
      expect(latestVm.convertedResult.formattedOutput).toBe('C$365.00');

      // Update customRate to 37.00 -> 370.00 NIO
      await act(async () => {
        latestVm.setCustomRate('37.00');
      });
      expect(latestVm.convertedResult.convertedMinor).toBe(37000);
      expect(latestVm.convertedResult.formattedOutput).toBe('C$370.00');

      // Swap direction to NIO -> USD and enter 740.00 NIO -> 20.00 USD
      await act(async () => {
        latestVm.swapDirection();
        latestVm.setInputAmount('740.00');
      });
      expect(latestVm.direction).toBe(DIRECTIONS.NIO_TO_USD);
      expect(latestVm.fromCurrency).toBe('NIO');
      expect(latestVm.toCurrency).toBe('USD');
      expect(latestVm.convertedResult.convertedMinor).toBe(2000);
      expect(latestVm.convertedResult.formattedOutput).toBe('$20.00');

      await act(async () => {
        tree.unmount();
      });
    });

    test('saveDefaultRate persists customRate and updates savedRateTimestamp', async () => {
      let latestVm;
      let tree;

      await act(async () => {
        tree = renderer.create(
          <HookHarness
            options={{ currencyService: mockCurrencyService }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      await act(async () => {
        latestVm.setCustomRate('36.85');
      });

      let saveResult;
      await act(async () => {
        saveResult = await latestVm.saveDefaultRate();
      });

      expect(saveResult.ok).toBe(true);
      expect(mockCurrencyService.saveRate).toHaveBeenCalledWith(
        36.85,
        DIRECTIONS.USD_TO_NIO,
        expect.any(String)
      );
      expect(latestVm.saveStatusMessage).toBe('Default exchange rate saved.');
      expect(latestVm.savedRateTimestamp).toBeTruthy();

      await act(async () => {
        tree.unmount();
      });
    });

    test('sets ERROR state if loading cached rate fails', async () => {
      mockCurrencyService.getLatestRate.mockRejectedValueOnce(new Error('SQLCipher read error'));
      let latestVm;
      let tree;

      await act(async () => {
        tree = renderer.create(
          <HookHarness
            options={{ currencyService: mockCurrencyService }}
            onRender={(vm) => {
              latestVm = vm;
            }}
          />
        );
      });

      expect(latestVm.screenState).toBe(VIEW_STATES.ERROR);
      expect(latestVm.errorMessage).toBe('SQLCipher read error');

      await act(async () => {
        tree.unmount();
      });
    });
  });
});
