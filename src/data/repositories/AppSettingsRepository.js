/**
 * @file AppSettingsRepository.js
 * @description Data access repository for persistent application settings stored in SQLCipher.
 * @standards SRS Alignment: FR-23, FR-29, FR-30, Section 6.1
 * @constitutional-mandates
 *   1. Parameterized Queries: All operations strictly execute parameterized statements (?).
 *   2. Atomic Transactions: All write operations execute inside BEGIN TRANSACTION / COMMIT with ROLLBACK on error.
 *   3. Fail-Safe Defaults: Biometric lock defaults to enabled (true) when unset or DB unavailable.
 */

'use strict';

import * as SqlCipherClient from '../database/SqlCipherClient';
import { createAppSetting } from '../../domain/models/schemas';

export const SETTING_KEYS = Object.freeze({
  BIOMETRIC_LOCK_ENABLED: 'biometric_lock_enabled',
});

/**
 * Resolves the database instance to use (injected or singleton).
 *
 * @param {object} [db]
 * @returns {object}
 */
function resolveDb(db) {
  if (db) {
    return db;
  }
  return SqlCipherClient.getDatabase();
}

/**
 * Executes a callback inside an atomic SQLite transaction with rollback handler.
 *
 * @template T
 * @param {object} db
 * @param {() => Promise<T>} operation
 * @returns {Promise<T>}
 */
async function withTransaction(db, operation) {
  await db.execAsync('BEGIN TRANSACTION;');
  try {
    const result = await operation();
    await db.execAsync('COMMIT;');
    return result;
  } catch (error) {
    await db.execAsync('ROLLBACK;').catch(() => {});
    throw error;
  }
}

/**
 * Retrieves an application setting by key.
 *
 * @param {string} key
 * @param {object} [db=null]
 * @returns {Promise<import('../../domain/models/schemas').AppSetting|null>}
 */
export async function getSetting(key, db = null) {
  if (!key || typeof key !== 'string' || key.trim() === '') {
    return null;
  }
  const database = resolveDb(db);
  const row = await database.getFirstAsync(
    'SELECT key, value FROM app_settings WHERE key = ?;',
    [key.trim()]
  );
  if (!row || typeof row !== 'object') {
    return null;
  }
  return createAppSetting({
    key: String(row.key),
    value: String(row.value),
  });
}

/**
 * Persists an application setting atomically using parameterized SQL.
 *
 * @param {string} key
 * @param {string|boolean|number} value
 * @param {object} [db=null]
 * @returns {Promise<import('../../domain/models/schemas').AppSetting>}
 */
export async function setSetting(key, value, db = null) {
  const setting = createAppSetting({
    key,
    value: typeof value === 'string' ? value : String(value),
  });
  const database = resolveDb(db);

  await withTransaction(database, async () => {
    await database.runAsync(
      'INSERT OR REPLACE INTO app_settings (key, value) VALUES (?, ?);',
      [setting.key, setting.value]
    );
  });

  return setting;
}

/**
 * Checks whether biometric auto-lock on launch/background is enabled in Settings.
 * Defaults to true when not configured or when database is not yet initialized.
 *
 * @param {object} [db=null]
 * @returns {Promise<boolean>}
 */
export async function isBiometricLockEnabled(db = null) {
  try {
    if (!db && !SqlCipherClient.isInitialized()) {
      return true;
    }
    const setting = await getSetting(SETTING_KEYS.BIOMETRIC_LOCK_ENABLED, db);
    if (!setting) {
      return true;
    }
    return setting.value !== 'false';
  } catch {
    return true;
  }
}

/**
 * Persists the biometric auto-lock preference.
 *
 * @param {boolean} enabled
 * @param {object} [db=null]
 * @returns {Promise<boolean>}
 */
export async function setBiometricLockEnabled(enabled, db = null) {
  const normalized = Boolean(enabled);
  await setSetting(
    SETTING_KEYS.BIOMETRIC_LOCK_ENABLED,
    normalized ? 'true' : 'false',
    db
  );
  return normalized;
}

export class AppSettingsRepository {
  /**
   * @param {object} [db=null]
   */
  constructor(db = null) {
    this.db = db;
  }

  async getSetting(key) {
    return getSetting(key, this.db);
  }

  async setSetting(key, value) {
    return setSetting(key, value, this.db);
  }

  async isBiometricLockEnabled() {
    return isBiometricLockEnabled(this.db);
  }

  async setBiometricLockEnabled(enabled) {
    return setBiometricLockEnabled(enabled, this.db);
  }
}

export default {
  SETTING_KEYS,
  getSetting,
  setSetting,
  isBiometricLockEnabled,
  setBiometricLockEnabled,
  AppSettingsRepository,
};
