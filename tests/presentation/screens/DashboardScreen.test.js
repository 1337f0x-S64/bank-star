/**
 * @file DashboardScreen.test.js
 * @description Unit tests for DashboardScreen verifying today's spending card, offline badge, and quick-add FAB.
 * @standards SRS Alignment: FR-03, FR-34, Section 4.1
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import DashboardScreen from '../../../src/presentation/screens/DashboardScreen';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);

// Mock @react-navigation/native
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

describe('DashboardScreen (FR-03, Today Totals & FAB)', () => {
  let mockNavigation;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    };
  });

  it('renders today spending card with USD and NIO subtotals', () => {
    let tree;
    act(() => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;

    // Check today's spending card
    const todayCard = root.findByProps({ testID: 'todays-spending-card' });
    expect(todayCard).toBeTruthy();

    const usdSubtotal = root.findByProps({ testID: 'today-usd-subtotal' });
    expect(usdSubtotal).toBeTruthy();

    const nioSubtotal = root.findByProps({ testID: 'today-nio-subtotal' });
    expect(nioSubtotal).toBeTruthy();
  });

  it('renders offline status badge indicating encrypted vault state', () => {
    let tree;
    act(() => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const offlineBadge = root.findByProps({ testID: 'offline-status-badge' });
    expect(offlineBadge).toBeTruthy();
  });

  it('renders Quick-add FAB and navigates to AddEditExpense when pressed', () => {
    let tree;
    act(() => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const fab = root.findByProps({ testID: 'quick-add-fab' });
    expect(fab).toBeTruthy();

    act(() => {
      fab.props.onPress();
    });

    expect(mockNavigation.navigate).toHaveBeenCalledWith('AddEditExpense');
  });

  it('navigates to ExpenseHistory when navigation tile is pressed', () => {
    let tree;
    act(() => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const historyTile = root.findByProps({ testID: 'nav-expense-history' });
    expect(historyTile).toBeTruthy();

    act(() => {
      historyTile.props.onPress();
    });

    expect(mockNavigation.navigate).toHaveBeenCalledWith('ExpenseHistory');
  });
});
