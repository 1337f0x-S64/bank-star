/**
 * @file DashboardScreen.jsx
 * @description Home dashboard screen displaying today's spending totals, quick navigation, and quick-add FAB.
 * @standards SRS Alignment: FR-03, FR-05, FR-34, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation only; zero SQL or network calls here.
 *   2. Screen States: Handles loading, success, error, and offline states via ScreenStateWrapper.
 *   3. Floating Action Button: Prominent quick-add action navigating to AddEditExpenseScreen.
 */

import React, { useCallback } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useExpensesViewModel } from '../viewmodels/useExpensesViewModel';
import { COLORS, RADII, SHADOWS } from '../theme/theme';

/**
 * DashboardScreen - Application Home Screen
 *
 * @param {object} props
 * @param {object} props.navigation - Navigation prop
 */
export default function DashboardScreen({ navigation }) {
  const vm = useExpensesViewModel();
  const { refresh } = vm;

  // Immediately refresh totals when screen comes into focus (e.g. returning from AddEditExpense)
  useFocusEffect(
    useCallback(() => {
      let isActive = true;
      Promise.resolve().then(() => {
        if (isActive) {
          refresh();
        }
      });
      return () => {
        isActive = false;
      };
    }, [refresh])
  );

  return (
    <View style={styles.outerContainer}>
      <ScreenStateWrapper
        state={vm.screenState}
        loadingLabel="Calculating dual-currency balances..."
        errorMessage={vm.errorMessage || 'Failed to load dashboard balances.'}
        errorDetails="Database lock timeout or schema check failure."
        onRetry={vm.refresh}
        offlineMessage="Offline Mode: Displaying cached local spending records."
      >
        <View style={styles.content}>
          {/* Offline Status Badge */}
          <View style={styles.statusRow}>
            <View style={styles.offlineStatusBadge} testID="offline-status-badge">
              <View style={styles.offlineStatusDot} />
              <Text style={styles.offlineStatusText}>
                Encrypted Vault • Offline Ready
              </Text>
            </View>
          </View>

          {/* Today's Spending Card with Overall Summatory & Dual-Currency Subtotals */}
          <View style={styles.todayCard} testID="todays-spending-card">
            <Text style={styles.todayCardHeader}>Today&apos;s Spending</Text>

            {/* Overall Combined Total */}
            <View
              style={styles.overallSummaryBox}
              testID="today-overall-total"
              accessible
              accessibilityLabel={`Today's overall spending in ${vm.todayTotals.preferredCurrency || 'USD'}: ${vm.todayTotals.overallFormatted || vm.todayTotals.usdFormatted}`}
            >
              <View style={styles.overallHeaderRow}>
                <Text style={styles.overallLabel}>
                  Overall Today ({vm.todayTotals.preferredCurrency || 'USD'})
                </Text>
                <View style={styles.overallBadge}>
                  <Text style={styles.overallBadgeText}>COMBINED</Text>
                </View>
              </View>
              <Text style={styles.overallAmount} testID="today-overall-amount">
                {vm.todayTotals.overallFormatted || vm.todayTotals.usdFormatted}
              </Text>
              <View style={styles.overallMetaRow}>
                <Text style={styles.overallAltText} testID="today-overall-alt">
                  ≈ {vm.todayTotals.overallAltFormatted || vm.todayTotals.nioFormatted}
                </Text>
                {vm.todayTotals.rateLabel ? (
                  <Text style={styles.overallRateText} testID="today-overall-rate">
                    {vm.todayTotals.rateLabel}
                    {vm.todayTotals.isFallbackRate ? ' (est.)' : ''}
                  </Text>
                ) : null}
              </View>
            </View>

            <View style={styles.cardsRow}>
              {/* USD Subtotal */}
              <View
                style={[styles.balanceCard, styles.usdCard]}
                testID="today-usd-subtotal"
                accessible
                accessibilityLabel={`Today's spending in USD: ${vm.todayTotals.usdFormatted}`}
              >
                <View style={styles.currencyBadgeContainer}>
                  <Text style={styles.usdCurrencyBadge}>USD</Text>
                  <Text style={styles.flagIcon}>🇺🇸</Text>
                </View>
                <Text style={styles.balanceAmount} testID="today-usd-amount">
                  {vm.todayTotals.usdFormatted}
                </Text>
                <Text style={styles.balanceLabel}>Total Today (USD)</Text>
              </View>

              {/* NIO Subtotal */}
              <View
                style={[styles.balanceCard, styles.nioCard]}
                testID="today-nio-subtotal"
                accessible
                accessibilityLabel={`Today's spending in NIO: ${vm.todayTotals.nioFormatted}`}
              >
                <View style={styles.currencyBadgeContainer}>
                  <Text style={styles.nioCurrencyBadge}>NIO</Text>
                  <Text style={styles.flagIcon}>🇳🇮</Text>
                </View>
                <Text style={styles.balanceAmount} testID="today-nio-amount">
                  {vm.todayTotals.nioFormatted}
                </Text>
                <Text style={styles.balanceLabel}>Total Today (NIO)</Text>
              </View>
            </View>
          </View>

          {/* Monthly Income vs. Category Spending Card */}
          <TouchableOpacity
            style={styles.incomeCard}
            onPress={() => navigation.navigate('Income')}
            accessibilityRole="button"
            accessibilityLabel="Open Income and Category Budget"
            testID="dashboard-income-card"
            activeOpacity={0.85}
          >
            <View style={styles.incomeHeaderRow}>
              <View style={styles.incomeHeaderText}>
                <Text style={styles.incomeTitle}>Monthly Income &amp; Categories</Text>
                <Text style={styles.incomeSubtitle}>
                  {vm.monthlyIncomeSummary?.hasIncome
                    ? `Income: ${vm.monthlyIncomeSummary.incomeFormatted} • Spent: ${vm.monthlyIncomeSummary.spentFormatted}`
                    : 'Enter your income to track spending by category'}
                </Text>
              </View>
              <View style={styles.incomeActionPill} testID="dashboard-open-income-button">
                <Text style={styles.incomeActionPillText}>
                  {vm.monthlyIncomeSummary?.hasIncome ? 'View →' : '+ Set Income'}
                </Text>
              </View>
            </View>

            {vm.monthlyIncomeSummary?.hasIncome ? (
              <View style={styles.incomeProgressWrap}>
                <View style={styles.incomeTrack}>
                  <View
                    style={[
                      styles.incomeFill,
                      vm.monthlyIncomeSummary.isOverspent && styles.incomeFillOverspent,
                      { width: `${vm.monthlyIncomeSummary.spentBarPercent || 0}%` },
                    ]}
                  />
                </View>
                <View style={styles.incomeMetaRow}>
                  <Text style={styles.incomePercentText} testID="dashboard-income-percent">
                    {vm.monthlyIncomeSummary.spentPercentOfIncome.toFixed(1)}% of income spent
                  </Text>
                  <Text style={styles.incomeRemainingText} testID="dashboard-income-remaining">
                    {vm.monthlyIncomeSummary.isOverspent
                      ? `Over by ${vm.monthlyIncomeSummary.overspentFormatted}`
                      : `Left: ${vm.monthlyIncomeSummary.remainingFormatted}`}
                  </Text>
                </View>

                {vm.monthlyIncomeSummary.categoryAllocations?.some((c) => c.spentMinor > 0) ? (
                  <View style={styles.incomeTopCatsRow} testID="dashboard-income-top-categories">
                    {vm.monthlyIncomeSummary.categoryAllocations
                      .filter((c) => c.spentMinor > 0)
                      .slice(0, 3)
                      .map((cat) => (
                        <View key={`dash-cat-${cat.categoryId}`} style={styles.incomeCatChip}>
                          <Text style={styles.incomeCatChipText}>
                            {cat.categoryName}: {cat.percentOfIncome.toFixed(1)}%
                          </Text>
                        </View>
                      ))}
                  </View>
                ) : null}
              </View>
            ) : null}
          </TouchableOpacity>

          <Text style={styles.sectionHeader}>Quick Navigation</Text>

          {/* Navigation Grid */}
          <View style={styles.navGrid}>
            <TouchableOpacity
              style={styles.navItem}
              onPress={() => navigation.navigate('ExpenseHistory')}
              accessibilityRole="button"
              accessibilityLabel="Open Expense History"
              testID="nav-expense-history"
              activeOpacity={0.7}
            >
              <Text style={styles.navItemIcon}>📋</Text>
              <Text style={styles.navItemTitle}>Expense History</Text>
              <Text style={styles.navItemSubtitle}>View &amp; manage entries</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navItem}
              onPress={() => navigation.navigate('Reports')}
              accessibilityRole="button"
              accessibilityLabel="Open Reports"
              testID="nav-reports"
              activeOpacity={0.7}
            >
              <Text style={styles.navItemIcon}>📊</Text>
              <Text style={styles.navItemTitle}>Reports</Text>
              <Text style={styles.navItemSubtitle}>Period aggregations</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navItem}
              onPress={() => navigation.navigate('Converter')}
              accessibilityRole="button"
              accessibilityLabel="Open Currency Converter"
              testID="nav-converter"
              activeOpacity={0.7}
            >
              <Text style={styles.navItemIcon}>💱</Text>
              <Text style={styles.navItemTitle}>Converter</Text>
              <Text style={styles.navItemSubtitle}>USD &amp; NIO calculator</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.navItem}
              onPress={() => navigation.navigate('Settings')}
              accessibilityRole="button"
              accessibilityLabel="Open Settings"
              testID="nav-settings"
              activeOpacity={0.7}
            >
              <Text style={styles.navItemIcon}>⚙️</Text>
              <Text style={styles.navItemTitle}>Settings</Text>
              <Text style={styles.navItemSubtitle}>Biometrics &amp; security</Text>
            </TouchableOpacity>
          </View>

          <TouchableOpacity
            style={styles.lockButton}
            onPress={() => navigation.navigate('BiometricGate')}
            accessibilityRole="button"
            accessibilityLabel="Lock Application"
            testID="lock-vault-button"
            activeOpacity={0.8}
          >
            <Text style={styles.lockButtonText}>🔒 Lock Vault</Text>
          </TouchableOpacity>
        </View>
      </ScreenStateWrapper>

      {/* Floating Action Button (FAB) for Quick Add */}
      <TouchableOpacity
        style={styles.fabButton}
        onPress={() => navigation.navigate('AddEditExpense')}
        accessibilityRole="button"
        accessibilityLabel="Quick Add Expense"
        accessibilityHint="Navigates to Add Expense form"
        testID="quick-add-fab"
        activeOpacity={0.85}
      >
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  content: {
    paddingVertical: 10,
    paddingBottom: 88,
  },
  statusRow: {
    marginBottom: 14,
    alignItems: 'flex-start',
  },
  offlineStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    ...SHADOWS.card,
  },
  offlineStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.volt,
    borderWidth: 1,
    borderColor: COLORS.obsidian,
    marginRight: 8,
  },
  offlineStatusText: {
    color: COLORS.inkSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  todayCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADII.hero,
    padding: 18,
    marginBottom: 24,
    ...SHADOWS.hero,
  },
  todayCardHeader: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.inkOnDark,
    marginBottom: 14,
  },
  overallSummaryBox: {
    backgroundColor: COLORS.volt,
    borderRadius: RADII.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.voltPressed,
  },
  overallHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  overallLabel: {
    color: COLORS.voltText,
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  overallBadge: {
    backgroundColor: COLORS.obsidian,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
  },
  overallBadgeText: {
    color: COLORS.volt,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  overallAmount: {
    color: COLORS.voltText,
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.6,
    marginVertical: 4,
  },
  overallMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 8,
  },
  overallAltText: {
    color: COLORS.voltText,
    fontSize: 13,
    fontWeight: '700',
  },
  overallRateText: {
    color: '#374151',
    fontSize: 11,
    fontWeight: '600',
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  balanceCard: {
    flex: 1,
    borderRadius: RADII.lg,
    padding: 16,
    borderWidth: 1,
    backgroundColor: COLORS.obsidianElevated,
    borderColor: COLORS.obsidianBorder,
  },
  usdCard: {
    borderTopWidth: 3,
    borderTopColor: COLORS.volt,
  },
  nioCard: {
    borderTopWidth: 3,
    borderTopColor: COLORS.blue,
  },
  currencyBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  usdCurrencyBadge: {
    color: COLORS.voltText,
    backgroundColor: COLORS.volt,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  nioCurrencyBadge: {
    color: COLORS.inkOnDark,
    backgroundColor: COLORS.obsidianBorder,
    fontSize: 11,
    fontWeight: '800',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  flagIcon: {
    fontSize: 14,
  },
  balanceAmount: {
    color: COLORS.inkOnDark,
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 4,
    letterSpacing: -0.4,
  },
  balanceLabel: {
    color: COLORS.inkOnDarkMuted,
    fontSize: 12,
    fontWeight: '500',
  },
  sectionHeader: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 12,
  },
  incomeCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 16,
    marginBottom: 22,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  incomeHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  incomeHeaderText: {
    flex: 1,
  },
  incomeTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.inkPrimary,
  },
  incomeSubtitle: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  incomeActionPill: {
    backgroundColor: COLORS.obsidian,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: RADII.pill,
  },
  incomeActionPillText: {
    color: COLORS.volt,
    fontSize: 12,
    fontWeight: '800',
  },
  incomeProgressWrap: {
    marginTop: 12,
  },
  incomeTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.pill,
    overflow: 'hidden',
    marginBottom: 6,
  },
  incomeFill: {
    height: '100%',
    backgroundColor: COLORS.blue,
    borderRadius: RADII.pill,
  },
  incomeFillOverspent: {
    backgroundColor: COLORS.danger,
  },
  incomeMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  incomePercentText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.blueText,
  },
  incomeRemainingText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  incomeTopCatsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 10,
  },
  incomeCatChip: {
    backgroundColor: COLORS.surfaceMuted,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: RADII.pill,
  },
  incomeCatChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  navGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 24,
  },
  navItem: {
    width: '48%',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  navItemIcon: {
    fontSize: 24,
    marginBottom: 8,
  },
  navItemTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    marginBottom: 4,
  },
  navItemSubtitle: {
    fontSize: 12,
    color: COLORS.inkSecondary,
  },
  lockButton: {
    backgroundColor: COLORS.surface,
    paddingVertical: 13,
    borderRadius: RADII.pill,
    alignItems: 'center',
    marginBottom: 24,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    ...SHADOWS.card,
  },
  lockButtonText: {
    color: COLORS.inkPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  fabButton: {
    position: 'absolute',
    bottom: 28,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: COLORS.volt,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: COLORS.obsidian,
    ...SHADOWS.fab,
  },
  fabIcon: {
    fontSize: 32,
    color: COLORS.voltText,
    fontWeight: '500',
    lineHeight: 34,
  },
});
