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
    padding: 20,
    backgroundColor: '#F8FAFC',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: '#0F172A',
  },
  backButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#E2E8F0',
    borderRadius: 8,
  },
  backButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#334155',
  },
  cachedBadgeCard: {
    backgroundColor: '#EFF6FF',
    borderRadius: 12,
    padding: 14,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#BFDBFE',
  },
  badgeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  offlineBadge: {
    backgroundColor: '#1D4ED8',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  offlineBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  staleBadge: {
    backgroundColor: '#FEF3C7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  staleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#B45309',
  },
  timestampLabel: {
    fontSize: 13,
    fontWeight: '500',
    color: '#1E3A8A',
  },
  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 18,
    marginBottom: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  directionRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 16,
  },
  directionText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#0F172A',
  },
  swapButton: {
    backgroundColor: '#0D9488',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 8,
  },
  swapButtonText: {
    color: '#FFFFFF',
    fontWeight: '700',
    fontSize: 14,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#0F172A',
    marginBottom: 10,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#475569',
    marginBottom: 6,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  inputWrapperError: {
    borderColor: '#DC2626',
  },
  currencyPrefix: {
    fontSize: 18,
    fontWeight: '700',
    color: '#334155',
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 20,
    fontWeight: '600',
    color: '#0F172A',
    paddingVertical: 10,
  },
  rateInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 18,
    fontWeight: '600',
    color: '#0F172A',
    marginBottom: 10,
  },
  outputCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    padding: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  outputLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#166534',
    marginBottom: 4,
  },
  outputValue: {
    fontSize: 28,
    fontWeight: '800',
    color: '#14532D',
  },
  outputSubtext: {
    fontSize: 12,
    color: '#15803D',
    marginTop: 6,
  },
  saveButton: {
    backgroundColor: '#1E293B',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  saveButtonDisabled: {
    backgroundColor: '#94A3B8',
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '700',
  },
  errorText: {
    color: '#DC2626',
    fontSize: 12,
    fontWeight: '500',
    marginBottom: 8,
  },
  successText: {
    color: '#15803D',
    fontSize: 13,
    fontWeight: '600',
    marginTop: 10,
    textAlign: 'center',
  },
});
