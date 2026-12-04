/**
 * @file DashboardScreen.test.js
 * @description Unit tests for DashboardScreen verifying today's spending card, offline badge, and quick-add FAB.
 * @standards SRS Alignment: FR-03, FR-34, Section 4.1
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import DashboardScreen from '../../../src/presentation/screens/DashboardScreen';
import defaultExpenseService from '../../../src/domain/services/ExpenseService';
import defaultCategoryRepository from '../../../src/data/repositories/CategoryRepository';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);
jest.mock('../../../src/domain/services/ExpenseService');
jest.mock('../../../src/data/repositories/CategoryRepository');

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
    defaultExpenseService.getAllExpenses = jest.fn().mockResolvedValue([]);
    defaultExpenseService.getExpensesByDateRange = jest.fn().mockResolvedValue([]);
    jest.spyOn(defaultCategoryRepository, 'getAll').mockResolvedValue([]);
  });

  it('renders today spending card with USD and NIO subtotals', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;

    const todayCard = root.findByProps({ testID: 'todays-spending-card' });
    expect(todayCard).toBeTruthy();

    const usdSubtotal = root.findByProps({ testID: 'today-usd-subtotal' });
    expect(usdSubtotal).toBeTruthy();

    const nioSubtotal = root.findByProps({ testID: 'today-nio-subtotal' });
    expect(nioSubtotal).toBeTruthy();

    act(() => {
      tree.unmount();
    });
  });

  it('renders offline status badge indicating encrypted vault state', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const offlineBadge = root.findByProps({ testID: 'offline-status-badge' });
    expect(offlineBadge).toBeTruthy();

    act(() => {
      tree.unmount();
    });
  });

  it('renders Quick-add FAB and navigates to AddEditExpense when pressed', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const fab = root.findByProps({ testID: 'quick-add-fab' });
    expect(fab).toBeTruthy();

    act(() => {
      fab.props.onPress();
    });

    expect(mockNavigation.navigate).toHaveBeenCalledWith('AddEditExpense');

    act(() => {
      tree.unmount();
    });
  });

  it('navigates to ExpenseHistory when navigation tile is pressed', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const historyTile = root.findByProps({ testID: 'nav-expense-history' });
    expect(historyTile).toBeTruthy();

    act(() => {
      historyTile.props.onPress();
    });

    expect(mockNavigation.navigate).toHaveBeenCalledWith('ExpenseHistory');

    act(() => {
      tree.unmount();
    });
  });
});
