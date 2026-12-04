/**
 * @file AppSettingsRepository.test.js
 * @description Unit tests for AppSettingsRepository verifying parameterized queries,
 *              atomic transactions, and biometric lock preference persistence.
 * @standards SRS Alignment: FR-23, FR-29, FR-30
 */

import {
  SETTING_KEYS,
  getSetting,
  setSetting,
  isBiometricLockEnabled,
  setBiometricLockEnabled,
  getPreferredCurrency,
  setPreferredCurrency,
} from '../../../src/data/repositories/AppSettingsRepository';
import * as SqlCipherClient from '../../../src/data/database/SqlCipherClient';

jest.mock('../../../src/data/database/SqlCipherClient');

describe('AppSettingsRepository (FR-23, FR-29, FR-30)', () => {
  let mockDb;

  beforeEach(() => {
    jest.clearAllMocks();
    mockDb = {
      execAsync: jest.fn().mockResolvedValue(),
      runAsync: jest.fn().mockResolvedValue({ changes: 1 }),
      getFirstAsync: jest.fn().mockResolvedValue(null),
    };
    SqlCipherClient.isInitialized.mockReturnValue(true);
    SqlCipherClient.getDatabase.mockReturnValue(mockDb);
  });

  it('defaults isBiometricLockEnabled to true when unset or DB uninitialized', async () => {
    SqlCipherClient.isInitialized.mockReturnValueOnce(false);
    await expect(isBiometricLockEnabled()).resolves.toBe(true);

    mockDb.getFirstAsync.mockResolvedValueOnce(null);
    await expect(isBiometricLockEnabled(mockDb)).resolves.toBe(true);
  });

  it('reads persisted biometric_lock_enabled setting via parameterized SQL', async () => {
    mockDb.getFirstAsync.mockResolvedValueOnce({
      key: SETTING_KEYS.BIOMETRIC_LOCK_ENABLED,
      value: 'false',
    });

    const enabled = await isBiometricLockEnabled(mockDb);
    expect(enabled).toBe(false);
    expect(mockDb.getFirstAsync).toHaveBeenCalledWith(
      'SELECT key, value FROM app_settings WHERE key = ?;',
      [SETTING_KEYS.BIOMETRIC_LOCK_ENABLED]
    );
  });

  it('persists biometric_lock_enabled inside an atomic transaction', async () => {
    const result = await setBiometricLockEnabled(false, mockDb);

    expect(result).toBe(false);
    expect(mockDb.execAsync).toHaveBeenNthCalledWith(1, 'BEGIN TRANSACTION;');
    expect(mockDb.runAsync).toHaveBeenCalledWith(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
      [SETTING_KEYS.BIOMETRIC_LOCK_ENABLED, 'false']
    );
    expect(mockDb.execAsync).toHaveBeenNthCalledWith(2, 'COMMIT;');
  });

  it('rolls back transaction if setSetting write fails', async () => {
    mockDb.runAsync.mockRejectedValueOnce(new Error('SQLITE_BUSY'));

    await expect(setSetting('test_key', 'val', mockDb)).rejects.toThrow('SQLITE_BUSY');
    expect(mockDb.execAsync).toHaveBeenNthCalledWith(1, 'BEGIN TRANSACTION;');
    expect(mockDb.execAsync).toHaveBeenNthCalledWith(2, 'ROLLBACK;');
  });

  it('returns null from getSetting for blank keys', async () => {
    await expect(getSetting('', mockDb)).resolves.toBeNull();
    expect(mockDb.getFirstAsync).not.toHaveBeenCalled();
  });

  it('defaults preferredCurrency to USD and persists USD/NIO selections atomically', async () => {
    SqlCipherClient.isInitialized.mockReturnValueOnce(false);
    await expect(getPreferredCurrency()).resolves.toBe('USD');

    mockDb.getFirstAsync.mockResolvedValueOnce({
      key: SETTING_KEYS.PREFERRED_CURRENCY,
      value: 'NIO',
    });
    await expect(getPreferredCurrency(mockDb)).resolves.toBe('NIO');

    await expect(setPreferredCurrency('NIO', mockDb)).resolves.toBe('NIO');
    expect(mockDb.runAsync).toHaveBeenCalledWith(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
      [SETTING_KEYS.PREFERRED_CURRENCY, 'NIO']
    );

    await expect(setPreferredCurrency('EUR', mockDb)).rejects.toThrow(
      /Invalid preferred currency/
    );
  });
});
