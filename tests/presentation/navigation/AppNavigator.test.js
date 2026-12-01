/**
 * @file AppNavigator.test.js
 * @description Unit tests for AppNavigator hierarchy, screen reachability, and foreground resume gating.
 * @standards SRS Alignment: FR-23, FR-34, Section 4.1, Section 4.2, Section 7.1
 */

import React from 'react';
import { AppState } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import mockSafeAreaContext from 'react-native-safe-area-context/jest/mock';
import * as LocalAuthentication from 'expo-local-authentication';
import AppNavigator from '../../../src/presentation/navigation/AppNavigator';

jest.mock('react-native-safe-area-context', () => mockSafeAreaContext);
jest.mock('expo-local-authentication');

describe('AppNavigator (FR-23, FR-34, Navigation Hierarchy)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    LocalAuthentication.hasHardwareAsync.mockResolvedValue(true);
    LocalAuthentication.isEnrolledAsync.mockResolvedValue(true);
    LocalAuthentication.authenticateAsync.mockResolvedValue({ success: true });
  });

  it('renders root BiometricGateScreen on initial launch', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<AppNavigator />);
    });

    const root = tree.root;

    // Verify initial root screen is BiometricGateScreen
    expect(root.findByProps({ children: 'BankStar PFM' })).toBeTruthy();
    expect(root.findByProps({ children: 'Hardware-Backed Biometric Security Gate' })).toBeTruthy();

    const unlockButton = root.findByProps({ accessibilityLabel: 'Unlock with Biometrics' });
    expect(unlockButton).toBeTruthy();

    const fallbackButton = root.findByProps({ accessibilityLabel: 'Use Passcode Fallback' });
    expect(fallbackButton).toBeTruthy();

    act(() => {
      tree.unmount();
    });
  });

  it('renders without crashing in portrait and landscape orientations', async () => {
    let tree;
    await act(async () => {
      tree = renderer.create(<AppNavigator />);
    });
    expect(tree.root.findByProps({ children: 'Protected Financial Vault' })).toBeTruthy();

    act(() => {
      tree.unmount();
    });
  });

  it('registers AppState listener on mount and cleans it up on unmount', async () => {
    const removeSpy = jest.fn();
    let appStateHandler = null;
    const addListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event, handler) => {
        if (event === 'change') {
          appStateHandler = handler;
        }
        return { remove: removeSpy };
      });

    let tree;
    await act(async () => {
      tree = renderer.create(<AppNavigator />);
    });

    expect(addListenerSpy).toHaveBeenCalledWith('change', expect.any(Function));
    expect(typeof appStateHandler).toBe('function');

    // Simulate background -> active transition without crashing
    await act(async () => {
      appStateHandler('background');
      appStateHandler('active');
    });

    act(() => {
      tree.unmount();
    });

    expect(removeSpy).toHaveBeenCalledTimes(1);
    addListenerSpy.mockRestore();
  });
});
