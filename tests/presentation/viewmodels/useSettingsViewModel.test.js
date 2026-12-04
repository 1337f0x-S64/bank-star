/**
 * @file useSettingsViewModel.test.js
 * @description Unit tests for useSettingsViewModel verifying preferredCurrency ('USD' | 'NIO'),
 *              biometricLockEnabled persistence, and SQLCipher encryption status reporting.
 * @standards SRS Alignment: FR-23, NFR-03, Section 4.1, Section 6.3
 */

import React from 'react';
import renderer, { act } from 'react-test-renderer';
import { useSettingsViewModel } from '../../../src/presentation/viewmodels/useSettingsViewModel';
import { CURRENCIES, VIEW_STATES } from '../../../src/domain/models/schemas';

describe('useSettingsViewModel (FR-23, NFR-03)', () => {
  let mockSettingsRepo;
  let mockDbClient;
  let mockDummyDataSeeder;

  function TestSettingsHookConsumer({ options, hookRef }) {
    hookRef.current = useSettingsViewModel(options);
    return null;
  }

  beforeEach(() => {
    jest.clearAllMocks();

    mockSettingsRepo = {
      getPreferredCurrency: jest.fn().mockResolvedValue(CURRENCIES.USD),
      setPreferredCurrency: jest.fn().mockResolvedValue(CURRENCIES.NIO),
      isBiometricLockEnabled: jest.fn().mockResolvedValue(true),
      setBiometricLockEnabled: jest.fn().mockResolvedValue(false),
    };

    mockDbClient = {
      isInitialized: jest.fn().mockReturnValue(true),
      getCipherVersion: jest.fn().mockReturnValue('4.6.1'),
    };

    mockDummyDataSeeder = {
      seedDummyData: jest.fn().mockResolvedValue({ insertedCount: 22, totalDummyCount: 22 }),
      clearDummyData: jest.fn().mockResolvedValue({ deletedCount: 22 }),
    };
  });

  it('hydrates preferredCurrency, biometricLockEnabled, and SQLCipher status on mount', async () => {
    mockSettingsRepo.getPreferredCurrency.mockResolvedValueOnce(CURRENCIES.NIO);
    mockSettingsRepo.isBiometricLockEnabled.mockResolvedValueOnce(false);

    const hookRef = { current: null };
    let tree;

    await act(async () => {
      tree = renderer.create(
        <TestSettingsHookConsumer
          options={{ settingsRepository: mockSettingsRepo, dbClient: mockDbClient }}
          hookRef={hookRef}
        />
      );
    });

    expect(hookRef.current.preferredCurrency).toBe(CURRENCIES.NIO);
    expect(hookRef.current.biometricLockEnabled).toBe(false);
    expect(hookRef.current.isSqlCipherActive).toBe(true);
    expect(hookRef.current.cipherVersion).toBe('4.6.1');
    expect(hookRef.current.screenState).toBe(VIEW_STATES.SUCCESS);

    act(() => {
      tree.unmount();
    });
  });

  it('persists preferredCurrency updates to app_settings repository', async () => {
    const hookRef = { current: null };
    let tree;

    await act(async () => {
      tree = renderer.create(
        <TestSettingsHookConsumer
          options={{ settingsRepository: mockSettingsRepo, dbClient: mockDbClient }}
          hookRef={hookRef}
        />
      );
    });

    let ok;
    await act(async () => {
      ok = await hookRef.current.setPreferredCurrency(CURRENCIES.NIO);
    });

    expect(ok).toBe(true);
    expect(hookRef.current.preferredCurrency).toBe(CURRENCIES.NIO);
    expect(mockSettingsRepo.setPreferredCurrency).toHaveBeenCalledWith(CURRENCIES.NIO);
    expect(hookRef.current.statusMessage).toMatch(/NIO/);

    // Rejects invalid currency safely
    await act(async () => {
      ok = await hookRef.current.setPreferredCurrency('GBP');
    });
    expect(ok).toBe(false);
    expect(hookRef.current.errorMessage).toMatch(/Unsupported currency/);

    act(() => {
      tree.unmount();
    });
  });

  it('toggles biometricLockEnabled and persists preference in app_settings', async () => {
    const hookRef = { current: null };
    let tree;

    await act(async () => {
      tree = renderer.create(
        <TestSettingsHookConsumer
          options={{ settingsRepository: mockSettingsRepo, dbClient: mockDbClient }}
          hookRef={hookRef}
        />
      );
    });

    expect(hookRef.current.biometricLockEnabled).toBe(true);

    let ok;
    await act(async () => {
      ok = await hookRef.current.toggleBiometricLock(false);
    });

    expect(ok).toBe(true);
    expect(hookRef.current.biometricLockEnabled).toBe(false);
    expect(mockSettingsRepo.setBiometricLockEnabled).toHaveBeenCalledWith(false);

    act(() => {
      tree.unmount();
    });
  });

  it('loads and clears dummy data via dummyDataSeeder and updates statusMessage', async () => {
    const hookRef = { current: null };
    let tree;

    await act(async () => {
      tree = renderer.create(
        <TestSettingsHookConsumer
          options={{
            settingsRepository: mockSettingsRepo,
            dbClient: mockDbClient,
            dummyDataSeeder: mockDummyDataSeeder,
          }}
          hookRef={hookRef}
        />
      );
    });

    let loadOk;
    await act(async () => {
      loadOk = await hookRef.current.loadDummyData();
    });
    expect(loadOk).toBe(true);
    expect(mockDummyDataSeeder.seedDummyData).toHaveBeenCalledTimes(1);
    expect(hookRef.current.statusMessage).toMatch(/Loaded 22 sample expenses/);

    let clearOk;
    await act(async () => {
      clearOk = await hookRef.current.clearDummyData();
    });
    expect(clearOk).toBe(true);
    expect(mockDummyDataSeeder.clearDummyData).toHaveBeenCalledTimes(1);
    expect(hookRef.current.statusMessage).toMatch(/Cleared 22 sample expenses/);

    act(() => {
      tree.unmount();
    });
  });
});
