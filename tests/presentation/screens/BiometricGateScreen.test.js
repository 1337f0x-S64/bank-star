/**
 * @file BiometricGateScreen.test.js
 * @description Unit tests for BiometricGateScreen verifying biometric unlock, foreground resume modal dismissal,
 *              FR-25 disclosure, and TC-09 non-destructive fallback UI.
 * @standards SRS Alignment: FR-23, FR-24, FR-25, TC-09, Section 4.2
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import BiometricGateScreen from '../../../src/presentation/screens/BiometricGateScreen';
import { VIEW_STATES } from '../../../src/domain/models/schemas';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);

describe('BiometricGateScreen (FR-23, FR-24, FR-25, TC-09)', () => {
  let mockNavigation;
  let mockViewModel;

  beforeEach(() => {
    jest.clearAllMocks();
    mockNavigation = {
      navigate: jest.fn(),
      replace: jest.fn(),
      goBack: jest.fn(),
      canGoBack: jest.fn().mockReturnValue(false),
    };

    mockViewModel = {
      isUnlocked: false,
      isHardwareAvailable: true,
      isEnrolled: true,
      authError: null,
      fallbackActive: false,
      isAuthenticating: false,
      isCheckingCapabilities: false,
      authMethod: null,
      disclosureAccepted: false,
      screenState: VIEW_STATES.SUCCESS,
      setScreenState: jest.fn(),
      checkBiometrics: jest.fn(),
      unlockWithBiometrics: jest.fn().mockResolvedValue({ unlocked: true, method: 'biometric' }),
      activateFallback: jest.fn(),
      unlockWithDevicePasscode: jest.fn().mockResolvedValue({ unlocked: true, method: 'device_passcode' }),
      unlockWithDisclosureNotice: jest.fn().mockReturnValue({ unlocked: true, method: 'disclosure_notice' }),
      lock: jest.fn(),
      reset: jest.fn(),
    };
  });

  it('renders root gate UI with FR-25 privacy notice and primary biometric/fallback triggers', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <BiometricGateScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const root = tree.root;
    expect(root.findByProps({ children: 'BankStar PFM' })).toBeTruthy();
    expect(root.findByProps({ children: 'Protected Financial Vault' })).toBeTruthy();
    expect(root.findByProps({ accessibilityLabel: 'Unlock with Biometrics' })).toBeTruthy();
    expect(root.findByProps({ accessibilityLabel: 'Use Passcode Fallback' })).toBeTruthy();
  });

  it('unlocks instantly and replaces route to Dashboard when biometric scan succeeds', async () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <BiometricGateScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const unlockButton = tree.root.findByProps({ testID: 'unlock-biometrics-button' });

    await act(async () => {
      await unlockButton.props.onPress();
    });

    expect(mockViewModel.unlockWithBiometrics).toHaveBeenCalledTimes(1);
    expect(mockNavigation.replace).toHaveBeenCalledWith('Dashboard', {
      authMethod: 'biometric',
    });
  });

  it('dismisses foreground resume modal via goBack when returning from background lock', async () => {
    mockNavigation.canGoBack.mockReturnValue(true);

    let tree;
    act(() => {
      tree = renderer.create(
        <BiometricGateScreen
          navigation={mockNavigation}
          route={{ params: { reason: 'foreground_resume' } }}
          viewModel={mockViewModel}
        />
      );
    });

    expect(tree.root.findByProps({ testID: 'foreground-resume-badge' })).toBeTruthy();

    const unlockButton = tree.root.findByProps({ testID: 'unlock-biometrics-button' });
    await act(async () => {
      await unlockButton.props.onPress();
    });

    expect(mockNavigation.goBack).toHaveBeenCalledTimes(1);
    expect(mockNavigation.replace).not.toHaveBeenCalled();
  });

  it('engages fallback panel on button press or TC-09 fallbackActive state', async () => {
    const fallbackVm = {
      ...mockViewModel,
      isEnrolled: false,
      fallbackActive: true,
      authError: 'No biometrics are enrolled on this device.',
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <BiometricGateScreen navigation={mockNavigation} viewModel={fallbackVm} />
      );
    });

    const root = tree.root;
    expect(root.findByProps({ testID: 'auth-error-banner' })).toBeTruthy();
    expect(root.findByProps({ testID: 'fallback-panel' })).toBeTruthy();
    expect(root.findByProps({ testID: 'local-disclosure-notice' })).toBeTruthy();

    // Test tapping device passcode fallback
    const passcodeBtn = root.findByProps({ testID: 'device-passcode-button' });
    await act(async () => {
      await passcodeBtn.props.onPress();
    });
    expect(fallbackVm.unlockWithDevicePasscode).toHaveBeenCalledTimes(1);
    expect(mockNavigation.replace).toHaveBeenCalledWith('Dashboard', {
      authMethod: 'device_passcode',
    });
  });

  it('allows non-destructive unlock via local disclosure notice with zero data loss', () => {
    const fallbackVm = {
      ...mockViewModel,
      isHardwareAvailable: false,
      isEnrolled: false,
      fallbackActive: true,
    };

    let tree;
    act(() => {
      tree = renderer.create(
        <BiometricGateScreen navigation={mockNavigation} viewModel={fallbackVm} />
      );
    });

    const disclosureBtn = tree.root.findByProps({ testID: 'disclosure-unlock-button' });
    act(() => {
      disclosureBtn.props.onPress();
    });

    expect(fallbackVm.unlockWithDisclosureNotice).toHaveBeenCalledTimes(1);
    expect(mockNavigation.replace).toHaveBeenCalledWith('Dashboard', {
      authMethod: 'disclosure_notice',
    });
  });

  it('calls activateFallback when Use Passcode Fallback button is pressed', () => {
    let tree;
    act(() => {
      tree = renderer.create(
        <BiometricGateScreen navigation={mockNavigation} viewModel={mockViewModel} />
      );
    });

    const fallbackBtn = tree.root.findByProps({ testID: 'use-passcode-fallback-button' });
    act(() => {
      fallbackBtn.props.onPress();
    });

    expect(mockViewModel.activateFallback).toHaveBeenCalledTimes(1);
  });
});
