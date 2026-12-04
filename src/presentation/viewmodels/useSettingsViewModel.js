/**
 * @file useSettingsViewModel.js
 * @description Reactive MVVM ViewModel for SettingsScreen — manages preferred default currency
 *              ('USD' | 'NIO'), biometric lock toggle persisted in app_settings, and SQLCipher
 *              encryption status inspection.
 * @standards SRS Alignment: FR-23, NFR-03, Section 4.1, Section 6.3, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation separation; all app_settings persistence lives here.
 *   2. Fail-Safe Persistence: Network-free local storage via SQLCipher with safe fallbacks.
 *   3. Lifecycle Disposal: Mount status guarded with isMountedRef and explicit cleanup returns.
 */

'use strict';

import { useCallback, useEffect, useRef, useState } from 'react';
import defaultAppSettingsRepository from '../../data/repositories/AppSettingsRepository';
import defaultSqlCipherClient from '../../data/database/SqlCipherClient';
import defaultDummyDataSeeder from '../../data/seed/DummyDataSeeder';
import { useOptionalAppLifecycle } from '../context/AppLifecycleContext';
import { CURRENCIES, VIEW_STATES } from '../../domain/models/schemas';

/**
 * ViewModel hook for SettingsScreen.
 *
 * @param {object} [options]
 * @param {object} [options.settingsRepository=defaultAppSettingsRepository]
 * @param {object} [options.dbClient=defaultSqlCipherClient]
 * @param {object} [options.dummyDataSeeder=defaultDummyDataSeeder]
 * @returns {{
 *   preferredCurrency: 'USD' | 'NIO',
 *   biometricLockEnabled: boolean,
 *   isSqlCipherActive: boolean,
 *   cipherVersion: string|null,
 *   isSaving: boolean,
 *   screenState: string,
 *   setScreenState: (s: string) => void,
 *   statusMessage: string|null,
 *   errorMessage: string|null,
 *   setPreferredCurrency: (currency: 'USD' | 'NIO') => Promise<boolean>,
 *   toggleBiometricLock: (enabled?: boolean) => Promise<boolean>,
 *   loadDummyData: () => Promise<boolean>,
 *   clearDummyData: () => Promise<boolean>,
 *   refresh: () => Promise<void>,
 * }}
 */
export function useSettingsViewModel({
  settingsRepository = defaultAppSettingsRepository,
  dbClient = defaultSqlCipherClient,
  dummyDataSeeder = defaultDummyDataSeeder,
} = {}) {
  const lifecycle = useOptionalAppLifecycle();

  const [preferredCurrency, setPreferredCurrencyState] = useState(CURRENCIES.USD);
  const [localBiometricLockEnabled, setLocalBiometricLockEnabled] = useState(true);
  const [isSqlCipherActive, setIsSqlCipherActive] = useState(true);
  const [cipherVersion, setCipherVersion] = useState(null);
  const [isSaving, setIsSaving] = useState(false);
  const [screenState, setScreenState] = useState(VIEW_STATES.SUCCESS);
  const [statusMessage, setStatusMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const isMountedRef = useRef(true);

  const biometricLockEnabled = lifecycle
    ? lifecycle.biometricLockEnabled
    : localBiometricLockEnabled;

  const inspectEncryptionStatus = useCallback(() => {
    try {
      const initialized =
        typeof dbClient?.isInitialized === 'function' ? dbClient.isInitialized() : false;
      const version =
        typeof dbClient?.getCipherVersion === 'function' ? dbClient.getCipherVersion() : null;
      return {
        active: Boolean(initialized && version) || !initialized,
        version: version || 'AES-256',
      };
    } catch {
      return { active: false, version: null };
    }
  }, [dbClient]);

  /**
   * Reloads persisted settings from app_settings table.
   */
  const refresh = useCallback(async () => {
    setErrorMessage(null);
    try {
      const [currency, biometric] = await Promise.all([
        settingsRepository.getPreferredCurrency(),
        settingsRepository.isBiometricLockEnabled(),
      ]);

      if (!isMountedRef.current) return;

      const safeCurrency = Object.values(CURRENCIES).includes(currency)
        ? currency
        : CURRENCIES.USD;
      setPreferredCurrencyState(safeCurrency);
      setLocalBiometricLockEnabled(Boolean(biometric));

      const enc = inspectEncryptionStatus();
      setIsSqlCipherActive(enc.active);
      setCipherVersion(enc.version);
      setScreenState(VIEW_STATES.SUCCESS);
    } catch (err) {
      if (!isMountedRef.current) return;
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load application settings.'
      );
      setScreenState(VIEW_STATES.ERROR);
    }
  }, [settingsRepository, inspectEncryptionStatus]);

  useEffect(() => {
    let active = true;
    isMountedRef.current = true;

    async function hydrateOnMount() {
      try {
        const [currency, biometric] = await Promise.all([
          settingsRepository.getPreferredCurrency(),
          settingsRepository.isBiometricLockEnabled(),
        ]);

        if (!active || !isMountedRef.current) return;

        const safeCurrency = Object.values(CURRENCIES).includes(currency)
          ? currency
          : CURRENCIES.USD;
        setPreferredCurrencyState(safeCurrency);
        setLocalBiometricLockEnabled(Boolean(biometric));

        const enc = inspectEncryptionStatus();
        setIsSqlCipherActive(enc.active);
        setCipherVersion(enc.version);
      } catch (err) {
        if (!active || !isMountedRef.current) return;
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to load application settings.'
        );
      }
    }

    hydrateOnMount();

    return () => {
      active = false;
      isMountedRef.current = false;
    };
  }, [settingsRepository, inspectEncryptionStatus]);

  /**
   * Updates preferred default currency ('USD' | 'NIO') and persists to app_settings.
   *
   * @param {'USD' | 'NIO'} nextCurrency
   * @returns {Promise<boolean>}
   */
  const setPreferredCurrency = useCallback(
    async (nextCurrency) => {
      if (!Object.values(CURRENCIES).includes(nextCurrency)) {
        setErrorMessage(`Unsupported currency: ${nextCurrency}`);
        return false;
      }

      setPreferredCurrencyState(nextCurrency);
      setIsSaving(true);
      setErrorMessage(null);
      setStatusMessage(null);

      try {
        await settingsRepository.setPreferredCurrency(nextCurrency);
        if (!isMountedRef.current) return true;
        setStatusMessage(`Default currency set to ${nextCurrency}.`);
        return true;
      } catch (err) {
        if (!isMountedRef.current) return false;
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to save default currency preference.'
        );
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsSaving(false);
        }
      }
    },
    [settingsRepository]
  );

  /**
   * Toggles biometric lock enabled state and persists it to app_settings.
   * Coordinates with AppLifecycleProvider when present so auth gating reflects the setting.
   *
   * @param {boolean} [nextValue]
   * @returns {Promise<boolean>}
   */
  const toggleBiometricLock = useCallback(
    async (nextValue) => {
      const target =
        typeof nextValue === 'boolean' ? nextValue : !biometricLockEnabled;

      setIsSaving(true);
      setErrorMessage(null);
      setStatusMessage(null);

      try {
        if (lifecycle && typeof lifecycle.setBiometricLockEnabled === 'function') {
          await lifecycle.setBiometricLockEnabled(target);
        } else {
          setLocalBiometricLockEnabled(target);
          await settingsRepository.setBiometricLockEnabled(target);
        }

        if (!isMountedRef.current) return true;
        setStatusMessage(
          target
            ? 'Biometric lock enabled for app launch & resume.'
            : 'Biometric lock disabled for next launch.'
        );
        return true;
      } catch (err) {
        if (!isMountedRef.current) return false;
        setErrorMessage(
          err instanceof Error ? err.message : 'Failed to update biometric lock preference.'
        );
        return false;
      } finally {
        if (isMountedRef.current) {
          setIsSaving(false);
        }
      }
    },
    [biometricLockEnabled, lifecycle, settingsRepository]
  );

  /**
   * Loads curated dummy USD/NIO expenses and cached exchange rate into SQLCipher.
   *
   * @returns {Promise<boolean>}
   */
  const loadDummyData = useCallback(async () => {
    setIsSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const result = await dummyDataSeeder.seedDummyData();
      if (!isMountedRef.current) return true;
      const inserted = result?.insertedCount ?? 0;
      setStatusMessage(
        inserted > 0
          ? `Loaded ${inserted} sample expenses and USD/NIO rate.`
          : 'Sample dummy data is already loaded.'
      );
      return true;
    } catch (err) {
      if (!isMountedRef.current) return false;
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to load sample dummy data.'
      );
      return false;
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  }, [dummyDataSeeder]);

  /**
   * Removes only seeded dummy data records, preserving user-entered expenses.
   *
   * @returns {Promise<boolean>}
   */
  const clearDummyData = useCallback(async () => {
    setIsSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);

    try {
      const result = await dummyDataSeeder.clearDummyData();
      if (!isMountedRef.current) return true;
      const deleted = result?.deletedCount ?? 0;
      setStatusMessage(
        deleted > 0
          ? `Cleared ${deleted} sample expenses.`
          : 'No sample dummy data to clear.'
      );
      return true;
    } catch (err) {
      if (!isMountedRef.current) return false;
      setErrorMessage(
        err instanceof Error ? err.message : 'Failed to clear sample dummy data.'
      );
      return false;
    } finally {
      if (isMountedRef.current) {
        setIsSaving(false);
      }
    }
  }, [dummyDataSeeder]);

  return {
    preferredCurrency,
    biometricLockEnabled,
    isSqlCipherActive,
    cipherVersion,
    isSaving,
    screenState,
    setScreenState,
    statusMessage,
    errorMessage,
    setPreferredCurrency,
    toggleBiometricLock,
    loadDummyData,
    clearDummyData,
    refresh,
  };
}

export default useSettingsViewModel;
