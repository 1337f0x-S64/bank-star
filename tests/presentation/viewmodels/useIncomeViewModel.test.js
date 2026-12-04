/**
 * @file useIncomeViewModel.test.js
 * @description Unit tests for useIncomeViewModel verifying period breakdown, form validation,
 *              income CRUD actions, and subscription cleanup.
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { useIncomeViewModel } from '../../../src/presentation/viewmodels/useIncomeViewModel';
import { CURRENCIES, PERIOD_TYPES, VIEW_STATES } from '../../../src/domain/models/schemas';

function HookHarness({ options, onRender }) {
  const vm = useIncomeViewModel(options);
  onRender(vm);
  return null;
}

describe('useIncomeViewModel', () => {
  let mockIncomeService;
  let mockIncomeRepo;
  let mockExpenseRepo;
  let unsubIncome;
  let unsubExpense;

  const sampleBreakdown = {
    period: PERIOD_TYPES.MONTHLY,
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    incomes: [
      {
        id: 'inc-1',
        amount_minor: 100000,
        currency_code: CURRENCIES.USD,
        income_date: '2026-12-01',
        source: 'Salary',
      },
    ],
    preferredCurrency: CURRENCIES.USD,
    altCurrency: CURRENCIES.NIO,
    hasIncome: true,
    incomeCount: 1,
    expenseCount: 1,
    incomeUSDMinor: 100000,
    incomeNIOMinor: 0,
    incomeUSDFormatted: '$1000.00',
    incomeNIOFormatted: 'C$0.00',
    incomeOverallMinor: 100000,
    incomeFormatted: '$1000.00',
    incomeAltFormatted: 'C$36500.00',
    spentOverallMinor: 25000,
    spentFormatted: '$250.00',
    spentAltFormatted: 'C$9125.00',
    remainingMinor: 75000,
    remainingFormatted: '$750.00',
    overspentMinor: 0,
    overspentFormatted: '$0.00',
    isOverspent: false,
    spentPercentOfIncome: 25,
    spentBarPercent: 25,
    remainingPercentOfIncome: 75,
    rateLabel: '1 USD = 36.50 NIO',
    isFallbackRate: true,
    categoryAllocations: [
      {
        categoryId: 1,
        categoryName: 'Food',
        spentMinor: 25000,
        spentFormatted: '$250.00',
        spentAltFormatted: 'C$9125.00',
        usdMinor: 25000,
        nioMinor: 0,
        usdFormatted: '$250.00',
        nioFormatted: 'C$0.00',
        count: 1,
        percentOfIncome: 25,
        barPercent: 25,
      },
    ],
  };

  beforeEach(() => {
    jest.clearAllMocks();
    unsubIncome = jest.fn();
    unsubExpense = jest.fn();

    mockIncomeService = {
      getPeriodIncomeBreakdown: jest.fn().mockResolvedValue(sampleBreakdown),
      createIncome: jest.fn().mockResolvedValue({ id: 'inc-new' }),
      updateIncome: jest.fn().mockResolvedValue({ id: 'inc-1' }),
      deleteIncome: jest.fn().mockResolvedValue(true),
    };
    mockIncomeRepo = {
      subscribe: jest.fn(() => unsubIncome),
    };
    mockExpenseRepo = {
      subscribe: jest.fn(() => unsubExpense),
    };
  });

  it('loads monthly breakdown and unsubscribes both income and expense listeners on unmount', async () => {
    let latestVm;
    let tree;

    await act(async () => {
      tree = renderer.create(
        <HookHarness
          options={{
            incomeService: mockIncomeService,
            incomeRepository: mockIncomeRepo,
            expenseRepository: mockExpenseRepo,
            currencyService: null,
            settingsRepository: null,
            initialDate: '2026-12-04',
          }}
          onRender={(vm) => {
            latestVm = vm;
          }}
        />
      );
    });

    expect(latestVm.screenState).toBe(VIEW_STATES.SUCCESS);
    expect(latestVm.breakdown.incomeFormatted).toBe('$1000.00');
    expect(latestVm.categoryAllocations).toHaveLength(1);
    expect(mockIncomeRepo.subscribe).toHaveBeenCalledTimes(1);
    expect(mockExpenseRepo.subscribe).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });

    expect(unsubIncome).toHaveBeenCalledTimes(1);
    expect(unsubExpense).toHaveBeenCalledTimes(1);
  });

  it('validates amount and date before saving income, then creates income on valid input', async () => {
    let latestVm;

    await act(async () => {
      renderer.create(
        <HookHarness
          options={{
            incomeService: mockIncomeService,
            incomeRepository: mockIncomeRepo,
            expenseRepository: mockExpenseRepo,
            currencyService: null,
            settingsRepository: null,
            initialDate: '2026-12-04',
          }}
          onRender={(vm) => {
            latestVm = vm;
          }}
        />
      );
    });

    act(() => {
      latestVm.openAddForm();
    });
    expect(latestVm.isFormOpen).toBe(true);

    // Invalid empty amount
    let saved;
    await act(async () => {
      saved = await latestVm.saveIncome();
    });
    expect(saved).toBe(false);
    expect(latestVm.amountError).toBeTruthy();
    expect(mockIncomeService.createIncome).not.toHaveBeenCalled();

    // Valid input
    act(() => {
      latestVm.setAmountInput('1250.50');
      latestVm.setSourceInput('Freelance Project');
      latestVm.setIncomeDate('2026-12-04');
    });

    await act(async () => {
      saved = await latestVm.saveIncome();
    });
    expect(saved).toBe(true);
    expect(mockIncomeService.createIncome).toHaveBeenCalledWith({
      amount_minor: 125050,
      currency_code: CURRENCIES.USD,
      income_date: '2026-12-04',
      source: 'Freelance Project',
    });
    expect(latestVm.isFormOpen).toBe(false);
  });

  it('supports editing and deleting existing income entries', async () => {
    let latestVm;

    await act(async () => {
      renderer.create(
        <HookHarness
          options={{
            incomeService: mockIncomeService,
            incomeRepository: mockIncomeRepo,
            expenseRepository: mockExpenseRepo,
            currencyService: null,
            settingsRepository: null,
            initialDate: '2026-12-04',
          }}
          onRender={(vm) => {
            latestVm = vm;
          }}
        />
      );
    });

    act(() => {
      latestVm.openEditForm(sampleBreakdown.incomes[0]);
    });
    expect(latestVm.amountInput).toBe('1000.00');

    act(() => {
      latestVm.setAmountInput('1100.00');
    });
    await act(async () => {
      await latestVm.saveIncome();
    });
    expect(mockIncomeService.updateIncome).toHaveBeenCalledWith('inc-1', expect.objectContaining({
      amount_minor: 110000,
    }));

    await act(async () => {
      await latestVm.deleteIncome('inc-1');
    });
    expect(mockIncomeService.deleteIncome).toHaveBeenCalledWith('inc-1', 'inc-1');
  });
});
