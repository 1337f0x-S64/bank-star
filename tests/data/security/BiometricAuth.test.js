/**
 * @file BiometricAuth.test.js
 * @description Unit tests for BiometricAuth hardware security wrapper (FR-23, FR-24, FR-25, TC-09).
 */

import * as LocalAuthentication from 'expo-local-authentication';
import * as SecureStore from 'expo-secure-store';
import {
  hasHardwareAsync,
  isEnrolledAsync,
  supportedAuthenticationTypesAsync,
  authenticateAsync,
  getBiometricCapabilities,
} from '../../../src/data/security/BiometricAuth';

jest.mock('expo-local-authentication');
jest.mock('expo-secure-store');

describe('BiometricAuth (FR-23, FR-25, TC-09)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('hasHardwareAsync', () => {
    it('returns true when biometric hardware is detected', async () => {
      LocalAuthentication.hasHardwareAsync.mockResolvedValueOnce(true);
      await expect(hasHardwareAsync()).resolves.toBe(true);
    });

    it('returns false safely if hardware check rejects', async () => {
      LocalAuthentication.hasHardwareAsync.mockRejectedValueOnce(new Error('Sensor error'));
      await expect(hasHardwareAsync()).resolves.toBe(false);
    });
  });

  describe('isEnrolledAsync', () => {
    it('returns true when biometrics are enrolled on the device', async () => {
      LocalAuthentication.isEnrolledAsync.mockResolvedValueOnce(true);
      await expect(isEnrolledAsync()).resolves.toBe(true);
    });

    it('returns false safely on unenrolled emulator or error', async () => {
      LocalAuthentication.isEnrolledAsync.mockResolvedValueOnce(false);
      await expect(isEnrolledAsync()).resolves.toBe(false);

      LocalAuthentication.isEnrolledAsync.mockRejectedValueOnce(new Error('Read error'));
      await expect(isEnrolledAsync()).resolves.toBe(false);
    });
  });

  describe('authenticateAsync (FR-25)', () => {
    it('returns success when OS biometric scan succeeds without storing any templates', async () => {
      LocalAuthentication.authenticateAsync.mockResolvedValueOnce({ success: true });

      const result = await authenticateAsync({
        promptMessage: 'Unlock BankStar PFM',
      });

      expect(result).toEqual({ success: true });
      expect(LocalAuthentication.authenticateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          promptMessage: 'Unlock BankStar PFM',
          disableDeviceFallback: false,
        })
      );
      // Enforce FR-25: zero writes to SecureStore or template capture
      expect(SecureStore.setItemAsync).not.toHaveBeenCalled();
    });

    it('returns non-throwing failure result when user cancels biometric prompt', async () => {
      LocalAuthentication.authenticateAsync.mockResolvedValueOnce({
        success: false,
        error: 'user_cancel',
      });

      const result = await authenticateAsync();
      expect(result).toEqual({
        success: false,
        error: 'user_cancel',
      });
    });

    it('returns safe unknown error result if OS prompt throws', async () => {
      LocalAuthentication.authenticateAsync.mockRejectedValueOnce(
        new Error('Hardware unavailable')
      );

      const result = await authenticateAsync();
      expect(result).toEqual({
        success: false,
        error: 'unknown',
        warning: 'Hardware unavailable',
      });
    });
  });

  describe('getBiometricCapabilities', () => {
    it('aggregates hardware, enrollment, and supported authentication types', async () => {
      LocalAuthentication.hasHardwareAsync.mockResolvedValueOnce(true);
      LocalAuthentication.isEnrolledAsync.mockResolvedValueOnce(true);
      LocalAuthentication.supportedAuthenticationTypesAsync.mockResolvedValueOnce([1, 2]);

      const capabilities = await getBiometricCapabilities();
      expect(capabilities).toEqual({
        isHardwareAvailable: true,
        isEnrolled: true,
        supportedTypes: [1, 2],
      });
    });

    it('returns empty supportedTypes on error', async () => {
      LocalAuthentication.supportedAuthenticationTypesAsync.mockRejectedValueOnce(
        new Error('Unsupported')
      );
      await expect(supportedAuthenticationTypesAsync()).resolves.toEqual([]);
    });
  });
});
