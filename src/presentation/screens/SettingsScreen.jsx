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
import { CURRENCIES, VIEW_STATES } from '../../domain/models/schemas';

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
    setScreenState,
    statusMessage,
    errorMessage,
    setPreferredCurrency,
    toggleBiometricLock,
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
              trackColor={{ false: '#334155', true: '#0A84FF' }}
              thumbColor={biometricLockEnabled ? '#FFFFFF' : '#94A3B8'}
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

        {/* State Machine Testing Controls */}
        <View style={styles.stateControlsCard}>
          <Text style={styles.stateControlsTitle}>
            ScreenStateWrapper Controls (Testing):
          </Text>
          <View style={styles.stateButtonsRow}>
            {Object.values(VIEW_STATES).map((st) => (
              <TouchableOpacity
                key={st}
                style={[
                  styles.statePill,
                  screenState === st && styles.statePillActive,
                ]}
                onPress={() => setScreenState?.(st)}
              >
                <Text
                  style={[
                    styles.statePillText,
                    screenState === st && styles.statePillTextActive,
                  ]}
                >
                  {st}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      </View>
    </ScreenStateWrapper>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  backButton: {
    backgroundColor: '#1E293B',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  backButtonText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '600',
  },
  statusBanner: {
    backgroundColor: '#064E3B',
    borderWidth: 1,
    borderColor: '#059669',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  statusBannerText: {
    color: '#A7F3D0',
    fontSize: 13,
    fontWeight: '600',
  },
  errorBanner: {
    backgroundColor: '#450A0A',
    borderWidth: 1,
    borderColor: '#DC2626',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
  },
  errorBannerText: {
    color: '#FCA5A5',
    fontSize: 13,
    fontWeight: '600',
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 14,
  },
  currencySegmentRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  currencyOption: {
    flex: 1,
    backgroundColor: '#0F172A',
    borderWidth: 1,
    borderColor: '#334155',
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: 'center',
  },
  currencyOptionActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#38BDF8',
  },
  currencyOptionText: {
    color: '#94A3B8',
    fontSize: 14,
    fontWeight: '700',
  },
  currencyOptionTextActive: {
    color: '#FFFFFF',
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
    fontWeight: '600',
    color: '#F8FAFC',
    marginBottom: 2,
  },
  settingDesc: {
    fontSize: 12,
    color: '#94A3B8',
  },
  activeBadge: {
    backgroundColor: '#065F46',
    borderWidth: 1,
    borderColor: '#10B981',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
  },
  inactiveBadge: {
    backgroundColor: '#450A0A',
    borderColor: '#EF4444',
  },
  activeBadgeText: {
    color: '#34D399',
    fontSize: 11,
    fontWeight: '700',
  },
  inactiveBadgeText: {
    color: '#FCA5A5',
  },
  divider: {
    height: 1,
    backgroundColor: '#334155',
    marginVertical: 14,
  },
  disclosureCard: {
    backgroundColor: '#0F172A',
    borderRadius: 14,
    padding: 18,
    marginBottom: 24,
    borderWidth: 1.5,
    borderColor: '#0284C7',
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
    color: '#38BDF8',
  },
  disclosureText: {
    fontSize: 13,
    color: '#CBD5E1',
    lineHeight: 20,
  },
  stateControlsCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
  },
  stateControlsTitle: {
    fontSize: 12,
    color: '#64748B',
    fontWeight: '600',
    marginBottom: 10,
  },
  stateButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  statePill: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
  },
  statePillActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  statePillText: {
    fontSize: 11,
    color: '#94A3B8',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  statePillTextActive: {
    color: '#FFFFFF',
  },
});
