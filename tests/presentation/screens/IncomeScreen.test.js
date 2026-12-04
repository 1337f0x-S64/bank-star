/**
 * @file IncomeScreen.test.js
 * @description UI tests for IncomeScreen verifying income summary, category allocation percentages,
 *              add/edit income form interactions, and delete confirmation dialog.
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import IncomeScreen from '../../../src/presentation/screens/IncomeScreen';
import { CURRENCIES, PERIOD_TYPES, VIEW_STATES } from '../../../src/domain/models/schemas';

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

describe('IncomeScreen (Income Entry & Category Spend Share)', () => {
  let mockNavigation;
  let mockVm;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    };

    mockVm = {
      activePeriod: PERIOD_TYPES.MONTHLY,
      setActivePeriod: jest.fn(),
      dateRangeLabel: 'Dec 1, 2026 — Dec 31, 2026',
      goToPreviousPeriod: jest.fn(),
      goToNextPeriod: jest.fn(),
      goToCurrentPeriod: jest.fn(),
      breakdown: {
        preferredCurrency: CURRENCIES.USD,
        hasIncome: true,
        incomeCount: 1,
        incomeUSDFormatted: '$1000.00',
        incomeNIOFormatted: 'C$0.00',
        incomeFormatted: '$1000.00',
        incomeAltFormatted: 'C$36500.00',
        spentFormatted: '$200.00',
        remainingFormatted: '$800.00',
        overspentFormatted: '$0.00',
        isOverspent: false,
        spentPercentOfIncome: 20,
        spentBarPercent: 20,
        remainingPercentOfIncome: 80,
        rateLabel: '1 USD = 36.50 NIO',
        isFallbackRate: false,
      },
      incomes: [
        {
          id: 'inc-1',
          amount_minor: 100000,
          currency_code: CURRENCIES.USD,
          income_date: '2026-12-01',
          source: 'Salary',
        },
      ],
      categoryAllocations: [
        {
          categoryId: 1,
          categoryName: 'Food',
          spentMinor: 15000,
          spentFormatted: '$150.00',
          usdMinor: 15000,
          nioMinor: 0,
          usdFormatted: '$150.00',
          nioFormatted: 'C$0.00',
          count: 2,
          percentOfIncome: 15,
          barPercent: 15,
        },
        {
          categoryId: 2,
          categoryName: 'Transportation',
          spentMinor: 5000,
          spentFormatted: '$50.00',
          usdMinor: 0,
          nioMinor: 182500,
          usdFormatted: '$0.00',
          nioFormatted: 'C$1825.00',
          count: 1,
          percentOfIncome: 5,
          barPercent: 5,
        },
      ],
      screenState: VIEW_STATES.SUCCESS,
      errorMessage: null,
      statusMessage: null,
      isFormOpen: false,
      editingIncome: null,
      currency: CURRENCIES.USD,
      setCurrency: jest.fn(),
      amountInput: '',
      setAmountInput: jest.fn(),
      sourceInput: '',
      setSourceInput: jest.fn(),
      incomeDate: '2026-12-04',
      setIncomeDate: jest.fn(),
      amountError: null,
      dateError: null,
      formError: null,
      isSaving: false,
      isDeleting: false,
      openAddForm: jest.fn(),
      openEditForm: jest.fn(),
      closeForm: jest.fn(),
      saveIncome: jest.fn(),
      deleteIncome: jest.fn(),
      refresh: jest.fn(),
    };
  });

  it('renders income hero summary and category spending percentage breakdown', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <IncomeScreen navigation={mockNavigation} viewModel={mockVm} />
      );
    });

    const root = tree.root;
    expect(root.findByProps({ testID: 'income-total-amount' }).props.children).toBe('$1000.00');
    expect(root.findByProps({ testID: 'income-spent-amount' }).props.children).toBe('$200.00');
    expect(root.findByProps({ testID: 'income-spent-percent' }).props.children).toBe('20.0% of income');
    expect(root.findByProps({ testID: 'income-remaining-amount' }).props.children).toBe('Remaining: $800.00');

    expect(root.findByProps({ testID: 'income-category-row-1' })).toBeTruthy();
    expect(root.findByProps({ testID: 'income-category-percent-1' }).props.children).toBe('15.0% of income');
    expect(root.findByProps({ testID: 'income-category-spent-1' }).props.children).toBe('$150.00');

    expect(root.findByProps({ testID: 'income-category-row-2' })).toBeTruthy();
    expect(root.findByProps({ testID: 'income-category-percent-2' }).props.children).toBe('5.0% of income');
  });

  it('opens add income form when + Add Income is pressed and saves on submit', () => {
    const formOpenVm = {
      ...mockVm,
      isFormOpen: true,
      amountInput: '500.00',
      sourceInput: 'Freelance',
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <IncomeScreen navigation={mockNavigation} viewModel={formOpenVm} />
      );
    });

    const root = tree.root;
    expect(root.findByProps({ testID: 'income-form-card' })).toBeTruthy();

    act(() => {
      root.findByProps({ testID: 'save-income-button' }).props.onPress();
    });
    expect(formOpenVm.saveIncome).toHaveBeenCalledTimes(1);
  });

  it('prompts confirmation modal before deleting an income entry', async () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <IncomeScreen navigation={mockNavigation} viewModel={mockVm} />
      );
    });

    const root = tree.root;
    act(() => {
      root.findByProps({ testID: 'delete-income-inc-1' }).props.onPress();
    });

    expect(root.findByProps({ testID: 'delete-income-dialog' })).toBeTruthy();

    await act(async () => {
      root.findByProps({ testID: 'confirm-delete-income-button' }).props.onPress();
    });

    expect(mockVm.deleteIncome).toHaveBeenCalledWith('inc-1');
  });
});
