/**
 * @file BiometricAuth.js
 * @description Hardware biometric authentication wrapper around expo-local-authentication.
 * @standards SRS Alignment: FR-23 (Biometric Gate), FR-24 (Safe Fallback), FR-25 (Zero Template Storage), TC-09, Section 4.2
 * @constitutional-mandates
 *   1. Hardware Delegation (FR-25): Zero biometric templates, scans, or raw credentials are ever
 *      captured, read, logged, or persisted by the application. All verification is delegated to OS Secure Enclave / BiometricPrompt.
 *   2. Resilience & Safe Failure: All async hardware checks and prompts are wrapped in try/catch
 *      with deterministic non-throwing failure objects so fallback flows never crash or corrupt data.
 */

'use strict';

import * as LocalAuthentication from 'expo-local-authentication';

/**
 * Checks whether biometric sensor hardware (Face ID, Touch ID, Fingerprint) is present on the device.
 *
 * @returns {Promise<boolean>} True if biometric hardware is available; false otherwise.
 */
export async function hasHardwareAsync() {
  try {
    const result = await LocalAuthentication.hasHardwareAsync();
    return Boolean(result);
  } catch {
    return false;
  }
}

/**
 * Checks whether at least one biometric identity is enrolled in the OS settings.
 *
 * @returns {Promise<boolean>} True if biometrics are enrolled; false otherwise.
 */
export async function isEnrolledAsync() {
  try {
    const result = await LocalAuthentication.isEnrolledAsync();
    return Boolean(result);
  } catch {
    return false;
  }
}

/**
 * Queries supported OS authentication types (e.g., Fingerprint, Facial Recognition).
 *
 * @returns {Promise<number[]>} Array of LocalAuthentication.AuthenticationType values.
 */
export async function supportedAuthenticationTypesAsync() {
  try {
    const types = await LocalAuthentication.supportedAuthenticationTypesAsync();
    return Array.isArray(types) ? types : [];
  } catch {
    return [];
  }
}

/**
 * Requests OS Face ID / Fingerprint / Device Credential prompt.
 * Enforces FR-25: zero biometric templates captured or stored by the app.
 *
 * @param {import('expo-local-authentication').LocalAuthenticationOptions} [options]
 * @returns {Promise<import('expo-local-authentication').LocalAuthenticationResult>}
 */
export async function authenticateAsync(options = {}) {
  const safeOptions = {
    promptMessage: 'Authenticate to unlock BankStar PFM',
    cancelLabel: 'Cancel',
    fallbackLabel: 'Use Passcode',
    disableDeviceFallback: false,
    ...options,
  };

  try {
    const result = await LocalAuthentication.authenticateAsync(safeOptions);
    if (result && typeof result === 'object' && typeof result.success === 'boolean') {
      return result;
    }
    return {
      success: false,
      error: 'unknown',
    };
  } catch (err) {
    return {
      success: false,
      error: 'unknown',
      warning: err instanceof Error ? err.message : 'Authentication prompt failed.',
    };
  }
}

/**
 * Inspects complete biometric capability status without prompting the user.
 *
 * @returns {Promise<{
 *   isHardwareAvailable: boolean,
 *   isEnrolled: boolean,
 *   supportedTypes: number[],
 * }>}
 */
export async function getBiometricCapabilities() {
  const [isHardwareAvailable, isEnrolled, supportedTypes] = await Promise.all([
    hasHardwareAsync(),
    isEnrolledAsync(),
    supportedAuthenticationTypesAsync(),
  ]);

  return {
    isHardwareAvailable,
    isEnrolled,
    supportedTypes,
  };
}

export default {
  hasHardwareAsync,
  isEnrolledAsync,
  supportedAuthenticationTypesAsync,
  authenticateAsync,
  getBiometricCapabilities,
};
