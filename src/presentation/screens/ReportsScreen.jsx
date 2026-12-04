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
import { CURRENCIES, PERIOD_TYPES } from '../../domain/models/schemas';
import { COLORS, RADII, SHADOWS } from '../theme/theme';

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
    preferredCurrency,
    convertedSummary,
    chartData,
    screenState,
    errorMessage,
    refresh,
  } = vm;

  const primaryOverallCurrency =
    preferredCurrency === CURRENCIES.NIO
      ? CURRENCIES.NIO
      : preferredCurrency === CURRENCIES.USD
      ? CURRENCIES.USD
      : convertedSummary?.targetCurrency || CURRENCIES.NIO;

  const primaryOverallFormatted =
    preferredCurrency === CURRENCIES.NIO
      ? convertedSummary?.totalNIOFormatted || convertedSummary?.combinedFormatted
      : preferredCurrency === CURRENCIES.USD
      ? convertedSummary?.totalUSDFormatted || convertedSummary?.combinedFormatted
      : convertedSummary?.combinedFormatted;

  const altOverallFormatted =
    primaryOverallCurrency === CURRENCIES.NIO
      ? convertedSummary?.totalUSDFormatted
      : convertedSummary?.totalNIOFormatted;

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

        {/* Overall Period Summatory Card (USD + NIO combined) */}
        {convertedSummary ? (
          <View style={styles.convertedCard} testID="converted-combined-card">
            <View style={styles.convertedHeaderRow}>
              <Text style={styles.convertedTitle}>
                Overall Period Total ({primaryOverallCurrency})
              </Text>
              <View style={styles.convertedBadge}>
                <Text style={styles.convertedBadgeText}>COMBINED</Text>
              </View>
            </View>
            <Text style={styles.convertedAmount} testID="converted-combined-amount">
              {primaryOverallFormatted}
            </Text>
            {altOverallFormatted ? (
              <Text style={styles.convertedAltText} testID="converted-combined-alt">
                ≈ {altOverallFormatted}
              </Text>
            ) : null}
            <Text style={styles.convertedMeta} testID="converted-rate-label">
              Rate: {convertedSummary.rateLabel}
              {convertedSummary.isFallback ? ' (fallback)' : ''}
              {convertedSummary.effectiveAt ? ` • Saved ${convertedSummary.effectiveAt}` : ''}
            </Text>
          </View>
        ) : (
          <Text style={styles.disclaimerText} testID="currency-isolation-note">
            USD and NIO subtotals are strictly isolated using exact integer minor-unit arithmetic.
          </Text>
        )}

        {/* Dual Summary Cards: Large USD Card & Large NIO Card */}
        <View style={styles.cardsContainer}>
          <View style={[styles.currencyCard, styles.usdCard]} testID="usd-summary-card">
            <View style={styles.cardHeaderRow}>
              <Text style={styles.usdBadge}>USD</Text>
              <Text style={styles.usdEntryCountText} testID="usd-entry-count">
                {summary.usdCount || 0} {summary.usdCount === 1 ? 'expense' : 'expenses'}
              </Text>
            </View>
            <Text style={styles.usdAmountText} testID="usd-subtotal-amount">
              {usdFormatted}
            </Text>
            <Text style={styles.usdCardSubtitle}>US Dollars Subtotal</Text>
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

        {/* Category Breakdown Bar Chart (Overall + Separated USD & NIO) */}
        <View style={styles.chartCard} testID="category-bar-chart">
          <Text style={styles.chartTitle}>Category Spending Breakdown</Text>

          {Array.isArray(chartData?.overallBars) ? (
            <View style={styles.overallChartSection} testID="overall-category-section">
              <Text style={styles.chartSectionLabel}>
                Overall by Category ({preferredCurrency || 'USD'})
              </Text>
              {chartData.overallBars.length > 0 ? (
                chartData.overallBars.map((bar) => (
                  <View
                    key={`overall-bar-${bar.categoryId}`}
                    style={styles.barRow}
                    testID={`overall-bar-${bar.categoryId}`}
                  >
                    <View style={styles.barLabelRow}>
                      <Text style={styles.barCategoryName}>{bar.categoryName}</Text>
                      <Text style={styles.barAmount}>
                        {bar.amountFormatted}
                        {bar.altFormatted ? ` (≈ ${bar.altFormatted})` : ''}
                      </Text>
                    </View>
                    <View style={styles.barTrack}>
                      <View style={[styles.barFillOverall, { width: `${bar.percent}%` }]} />
                    </View>
                  </View>
                ))
              ) : (
                <Text style={styles.chartEmptyText}>No expenses in this period.</Text>
              )}
            </View>
          ) : null}

          <Text
            style={[
              styles.chartSectionLabel,
              Array.isArray(chartData?.overallBars) && styles.chartSectionSpacer,
            ]}
          >
            USD by Category
          </Text>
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
    paddingVertical: 6,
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
  periodTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.pill,
    padding: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    ...SHADOWS.card,
  },
  periodTab: {
    flex: 1,
    paddingVertical: 9,
    alignItems: 'center',
    borderRadius: RADII.pill,
  },
  periodTabActive: {
    backgroundColor: COLORS.obsidian,
  },
  periodTabText: {
    fontSize: 13,
    color: COLORS.inkSecondary,
    fontWeight: '600',
  },
  periodTabTextActive: {
    color: COLORS.inkOnDark,
    fontWeight: '700',
  },
  stepperCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  stepperButton: {
    backgroundColor: COLORS.surfaceMuted,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
  },
  stepperButtonText: {
    color: COLORS.inkPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  dateHeaderContainer: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  dateRangeText: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    textAlign: 'center',
  },
  periodBadgeText: {
    fontSize: 11,
    color: COLORS.inkSecondary,
    marginTop: 3,
    fontWeight: '600',
  },
  cardsContainer: {
    gap: 12,
    marginBottom: 16,
  },
  currencyCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADII.xl,
    padding: 20,
    ...SHADOWS.hero,
  },
  usdCard: {
    borderTopWidth: 5,
    borderTopColor: COLORS.volt,
  },
  nioCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  usdBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.voltText,
    backgroundColor: COLORS.volt,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  nioBadge: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.blueText,
    backgroundColor: COLORS.blueSoft,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  entryCountText: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    fontWeight: '600',
  },
  usdEntryCountText: {
    fontSize: 12,
    color: COLORS.inkOnDarkMuted,
    fontWeight: '600',
  },
  usdAmountText: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.inkOnDark,
    marginBottom: 4,
    letterSpacing: -0.5,
  },
  nioAmountText: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 4,
    letterSpacing: -0.5,
  },
  cardSubtitle: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    fontWeight: '500',
  },
  usdCardSubtitle: {
    fontSize: 12,
    color: COLORS.inkOnDarkMuted,
    fontWeight: '500',
  },
  convertedCard: {
    backgroundColor: COLORS.volt,
    borderRadius: RADII.xl,
    padding: 18,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: COLORS.obsidian,
    alignItems: 'center',
    ...SHADOWS.card,
  },
  convertedHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 6,
  },
  convertedBadge: {
    backgroundColor: COLORS.obsidian,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  convertedBadgeText: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.volt,
    letterSpacing: 0.4,
  },
  convertedTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.voltText,
  },
  convertedAmount: {
    fontSize: 32,
    fontWeight: '800',
    color: COLORS.voltText,
    letterSpacing: -0.5,
    marginBottom: 2,
  },
  convertedAltText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.voltText,
    marginBottom: 4,
  },
  convertedMeta: {
    fontSize: 11,
    color: '#374151',
    fontWeight: '600',
    textAlign: 'center',
  },
  disclaimerText: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    textAlign: 'center',
    fontStyle: 'italic',
    marginBottom: 14,
  },
  chartCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 18,
    marginTop: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  chartTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 14,
  },
  overallChartSection: {
    backgroundColor: COLORS.voltSoft,
    borderRadius: RADII.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.volt,
  },
  chartSectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 10,
  },
  chartSectionSpacer: {
    marginTop: 16,
  },
  barRow: {
    marginBottom: 12,
  },
  barLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  barCategoryName: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkPrimary,
  },
  barAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  barTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: 999,
    overflow: 'hidden',
  },
  barFillOverall: {
    height: '100%',
    backgroundColor: COLORS.blue,
    borderRadius: 999,
  },
  barFillUsd: {
    height: '100%',
    backgroundColor: COLORS.emerald,
    borderRadius: 999,
  },
  barFillNio: {
    height: '100%',
    backgroundColor: COLORS.obsidian,
    borderRadius: 999,
  },
  chartEmptyText: {
    fontSize: 12,
    color: COLORS.inkTertiary,
    fontStyle: 'italic',
    marginBottom: 6,
  },
});
