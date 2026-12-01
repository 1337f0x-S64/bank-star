/**
 * @file useAuthViewModel.js
 * @description Reactive MVVM ViewModel governing hardware biometric gating, app foreground resume
 *              locking, and non-destructive passcode/disclosure fallback flows.
 * @standards SRS Alignment: FR-23, FR-24, FR-25, TC-09, Section 4.2, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Views contain zero LocalAuthentication or security logic; all state lives here.
 *   2. FR-25 Compliance: Zero biometric templates or passcodes are ever stored or logged by the app.
 *   3. Non-Destructive Fallback (TC-09): Canceled scans or unenrolled hardware engage the fallback
 *      path safely with zero deletion or corruption of encrypted database records.
 *   4. Lifecycle Disposal: Async callbacks check isMountedRef before updating state.
 */

'use strict';

import { useCallback, useEffect, useRef, useState } from 'react';
import defaultBiometricAuth from '../../data/security/BiometricAuth';
import { VIEW_STATES } from '../../domain/models/schemas';

/**
 * Maps LocalAuthentication error codes to clear, non-destructive user guidance.
 *
 * @param {string|undefined} errorCode
 * @returns {string}
 */
export function mapAuthErrorToMessage(errorCode) {
  switch (errorCode) {
    case 'user_cancel':
    case 'app_cancel':
    case 'system_cancel':
      return 'Biometric authentication was canceled. Use passcode or fallback disclosure to unlock safely with zero data loss.';
    case 'user_fallback':
      return 'Fallback authentication selected. Enter your device passcode or review the local unlock disclosure notice.';
    case 'not_enrolled':
      return 'No biometrics are enrolled on this device. Engage the safe fallback gate below to continue without data loss.';
    case 'not_available':
      return 'Biometric sensor is unavailable on this device. Engage the safe fallback gate below to continue without data loss.';
    case 'passcode_not_set':
      return 'No device passcode is configured. Review and acknowledge the local unlock disclosure notice below to unlock safely.';
    case 'lockout':
      return 'Biometric sensor is temporarily locked due to too many attempts. Use device passcode or safe fallback below.';
    case 'timeout':
      return 'Biometric authentication timed out. Retry or use the safe fallback path below.';
    case 'authentication_failed':
      return 'Biometric match was not recognized. Try again or use the safe fallback path.';
    default:
      return 'Biometric verification did not complete. You can retry or unlock safely via the fallback gate.';
  }
}

/**
 * ViewModel hook for BiometricGateScreen.
 *
 * @param {object} [options]
 * @param {object} [options.biometricAuth=defaultBiometricAuth] - Injectable biometric auth service
 * @param {boolean} [options.autoCheckOnMount=true] - Whether to check hardware capabilities on mount
 * @returns {{
 *   isUnlocked: boolean,
 *   isHardwareAvailable: boolean,
 *   isEnrolled: boolean,
 *   authError: string|null,
 *   fallbackActive: boolean,
 *   isAuthenticating: boolean,
 *   isCheckingCapabilities: boolean,
 *   authMethod: string|null,
 *   disclosureAccepted: boolean,
 *   screenState: string,
 *   setScreenState: (s: string) => void,
 *   checkBiometrics: () => Promise<{ isHardwareAvailable: boolean, isEnrolled: boolean }>,
 *   unlockWithBiometrics: () => Promise<{ unlocked: boolean, method?: string, reason?: string }>,
 *   activateFallback: () => void,
 *   unlockWithDevicePasscode: () => Promise<{ unlocked: boolean, method?: string, reason?: string }>,
 *   unlockWithDisclosureNotice: () => { unlocked: boolean, method: string },
 *   lock: () => void,
 *   reset: () => void,
 * }}
 */
export function useAuthViewModel({
  biometricAuth = defaultBiometricAuth,
  autoCheckOnMount = true,
} = {}) {
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [isHardwareAvailable, setIsHardwareAvailable] = useState(false);
  const [isEnrolled, setIsEnrolled] = useState(false);
  const [authError, setAuthError] = useState(null);
  const [fallbackActive, setFallbackActive] = useState(false);
  const [isAuthenticating, setIsAuthenticating] = useState(false);
  const [isCheckingCapabilities, setIsCheckingCapabilities] = useState(
    Boolean(autoCheckOnMount)
  );
  const [authMethod, setAuthMethod] = useState(null);
  const [disclosureAccepted, setDisclosureAccepted] = useState(false);
  const [screenState, setScreenState] = useState(VIEW_STATES.SUCCESS);

  const isMountedRef = useRef(true);

  /**
   * Checks device biometric hardware presence and enrollment status.
   * Engages fallback readiness safely if hardware is missing or unenrolled.
   */
  const checkBiometrics = useCallback(async () => {
    setIsCheckingCapabilities(true);

    try {
      const [hardware, enrolled] = await Promise.all([
        biometricAuth.hasHardwareAsync(),
        biometricAuth.isEnrolledAsync(),
      ]);

      if (!isMountedRef.current) {
        return { isHardwareAvailable: Boolean(hardware), isEnrolled: Boolean(enrolled) };
      }

      const safeHardware = Boolean(hardware);
      const safeEnrolled = Boolean(enrolled);

      setIsHardwareAvailable(safeHardware);
      setIsEnrolled(safeEnrolled);

      if (!safeHardware) {
        setFallbackActive(true);
        setAuthError(
          'Biometric hardware is unavailable on this device. Safe fallback unlock is active with zero data loss.'
        );
      } else if (!safeEnrolled) {
        setFallbackActive(true);
        setAuthError(
          'No biometrics are enrolled on this device. Safe fallback unlock is active with zero data loss.'
        );
      }

      return { isHardwareAvailable: safeHardware, isEnrolled: safeEnrolled };
    } catch {
      if (!isMountedRef.current) {
        return { isHardwareAvailable: false, isEnrolled: false };
      }
      setIsHardwareAvailable(false);
      setIsEnrolled(false);
      setFallbackActive(true);
      setAuthError(
        'Unable to verify biometric sensor status. Safe fallback unlock is active with zero data loss.'
      );
      return { isHardwareAvailable: false, isEnrolled: false };
    } finally {
      if (isMountedRef.current) {
        setIsCheckingCapabilities(false);
      }
    }
  }, [biometricAuth]);

  /**
   * Triggers OS biometric authentication prompt (FR-23).
   * Enforces FR-25 (zero biometric templates captured or stored).
   * Safely engages fallbackActive on cancellation, missing hardware, or unenrolled devices (TC-09).
   */
  const unlockWithBiometrics = useCallback(async () => {
    setIsAuthenticating(true);
    setAuthError(null);

    try {
      const [hardware, enrolled] = await Promise.all([
        biometricAuth.hasHardwareAsync(),
        biometricAuth.isEnrolledAsync(),
      ]);

      if (!isMountedRef.current) {
        return { unlocked: false, reason: 'unmounted' };
      }

      const safeHardware = Boolean(hardware);
      const safeEnrolled = Boolean(enrolled);
      setIsHardwareAvailable(safeHardware);
      setIsEnrolled(safeEnrolled);

      if (!safeHardware) {
        setIsUnlocked(false);
        setFallbackActive(true);
        setAuthError(mapAuthErrorToMessage('not_available'));
        return { unlocked: false, reason: 'not_available' };
      }

      if (!safeEnrolled) {
        setIsUnlocked(false);
        setFallbackActive(true);
        setAuthError(mapAuthErrorToMessage('not_enrolled'));
        return { unlocked: false, reason: 'not_enrolled' };
      }

      const result = await biometricAuth.authenticateAsync({
        promptMessage: 'Authenticate to access BankStar PFM',
        cancelLabel: 'Cancel',
        fallbackLabel: 'Use Passcode',
        disableDeviceFallback: false,
      });

      if (!isMountedRef.current) {
        return { unlocked: false, reason: 'unmounted' };
      }

      if (result && result.success === true) {
        setIsUnlocked(true);
        setFallbackActive(false);
        setAuthError(null);
        setAuthMethod('biometric');
        setScreenState(VIEW_STATES.SUCCESS);
        return { unlocked: true, method: 'biometric' };
      }

      const errCode = result?.error || 'authentication_failed';
      setIsUnlocked(false);
      setFallbackActive(true);
      setAuthError(mapAuthErrorToMessage(errCode));
      return { unlocked: false, reason: errCode };
    } catch {
      if (!isMountedRef.current) {
        return { unlocked: false, reason: 'unknown' };
      }
      setIsUnlocked(false);
      setFallbackActive(true);
      setAuthError(mapAuthErrorToMessage('unknown'));
      return { unlocked: false, reason: 'unknown' };
    } finally {
      if (isMountedRef.current) {
        setIsAuthenticating(false);
      }
    }
  }, [biometricAuth]);

  /**
   * Activates the non-destructive fallback gate UI so the user can enter a device
   * passcode or review the local unlock disclosure notice.
   */
  const activateFallback = useCallback(() => {
    setFallbackActive(true);
  }, []);

  /**
   * Attempts OS device passcode / credential fallback via LocalAuthentication.
   * If no device passcode is set (e.g., emulator) or canceled, preserves all local data
   * and keeps the local unlock disclosure notice accessible.
   */
  const unlockWithDevicePasscode = useCallback(async () => {
    setIsAuthenticating(true);
    setAuthError(null);

    try {
      const result = await biometricAuth.authenticateAsync({
        promptMessage: 'Enter device passcode to unlock BankStar PFM',
        cancelLabel: 'Cancel',
        disableDeviceFallback: false,
      });

      if (!isMountedRef.current) {
        return { unlocked: false, reason: 'unmounted' };
      }

      if (result && result.success === true) {
        setIsUnlocked(true);
        setFallbackActive(false);
        setAuthError(null);
        setAuthMethod('device_passcode');
        setScreenState(VIEW_STATES.SUCCESS);
        return { unlocked: true, method: 'device_passcode' };
      }

      const errCode = result?.error || 'passcode_not_set';
      setIsUnlocked(false);
      setFallbackActive(true);
      setAuthError(
        errCode === 'passcode_not_set' || errCode === 'not_available' || errCode === 'not_enrolled'
          ? 'Device passcode is not configured on this device/emulator. Review and acknowledge the local unlock disclosure notice below to unlock safely with zero data loss.'
          : mapAuthErrorToMessage(errCode)
      );
      return { unlocked: false, reason: errCode };
    } catch {
      if (!isMountedRef.current) {
        return { unlocked: false, reason: 'unknown' };
      }
      setIsUnlocked(false);
      setFallbackActive(true);
      setAuthError(
        'Device passcode prompt is unavailable. Review and acknowledge the local unlock disclosure notice below to continue safely.'
      );
      return { unlocked: false, reason: 'unknown' };
    } finally {
      if (isMountedRef.current) {
        setIsAuthenticating(false);
      }
    }
  }, [biometricAuth]);

  /**
   * Non-destructive fallback completion after the user reviews the local unlock disclosure notice.
   * Guarantees zero deletion or corruption of local SQLCipher/SecureStore records (TC-09).
   */
  const unlockWithDisclosureNotice = useCallback(() => {
    setDisclosureAccepted(true);
    setIsUnlocked(true);
    setFallbackActive(false);
    setAuthError(null);
    setAuthMethod('disclosure_notice');
    setScreenState(VIEW_STATES.SUCCESS);
    return { unlocked: true, method: 'disclosure_notice' };
  }, []);

  /**
   * Re-locks the gate (e.g., on foreground resume or manual vault lock).
   */
  const lock = useCallback(() => {
    setIsUnlocked(false);
    setAuthMethod(null);
    setAuthError(null);
    setDisclosureAccepted(false);
  }, []);

  /**
   * Lifecycle disposal helper (unmount-safe: does not mutate state after unmount).
   */
  const reset = useCallback(() => {
    isMountedRef.current = false;
  }, []);

  useEffect(() => {
    let cancelled = false;
    isMountedRef.current = true;

    async function syncCapabilitiesOnMount() {
      try {
        const [hardware, enrolled] = await Promise.all([
          biometricAuth.hasHardwareAsync(),
          biometricAuth.isEnrolledAsync(),
        ]);

        if (cancelled || !isMountedRef.current) {
          return;
        }

        const safeHardware = Boolean(hardware);
        const safeEnrolled = Boolean(enrolled);

        setIsHardwareAvailable(safeHardware);
        setIsEnrolled(safeEnrolled);

        if (!safeHardware) {
          setFallbackActive(true);
          setAuthError(
            'Biometric hardware is unavailable on this device. Safe fallback unlock is active with zero data loss.'
          );
        } else if (!safeEnrolled) {
          setFallbackActive(true);
          setAuthError(
            'No biometrics are enrolled on this device. Safe fallback unlock is active with zero data loss.'
          );
        }
      } catch {
        if (cancelled || !isMountedRef.current) {
          return;
        }
        setIsHardwareAvailable(false);
        setIsEnrolled(false);
        setFallbackActive(true);
        setAuthError(
          'Unable to verify biometric sensor status. Safe fallback unlock is active with zero data loss.'
        );
      } finally {
        if (!cancelled && isMountedRef.current) {
          setIsCheckingCapabilities(false);
        }
      }
    }

    if (autoCheckOnMount) {
      syncCapabilitiesOnMount();
    }

    return () => {
      cancelled = true;
      isMountedRef.current = false;
    };
  }, [autoCheckOnMount, biometricAuth]);

  return {
    isUnlocked,
    isHardwareAvailable,
    isEnrolled,
    authError,
    fallbackActive,
    isAuthenticating,
    isCheckingCapabilities,
    authMethod,
    disclosureAccepted,
    screenState,
    setScreenState,
    checkBiometrics,
    unlockWithBiometrics,
    activateFallback,
    unlockWithDevicePasscode,
    unlockWithDisclosureNotice,
    lock,
    reset,
  };
}

export default useAuthViewModel;
