/**
 * @file ConverterScreen.jsx
 * @description Currency converter screen for bidirectional USD <-> NIO calculations,
 *              manual exchange rate editing, and cached rate timestamp display.
 * @standards SRS Alignment: FR-13, FR-14, FR-16, FR-34, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation view bound to useCurrencyViewModel; zero direct SQL or repository calls.
 *   2. Explicit State Machine: Renders Loading, Success, Error, and Offline via ScreenStateWrapper.
 *   3. Integer Minor-Unit Math: All conversion arithmetic is delegated to CurrencyService via the ViewModel.
 */

import React, { useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useCurrencyViewModel } from '../viewmodels/useCurrencyViewModel';
import { COLORS, RADII, SHADOWS } from '../theme/theme';

/**
 * Formats an ISO 8601 timestamp into a readable label for the cached rate badge.
 *
 * @param {string|null} timestamp
 * @returns {string}
 */
export function formatRateTimestamp(timestamp) {
  if (!timestamp) {
    return 'Not yet saved locally (using fallback 36.50)';
  }
  const parsed = new Date(timestamp);
  if (Number.isNaN(parsed.getTime())) {
    return String(timestamp);
  }
  return parsed.toLocaleString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/**
 * ConverterScreen - Currency Converter & Manual Rate Editor
 *
 * @param {object} props
 * @param {object} props.navigation - React Navigation prop
 * @param {object} [props.viewModel] - Optional injected ViewModel for testing
 * @returns {React.ReactElement}
 */
export default function ConverterScreen({ navigation, viewModel = null }) {
  if (viewModel) {
    return <ConverterScreenContent navigation={navigation} vm={viewModel} />;
  }
  return <ConverterScreenWithViewModel navigation={navigation} />;
}

function ConverterScreenWithViewModel({ navigation }) {
  const vm = useCurrencyViewModel();
  return <ConverterScreenContent navigation={navigation} vm={vm} />;
}

function ConverterScreenContent({ navigation, vm }) {
  const {
    inputAmount,
    setInputAmount,
    fromCurrency,
    toCurrency,
    swapDirection,
    customRate,
    setCustomRate,
    convertedResult,
    savedRateTimestamp,
    isStale,
    amountError,
    rateError,
    isSaving,
    saveStatusMessage,
    saveDefaultRate,
    screenState,
    errorMessage,
    refresh,
  } = vm;

  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      Promise.resolve().then(() => {
        if (isActive && typeof refresh === 'function') {
          refresh();
        }
      });
      return () => {
        isActive = false;
      };
    }, [refresh])
  );

  const formattedTimestamp = formatRateTimestamp(savedRateTimestamp);

  return (
    <ScreenStateWrapper
      state={screenState}
      loadingLabel="Loading cached exchange rate..."
      errorMessage="Failed to load currency converter."
      errorDetails={errorMessage || 'Unable to read cached exchange rate from local storage.'}
      onRetry={refresh}
      offlineMessage="Offline Mode: Using cached exchange rate from local storage."
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Currency Converter</Text>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation?.goBack?.()}
            accessibilityRole="button"
            accessibilityLabel="Back to Dashboard"
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
        </View>

        {/* Offline / Cached Rate Badge & Timestamp */}
        <View style={styles.cachedBadgeCard} testID="cached-rate-badge">
          <View style={styles.badgeHeaderRow}>
            <View style={styles.offlineBadge}>
              <Text style={styles.offlineBadgeText}>Offline / Cached Rate</Text>
            </View>
            {savedRateTimestamp && isStale ? (
              <View style={styles.staleBadge} testID="stale-rate-badge">
                <Text style={styles.staleBadgeText}>Stale (&gt;24h)</Text>
              </View>
            ) : null}
          </View>
          <Text style={styles.timestampLabel} testID="cached-rate-timestamp">
            Last Updated: {formattedTimestamp}
          </Text>
        </View>

        {/* Direction Swap & Input Card */}
        <View style={styles.card}>
          <View style={styles.directionRow}>
            <Text style={styles.directionText} testID="direction-label">
              {fromCurrency} → {toCurrency}
            </Text>
            <TouchableOpacity
              style={styles.swapButton}
              onPress={swapDirection}
              accessibilityRole="button"
              accessibilityLabel="Swap conversion direction"
              testID="swap-direction-button"
            >
              <Text style={styles.swapButtonText}>⇄ Swap</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.fieldLabel}>Amount ({fromCurrency})</Text>
          <View style={[styles.inputWrapper, amountError && styles.inputWrapperError]}>
            <Text style={styles.currencyPrefix}>
              {fromCurrency === 'NIO' ? 'C$' : '$'}
            </Text>
            <TextInput
              style={styles.amountInput}
              value={inputAmount}
              onChangeText={setInputAmount}
              placeholder="0.00"
              placeholderTextColor="#94A3B8"
              keyboardType="decimal-pad"
              accessibilityLabel={`Amount in ${fromCurrency}`}
              testID="amount-input"
            />
          </View>
          {amountError ? (
            <Text style={styles.errorText} testID="amount-error">
              {amountError}
            </Text>
          ) : null}

          {/* Formatted Converted Output Card */}
          <View style={styles.outputCard} testID="converted-output-card">
            <Text style={styles.outputLabel}>Converted Amount ({toCurrency})</Text>
            <Text style={styles.outputValue} testID="converted-output-value">
              {convertedResult ? convertedResult.formattedOutput : '--'}
            </Text>
            <Text style={styles.outputSubtext}>
              {convertedResult
                ? `${convertedResult.rateLabel} • Exact minor-unit math`
                : 'Enter a valid amount and positive rate to convert.'}
            </Text>
          </View>
        </View>

        {/* Manual Exchange Rate Editor */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Manual Exchange Rate</Text>
          <Text style={styles.fieldLabel}>1 USD = ? NIO</Text>
          <TextInput
            style={[styles.rateInput, rateError && styles.inputWrapperError]}
            value={customRate}
            onChangeText={setCustomRate}
            placeholder="36.50"
            placeholderTextColor="#94A3B8"
            keyboardType="decimal-pad"
            accessibilityLabel="Custom USD to NIO exchange rate"
            testID="rate-input"
          />
          {rateError ? (
            <Text style={styles.errorText} testID="rate-error">
              {rateError}
            </Text>
          ) : null}

          <TouchableOpacity
            style={[styles.saveButton, (isSaving || Boolean(rateError)) && styles.saveButtonDisabled]}
            onPress={saveDefaultRate}
            disabled={isSaving || Boolean(rateError)}
            accessibilityRole="button"
            accessibilityLabel="Save Default Rate"
            testID="save-rate-button"
          >
            <Text style={styles.saveButtonText}>
              {isSaving ? 'Saving...' : 'Save Default Rate'}
            </Text>
          </TouchableOpacity>

          {saveStatusMessage ? (
            <Text style={styles.successText} testID="save-status-message">
              {saveStatusMessage}
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </ScreenStateWrapper>
  );
}

const styles = StyleSheet.create({
  content: {
    flexGrow: 1,
    padding: 6,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: COLORS.inkPrimary,
  },
  backButton: {
    paddingVertical: 7,
    paddingHorizontal: 14,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  backButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  cachedBadgeCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADII.lg,
    padding: 16,
    marginBottom: 16,
    ...SHADOWS.hero,
  },
  badgeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  offlineBadge: {
    backgroundColor: COLORS.volt,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  offlineBadgeText: {
    fontSize: 11,
    fontWeight: '800',
    color: COLORS.voltText,
  },
  staleBadge: {
    backgroundColor: COLORS.warningSoft,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.warning,
  },
  staleBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.warningText,
  },
  timestampLabel: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.inkOnDarkMuted,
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
  directionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  directionText: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.inkPrimary,
  },
  swapButton: {
    backgroundColor: COLORS.volt,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.pill,
  },
  swapButtonText: {
    color: COLORS.voltText,
    fontWeight: '800',
    fontSize: 13,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    marginBottom: 8,
  },
  inputWrapperError: {
    borderColor: COLORS.danger,
  },
  currencyPrefix: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    paddingVertical: 11,
  },
  rateInput: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    borderRadius: RADII.md,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    marginBottom: 12,
  },
  outputCard: {
    backgroundColor: COLORS.voltSoft,
    borderRadius: RADII.lg,
    padding: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: COLORS.volt,
  },
  outputLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    marginBottom: 4,
  },
  outputValue: {
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    letterSpacing: -0.5,
  },
  outputSubtext: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    marginTop: 6,
    fontWeight: '500',
  },
  saveButton: {
    backgroundColor: COLORS.obsidian,
    paddingVertical: 13,
    borderRadius: RADII.pill,
    alignItems: 'center',
    marginTop: 4,
  },
  saveButtonDisabled: {
    backgroundColor: COLORS.surfaceMuted,
  },
  saveButtonText: {
    color: COLORS.inkOnDark,
    fontSize: 15,
    fontWeight: '700',
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12,
    fontWeight: '600',
    marginBottom: 8,
  },
  successText: {
    color: COLORS.emeraldText,
    fontSize: 13,
    fontWeight: '600',
    marginTop: 10,
    textAlign: 'center',
  },
});
