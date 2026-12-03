/**
 * @file ReportsScreen.jsx
 * @description Reports and analytics screen presenting daily, weekly, monthly, and yearly
 *              spending subtotal cards with strict USD/NIO separation and period navigation.
 * @standards SRS Alignment: FR-07, FR-08, FR-09, FR-10, FR-11, FR-12, FR-34, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation view bound to useSummaryViewModel; zero direct SQL or repository calls.
 *   2. Explicit State Machine: Renders Loading, Success, Error, and Offline via ScreenStateWrapper.
 *   3. Currency Isolation: Displays separate Large USD and Large NIO subtotal cards.
 */

import React, { useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useSummaryViewModel } from '../viewmodels/useSummaryViewModel';
import { PERIOD_TYPES } from '../../domain/models/schemas';

const PERIOD_OPTIONS = [
  { key: PERIOD_TYPES.DAILY, label: 'Day' },
  { key: PERIOD_TYPES.WEEKLY, label: 'Week' },
  { key: PERIOD_TYPES.MONTHLY, label: 'Month' },
  { key: PERIOD_TYPES.YEARLY, label: 'Year' },
];

/**
 * ReportsScreen - Multi-period spending subtotals and navigation
 *
 * @param {object} props
 * @param {object} props.navigation - React Navigation prop
 * @param {object|null} [props.activeExchangeRate] - Optional saved ExchangeRate for combined display
 * @param {object} [props.viewModel] - Optional injected ViewModel for testing
 * @returns {React.ReactElement}
 */
export default function ReportsScreen({
  navigation,
  activeExchangeRate = null,
  viewModel = null,
}) {
  if (viewModel) {
    return <ReportsScreenContent navigation={navigation} vm={viewModel} />;
  }
  return (
    <ReportsScreenWithViewModel
      navigation={navigation}
      activeExchangeRate={activeExchangeRate}
    />
  );
}

function ReportsScreenWithViewModel({ navigation, activeExchangeRate }) {
  const vm = useSummaryViewModel({ activeExchangeRate });
  return <ReportsScreenContent navigation={navigation} vm={vm} />;
}

function ReportsScreenContent({ navigation, vm }) {

  const {
    activePeriod,
    setActivePeriod,
    dateRangeLabel,
    goToPreviousPeriod,
    goToNextPeriod,
    goToCurrentPeriod,
    summary,
    usdFormatted,
    nioFormatted,
    convertedSummary,
    chartData,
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

  return (
    <ScreenStateWrapper
      state={screenState}
      loadingLabel="Aggregating period summaries..."
      errorMessage="Failed to generate reports."
      errorDetails={errorMessage || 'Calculation engine error on summary aggregation.'}
      onRetry={refresh}
      offlineMessage="Offline Mode: Calculations running on local integer math."
    >
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.headerTitle}>Spending Reports</Text>
          <TouchableOpacity
            style={styles.backButton}
            onPress={() => navigation.goBack()}
            accessibilityRole="button"
            accessibilityLabel="Back to Dashboard"
            testID="reports-back-button"
          >
            <Text style={styles.backButtonText}>← Back</Text>
          </TouchableOpacity>
        </View>

        {/* Period Toggle Segment Control (Day, Week, Month, Year) */}
        <View style={styles.periodTabs} testID="period-segment-control">
          {PERIOD_OPTIONS.map((option) => {
            const isSelected = activePeriod === option.key;
            return (
              <TouchableOpacity
                key={option.key}
                style={[styles.periodTab, isSelected && styles.periodTabActive]}
                onPress={() => setActivePeriod(option.key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`Show ${option.label} summary`}
                testID={`period-tab-${option.key}`}
              >
                <Text style={[styles.periodTabText, isSelected && styles.periodTabTextActive]}>
                  {option.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Date Stepper & Range Header */}
        <View style={styles.stepperCard}>
          <TouchableOpacity
            style={styles.stepperButton}
            onPress={goToPreviousPeriod}
            accessibilityRole="button"
            accessibilityLabel="Previous period"
            testID="prev-period-button"
          >
            <Text style={styles.stepperButtonText}>← Prev</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.dateHeaderContainer}
            onPress={goToCurrentPeriod}
            accessibilityRole="button"
            accessibilityLabel="Jump to current period"
            testID="date-range-header-button"
          >
            <Text style={styles.dateRangeText} testID="date-range-header">
              {dateRangeLabel || 'Loading period...'}
            </Text>
            <Text style={styles.periodBadgeText}>
              {activePeriod.toUpperCase()} • {summary.count || 0} entries
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.stepperButton}
            onPress={goToNextPeriod}
            accessibilityRole="button"
            accessibilityLabel="Next period"
            testID="next-period-button"
          >
            <Text style={styles.stepperButtonText}>Next →</Text>
          </TouchableOpacity>
        </View>

        {/* Dual Summary Cards: Large USD Card & Large NIO Card */}
        <View style={styles.cardsContainer}>
          <View style={[styles.currencyCard, styles.usdCard]} testID="usd-summary-card">
            <View style={styles.cardHeaderRow}>
              <Text style={styles.usdBadge}>USD</Text>
              <Text style={styles.entryCountText} testID="usd-entry-count">
                {summary.usdCount || 0} {summary.usdCount === 1 ? 'expense' : 'expenses'}
              </Text>
            </View>
            <Text style={styles.usdAmountText} testID="usd-subtotal-amount">
              {usdFormatted}
            </Text>
            <Text style={styles.cardSubtitle}>US Dollars Subtotal</Text>
          </View>

          <View style={[styles.currencyCard, styles.nioCard]} testID="nio-summary-card">
            <View style={styles.cardHeaderRow}>
              <Text style={styles.nioBadge}>NIO</Text>
              <Text style={styles.entryCountText} testID="nio-entry-count">
                {summary.nioCount || 0} {summary.nioCount === 1 ? 'expense' : 'expenses'}
              </Text>
            </View>
            <Text style={styles.nioAmountText} testID="nio-subtotal-amount">
              {nioFormatted}
            </Text>
            <Text style={styles.cardSubtitle}>Nicaraguan Córdobas Subtotal</Text>
          </View>
        </View>

        {/* Optional Converted Combined Total (only rendered if active exchange rate is saved) */}
        {convertedSummary ? (
          <View style={styles.convertedCard} testID="converted-combined-card">
            <Text style={styles.convertedTitle}>
              Estimated Combined Total ({convertedSummary.targetCurrency})
            </Text>
            <Text style={styles.convertedAmount} testID="converted-combined-amount">
              {convertedSummary.combinedFormatted}
            </Text>
            <Text style={styles.convertedMeta} testID="converted-rate-label">
              Rate: {convertedSummary.rateLabel}
              {convertedSummary.effectiveAt ? ` • Saved ${convertedSummary.effectiveAt}` : ''}
            </Text>
          </View>
        ) : (
          <Text style={styles.disclaimerText} testID="currency-isolation-note">
            USD and NIO subtotals are strictly isolated using exact integer minor-unit arithmetic.
          </Text>
        )}

        {/* Category Breakdown Bar Chart (USD & NIO strictly separated) */}
        <View style={styles.chartCard} testID="category-bar-chart">
          <Text style={styles.chartTitle}>Category Spending Breakdown</Text>

          <Text style={styles.chartSectionLabel}>USD by Category</Text>
          {chartData?.usdBars?.length > 0 ? (
            chartData.usdBars.map((bar) => (
              <View
                key={`usd-bar-${bar.categoryId}`}
                style={styles.barRow}
                testID={`usd-bar-${bar.categoryId}`}
              >
                <View style={styles.barLabelRow}>
                  <Text style={styles.barCategoryName}>{bar.categoryName}</Text>
                  <Text style={styles.barAmount}>{bar.amountFormatted}</Text>
                </View>
                <View style={styles.barTrack}>
                  <View style={[styles.barFillUsd, { width: `${bar.percent}%` }]} />
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.chartEmptyText}>No USD expenses in this period.</Text>
          )}

          <Text style={[styles.chartSectionLabel, styles.chartSectionSpacer]}>
            NIO by Category
          </Text>
          {chartData?.nioBars?.length > 0 ? (
            chartData.nioBars.map((bar) => (
              <View
                key={`nio-bar-${bar.categoryId}`}
                style={styles.barRow}
                testID={`nio-bar-${bar.categoryId}`}
              >
                <View style={styles.barLabelRow}>
                  <Text style={styles.barCategoryName}>{bar.categoryName}</Text>
                  <Text style={styles.barAmount}>{bar.amountFormatted}</Text>
                </View>
                <View style={styles.barTrack}>
                  <View style={[styles.barFillNio, { width: `${bar.percent}%` }]} />
                </View>
              </View>
            ))
          ) : (
            <Text style={styles.chartEmptyText}>No NIO expenses in this period.</Text>
          )}
        </View>
      </ScrollView>
    </ScreenStateWrapper>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: 12,
    paddingBottom: 28,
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
  periodTabs: {
    flexDirection: 'row',
    backgroundColor: '#1E293B',
    borderRadius: 10,
    padding: 4,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  periodTab: {
    flex: 1,
    paddingVertical: 10,
    alignItems: 'center',
    borderRadius: 8,
  },
  periodTabActive: {
    backgroundColor: '#0A84FF',
  },
  periodTabText: {
    fontSize: 13,
    color: '#94A3B8',
    fontWeight: '600',
  },
  periodTabTextActive: {
    color: '#FFFFFF',
  },
  stepperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  stepperButton: {
    backgroundColor: '#0F172A',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  stepperButtonText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '600',
  },
  dateHeaderContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  dateRangeText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#F8FAFC',
    textAlign: 'center',
  },
  periodBadgeText: {
    fontSize: 11,
    color: '#94A3B8',
    marginTop: 4,
    fontWeight: '600',
  },
  cardsContainer: {
    gap: 14,
    marginBottom: 16,
  },
  currencyCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  usdCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#34D399',
  },
  nioCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#60A5FA',
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  usdBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: '#34D399',
    backgroundColor: 'rgba(52, 211, 153, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  nioBadge: {
    fontSize: 12,
    fontWeight: '700',
    color: '#60A5FA',
    backgroundColor: 'rgba(96, 165, 250, 0.14)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  entryCountText: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
  usdAmountText: {
    fontSize: 32,
    fontWeight: '800',
    color: '#34D399',
    marginBottom: 4,
  },
  nioAmountText: {
    fontSize: 32,
    fontWeight: '800',
    color: '#60A5FA',
    marginBottom: 4,
  },
  cardSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
  convertedCard: {
    backgroundColor: '#1E293B',
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: '#475569',
    alignItems: 'center',
  },
  convertedTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: '#CBD5E1',
    marginBottom: 4,
  },
  convertedAmount: {
    fontSize: 22,
    fontWeight: '700',
    color: '#FBBF24',
    marginBottom: 4,
  },
  convertedMeta: {
    fontSize: 11,
    color: '#94A3B8',
    textAlign: 'center',
  },
  disclaimerText: {
    fontSize: 12,
    color: '#64748B',
    textAlign: 'center',
    fontStyle: 'italic',
    marginTop: 4,
  },
  chartCard: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
    marginTop: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 12,
  },
  chartSectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: '#94A3B8',
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  chartSectionSpacer: {
    marginTop: 14,
  },
  barRow: {
    marginBottom: 10,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  barCategoryName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#E2E8F0',
  },
  barAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: '#F8FAFC',
  },
  barTrack: {
    height: 8,
    backgroundColor: '#0F172A',
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFillUsd: {
    height: '100%',
    backgroundColor: '#10B981',
    borderRadius: 999,
  },
  barFillNio: {
    height: '100%',
    backgroundColor: '#3B82F6',
    borderRadius: 999,
  },
  chartEmptyText: {
    fontSize: 12,
    color: '#64748B',
    fontStyle: 'italic',
    marginBottom: 6,
  },
});
