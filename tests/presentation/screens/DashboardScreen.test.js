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
import defaultIncomeService from '../../../src/domain/services/IncomeService';
import defaultCategoryRepository from '../../../src/data/repositories/CategoryRepository';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);
jest.mock('../../../src/domain/services/ExpenseService');
jest.mock('../../../src/domain/services/IncomeService');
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
    defaultIncomeService.getPeriodIncomeBreakdown = jest.fn().mockResolvedValue({
      hasIncome: false,
      incomeFormatted: '$0.00',
      spentFormatted: '$0.00',
      remainingFormatted: '$0.00',
      spentPercentOfIncome: null,
      spentBarPercent: 0,
      categoryAllocations: [],
    });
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

  it('renders overall combined summatory alongside separated USD and NIO subtotals', async () => {
    defaultExpenseService.getExpensesByDateRange = jest.fn().mockResolvedValue([
      { id: 'd1', amount_minor: 1000, currency_code: 'USD', expense_date: '2026-12-04' },
      { id: 'd2', amount_minor: 36500, currency_code: 'NIO', expense_date: '2026-12-04' },
    ]);

    let tree;
    await act(async () => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    expect(root.findByProps({ testID: 'today-overall-total' })).toBeTruthy();
    expect(root.findByProps({ testID: 'today-overall-amount' }).props.children).toBe('$20.00');
    expect(root.findByProps({ testID: 'today-overall-alt' }).props.children.join('')).toContain('C$730.00');
    expect(root.findByProps({ testID: 'today-usd-amount' }).props.children).toBe('$10.00');
    expect(root.findByProps({ testID: 'today-nio-amount' }).props.children).toBe('C$365.00');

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

  it('displays monthly income & category spend card and navigates to Income screen when pressed', async () => {
    defaultIncomeService.getPeriodIncomeBreakdown = jest.fn().mockResolvedValue({
      hasIncome: true,
      incomeFormatted: '$1000.00',
      spentFormatted: '$250.00',
      remainingFormatted: '$750.00',
      overspentFormatted: '$0.00',
      isOverspent: false,
      spentPercentOfIncome: 25,
      spentBarPercent: 25,
      categoryAllocations: [
        { categoryId: 1, categoryName: 'Food', spentMinor: 15000, percentOfIncome: 15 },
      ],
    });

    let tree;
    await act(async () => {
      tree = renderer.create(<DashboardScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const incomeCard = root.findByProps({ testID: 'dashboard-income-card' });
    expect(incomeCard).toBeTruthy();
    expect(root.findByProps({ testID: 'dashboard-income-percent' }).props.children.join('')).toContain('25.0%');
    expect(root.findByProps({ testID: 'dashboard-income-top-categories' })).toBeTruthy();

    act(() => {
      incomeCard.props.onPress();
    });

    expect(mockNavigation.navigate).toHaveBeenCalledWith('Income');

    act(() => {
      tree.unmount();
    });
  });
});
