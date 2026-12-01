/**
 * @file OrientationAndLifecycle.test.js
 * @description Tests for Issue #15 verifying orientation rotation form retention (TC-10),
 *              ViewModel dataset refresh on AppState foreground resume, and Settings biometric lock integration.
 * @standards SRS Alignment: FR-23, FR-29, NFR-08, TC-10
 */

import React from 'react';
import { AppState } from 'react-native';
import * as ReactNative from 'react-native';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import AddEditExpenseScreen from '../../../src/presentation/screens/AddEditExpenseScreen';
import SettingsScreen from '../../../src/presentation/screens/SettingsScreen';
import { AppLifecycleProvider } from '../../../src/presentation/context/AppLifecycleContext';
import { useExpensesViewModel } from '../../../src/presentation/viewmodels/useExpensesViewModel';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);

describe('Issue #15: Orientation Retention, Resume Refresh & Settings Auto-Lock (TC-10)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('retains entered form values across portrait <-> landscape orientation flips without crashing', async () => {
    const dimensionsSpy = jest
      .spyOn(ReactNative, 'useWindowDimensions')
      .mockReturnValue({ width: 390, height: 844, scale: 2, fontScale: 1 });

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

    // Mid-entry: user selects NIO, enters amount and description
    const nioRadio = tree.root.findByProps({ accessibilityLabel: 'Select NIO' });
    const amountInput = tree.root.findByProps({ testID: 'amount-input' });
    const descriptionInput = tree.root.findByProps({ testID: 'description-input' });

    act(() => {
      nioRadio.props.onPress();
      amountInput.props.onChangeText('42.75');
      descriptionInput.props.onChangeText('Dinner before rotation');
    });

    expect(tree.root.findByProps({ testID: 'amount-input' }).props.value).toBe('42.75');
    expect(tree.root.findByProps({ testID: 'description-input' }).props.value).toBe(
      'Dinner before rotation'
    );

    // Flip to Landscape (844 x 390)
    dimensionsSpy.mockReturnValue({ width: 844, height: 390, scale: 2, fontScale: 1 });
    await act(async () => {
      tree.update(<AddEditExpenseScreen navigation={mockNavigation} route={{}} />);
    });

    expect(tree.root.findByProps({ testID: 'amount-input' }).props.value).toBe('42.75');
    expect(tree.root.findByProps({ testID: 'description-input' }).props.value).toBe(
      'Dinner before rotation'
    );
    expect(
      tree.root.findByProps({ accessibilityLabel: 'Select NIO' }).props.accessibilityState.checked
    ).toBe(true);

    // Flip back to Portrait (390 x 844)
    dimensionsSpy.mockReturnValue({ width: 390, height: 844, scale: 2, fontScale: 1 });
    await act(async () => {
      tree.update(<AddEditExpenseScreen navigation={mockNavigation} route={{}} />);
    });

    expect(tree.root.findByProps({ testID: 'amount-input' }).props.value).toBe('42.75');
    expect(tree.root.findByProps({ testID: 'description-input' }).props.value).toBe(
      'Dinner before rotation'
    );

    act(() => {
      tree.unmount();
    });
    dimensionsSpy.mockRestore();
  });

  it('refreshes active ViewModel datasets when AppState transitions from background to active', async () => {
    let appStateHandler = null;
    const removeSpy = jest.fn();
    const addListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event, handler) => {
        if (event === 'change') {
          appStateHandler = handler;
        }
        return { remove: removeSpy };
      });

    const mockSettingsRepo = {
      isBiometricLockEnabled: jest.fn().mockResolvedValue(true),
      setBiometricLockEnabled: jest.fn().mockResolvedValue(true),
    };
    const mockDbClient = {
      flushPendingTransactions: jest.fn().mockResolvedValue(true),
    };
    const mockExpenseService = {
      getAllExpenses: jest.fn().mockResolvedValue([]),
      getExpensesByDateRange: jest.fn().mockResolvedValue([]),
      deleteExpense: jest.fn().mockResolvedValue(true),
    };
    const mockCategoryRepo = {
      getAll: jest.fn().mockResolvedValue([]),
    };

    const vmRef = { current: null };
    function ActiveExpensesConsumer() {
      vmRef.current = useExpensesViewModel({
        expenseService: mockExpenseService,
        categoryRepository: mockCategoryRepo,
      });
      return null;
    }

    let tree;
    await act(async () => {
      tree = renderer.create(
        <AppLifecycleProvider
          settingsRepository={mockSettingsRepo}
          dbClient={mockDbClient}
        >
          <ActiveExpensesConsumer />
        </AppLifecycleProvider>
      );
    });

    const initialCalls = mockExpenseService.getAllExpenses.mock.calls.length;

    // Background then resume to active
    await act(async () => {
      appStateHandler('background');
      appStateHandler('active');
    });

    expect(mockDbClient.flushPendingTransactions).toHaveBeenCalledTimes(1);
    expect(mockExpenseService.getAllExpenses.mock.calls.length).toBeGreaterThan(initialCalls);

    act(() => {
      tree.unmount();
    });
    addListenerSpy.mockRestore();
  });

  it('persists biometric lock toggle from SettingsScreen into root AppLifecycleProvider', async () => {
    const mockSettingsRepo = {
      isBiometricLockEnabled: jest.fn().mockResolvedValue(true),
      setBiometricLockEnabled: jest.fn().mockResolvedValue(false),
    };
    const mockDbClient = {
      flushPendingTransactions: jest.fn().mockResolvedValue(true),
    };
    const mockNavigation = { goBack: jest.fn() };

    let tree;
    await act(async () => {
      tree = renderer.create(
        <AppLifecycleProvider
          settingsRepository={mockSettingsRepo}
          dbClient={mockDbClient}
        >
          <SettingsScreen navigation={mockNavigation} />
        </AppLifecycleProvider>
      );
    });

    const toggle = tree.root.findByProps({ testID: 'biometric-lock-switch' });
    expect(toggle.props.value).toBe(true);

    await act(async () => {
      toggle.props.onValueChange(false);
    });

    expect(mockSettingsRepo.setBiometricLockEnabled).toHaveBeenCalledWith(false);
    expect(tree.root.findByProps({ testID: 'biometric-lock-switch' }).props.value).toBe(false);

    act(() => {
      tree.unmount();
    });
  });
});
