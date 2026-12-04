/**
 * @file MemoryDisposalAudit.test.js
 * @description Stress tests for Issue #16 verifying view-pop memory disposal, subscription cleanup,
 *              timer cancellation, and zero unmounted-component state update warnings across 20x rapid push/pop cycles.
 * @standards SRS Alignment: FR-32, NFR-08, TC-10, Constitutional Mandate #5
 */

import React from 'react';
import { AppState } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import * as LocalAuthentication from 'expo-local-authentication';

import AddEditExpenseScreen from '../../../src/presentation/screens/AddEditExpenseScreen';
import BiometricGateScreen from '../../../src/presentation/screens/BiometricGateScreen';
import DashboardScreen from '../../../src/presentation/screens/DashboardScreen';
import ReportsScreen from '../../../src/presentation/screens/ReportsScreen';
import ConverterScreen from '../../../src/presentation/screens/ConverterScreen';
import SettingsScreen from '../../../src/presentation/screens/SettingsScreen';
import { AppLifecycleProvider } from '../../../src/presentation/context/AppLifecycleContext';
import defaultCategoryRepository from '../../../src/data/repositories/CategoryRepository';
import defaultExpenseRepository from '../../../src/data/repositories/ExpenseRepository';
import defaultExpenseService from '../../../src/domain/services/ExpenseService';
import defaultSummaryService from '../../../src/domain/services/SummaryService';
import defaultCurrencyService from '../../../src/domain/services/CurrencyService';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);
jest.mock('expo-local-authentication');
jest.mock('../../../src/data/repositories/CategoryRepository');
jest.mock('../../../src/domain/services/ExpenseService');
jest.mock('../../../src/domain/services/SummaryService');
jest.mock('../../../src/domain/services/CurrencyService');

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

describe('Issue #16: View-Pop Memory Disposal & Subscription Cleanup Audit (FR-32, NFR-08)', () => {
  let consoleErrorSpy;
  let consoleWarnSpy;

  beforeEach(() => {
    jest.clearAllMocks();

    consoleErrorSpy = jest.spyOn(console, 'error').mockImplementation(() => {});
    consoleWarnSpy = jest.spyOn(console, 'warn').mockImplementation(() => {});

    LocalAuthentication.hasHardwareAsync.mockResolvedValue(true);
    LocalAuthentication.isEnrolledAsync.mockResolvedValue(true);
    LocalAuthentication.authenticateAsync.mockResolvedValue({ success: true });

    jest.spyOn(defaultCategoryRepository, 'getAll').mockResolvedValue([
      { id: 7, name: 'Other', is_default: true },
    ]);
    defaultExpenseService.getAllExpenses = jest.fn().mockResolvedValue([]);
    defaultExpenseService.getExpensesByDateRange = jest.fn().mockResolvedValue([]);
    defaultExpenseService.createExpense = jest.fn().mockResolvedValue({ id: 'exp-1' });
    defaultSummaryService.getDailySummary = jest.fn().mockResolvedValue({
      period: 'daily',
      startDate: '2026-12-01',
      endDate: '2026-12-01',
      totalUSDMinor: 0,
      totalNIOMinor: 0,
      totalUSDMajor: '0.00',
      totalNIOMajor: '0.00',
      usdCount: 0,
      nioCount: 0,
      count: 0,
    });
    defaultCurrencyService.getLatestRate = jest.fn().mockResolvedValue(null);
    jest.spyOn(defaultCurrencyService, 'isRateStale').mockReturnValue(false);
  });

  afterEach(() => {
    consoleErrorSpy.mockRestore();
    consoleWarnSpy.mockRestore();
  });

  function assertNoUnmountStateWarnings() {
    const allMessages = [
      ...consoleErrorSpy.mock.calls.flat(),
      ...consoleWarnSpy.mock.calls.flat(),
    ].map(String);

    const leakedWarnings = allMessages.filter(
      (msg) =>
        msg.includes("Can't perform a React state update on an unmounted component") ||
        msg.includes('unmounted component') ||
        msg.includes('not wrapped in act')
    );

    expect(leakedWarnings).toEqual([]);
  }

  it('rapidly pushes and pops AddEditExpenseScreen 20 times with in-flight promises and emits zero unmount warnings', async () => {
    const pendingResolvers = [];

    jest.spyOn(defaultCategoryRepository, 'getAll').mockImplementation(
      () =>
        new Promise((resolve) => {
          pendingResolvers.push(resolve);
        })
    );

    const mockNavigation = {
      setOptions: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn().mockReturnValue(true),
    };

    for (let i = 0; i < 20; i += 1) {
      let tree;
      act(() => {
        tree = renderer.create(
          <AddEditExpenseScreen navigation={mockNavigation} route={{}} />
        );
      });

      act(() => {
        tree.unmount();
      });
    }

    // Resolve all 20 deferred category queries AFTER unmount to verify AbortController/isMounted guards
    await act(async () => {
      while (pendingResolvers.length > 0) {
        const resolve = pendingResolvers.shift();
        resolve([{ id: 7, name: 'Other', is_default: true }]);
      }
    });

    assertNoUnmountStateWarnings();
  });

  it('cancels pending submit timer and prevents navigation.goBack if AddEditExpenseScreen pops mid-save', async () => {
    let resolveCreate;
    defaultExpenseService.createExpense = jest.fn(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        })
    );

    const mockNavigation = {
      setOptions: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn().mockReturnValue(true),
    };

    let tree;
    await act(async () => {
      tree = renderer.create(
        <AddEditExpenseScreen navigation={mockNavigation} route={{}} />
      );
    });

    const amountInput = tree.root.findByProps({ testID: 'amount-input' });
    const saveButton = tree.root.findByProps({ testID: 'save-button' });

    act(() => {
      amountInput.props.onChangeText('15.00');
    });

    // Start async save, then immediately pop/unmount screen before promise resolves
    let submitPromise;
    act(() => {
      submitPromise = saveButton.props.onPress();
    });

    act(() => {
      tree.unmount();
    });

    await act(async () => {
      resolveCreate({ id: 'late-exp' });
      await submitPromise;
    });

    expect(mockNavigation.goBack).not.toHaveBeenCalled();
    assertNoUnmountStateWarnings();
  });

  it('unsubscribes repository listeners and AppState listeners cleanly across rapid screen mount/unmount cycles', async () => {
    const subscribeSpy = jest.spyOn(defaultExpenseRepository, 'subscribe');
    const removeSpy = jest.fn();
    const addListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation(() => ({ remove: removeSpy }));

    const mockSettingsRepo = {
      isBiometricLockEnabled: jest.fn().mockResolvedValue(true),
      setBiometricLockEnabled: jest.fn().mockResolvedValue(true),
    };
    const mockDbClient = {
      flushPendingTransactions: jest.fn().mockResolvedValue(true),
    };
    const mockNavigation = {
      navigate: jest.fn(),
      replace: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn().mockReturnValue(true),
    };

    const screens = [
      <BiometricGateScreen key="gate" navigation={mockNavigation} />,
      <DashboardScreen key="dash" navigation={mockNavigation} />,
      <ReportsScreen key="reports" navigation={mockNavigation} />,
      <ConverterScreen key="conv" navigation={mockNavigation} />,
      <SettingsScreen key="settings" navigation={mockNavigation} />,
    ];

    for (let cycle = 0; cycle < 5; cycle += 1) {
      let tree;
      await act(async () => {
        tree = renderer.create(
          <AppLifecycleProvider
            settingsRepository={mockSettingsRepo}
            dbClient={mockDbClient}
          >
            {screens}
          </AppLifecycleProvider>
        );
      });

      act(() => {
        tree.unmount();
      });
    }

    // Exactly 1 AppState listener per provider mount (5 total), and all 5 cleanly removed on unmount
    expect(addListenerSpy).toHaveBeenCalledTimes(5);
    expect(removeSpy).toHaveBeenCalledTimes(5);
    expect(subscribeSpy).toHaveBeenCalledTimes(5);

    subscribeSpy.mockRestore();
    addListenerSpy.mockRestore();
    assertNoUnmountStateWarnings();
  });
});
