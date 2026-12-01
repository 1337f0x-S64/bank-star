/**
 * @file useAuthViewModel.test.js
 * @description Unit tests for useAuthViewModel verifying biometric unlock, TC-09 cancellation/unenrolled fallback,
 *              and non-destructive disclosure unlock.
 * @standards SRS Alignment: FR-23, FR-24, FR-25, TC-09
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { useAuthViewModel } from '../../../src/presentation/viewmodels/useAuthViewModel';

describe('useAuthViewModel (FR-23, FR-24, FR-25, TC-09)', () => {
  let mockBiometricAuth;

  function TestAuthHookConsumer({ options, hookRef }) {
    const vm = useAuthViewModel(options);
    hookRef.current = vm;
    return null;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    mockBiometricAuth = {
      hasHardwareAsync: jest.fn().mockResolvedValue(true),
      isEnrolledAsync: jest.fn().mockResolvedValue(true),
      authenticateAsync: jest.fn().mockResolvedValue({ success: true }),
    };
  });

  it('checks biometric capabilities on mount and exposes required state shape', async () => {
    const hookRef = { current: null };

    await act(async () => {
      renderer.create(
        <TestAuthHookConsumer
          options={{ biometricAuth: mockBiometricAuth }}
          hookRef={hookRef}
        />
      );
    });

    expect(hookRef.current.isUnlocked).toBe(false);
    expect(hookRef.current.isHardwareAvailable).toBe(true);
    expect(hookRef.current.isEnrolled).toBe(true);
    expect(hookRef.current.authError).toBeNull();
    expect(hookRef.current.fallbackActive).toBe(false);
  });

  it('unlocks app instantly when enrolled biometric scan succeeds', async () => {
    const hookRef = { current: null };

    await act(async () => {
      renderer.create(
        <TestAuthHookConsumer
          options={{ biometricAuth: mockBiometricAuth }}
          hookRef={hookRef}
        />
      );
    });

    let outcome;
    await act(async () => {
      outcome = await hookRef.current.unlockWithBiometrics();
    });

    expect(outcome).toEqual({ unlocked: true, method: 'biometric' });
    expect(hookRef.current.isUnlocked).toBe(true);
    expect(hookRef.current.authError).toBeNull();
    expect(hookRef.current.fallbackActive).toBe(false);
    expect(hookRef.current.authMethod).toBe('biometric');
  });

  it('TC-09: engages fallback path safely when user cancels biometric prompt', async () => {
    mockBiometricAuth.authenticateAsync.mockResolvedValueOnce({
      success: false,
      error: 'user_cancel',
    });

    const hookRef = { current: null };

    await act(async () => {
      renderer.create(
        <TestAuthHookConsumer
          options={{ biometricAuth: mockBiometricAuth }}
          hookRef={hookRef}
        />
      );
    });

    let outcome;
    await act(async () => {
      outcome = await hookRef.current.unlockWithBiometrics();
    });

    expect(outcome).toEqual({ unlocked: false, reason: 'user_cancel' });
    expect(hookRef.current.isUnlocked).toBe(false);
    expect(hookRef.current.fallbackActive).toBe(true);
    expect(hookRef.current.authError).toMatch(/canceled/i);
  });

  it('TC-09: engages fallback path safely on an unenrolled emulator', async () => {
    mockBiometricAuth.hasHardwareAsync.mockResolvedValue(true);
    mockBiometricAuth.isEnrolledAsync.mockResolvedValue(false);

    const hookRef = { current: null };

    await act(async () => {
      renderer.create(
        <TestAuthHookConsumer
          options={{ biometricAuth: mockBiometricAuth }}
          hookRef={hookRef}
        />
      );
    });

    expect(hookRef.current.isHardwareAvailable).toBe(true);
    expect(hookRef.current.isEnrolled).toBe(false);
    expect(hookRef.current.fallbackActive).toBe(true);
    expect(hookRef.current.authError).toMatch(/not.*enrolled|no biometrics/i);

    // Attempting biometric unlock on unenrolled device must not call OS prompt and keeps fallback active
    let outcome;
    await act(async () => {
      outcome = await hookRef.current.unlockWithBiometrics();
    });

    expect(outcome).toEqual({ unlocked: false, reason: 'not_enrolled' });
    expect(mockBiometricAuth.authenticateAsync).not.toHaveBeenCalled();
    expect(hookRef.current.isUnlocked).toBe(false);
    expect(hookRef.current.fallbackActive).toBe(true);
  });

  it('TC-09: engages fallback path safely when biometric hardware is unavailable', async () => {
    mockBiometricAuth.hasHardwareAsync.mockResolvedValue(false);
    mockBiometricAuth.isEnrolledAsync.mockResolvedValue(false);

    const hookRef = { current: null };

    await act(async () => {
      renderer.create(
        <TestAuthHookConsumer
          options={{ biometricAuth: mockBiometricAuth }}
          hookRef={hookRef}
        />
      );
    });

    expect(hookRef.current.isHardwareAvailable).toBe(false);
    expect(hookRef.current.fallbackActive).toBe(true);

    let outcome;
    await act(async () => {
      outcome = await hookRef.current.unlockWithBiometrics();
    });

    expect(outcome).toEqual({ unlocked: false, reason: 'not_available' });
    expect(hookRef.current.fallbackActive).toBe(true);
    expect(hookRef.current.isUnlocked).toBe(false);
  });

  it('supports device passcode fallback and non-destructive disclosure notice unlock', async () => {
    // First attempt: device passcode succeeds
    const hookRef = { current: null };

    await act(async () => {
      renderer.create(
        <TestAuthHookConsumer
          options={{ biometricAuth: mockBiometricAuth }}
          hookRef={hookRef}
        />
      );
    });

    let passcodeOutcome;
    await act(async () => {
      passcodeOutcome = await hookRef.current.unlockWithDevicePasscode();
    });

    expect(passcodeOutcome).toEqual({ unlocked: true, method: 'device_passcode' });
    expect(hookRef.current.isUnlocked).toBe(true);

    // Lock again (e.g. foreground resume)
    act(() => {
      hookRef.current.lock();
    });
    expect(hookRef.current.isUnlocked).toBe(false);

    // Simulate emulator with no passcode set -> falls back to disclosure notice
    mockBiometricAuth.authenticateAsync.mockResolvedValueOnce({
      success: false,
      error: 'passcode_not_set',
    });

    await act(async () => {
      passcodeOutcome = await hookRef.current.unlockWithDevicePasscode();
    });

    expect(passcodeOutcome).toEqual({ unlocked: false, reason: 'passcode_not_set' });
    expect(hookRef.current.fallbackActive).toBe(true);
    expect(hookRef.current.isUnlocked).toBe(false);

    // User reviews & accepts local unlock disclosure notice -> unlocks safely without data loss
    let disclosureOutcome;
    act(() => {
      disclosureOutcome = hookRef.current.unlockWithDisclosureNotice();
    });

    expect(disclosureOutcome).toEqual({ unlocked: true, method: 'disclosure_notice' });
    expect(hookRef.current.isUnlocked).toBe(true);
    expect(hookRef.current.disclosureAccepted).toBe(true);
    expect(hookRef.current.authError).toBeNull();
  });
});
