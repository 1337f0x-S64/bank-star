/**
 * @file SettingsScreen.jsx
 * @description Settings screen displaying biometric lock toggle, preferred default currency picker,
 *              SQLCipher AES-256 encryption status badge, and prominent local-only data disclosures.
 * @standards SRS Alignment: FR-23, FR-34, NFR-03, Section 4.1, Section 6.3, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation view bound to useSettingsViewModel; zero direct SQL or repository calls.
 *   2. Explicit State Machine: Handles loading, success, error, and offline via ScreenStateWrapper.
 *   3. Lifecycle Disposal: useFocusEffect returns explicit cleanup function.
 */

import React, { useEffect } from 'react';
import {
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useSettingsViewModel } from '../viewmodels/useSettingsViewModel';
import { CURRENCIES } from '../../domain/models/schemas';
import { COLORS, RADII, SHADOWS } from '../theme/theme';

/**
 * SettingsScreen - Application Configuration & Local Data Disclosures
 *
 * @param {object} props
 * @param {object} props.navigation - React Navigation prop
 * @param {object} [props.viewModel] - Optional injected ViewModel for unit testing
 * @returns {React.ReactElement}
 */
export default function SettingsScreen({ navigation, viewModel = null }) {
  if (viewModel) {
    return <SettingsScreenContent navigation={navigation} vm={viewModel} />;
  }
  return <SettingsScreenWithViewModel navigation={navigation} />;
}

function SettingsScreenWithViewModel({ navigation }) {
  const vm = useSettingsViewModel();
  return <SettingsScreenContent navigation={navigation} vm={vm} />;
}

function SettingsScreenContent({ navigation, vm }) {
  const {
    preferredCurrency,
    biometricLockEnabled,
    isSqlCipherActive,
    cipherVersion,
    isSaving,
    screenState,
    statusMessage,
    errorMessage,
    setPreferredCurrency,
    toggleBiometricLock,
    loadDummyData,
    clearDummyData,
    refresh,
  } = vm;

  useEffect(() => {
    if (typeof navigation?.addListener !== 'function') {
      return undefined;
    }
    let isActive = true;
    const unsubscribe = navigation.addListener('focus', () => {
      Promise.resolve().then(() => {
        if (isActive && typeof refresh === 'function') {
          refresh();
        }
      });
    });
    return () => {
      isActive = false;
      if (typeof unsubscribe === 'function') {
        unsubscribe();
      }
    };
  }, [navigation, refresh]);

  return (
    <ScreenStateWrapper
      state={screenState}
      loadingLabel="Loading application settings..."
      errorMessage={errorMessage || 'Failed to load settings.'}
      errorDetails="Could not read preferences from app_settings table."
      onRetry={refresh}
      offlineMessage="Offline Mode: Preferences saved locally."
    >
      <View style={styles.content}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Settings</Text>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation?.goBack?.()}
            accessibilityRole="button"
            accessibilityLabel="Back to Dashboard"
            testID="settings-back-button"
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
        </View>

        {/* Status / Error Feedback */}
        {statusMessage ? (
          <View style={styles.statusBanner} testID="settings-status-banner">
            <Text style={styles.statusBannerText}>✓ {statusMessage}</Text>
          </View>
        ) : null}

        {errorMessage ? (
          <View style={styles.errorBanner} testID="settings-error-banner" accessibilityRole="alert">
            <Text style={styles.errorBannerText}>⚠️ {errorMessage}</Text>
          </View>
        ) : null}

        {/* Preferences Card: Default Currency */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>General Preferences</Text>
          <Text style={styles.settingLabel}>Default Currency</Text>
          <Text style={styles.settingDesc}>
            Pre-selected currency when recording new expenses
          </Text>

          <View
            style={styles.currencySegmentRow}
            accessibilityRole="radiogroup"
            accessibilityLabel="Preferred default currency"
          >
            {Object.values(CURRENCIES).map((code) => {
              const isSelected = preferredCurrency === code;
              return (
                <TouchableOpacity
                  key={code}
                  style={[
                    styles.currencyOption,
                    isSelected && styles.currencyOptionActive,
                  ]}
                  onPress={() => setPreferredCurrency(code)}
                  disabled={isSaving}
                  accessibilityRole="radio"
                  accessibilityLabel={`Default currency ${code}`}
                  accessibilityState={{ checked: isSelected, disabled: isSaving }}
                  testID={`currency-option-${code}`}
                  activeOpacity={0.8}
                >
                  <Text
                    style={[
                      styles.currencyOptionText,
                      isSelected && styles.currencyOptionTextActive,
                    ]}
                  >
                    {code === CURRENCIES.USD ? '🇺🇸 USD ($)' : '🇳🇮 NIO (C$)'}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Security Settings Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Security &amp; Encryption</Text>

          <View style={styles.settingRow}>
            <View style={styles.settingTextContainer}>
              <Text style={styles.settingLabel}>Biometric Unlock</Text>
              <Text style={styles.settingDesc}>
                Require Face ID / Fingerprint on launch &amp; foreground resume
              </Text>
            </View>
            <Switch
              value={biometricLockEnabled}
              onValueChange={toggleBiometricLock}
              disabled={isSaving}
              trackColor={{ false: COLORS.surfaceBorder, true: COLORS.obsidian }}
              thumbColor={biometricLockEnabled ? COLORS.volt : '#FFFFFF'}
              testID="biometric-lock-switch"
              accessibilityLabel="Toggle Biometric Unlock"
            />
          </View>

          <View style={styles.divider} />

          <View style={styles.settingRow}>
            <View style={styles.settingTextContainer}>
              <Text style={styles.settingLabel}>Database Encryption</Text>
              <Text style={styles.settingDesc}>
                {cipherVersion
                  ? `Hardware KeyStore • Cipher v${cipherVersion}`
                  : 'Hardware KeyStore • Fail-Closed Vault'}
              </Text>
            </View>
            <View
              style={[
                styles.activeBadge,
                !isSqlCipherActive && styles.inactiveBadge,
              ]}
              testID="encryption-status-badge"
              accessible
              accessibilityLabel={
                isSqlCipherActive
                  ? 'SQLCipher AES-256 Active'
                  : 'SQLCipher Inactive'
              }
            >
              <Text
                style={[
                  styles.activeBadgeText,
                  !isSqlCipherActive && styles.inactiveBadgeText,
                ]}
              >
                {isSqlCipherActive ? 'SQLCipher AES-256 Active' : 'Inactive'}
              </Text>
            </View>
          </View>
        </View>

        {/* Demo & Sample Data Card */}
        <View style={styles.card} testID="demo-data-card">
          <Text style={styles.cardTitle}>Demo &amp; Sample Data</Text>
          <Text style={styles.settingDesc}>
            Load 22 realistic USD &amp; NIO expenses across all categories and periods, or clear only demo records while keeping your own entries.
          </Text>

          <View style={styles.demoButtonsRow}>
            <TouchableOpacity
              style={[styles.demoButton, styles.demoLoadButton]}
              onPress={() => loadDummyData?.()}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityLabel="Load Dummy Data"
              testID="load-dummy-data-button"
              activeOpacity={0.8}
            >
              <Text style={styles.demoLoadButtonText}>Load Dummy Data</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.demoButton, styles.demoClearButton]}
              onPress={() => clearDummyData?.()}
              disabled={isSaving}
              accessibilityRole="button"
              accessibilityLabel="Clear Dummy Data"
              testID="clear-dummy-data-button"
              activeOpacity={0.8}
            >
              <Text style={styles.demoClearButtonText}>Clear Dummy Data</Text>
            </TouchableOpacity>
          </View>
        </View>

        {/* Prominent Capstone Disclosure Card */}
        <View
          style={styles.disclosureCard}
          testID="capstone-disclosure-card"
          accessible
          accessibilityRole="text"
        >
          <View style={styles.disclosureHeaderRow}>
            <Text style={styles.disclosureIcon}>🔒</Text>
            <Text style={styles.disclosureTitle}>Local-Only Data Notice</Text>
          </View>
          <Text style={styles.disclosureText} testID="capstone-disclosure-text">
            Local-Only Data Notice: This application does not use cloud servers or account sync.
            Uninstalling the app permanently erases local records.
          </Text>
        </View>
      </View>
    </ScreenStateWrapper>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: 6,
    paddingBottom: 28,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 18,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.inkPrimary,
  },
  backButton: {
    backgroundColor: COLORS.surface,
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  backButtonText: {
    color: COLORS.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  statusBanner: {
    backgroundColor: COLORS.emeraldSoft,
    borderWidth: 1,
    borderColor: COLORS.emerald,
    borderRadius: RADII.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  statusBannerText: {
    color: COLORS.emeraldText,
    fontSize: 13,
    fontWeight: '700',
  },
  errorBanner: {
    backgroundColor: COLORS.dangerSoft,
    borderWidth: 1,
    borderColor: COLORS.danger,
    borderRadius: RADII.md,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  errorBannerText: {
    color: COLORS.dangerText,
    fontSize: 13,
    fontWeight: '700',
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 14,
  },
  currencySegmentRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  currencyOption: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    borderRadius: RADII.pill,
    paddingVertical: 12,
    alignItems: 'center',
  },
  currencyOptionActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  currencyOptionText: {
    color: COLORS.inkSecondary,
    fontSize: 14,
    fontWeight: '700',
  },
  currencyOptionTextActive: {
    color: COLORS.inkOnDark,
  },
  settingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  settingTextContainer: {
    flex: 1,
    marginRight: 12,
  },
  settingLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    marginBottom: 2,
  },
  settingDesc: {
    fontSize: 12,
    color: COLORS.inkSecondary,
  },
  activeBadge: {
    backgroundColor: COLORS.emeraldSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.pill,
  },
  inactiveBadge: {
    backgroundColor: COLORS.dangerSoft,
  },
  activeBadgeText: {
    color: COLORS.emeraldText,
    fontSize: 11,
    fontWeight: '800',
  },
  inactiveBadgeText: {
    color: COLORS.dangerText,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.surfaceBorderSubtle,
    marginVertical: 14,
  },
  demoButtonsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 14,
  },
  demoButton: {
    flex: 1,
    borderRadius: RADII.pill,
    paddingVertical: 12,
    paddingHorizontal: 10,
    alignItems: 'center',
    borderWidth: 1,
  },
  demoLoadButton: {
    backgroundColor: COLORS.volt,
    borderColor: COLORS.volt,
  },
  demoLoadButtonText: {
    color: COLORS.voltText,
    fontSize: 13,
    fontWeight: '800',
  },
  demoClearButton: {
    backgroundColor: COLORS.surfaceMuted,
    borderColor: COLORS.surfaceBorder,
  },
  demoClearButtonText: {
    color: COLORS.inkPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  disclosureCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADII.xl,
    padding: 18,
    marginBottom: 20,
    ...SHADOWS.hero,
  },
  disclosureHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  disclosureIcon: {
    fontSize: 16,
    marginRight: 8,
  },
  disclosureTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.volt,
  },
  disclosureText: {
    fontSize: 13,
    color: COLORS.inkOnDarkMuted,
    lineHeight: 20,
  },
});
