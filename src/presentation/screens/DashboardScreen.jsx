/**
 * @file DashboardScreen.jsx
 * @description Home dashboard screen displaying today's spending totals, quick navigation, and quick-add FAB.
 * @standards SRS Alignment: FR-03, FR-05, FR-34, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation only; zero SQL or network calls here.
 *   2. Screen States: Handles loading, success, error, and offline states via ScreenStateWrapper.
 *   3. Floating Action Button: Prominent quick-add action navigating to AddEditExpenseScreen.
 */

import React, { useCallback, useState } from 'react';
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useExpensesViewModel } from '../viewmodels/useExpensesViewModel';
import { VIEW_STATES } from '../../domain/models/schemas';

/**
 * DashboardScreen - Application Home Screen
 *
 * @param {object} props
 * @param {object} props.navigation - Navigation prop
 */
export default function DashboardScreen({ navigation }) {
  const vm = useExpensesViewModel();
  const [overrideState, setOverrideState] = useState(null);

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

  const activeState = overrideState || vm.screenState;

  return (
    <View style={styles.outerContainer}>
      <ScreenStateWrapper
        state={activeState}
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

          {/* Today's Spending Card with Dual-Currency Subtotals */}
          <View style={styles.todayCard} testID="todays-spending-card">
            <Text style={styles.todayCardHeader}>Today&apos;s Spending</Text>

            <View style={styles.cardsRow}>
              {/* USD Subtotal */}
              <View
                style={[styles.balanceCard, styles.usdCard]}
                testID="today-usd-subtotal"
                accessible
                accessibilityLabel={`Today's spending in USD: ${vm.todayTotals.usdFormatted}`}
              >
                <View style={styles.currencyBadgeContainer}>
                  <Text style={styles.currencyBadge}>USD</Text>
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
                  <Text style={styles.currencyBadge}>NIO</Text>
                  <Text style={styles.flagIcon}>🇳🇮</Text>
                </View>
                <Text style={styles.balanceAmount} testID="today-nio-amount">
                  {vm.todayTotals.nioFormatted}
                </Text>
                <Text style={styles.balanceLabel}>Total Today (NIO)</Text>
              </View>
            </View>
          </View>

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
              <Text style={styles.navItemSubtitle}>View & manage entries</Text>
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
              <Text style={styles.navItemSubtitle}>USD & NIO calculator</Text>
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
              <Text style={styles.navItemSubtitle}>Biometrics & security</Text>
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
                    activeState === st && styles.statePillActive,
                  ]}
                  onPress={() => setOverrideState(st)}
                >
                  <Text
                    style={[
                      styles.statePillText,
                      activeState === st && styles.statePillTextActive,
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
    backgroundColor: '#0F172A',
  },
  content: {
    paddingVertical: 12,
  },
  statusRow: {
    marginBottom: 16,
    alignItems: 'flex-start',
  },
  offlineStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#1E293B',
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  offlineStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#10B981',
    marginRight: 8,
  },
  offlineStatusText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '600',
  },
  todayCard: {
    backgroundColor: '#1E293B',
    borderRadius: 16,
    padding: 16,
    marginBottom: 24,
    borderWidth: 1,
    borderColor: '#334155',
  },
  todayCardHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 12,
  },
  cardsRow: {
    flexDirection: 'row',
    gap: 12,
  },
  balanceCard: {
    flex: 1,
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
  },
  usdCard: {
    backgroundColor: '#064E3B',
    borderColor: '#059669',
  },
  nioCard: {
    backgroundColor: '#1E3A8A',
    borderColor: '#3B82F6',
  },
  currencyBadgeContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  currencyBadge: {
    color: '#E2E8F0',
    fontSize: 13,
    fontWeight: '700',
  },
  flagIcon: {
    fontSize: 14,
  },
  balanceAmount: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '800',
    marginBottom: 4,
  },
  balanceLabel: {
    color: '#CBD5E1',
    fontSize: 12,
  },
  sectionHeader: {
    fontSize: 16,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 12,
  },
  navGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
    marginBottom: 24,
  },
  navItem: {
    width: '48%',
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 16,
    borderWidth: 1,
    borderColor: '#334155',
  },
  navItemIcon: {
    fontSize: 24,
    marginBottom: 8,
  },
  navItemTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 4,
  },
  navItemSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
  },
  lockButton: {
    backgroundColor: '#334155',
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: 'center',
    marginBottom: 24,
  },
  lockButtonText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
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
  fabButton: {
    position: 'absolute',
    bottom: 28,
    right: 24,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#0A84FF',
    justifyContent: 'center',
    alignItems: 'center',
    shadowColor: '#0A84FF',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.4,
    shadowRadius: 8,
    elevation: 8,
  },
  fabIcon: {
    fontSize: 32,
    color: '#FFFFFF',
    fontWeight: '400',
    lineHeight: 34,
  },
});
