/**
 * @file AppLifecycleContext.test.js
 * @description Unit tests for AppLifecycleProvider verifying single root AppState listener,
 *              background auto-lock, open query flushing, resume dataset signal, and cleanup.
 * @standards SRS Alignment: FR-23, FR-29, NFR-08, TC-10
 */

import React from 'react';
import { AppState } from 'react-native';
import renderer, { act } from 'react-test-renderer';
import {
  AppLifecycleProvider,
  useAppLifecycle,
} from '../../../src/presentation/context/AppLifecycleContext';

describe('AppLifecycleProvider (FR-23, FR-29, NFR-08, TC-10)', () => {
  let mockSettingsRepo;
  let mockDbClient;
  let appStateHandler;
  let removeSpy;
  let addListenerSpy;

  function LifecycleConsumer({ ctxRef }) {
    ctxRef.current = useAppLifecycle();
    return null;
  }

  beforeEach(() => {
    jest.clearAllMocks();
    appStateHandler = null;
    removeSpy = jest.fn();

    addListenerSpy = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((event, handler) => {
        if (event === 'change') {
          appStateHandler = handler;
        }
        return { remove: removeSpy };
      });

    mockSettingsRepo = {
      isBiometricLockEnabled: jest.fn().mockResolvedValue(true),
      setBiometricLockEnabled: jest.fn().mockResolvedValue(true),
    };

    mockDbClient = {
      flushPendingTransactions: jest.fn().mockResolvedValue(true),
    };
  });

  afterEach(() => {
    addListenerSpy.mockRestore();
  });

  it('registers exactly one AppState listener and removes it on unmount', async () => {
    const ctxRef = { current: null };
    let tree;

    await act(async () => {
      tree = renderer.create(
        <AppLifecycleProvider
          settingsRepository={mockSettingsRepo}
          dbClient={mockDbClient}
        >
          <LifecycleConsumer ctxRef={ctxRef} />
        </AppLifecycleProvider>
      );
    });

    expect(addListenerSpy).toHaveBeenCalledTimes(1);
    expect(typeof appStateHandler).toBe('function');

    // Re-render must NOT create duplicate listeners
    await act(async () => {
      tree.update(
        <AppLifecycleProvider
          settingsRepository={mockSettingsRepo}
          dbClient={mockDbClient}
        >
          <LifecycleConsumer ctxRef={ctxRef} />
        </AppLifecycleProvider>
      );
    });
    expect(addListenerSpy).toHaveBeenCalledTimes(1);

    act(() => {
      tree.unmount();
    });

    expect(removeSpy).toHaveBeenCalledTimes(1);
  });

  it('locks session, flushes DB on background, and increments resumeCount on active', async () => {
    const ctxRef = { current: null };
    let tree;

    await act(async () => {
      tree = renderer.create(
        <AppLifecycleProvider
          settingsRepository={mockSettingsRepo}
          dbClient={mockDbClient}
        >
          <LifecycleConsumer ctxRef={ctxRef} />
        </AppLifecycleProvider>
      );
    });

    // Simulate user unlocking initial gate
    act(() => {
      ctxRef.current.unlockSession();
    });
    expect(ctxRef.current.isSessionLocked).toBe(false);
    expect(ctxRef.current.resumeCount).toBe(0);

    // Move app to background -> must mark session locked and commit/flush open queries
    await act(async () => {
      appStateHandler('background');
    });

    expect(ctxRef.current.isSessionLocked).toBe(true);
    expect(mockDbClient.flushPendingTransactions).toHaveBeenCalledTimes(1);

    // Return to active -> increments resumeCount for active ViewModel dataset refresh
    await act(async () => {
      appStateHandler('active');
    });

    expect(ctxRef.current.resumeCount).toBe(1);
    expect(ctxRef.current.isSessionLocked).toBe(true);

    act(() => {
      tree.unmount();
    });
  });

  it('does not auto-lock on background when biometric lock is disabled in Settings', async () => {
    mockSettingsRepo.isBiometricLockEnabled.mockResolvedValue(false);
    const ctxRef = { current: null };
    let tree;

    await act(async () => {
      tree = renderer.create(
        <AppLifecycleProvider
          settingsRepository={mockSettingsRepo}
          dbClient={mockDbClient}
        >
          <LifecycleConsumer ctxRef={ctxRef} />
        </AppLifecycleProvider>
      );
    });

    expect(ctxRef.current.biometricLockEnabled).toBe(false);
    expect(ctxRef.current.isSessionLocked).toBe(false);

    await act(async () => {
      appStateHandler('background');
    });

    expect(mockDbClient.flushPendingTransactions).toHaveBeenCalledTimes(1);
    expect(ctxRef.current.isSessionLocked).toBe(false);

    await act(async () => {
      appStateHandler('active');
    });

    expect(ctxRef.current.resumeCount).toBe(1);
    expect(ctxRef.current.isSessionLocked).toBe(false);

    act(() => {
      tree.unmount();
    });
  });
});
