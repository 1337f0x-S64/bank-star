/**
 * @file ReportsScreen.test.js
 * @description UI tests for ReportsScreen verifying period segment control, date stepper,
 *              dual USD/NIO subtotal cards, and optional converted total rendering.
 * @standards SRS Alignment: FR-07–FR-11, FR-12, Section 4.1
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import ReportsScreen from '../../../src/presentation/screens/ReportsScreen';
import { PERIOD_TYPES, VIEW_STATES } from '../../../src/domain/models/schemas';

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

describe('ReportsScreen (Issue #11: Period Subtotal Cards)', () => {
  let mockNavigation;
  let mockViewModel;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    };

    mockViewModel = {
      activePeriod: PERIOD_TYPES.WEEKLY,
      setActivePeriod: jest.fn(),
      dateRangeLabel: 'Nov 23, 2026 — Nov 29, 2026',
      goToPreviousPeriod: jest.fn(),
      goToNextPeriod: jest.fn(),
      goToCurrentPeriod: jest.fn(),
      summary: {
        period: PERIOD_TYPES.WEEKLY,
        startDate: '2026-11-23',
        endDate: '2026-11-29',
        totalUSDMinor: 1500,
        totalNIOMinor: 15000,
        usdCount: 2,
        nioCount: 2,
        count: 4,
      },
      usdFormatted: '$15.00',
      nioFormatted: 'C$150.00',
      convertedSummary: null,
      screenState: VIEW_STATES.SUCCESS,
      errorMessage: null,
      refresh: jest.fn(),
    };
  });

  it('renders separate Large USD and Large NIO subtotal cards with date range header', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <ReportsScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const root = tree.root;

    const dateHeader = root.findByProps({ testID: 'date-range-header' });
    expect(dateHeader.props.children).toBe('Nov 23, 2026 — Nov 29, 2026');

    const usdAmount = root.findByProps({ testID: 'usd-subtotal-amount' });
    expect(usdAmount.props.children).toBe('$15.00');

    const nioAmount = root.findByProps({ testID: 'nio-subtotal-amount' });
    expect(nioAmount.props.children).toBe('C$150.00');

    expect(() => root.findByProps({ testID: 'converted-combined-card' })).toThrow();
  });

  it('triggers setActivePeriod when switching Day, Week, Month, and Year tabs', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <ReportsScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const root = tree.root;

    act(() => {
      root.findByProps({ testID: 'period-tab-daily' }).props.onPress();
      root.findByProps({ testID: 'period-tab-monthly' }).props.onPress();
      root.findByProps({ testID: 'period-tab-yearly' }).props.onPress();
    });

    expect(mockViewModel.setActivePeriod).toHaveBeenCalledWith(PERIOD_TYPES.DAILY);
    expect(mockViewModel.setActivePeriod).toHaveBeenCalledWith(PERIOD_TYPES.MONTHLY);
    expect(mockViewModel.setActivePeriod).toHaveBeenCalledWith(PERIOD_TYPES.YEARLY);
  });

  it('triggers previous and next period navigation when stepper buttons are pressed', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <ReportsScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const root = tree.root;

    act(() => {
      root.findByProps({ testID: 'prev-period-button' }).props.onPress();
      root.findByProps({ testID: 'next-period-button' }).props.onPress();
    });

    expect(mockViewModel.goToPreviousPeriod).toHaveBeenCalledTimes(1);
    expect(mockViewModel.goToNextPeriod).toHaveBeenCalledTimes(1);
  });

  it('displays optional converted combined total when active exchange rate is provided', () => {
    const vmWithRate = {
      ...mockViewModel,
      convertedSummary: {
        targetCurrency: 'NIO',
        combinedMinor: 69750,
        combinedFormatted: 'C$697.50',
        rateLabel: '1 USD = 36.50 NIO',
        effectiveAt: '2026-11-30T10:00:00Z',
      },
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <ReportsScreen navigation={mockNavigation} viewModel={vmWithRate} />
      );
    });

    const root = tree.root;
    const convertedAmount = root.findByProps({ testID: 'converted-combined-amount' });
    expect(convertedAmount.props.children).toBe('C$697.50');

    const rateLabel = root.findByProps({ testID: 'converted-rate-label' });
    expect(rateLabel.props.children.join('')).toContain('1 USD = 36.50 NIO');
  });

  it('displays overall period total in preferredCurrency with alternate currency equivalent', () => {
    const vmWithPreferred = {
      ...mockViewModel,
      preferredCurrency: 'USD',
      convertedSummary: {
        targetCurrency: 'NIO',
        combinedMinor: 69750,
        combinedFormatted: 'C$697.50',
        totalUSDMinor: 1911,
        totalUSDFormatted: '$19.11',
        totalNIOMinor: 69750,
        totalNIOFormatted: 'C$697.50',
        rateLabel: '1 USD = 36.50 NIO',
        effectiveAt: null,
        isFallback: true,
      },
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <ReportsScreen navigation={mockNavigation} viewModel={vmWithPreferred} />
      );
    });

    const root = tree.root;
    expect(root.findByProps({ testID: 'converted-combined-amount' }).props.children).toBe('$19.11');
    expect(root.findByProps({ testID: 'converted-combined-alt' }).props.children.join('')).toContain('C$697.50');
    expect(root.findByProps({ testID: 'converted-rate-label' }).props.children.join('')).toContain('(fallback)');
  });
});
