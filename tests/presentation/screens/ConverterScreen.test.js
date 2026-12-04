/**
 * @file ConverterScreen.test.js
 * @description UI tests for ConverterScreen verifying currency swap button, live input/output card,
 *              manual rate editor with Save Default Rate action, and Offline / Cached Rate timestamp badge.
 * @standards SRS Alignment: FR-13, FR-14, FR-16, Section 4.1
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import ConverterScreen from '../../../src/presentation/screens/ConverterScreen';
import { DIRECTIONS } from '../../../src/presentation/viewmodels/useCurrencyViewModel';
import { VIEW_STATES } from '../../../src/domain/models/schemas';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);

jest.mock('@react-navigation/native', () => {
  const actualNav = jest.requireActual('@react-navigation/native');
  const ReactModule = require('react');
  return {
    ...actualNav,
    useFocusEffect: (effect) => {
      ReactModule.useEffect(effect, [effect]);
    },
  };
});

describe('ConverterScreen (Issue #13: Currency Converter & Manual Rate Editor)', () => {
  let mockNavigation;
  let mockViewModel;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    };

    mockViewModel = {
      inputAmount: '10.00',
      setInputAmount: jest.fn(),
      direction: DIRECTIONS.USD_TO_NIO,
      fromCurrency: 'USD',
      toCurrency: 'NIO',
      swapDirection: jest.fn(),
      customRate: '36.50',
      setCustomRate: jest.fn(),
      convertedResult: {
        amountMinor: 1000,
        convertedMinor: 36500,
        convertedMajor: '365.00',
        formattedInput: '$10.00',
        formattedOutput: 'C$365.00',
        rateLabel: '1 USD = 36.50 NIO',
      },
      savedRateTimestamp: '2026-12-01T10:00:00.000Z',
      isStale: false,
      amountError: null,
      rateError: null,
      isSaving: false,
      saveStatusMessage: null,
      saveDefaultRate: jest.fn().mockResolvedValue({ ok: true }),
      screenState: VIEW_STATES.SUCCESS,
      errorMessage: null,
      refresh: jest.fn(),
    };
  });

  test('renders direction, formatted converted output card, Offline / Cached Rate badge, and timestamp', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(
        <ConverterScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const root = tree.root;
    const directionNode = root.findByProps({ testID: 'direction-label' });
    const outputNode = root.findByProps({ testID: 'converted-output-value' });
    const timestampNode = root.findByProps({ testID: 'cached-rate-timestamp' });

    expect(directionNode.props.children.join('')).toContain('USD');
    expect(directionNode.props.children.join('')).toContain('NIO');
    expect(outputNode.props.children).toBe('C$365.00');
    expect(timestampNode.props.children.join('')).toContain('Last Updated:');

    await act(async () => {
      tree.unmount();
    });
  });

  test('renders stale rate indicator badge when cached rate is stale', async () => {
    mockViewModel.isStale = true;
    let tree;
    await act(async () => {
      tree = renderer.create(
        <ConverterScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const staleBadge = tree.root.findByProps({ testID: 'stale-rate-badge' });
    expect(staleBadge).toBeTruthy();

    await act(async () => {
      tree.unmount();
    });
  });

  test('invokes swapDirection, setInputAmount, setCustomRate, and saveDefaultRate on user actions', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(
        <ConverterScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const root = tree.root;

    await act(async () => {
      root.findByProps({ testID: 'swap-direction-button' }).props.onPress();
    });
    expect(mockViewModel.swapDirection).toHaveBeenCalledTimes(1);

    await act(async () => {
      root.findByProps({ testID: 'amount-input' }).props.onChangeText('25.00');
    });
    expect(mockViewModel.setInputAmount).toHaveBeenCalledWith('25.00');

    await act(async () => {
      root.findByProps({ testID: 'rate-input' }).props.onChangeText('36.75');
    });
    expect(mockViewModel.setCustomRate).toHaveBeenCalledWith('36.75');

    await act(async () => {
      root.findByProps({ testID: 'save-rate-button' }).props.onPress();
    });
    expect(mockViewModel.saveDefaultRate).toHaveBeenCalledTimes(1);

    await act(async () => {
      tree.unmount();
    });
  });
});
