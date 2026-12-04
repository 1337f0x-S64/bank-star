/**
 * @file SettingsScreen.test.js
 * @description Unit tests for SettingsScreen verifying biometric toggle, default currency picker,
 *              SQLCipher AES-256 Active badge, and prominent Capstone Local-Only Data Notice.
 * @standards SRS Alignment: FR-23, NFR-03, Section 4.1, Section 6.3
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import SettingsScreen from '../../../src/presentation/screens/SettingsScreen';
import { CURRENCIES, VIEW_STATES } from '../../../src/domain/models/schemas';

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

describe('SettingsScreen (Issue #18: FR-23, NFR-03)', () => {
  let mockNavigation;
  let mockViewModel;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigation = {
      navigate: jest.fn(),
      goBack: jest.fn(),
    };

    mockViewModel = {
      preferredCurrency: CURRENCIES.USD,
      biometricLockEnabled: true,
      isSqlCipherActive: true,
      cipherVersion: '4.6.1',
      isSaving: false,
      screenState: VIEW_STATES.SUCCESS,
      setScreenState: jest.fn(),
      statusMessage: null,
      errorMessage: null,
      setPreferredCurrency: jest.fn().mockResolvedValue(true),
      toggleBiometricLock: jest.fn().mockResolvedValue(true),
      loadDummyData: jest.fn().mockResolvedValue(true),
      clearDummyData: jest.fn().mockResolvedValue(true),
      refresh: jest.fn().mockResolvedValue(),
    };
  });

  it('renders biometric switch, currency picker, SQLCipher badge, and Capstone Local-Only Data Notice', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(
        <SettingsScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const root = tree.root;

    const biometricSwitch = root.findByProps({ testID: 'biometric-lock-switch' });
    expect(biometricSwitch.props.value).toBe(true);

    expect(root.findByProps({ testID: 'currency-option-USD' })).toBeTruthy();
    expect(root.findByProps({ testID: 'currency-option-NIO' })).toBeTruthy();

    const encryptionBadge = root.findByProps({ testID: 'encryption-status-badge' });
    expect(encryptionBadge.props.accessibilityLabel).toBe('SQLCipher AES-256 Active');

    const disclosureText = root.findByProps({ testID: 'capstone-disclosure-text' });
    expect(disclosureText.props.children).toContain(
      'Local-Only Data Notice: This application does not use cloud servers or account sync.'
    );
    expect(disclosureText.props.children).toContain(
      'Uninstalling the app permanently erases local records.'
    );

    act(() => {
      tree.unmount();
    });
  });

  it('invokes setPreferredCurrency when user picks NIO in default currency picker', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(
        <SettingsScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const nioOption = tree.root.findByProps({ testID: 'currency-option-NIO' });
    await act(async () => {
      await nioOption.props.onPress();
    });

    expect(mockViewModel.setPreferredCurrency).toHaveBeenCalledWith(CURRENCIES.NIO);

    act(() => {
      tree.unmount();
    });
  });

  it('invokes toggleBiometricLock when user toggles the biometric switch', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(
        <SettingsScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const biometricSwitch = tree.root.findByProps({ testID: 'biometric-lock-switch' });
    await act(async () => {
      await biometricSwitch.props.onValueChange(false);
    });

    expect(mockViewModel.toggleBiometricLock).toHaveBeenCalledWith(false);

    act(() => {
      tree.unmount();
    });
  });

  it('invokes loadDummyData and clearDummyData when demo data buttons are pressed', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(
        <SettingsScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const loadBtn = tree.root.findByProps({ testID: 'load-dummy-data-button' });
    await act(async () => {
      await loadBtn.props.onPress();
    });
    expect(mockViewModel.loadDummyData).toHaveBeenCalledTimes(1);

    const clearBtn = tree.root.findByProps({ testID: 'clear-dummy-data-button' });
    await act(async () => {
      await clearBtn.props.onPress();
    });
    expect(mockViewModel.clearDummyData).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });
  });
});
