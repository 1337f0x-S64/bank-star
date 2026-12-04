/**
 * @file ExpenseHistoryScreen.test.js
 * @description Unit tests for ExpenseHistoryScreen verifying FlatList rendering, edit navigation, and delete confirmation dialog.
 * @standards SRS Alignment: FR-03, FR-04, FR-05, FR-06, Section 4.1
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import ExpenseHistoryScreen from '../../../src/presentation/screens/ExpenseHistoryScreen';
import defaultExpenseService from '../../../src/domain/services/ExpenseService';
import defaultCategoryRepository from '../../../src/data/repositories/CategoryRepository';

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

// Mock services/repositories
jest.mock('../../../src/domain/services/ExpenseService');
jest.mock('../../../src/data/repositories/CategoryRepository');

describe('ExpenseHistoryScreen (FR-03, FR-04, FR-05, FR-06)', () => {
  let mockNavigation;

  const sampleExpense = {
    id: 'exp-test-1',
    amount_minor: 3500, // $35.00
    currency_code: 'USD',
    expense_date: '2026-11-29',
    description: 'Weekly Dinner',
    category_id: 1,
    created_at: '2026-11-29T12:00:00.000Z',
    updated_at: '2026-11-29T12:00:00.000Z',
  };

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    };

    defaultExpenseService.getAllExpenses = jest.fn().mockResolvedValue([sampleExpense]);
    defaultExpenseService.getExpensesByDateRange = jest.fn().mockResolvedValue([sampleExpense]);
    defaultExpenseService.deleteExpense = jest.fn().mockResolvedValue(true);
    jest.spyOn(defaultCategoryRepository, 'getAll').mockResolvedValue([
      { id: 1, name: 'Food', is_default: true },
    ]);
  });

  it('renders FlatList with expense items, category badge, and formatted amounts', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<ExpenseHistoryScreen navigation={mockNavigation} />);
    });

    const root = tree.root;

    const flatList = root.findByProps({ testID: 'expenses-flatlist' });
    expect(flatList).toBeTruthy();

    const item = root.findByProps({ testID: 'expense-item-exp-test-1' });
    expect(item).toBeTruthy();

    const amount = root.findByProps({ testID: 'expense-amount-exp-test-1' });
    expect(amount.props.children).toBe('$35.00');

    act(() => {
      tree.unmount();
    });
  });

  it('navigates to AddEditExpense in edit mode when edit button is pressed', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<ExpenseHistoryScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const editBtn = root.findByProps({ testID: 'edit-expense-exp-test-1' });
    expect(editBtn).toBeTruthy();

    act(() => {
      editBtn.props.onPress();
    });

    expect(mockNavigation.navigate).toHaveBeenCalledWith('AddEditExpense', {
      expense: sampleExpense,
    });

    act(() => {
      tree.unmount();
    });
  });

  it('opens delete confirmation modal and executes delete upon confirmation', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<ExpenseHistoryScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const deleteBtn = root.findByProps({ testID: 'delete-expense-exp-test-1' });
    expect(deleteBtn).toBeTruthy();

    act(() => {
      deleteBtn.props.onPress();
    });

    const confirmDialog = root.findByProps({ testID: 'delete-confirmation-dialog' });
    expect(confirmDialog).toBeTruthy();

    const confirmBtn = root.findByProps({ testID: 'confirm-delete-button' });
    await act(async () => {
      confirmBtn.props.onPress();
    });

    expect(defaultExpenseService.deleteExpense).toHaveBeenCalledWith(
      'exp-test-1',
      'exp-test-1'
    );

    act(() => {
      tree.unmount();
    });
  });

  it('navigates back to dashboard when back button is pressed', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<ExpenseHistoryScreen navigation={mockNavigation} />);
    });

    const root = tree.root;
    const backBtn = root.findByProps({ testID: 'back-to-dashboard-button' });
    expect(backBtn).toBeTruthy();

    act(() => {
      backBtn.props.onPress();
    });

    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
  });
});
