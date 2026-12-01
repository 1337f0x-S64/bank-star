/**
 * @file BiometricGateScreen.jsx
 * @description Root authentication modal gate protecting financial views on launch and foreground resume,
 *              with OS biometric verification (FR-23) and non-destructive fallback (FR-24, FR-25, TC-09).
 * @standards SRS Alignment: FR-23, FR-24, FR-25, FR-34, TC-09, Section 4.1, Section 4.2, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation only; zero direct expo-local-authentication, SQL, or network calls.
 *   2. FR-25 Zero Template Storage: All biometric checks are delegated via useAuthViewModel; zero templates captured.
 *   3. Non-Destructive Fallback (TC-09): Canceled scans or unenrolled emulators unlock safely without data loss.
 *   4. Lifecycle Disposal: Cleans up ViewModel state on unmount via useEffect return.
 */

import React, { useCallback, useEffect, useRef } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useAuthViewModel } from '../viewmodels/useAuthViewModel';
import { useOptionalAppLifecycle } from '../context/AppLifecycleContext';
import { VIEW_STATES } from '../../domain/models/schemas';

/**
 * BiometricGateScreen - Root Authentication Gate
 *
 * @param {object} props
 * @param {object} props.navigation - React Navigation prop
 * @param {object} [props.route] - React Navigation route prop
 * @param {object} [props.viewModel] - Optional injected ViewModel for unit testing
 * @returns {React.ReactElement}
 */
export default function BiometricGateScreen({ navigation, route, viewModel = null }) {
  if (viewModel) {
    return (
      <BiometricGateContent
        navigation={navigation}
        route={route}
        vm={viewModel}
      />
    );
  }
  return <BiometricGateWithViewModel navigation={navigation} route={route} />;
}

function BiometricGateWithViewModel({ navigation, route }) {
  const vm = useAuthViewModel();

  useEffect(() => {
    return () => {
      vm.reset();
    };
    // vm.reset is a stable useCallback
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return <BiometricGateContent navigation={navigation} route={route} vm={vm} />;
}

function BiometricGateContent({ navigation, route, vm }) {
  const hasNavigatedRef = useRef(false);
  const lifecycle = useOptionalAppLifecycle();
  const reason = route?.params?.reason;
  const isResumeLock = reason === 'foreground_resume' || reason === 'manual_lock';

  const {
    isUnlocked,
    isHardwareAvailable,
    isEnrolled,
    authError,
    fallbackActive,
    isAuthenticating,
    isCheckingCapabilities,
    screenState,
    setScreenState,
    checkBiometrics,
    unlockWithBiometrics,
    activateFallback,
    unlockWithDevicePasscode,
    unlockWithDisclosureNotice,
  } = vm;

  const navigateIntoVault = useCallback(
    (method) => {
      if (hasNavigatedRef.current) {
        return;
      }
      hasNavigatedRef.current = true;
      lifecycle?.unlockSession?.();

      if (isResumeLock && navigation?.canGoBack?.()) {
        navigation.goBack();
        return;
      }

      const params = method ? { authMethod: method } : undefined;
      if (navigation?.replace) {
        navigation.replace('Dashboard', params);
      } else if (navigation?.navigate) {
        navigation.navigate('Dashboard', params);
      }
    },
    [isResumeLock, lifecycle, navigation]
  );

  // Reset navigation guard if screen re-locks
  useEffect(() => {
    if (!isUnlocked) {
      hasNavigatedRef.current = false;
    }
    return () => {
      hasNavigatedRef.current = false;
    };
  }, [isUnlocked]);

  const handleBiometricUnlock = useCallback(async () => {
    const outcome = await unlockWithBiometrics();
    if (outcome?.unlocked) {
      navigateIntoVault(outcome.method || 'biometric');
    }
  }, [unlockWithBiometrics, navigateIntoVault]);

  const handleFallbackPress = useCallback(() => {
    activateFallback();
  }, [activateFallback]);

  const handleDevicePasscodeUnlock = useCallback(async () => {
    const outcome = await unlockWithDevicePasscode();
    if (outcome?.unlocked) {
      navigateIntoVault(outcome.method || 'device_passcode');
    }
  }, [unlockWithDevicePasscode, navigateIntoVault]);

  const handleDisclosureUnlock = useCallback(() => {
    const outcome = unlockWithDisclosureNotice();
    if (outcome?.unlocked) {
      navigateIntoVault(outcome.method || 'disclosure_notice');
    }
  }, [unlockWithDisclosureNotice, navigateIntoVault]);

  return (
    <ScreenStateWrapper
      state={screenState}
      loadingLabel="Authenticating with Secure Enclave..."
      errorMessage={authError || 'Biometric authentication failed or was canceled.'}
      errorDetails="Safe non-destructive fallback is available."
      onRetry={() => {
        setScreenState?.(VIEW_STATES.SUCCESS);
        checkBiometrics?.();
      }}
      offlineMessage="Offline Gate: Biometric authentication operates 100% on-device."
    >
      <View style={styles.content} testID="biometric-gate-root">
        <View style={styles.iconCircle}>
          <Text style={styles.iconText}>🔐</Text>
        </View>

        <Text style={styles.title}>BankStar PFM</Text>
        <Text style={styles.subtitle}>
          Hardware-Backed Biometric Security Gate
        </Text>

        {isResumeLock ? (
          <View style={styles.resumeBadge} testID="foreground-resume-badge">
            <Text style={styles.resumeBadgeText}>
              {reason === 'foreground_resume'
                ? 'Locked on Foreground Resume'
                : 'Vault Locked'}
            </Text>
          </View>
        ) : null}

        {/* Hardware & Enrollment Status Indicators */}
        <View style={styles.statusPillsRow} testID="biometric-status-pills">
          <View
            style={[
              styles.statusPill,
              isHardwareAvailable ? styles.statusPillReady : styles.statusPillFallback,
            ]}
          >
            <Text style={styles.statusPillLabel}>
              {isCheckingCapabilities
                ? 'Checking Sensor…'
                : isHardwareAvailable
                ? 'Sensor: Ready'
                : 'Sensor: Unavailable'}
            </Text>
          </View>

          <View
            style={[
              styles.statusPill,
              isEnrolled ? styles.statusPillReady : styles.statusPillFallback,
            ]}
          >
            <Text style={styles.statusPillLabel}>
              {isEnrolled ? 'Biometrics: Enrolled' : 'Biometrics: Not Enrolled'}
            </Text>
          </View>
        </View>

        {/* Vault & FR-25 Privacy Disclosure Card */}
        <View style={styles.infoCard}>
          <Text style={styles.infoTitle}>Protected Financial Vault</Text>
          <Text style={styles.infoDesc}>
            Access to encrypted dual-currency expense records is gated by OS biometric authentication.
            Zero biometric templates or credentials are ever captured or stored by this application (FR-25).
          </Text>
        </View>

        {/* Non-destructive Error / Guidance Alert */}
        {authError ? (
          <View
            style={styles.errorBanner}
            testID="auth-error-banner"
            accessibilityRole="alert"
          >
            <Text style={styles.errorBannerText}>⚠️ {authError}</Text>
          </View>
        ) : null}

        {/* Primary Biometric Trigger */}
        <TouchableOpacity
          style={[styles.primaryButton, isAuthenticating && styles.buttonDisabled]}
          onPress={handleBiometricUnlock}
          disabled={isAuthenticating}
          accessibilityRole="button"
          accessibilityLabel="Unlock with Biometrics"
          testID="unlock-biometrics-button"
          activeOpacity={0.8}
        >
          {isAuthenticating ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.primaryButtonText}>Unlock with Biometrics</Text>
          )}
        </TouchableOpacity>

        {/* Secondary Fallback Gate Trigger */}
        <TouchableOpacity
          style={[styles.secondaryButton, isAuthenticating && styles.buttonDisabled]}
          onPress={handleFallbackPress}
          disabled={isAuthenticating}
          accessibilityRole="button"
          accessibilityLabel="Use Passcode Fallback"
          testID="use-passcode-fallback-button"
          activeOpacity={0.8}
        >
          <Text style={styles.secondaryButtonText}>Use Passcode Fallback</Text>
        </TouchableOpacity>

        {/* Non-Destructive Fallback Panel (TC-09) */}
        {fallbackActive ? (
          <View style={styles.fallbackCard} testID="fallback-panel">
            <Text style={styles.fallbackTitle}>Safe Non-Destructive Fallback</Text>
            <Text style={styles.fallbackSubtitle}>
              Your SQLCipher encrypted database and SecureStore key remain completely intact with zero data loss.
            </Text>

            <TouchableOpacity
              style={[styles.passcodeButton, isAuthenticating && styles.buttonDisabled]}
              onPress={handleDevicePasscodeUnlock}
              disabled={isAuthenticating}
              accessibilityRole="button"
              accessibilityLabel="Unlock with Device Passcode"
              testID="device-passcode-button"
              activeOpacity={0.8}
            >
              <Text style={styles.passcodeButtonText}>
                Enter Device Passcode / PIN
              </Text>
            </TouchableOpacity>

            <View style={styles.disclosureBox} testID="local-disclosure-notice">
              <Text style={styles.disclosureTitle}>Local Unlock Disclosure Notice</Text>
              <Text style={styles.disclosureText}>
                BankStar PFM runs 100% offline using hardware-backed AES-256 encryption.
                When biometric sensors or a device passcode are unavailable (such as on an unenrolled emulator),
                you may proceed locally without deleting or altering any stored records.
              </Text>

              <TouchableOpacity
                style={styles.disclosureButton}
                onPress={handleDisclosureUnlock}
                accessibilityRole="button"
                accessibilityLabel="Acknowledge Notice and Unlock Safely"
                testID="disclosure-unlock-button"
                activeOpacity={0.8}
              >
                <Text style={styles.disclosureButtonText}>
                  Acknowledge Notice &amp; Unlock Safely
                </Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}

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
    alignItems: 'center',
    paddingVertical: 20,
  },
  iconCircle: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#1E293B',
    borderWidth: 2,
    borderColor: '#38BDF8',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  iconText: {
    fontSize: 36,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    color: '#F8FAFC',
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 14,
    color: '#94A3B8',
    marginBottom: 14,
    textAlign: 'center',
  },
  resumeBadge: {
    backgroundColor: '#1E3A8A',
    borderWidth: 1,
    borderColor: '#3B82F6',
    borderRadius: 9999,
    paddingHorizontal: 12,
    paddingVertical: 4,
    marginBottom: 14,
  },
  resumeBadgeText: {
    color: '#BFDBFE',
    fontSize: 12,
    fontWeight: '700',
  },
  statusPillsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 18,
  },
  statusPill: {
    paddingVertical: 5,
    paddingHorizontal: 10,
    borderRadius: 9999,
    borderWidth: 1,
  },
  statusPillReady: {
    backgroundColor: '#064E3B',
    borderColor: '#059669',
  },
  statusPillFallback: {
    backgroundColor: '#1E293B',
    borderColor: '#475569',
  },
  statusPillLabel: {
    color: '#E2E8F0',
    fontSize: 11,
    fontWeight: '600',
  },
  infoCard: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  infoTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: '#38BDF8',
    marginBottom: 4,
  },
  infoDesc: {
    fontSize: 13,
    color: '#CBD5E1',
    lineHeight: 18,
  },
  errorBanner: {
    width: '100%',
    backgroundColor: '#451A03',
    borderWidth: 1,
    borderColor: '#D97706',
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  errorBannerText: {
    color: '#FDE68A',
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  primaryButton: {
    width: '100%',
    backgroundColor: '#0A84FF',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    minHeight: 48,
  },
  primaryButtonText: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
  },
  secondaryButton: {
    width: '100%',
    backgroundColor: '#334155',
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginBottom: 20,
  },
  secondaryButtonText: {
    color: '#F8FAFC',
    fontSize: 15,
    fontWeight: '600',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  fallbackCard: {
    width: '100%',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#38BDF8',
  },
  fallbackTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 4,
  },
  fallbackSubtitle: {
    fontSize: 12,
    color: '#CBD5E1',
    lineHeight: 17,
    marginBottom: 12,
  },
  passcodeButton: {
    width: '100%',
    backgroundColor: '#0284C7',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 14,
  },
  passcodeButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  disclosureBox: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  disclosureTitle: {
    fontSize: 13,
    fontWeight: '700',
    color: '#38BDF8',
    marginBottom: 4,
  },
  disclosureText: {
    fontSize: 12,
    color: '#94A3B8',
    lineHeight: 17,
    marginBottom: 12,
  },
  disclosureButton: {
    width: '100%',
    backgroundColor: '#059669',
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: 'center',
  },
  disclosureButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
  },
  stateControlsCard: {
    width: '100%',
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
