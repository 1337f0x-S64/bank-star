/**
 * @file AppLifecycleContext.jsx
 * @description Root lifecycle provider managing a single AppState listener for foreground resume,
 *              background auto-lock (respecting Settings preference), repository query flushing,
 *              and ViewModel dataset refresh signaling.
 * @standards SRS Alignment: FR-23, FR-29, NFR-08, TC-10, Section 4.2, Section 7.1
 * @constitutional-mandates
 *   1. Single Root Listener: Registers exactly one AppState.addEventListener('change', ...) and
 *      cleanly disposes of it in useEffect return to guarantee zero duplicate listeners or leaks.
 *   2. Background Commit & Auto-Lock: On transition to 'background', flushes pending SQLite
 *      transactions and marks the session locked if biometric lock is enabled in Settings.
 *   3. Resume Refresh: On transition from 'background' to 'active', increments resumeCount so
 *      mounted ViewModels refresh their datasets without resetting transient UI/form inputs.
 */

'use strict';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { AppState } from 'react-native';
import defaultAppSettingsRepository from '../../data/repositories/AppSettingsRepository';
import defaultSqlCipherClient from '../../data/database/SqlCipherClient';

export const AppLifecycleContext = createContext(null);

/**
 * Root provider coordinating AppState transitions, biometric lock state, and ViewModel refreshes.
 *
 * @param {object} props
 * @param {React.ReactNode} props.children
 * @param {object} [props.settingsRepository] - Injectable AppSettingsRepository for testing
 * @param {object} [props.dbClient] - Injectable SqlCipherClient for testing
 * @param {boolean} [props.initialBiometricLockEnabled=true] - Initial fallback setting before hydration
 * @returns {React.ReactElement}
 */
export function AppLifecycleProvider({
  children,
  settingsRepository = defaultAppSettingsRepository,
  dbClient = defaultSqlCipherClient,
  initialBiometricLockEnabled = true,
}) {
  const [appState, setAppState] = useState(AppState.currentState || 'active');
  const [biometricLockEnabled, setBiometricLockEnabledState] = useState(
    Boolean(initialBiometricLockEnabled)
  );
  const [isSessionLocked, setIsSessionLocked] = useState(
    Boolean(initialBiometricLockEnabled)
  );
  const [resumeCount, setResumeCount] = useState(0);
  const [lastBackgroundedAt, setLastBackgroundedAt] = useState(null);
  const [isSettingsHydrated, setIsSettingsHydrated] = useState(false);

  const appStateRef = useRef(AppState.currentState || 'active');
  const biometricLockEnabledRef = useRef(Boolean(initialBiometricLockEnabled));
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;

    async function hydrateSettings() {
      try {
        const enabled = await settingsRepository.isBiometricLockEnabled();
        if (!isMountedRef.current) return;
        const safeEnabled = Boolean(enabled);
        biometricLockEnabledRef.current = safeEnabled;
        setBiometricLockEnabledState(safeEnabled);
        if (!safeEnabled) {
          setIsSessionLocked(false);
        }
      } catch {
        // Keep safe default on transient error
      } finally {
        if (isMountedRef.current) {
          setIsSettingsHydrated(true);
        }
      }
    }

    hydrateSettings();

    return () => {
      isMountedRef.current = false;
    };
  }, [settingsRepository]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      const previousState = appStateRef.current;
      appStateRef.current = nextAppState;

      if (isMountedRef.current) {
        setAppState(nextAppState);
      }

      if (nextAppState === 'background' && previousState !== 'background') {
        if (isMountedRef.current) {
          setLastBackgroundedAt(Date.now());
          if (biometricLockEnabledRef.current) {
            setIsSessionLocked(true);
          }
        }

        // Flush/commit any open repository queries before OS suspends process
        if (dbClient && typeof dbClient.flushPendingTransactions === 'function') {
          Promise.resolve(dbClient.flushPendingTransactions()).catch(() => {});
        }
      } else if (previousState === 'background' && nextAppState === 'active') {
        if (isMountedRef.current) {
          setResumeCount((prev) => prev + 1);
          if (biometricLockEnabledRef.current) {
            setIsSessionLocked(true);
          }
        }
      }
    });

    return () => {
      subscription?.remove?.();
    };
  }, [dbClient]);

  const setBiometricLockEnabled = useCallback(
    async (enabled) => {
      const safeEnabled = Boolean(enabled);
      biometricLockEnabledRef.current = safeEnabled;
      setBiometricLockEnabledState(safeEnabled);
      if (!safeEnabled) {
        setIsSessionLocked(false);
      }

      try {
        await settingsRepository.setBiometricLockEnabled(safeEnabled);
      } catch {
        // State stays responsive even if DB is uninitialized in test/offline preview
      }
    },
    [settingsRepository]
  );

  const unlockSession = useCallback(() => {
    setIsSessionLocked(false);
  }, []);

  const lockSession = useCallback(() => {
    setIsSessionLocked(true);
  }, []);

  const value = useMemo(
    () => ({
      appState,
      isSessionLocked,
      biometricLockEnabled,
      isSettingsHydrated,
      resumeCount,
      lastBackgroundedAt,
      setBiometricLockEnabled,
      unlockSession,
      lockSession,
    }),
    [
      appState,
      isSessionLocked,
      biometricLockEnabled,
      isSettingsHydrated,
      resumeCount,
      lastBackgroundedAt,
      setBiometricLockEnabled,
      unlockSession,
      lockSession,
    ]
  );

  return (
    <AppLifecycleContext.Provider value={value}>
      {children}
    </AppLifecycleContext.Provider>
  );
}

/**
 * Hook returning the root lifecycle context, or null if called outside AppLifecycleProvider.
 * Safe for ViewModels and screens tested in isolation.
 *
 * @returns {object|null}
 */
export function useOptionalAppLifecycle() {
  return useContext(AppLifecycleContext);
}

/**
 * Hook returning the root lifecycle context. Throws if missing.
 *
 * @returns {object}
 */
export function useAppLifecycle() {
  const ctx = useContext(AppLifecycleContext);
  if (!ctx) {
    throw new Error('useAppLifecycle must be used within an AppLifecycleProvider.');
  }
  return ctx;
}

export default AppLifecycleContext;
