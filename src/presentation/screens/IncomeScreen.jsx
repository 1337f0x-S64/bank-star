/**
 * @file IncomeScreen.jsx
 * @description Income tracking and category spending allocation screen allowing users to enter
 *              income (USD/NIO) and see how much of their income has been spent per defined category.
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation view bound to useIncomeViewModel; zero SQL or repository calls.
 *   2. Explicit State Machine: Renders Loading, Success, Error, and Offline via ScreenStateWrapper.
 *   3. Destructive Delete Confirmation: Modal confirmation dialog before deleting an income entry.
 */

import React, { useCallback, useState } from 'react';
import {
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useIncomeViewModel } from '../viewmodels/useIncomeViewModel';
import { CURRENCIES, PERIOD_TYPES } from '../../domain/models/schemas';
import { toMajorUnits } from '../../domain/calculations/MoneyMath';
import { COLORS, RADII, SHADOWS } from '../theme/theme';

const PERIOD_OPTIONS = [
  { key: PERIOD_TYPES.DAILY, label: 'Day' },
  { key: PERIOD_TYPES.WEEKLY, label: 'Week' },
  { key: PERIOD_TYPES.MONTHLY, label: 'Month' },
  { key: PERIOD_TYPES.YEARLY, label: 'Year' },
];

/**
 * Confirmation modal before deleting an income entry.
 */
function DeleteIncomeModal({ visible, income, onConfirm, onCancel, isDeleting }) {
  if (!income) return null;
  const isUsd = income.currency_code === CURRENCIES.USD;
  const formatted = `${isUsd ? '$' : 'C$'}${toMajorUnits(income.amount_minor)}`;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <TouchableWithoutFeedback onPress={onCancel} testID="delete-income-overlay">
        <View style={styles.modalOverlay} />
      </TouchableWithoutFeedback>
      <View style={styles.modalCenterContainer} pointerEvents="box-none">
        <View style={styles.dialogCard} testID="delete-income-dialog">
          <Text style={styles.dialogTitle}>Delete Income Entry?</Text>
          <Text style={styles.dialogMessage}>
            Remove {formatted} ({income.source || 'Income'}) from {income.income_date}?
          </Text>
          <View style={styles.dialogActions}>
            <TouchableOpacity
              style={styles.dialogCancelButton}
              onPress={onCancel}
              disabled={isDeleting}
              testID="cancel-delete-income-button"
            >
              <Text style={styles.dialogCancelText}>Cancel</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.dialogConfirmButton, isDeleting && styles.buttonDisabled]}
              onPress={onConfirm}
              disabled={isDeleting}
              testID="confirm-delete-income-button"
            >
              <Text style={styles.dialogConfirmText}>
                {isDeleting ? 'Deleting…' : 'Delete'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
}

/**
 * IncomeScreen - Income Management & Category Spending Breakdown
 *
 * @param {object} props
 * @param {object} props.navigation
 * @param {object|null} [props.viewModel]
 */
export default function IncomeScreen({ navigation, viewModel = null }) {
  if (viewModel) {
    return <IncomeScreenContent navigation={navigation} vm={viewModel} />;
  }
  return <IncomeScreenWithViewModel navigation={navigation} />;
}

function IncomeScreenWithViewModel({ navigation }) {
  const vm = useIncomeViewModel();
  return <IncomeScreenContent navigation={navigation} vm={vm} />;
}

function IncomeScreenContent({ navigation, vm }) {
  const [pendingDeleteIncome, setPendingDeleteIncome] = useState(null);

  const {
    activePeriod,
    setActivePeriod,
    dateRangeLabel,
    goToPreviousPeriod,
    goToNextPeriod,
    goToCurrentPeriod,
    breakdown,
    incomes,
    categoryAllocations,
    screenState,
    errorMessage,
    statusMessage,
    isFormOpen,
    editingIncome,
    currency,
    setCurrency,
    amountInput,
    setAmountInput,
    sourceInput,
    setSourceInput,
    incomeDate,
    setIncomeDate,
    amountError,
    dateError,
    formError,
    isSaving,
    isDeleting,
    openAddForm,
    openEditForm,
    closeForm,
    saveIncome,
    deleteIncome,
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

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteIncome) return;
    const id = pendingDeleteIncome.id;
    setPendingDeleteIncome(null);
    await deleteIncome(id);
  }, [pendingDeleteIncome, deleteIncome]);

  return (
    <View style={styles.outerContainer}>
      <ScreenStateWrapper
        state={screenState}
        loadingLabel="Calculating income and category breakdown..."
        errorMessage="Failed to load income summary."
        errorDetails={errorMessage || 'Database error while aggregating income.'}
        onRetry={refresh}
        offlineMessage="Offline Mode: Income & category shares calculated locally."
      >
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Header */}
          <View style={styles.header}>
            <Text style={styles.headerTitle}>Income &amp; Budget</Text>
            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation?.goBack?.()}
              accessibilityRole="button"
              accessibilityLabel="Back to Dashboard"
              testID="income-back-button"
            >
              <Text style={styles.backButtonText}>← Back</Text>
            </TouchableOpacity>
          </View>

          {statusMessage ? (
            <View style={styles.statusBanner} testID="income-status-banner">
              <Text style={styles.statusBannerText}>✓ {statusMessage}</Text>
            </View>
          ) : null}

          {/* Period Selector */}
          <View style={styles.periodTabs} testID="income-period-control">
            {PERIOD_OPTIONS.map((option) => {
              const isSelected = activePeriod === option.key;
              return (
                <TouchableOpacity
                  key={option.key}
                  style={[styles.periodTab, isSelected && styles.periodTabActive]}
                  onPress={() => setActivePeriod(option.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: isSelected }}
                  testID={`income-period-tab-${option.key}`}
                >
                  <Text style={[styles.periodTabText, isSelected && styles.periodTabTextActive]}>
                    {option.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {/* Date Stepper */}
          <View style={styles.stepperCard}>
            <TouchableOpacity
              style={styles.stepperButton}
              onPress={goToPreviousPeriod}
              accessibilityRole="button"
              accessibilityLabel="Previous period"
              testID="income-prev-period"
            >
              <Text style={styles.stepperButtonText}>← Prev</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.dateHeaderContainer}
              onPress={goToCurrentPeriod}
              accessibilityRole="button"
              accessibilityLabel="Jump to current period"
              testID="income-date-header-button"
            >
              <Text style={styles.dateRangeText} testID="income-date-range">
                {dateRangeLabel || 'Current Period'}
              </Text>
              <Text style={styles.periodBadgeText}>
                {activePeriod.toUpperCase()} • {breakdown.incomeCount || 0}{' '}
                {breakdown.incomeCount === 1 ? 'income' : 'incomes'}
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.stepperButton}
              onPress={goToNextPeriod}
              accessibilityRole="button"
              accessibilityLabel="Next period"
              testID="income-next-period"
            >
              <Text style={styles.stepperButtonText}>Next →</Text>
            </TouchableOpacity>
          </View>

          {/* Income Overview Hero Card */}
          <View style={styles.heroCard} testID="income-summary-card">
            <View style={styles.heroTopRow}>
              <View>
                <Text style={styles.heroOverline}>
                  Total Income ({breakdown.preferredCurrency})
                </Text>
                <Text style={styles.heroAmount} testID="income-total-amount">
                  {breakdown.incomeFormatted}
                </Text>
                <Text style={styles.heroAltText} testID="income-total-alt">
                  ≈ {breakdown.incomeAltFormatted} • {breakdown.rateLabel}
                  {breakdown.isFallbackRate ? ' (est.)' : ''}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.addIncomeButton}
                onPress={openAddForm}
                accessibilityRole="button"
                accessibilityLabel="Add Income"
                testID="add-income-button"
                activeOpacity={0.85}
              >
                <Text style={styles.addIncomeButtonText}>+ Add Income</Text>
              </TouchableOpacity>
            </View>

            {/* Separated USD & NIO Income Pills */}
            <View style={styles.separatedRow}>
              <View style={styles.separatedChip}>
                <Text style={styles.separatedBadgeUsd}>USD</Text>
                <Text style={styles.separatedValue} testID="income-usd-amount">
                  {breakdown.incomeUSDFormatted}
                </Text>
              </View>
              <View style={styles.separatedChip}>
                <Text style={styles.separatedBadgeNio}>NIO</Text>
                <Text style={styles.separatedValue} testID="income-nio-amount">
                  {breakdown.incomeNIOFormatted}
                </Text>
              </View>
            </View>

            {/* Spent vs. Remaining Progress */}
            <View style={styles.progressSection}>
              <View style={styles.progressLabelsRow}>
                <Text style={styles.progressLabel}>
                  Spent:{' '}
                  <Text style={styles.progressHighlight} testID="income-spent-amount">
                    {breakdown.spentFormatted}
                  </Text>
                </Text>
                <Text
                  style={[
                    styles.progressPercentText,
                    breakdown.isOverspent && styles.overspentText,
                  ]}
                  testID="income-spent-percent"
                >
                  {breakdown.hasIncome
                    ? `${breakdown.spentPercentOfIncome.toFixed(1)}% of income`
                    : 'No income set'}
                </Text>
              </View>

              <View style={styles.heroTrack}>
                <View
                  style={[
                    styles.heroFill,
                    breakdown.isOverspent && styles.heroFillOverspent,
                    { width: `${breakdown.spentBarPercent || 0}%` },
                  ]}
                />
              </View>

              <View style={styles.remainingRow}>
                <Text
                  style={[
                    styles.remainingText,
                    breakdown.isOverspent && styles.overspentText,
                  ]}
                  testID="income-remaining-amount"
                >
                  {breakdown.isOverspent
                    ? `Over income by ${breakdown.overspentFormatted}`
                    : `Remaining: ${breakdown.remainingFormatted}`}
                </Text>
                {breakdown.hasIncome && !breakdown.isOverspent ? (
                  <Text style={styles.remainingPctText}>
                    {breakdown.remainingPercentOfIncome.toFixed(1)}% left
                  </Text>
                ) : null}
              </View>
            </View>
          </View>

          {/* Inline Add / Edit Income Form */}
          {isFormOpen ? (
            <View style={styles.formCard} testID="income-form-card">
              <Text style={styles.formTitle}>
                {editingIncome ? 'Edit Income Entry' : 'Enter Income'}
              </Text>

              {formError ? (
                <Text style={styles.errorText} testID="income-form-error">
                  ⚠️ {formError}
                </Text>
              ) : null}

              <Text style={styles.fieldLabel}>Currency</Text>
              <View style={styles.currencySegmentRow}>
                {Object.values(CURRENCIES).map((code) => {
                  const isSelected = currency === code;
                  return (
                    <TouchableOpacity
                      key={code}
                      style={[
                        styles.currencyOption,
                        isSelected && styles.currencyOptionActive,
                      ]}
                      onPress={() => setCurrency(code)}
                      accessibilityRole="radio"
                      accessibilityState={{ checked: isSelected }}
                      testID={`income-currency-${code}`}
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

              <Text style={styles.fieldLabel}>Amount ({currency})</Text>
              <View style={[styles.inputWrapper, amountError && styles.inputErrorBorder]}>
                <Text style={styles.currencyPrefix}>
                  {currency === CURRENCIES.NIO ? 'C$' : '$'}
                </Text>
                <TextInput
                  style={styles.amountInput}
                  value={amountInput}
                  onChangeText={setAmountInput}
                  placeholder="0.00"
                  placeholderTextColor={COLORS.inkTertiary}
                  keyboardType="decimal-pad"
                  accessibilityLabel="Income amount"
                  testID="income-amount-input"
                />
              </View>
              {amountError ? (
                <Text style={styles.errorText} testID="income-amount-error">
                  {amountError}
                </Text>
              ) : null}

              <Text style={styles.fieldLabel}>Source / Label (Optional)</Text>
              <TextInput
                style={styles.textInput}
                value={sourceInput}
                onChangeText={setSourceInput}
                placeholder="e.g., Monthly Salary, Freelance"
                placeholderTextColor={COLORS.inkTertiary}
                accessibilityLabel="Income source"
                testID="income-source-input"
              />

              <Text style={styles.fieldLabel}>Date (YYYY-MM-DD)</Text>
              <TextInput
                style={[styles.textInput, dateError && styles.inputErrorBorder]}
                value={incomeDate}
                onChangeText={setIncomeDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={COLORS.inkTertiary}
                accessibilityLabel="Income date"
                testID="income-date-input"
              />
              {dateError ? (
                <Text style={styles.errorText} testID="income-date-error">
                  {dateError}
                </Text>
              ) : null}

              <View style={styles.formActionsRow}>
                <TouchableOpacity
                  style={styles.cancelFormButton}
                  onPress={closeForm}
                  disabled={isSaving}
                  testID="cancel-income-button"
                >
                  <Text style={styles.cancelFormButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.saveFormButton, isSaving && styles.buttonDisabled]}
                  onPress={saveIncome}
                  disabled={isSaving}
                  testID="save-income-button"
                >
                  <Text style={styles.saveFormButtonText}>
                    {isSaving ? 'Saving…' : editingIncome ? 'Update Income' : 'Save Income'}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          ) : null}

          {/* Category Spending vs. Income Breakdown */}
          <View style={styles.sectionCard} testID="income-category-breakdown-card">
            <Text style={styles.sectionTitle}>Spending by Category vs. Income</Text>
            <Text style={styles.sectionSubtitle}>
              {breakdown.hasIncome
                ? `Percentage of your ${breakdown.incomeFormatted} income spent in each category`
                : 'Add your income above to see what percentage you spent per category.'}
            </Text>

            {categoryAllocations.map((cat) => (
              <View
                key={`alloc-${cat.categoryId}`}
                style={styles.categoryRow}
                testID={`income-category-row-${cat.categoryId}`}
              >
                <View style={styles.categoryHeaderRow}>
                  <Text style={styles.categoryName}>{cat.categoryName}</Text>
                  <Text
                    style={styles.categoryPercent}
                    testID={`income-category-percent-${cat.categoryId}`}
                  >
                    {breakdown.hasIncome ? `${cat.percentOfIncome.toFixed(1)}% of income` : '--'}
                  </Text>
                </View>

                <View style={styles.categoryAmountsRow}>
                  <Text
                    style={styles.categorySpentAmount}
                    testID={`income-category-spent-${cat.categoryId}`}
                  >
                    {cat.spentFormatted}
                  </Text>
                  <Text style={styles.categorySubAmount}>
                    {cat.count > 0
                      ? `${cat.usdMinor > 0 ? cat.usdFormatted : ''}${cat.usdMinor > 0 && cat.nioMinor > 0 ? ' + ' : ''}${cat.nioMinor > 0 ? cat.nioFormatted : ''} • ${cat.count} ${cat.count === 1 ? 'item' : 'items'}`
                      : 'No expenses'}
                  </Text>
                </View>

                <View style={styles.categoryTrack}>
                  <View
                    style={[
                      styles.categoryFill,
                      cat.percentOfIncome > 50 && styles.categoryFillHigh,
                      { width: `${cat.barPercent}%` },
                    ]}
                  />
                </View>
              </View>
            ))}

            {breakdown.hasIncome && !breakdown.isOverspent ? (
              <View style={styles.unspentRow} testID="income-unspent-row">
                <Text style={styles.unspentLabel}>Unspent / Remaining Income</Text>
                <Text style={styles.unspentValue}>
                  {breakdown.remainingFormatted} ({breakdown.remainingPercentOfIncome.toFixed(1)}%)
                </Text>
              </View>
            ) : null}
          </View>

          {/* Recorded Income Entries */}
          <View style={styles.sectionCard} testID="income-entries-card">
            <Text style={styles.sectionTitle}>Income Entries ({incomes.length})</Text>

            {incomes.length === 0 ? (
              <View style={styles.emptyIncomesBox} testID="empty-incomes-view">
                <Text style={styles.emptyIncomesText}>
                  No income entries recorded in this period yet.
                </Text>
                <TouchableOpacity
                  style={styles.emptyAddIncomeButton}
                  onPress={openAddForm}
                  testID="empty-add-income-button"
                >
                  <Text style={styles.emptyAddIncomeButtonText}>+ Enter Income</Text>
                </TouchableOpacity>
              </View>
            ) : (
              incomes.map((item) => {
                const isUsd = item.currency_code === CURRENCIES.USD;
                const formatted = `${isUsd ? '$' : 'C$'}${toMajorUnits(item.amount_minor)}`;
                return (
                  <View
                    key={String(item.id)}
                    style={styles.incomeEntryRow}
                    testID={`income-entry-${item.id}`}
                  >
                    <View style={styles.incomeEntryLeft}>
                      <Text style={styles.incomeEntrySource}>
                        {item.source || 'Income'}
                      </Text>
                      <Text style={styles.incomeEntryDate}>
                        {item.income_date} • {item.currency_code}
                      </Text>
                    </View>

                    <View style={styles.incomeEntryRight}>
                      <Text
                        style={styles.incomeEntryAmount}
                        testID={`income-entry-amount-${item.id}`}
                      >
                        {formatted}
                      </Text>
                      <View style={styles.incomeEntryActions}>
                        <TouchableOpacity
                          style={styles.entryActionBtn}
                          onPress={() => openEditForm(item)}
                          testID={`edit-income-${item.id}`}
                        >
                          <Text style={styles.entryEditText}>Edit</Text>
                        </TouchableOpacity>
                        <TouchableOpacity
                          style={[styles.entryActionBtn, styles.entryDeleteBtn]}
                          onPress={() => setPendingDeleteIncome(item)}
                          testID={`delete-income-${item.id}`}
                        >
                          <Text style={styles.entryDeleteText}>Delete</Text>
                        </TouchableOpacity>
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </View>
        </ScrollView>
      </ScreenStateWrapper>

      <DeleteIncomeModal
        visible={pendingDeleteIncome !== null}
        income={pendingDeleteIncome}
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDeleteIncome(null)}
        isDeleting={isDeleting}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  content: {
    paddingVertical: 6,
    paddingBottom: 32,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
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
    marginBottom: 12,
  },
  statusBannerText: {
    color: COLORS.emeraldText,
    fontSize: 13,
    fontWeight: '700',
  },
  periodTabs: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.pill,
    padding: 4,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    ...SHADOWS.card,
  },
  periodTab: {
    flex: 1,
    paddingVertical: 8,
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
    marginBottom: 14,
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
    marginTop: 2,
    fontWeight: '600',
  },
  heroCard: {
    backgroundColor: COLORS.obsidian,
    borderRadius: RADII.hero,
    padding: 18,
    marginBottom: 16,
    ...SHADOWS.hero,
  },
  heroTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
    gap: 10,
  },
  heroOverline: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkOnDarkMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  heroAmount: {
    fontSize: 30,
    fontWeight: '800',
    color: COLORS.inkOnDark,
    letterSpacing: -0.6,
    marginVertical: 2,
  },
  heroAltText: {
    fontSize: 11,
    color: COLORS.inkOnDarkMuted,
    fontWeight: '500',
  },
  addIncomeButton: {
    backgroundColor: COLORS.volt,
    paddingVertical: 9,
    paddingHorizontal: 14,
    borderRadius: RADII.pill,
  },
  addIncomeButtonText: {
    color: COLORS.voltText,
    fontSize: 12,
    fontWeight: '800',
  },
  separatedRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  separatedChip: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.obsidianElevated,
    borderRadius: RADII.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.obsidianBorder,
  },
  separatedBadgeUsd: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.voltText,
    backgroundColor: COLORS.volt,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  separatedBadgeNio: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.inkOnDark,
    backgroundColor: COLORS.obsidianBorder,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  separatedValue: {
    color: COLORS.inkOnDark,
    fontSize: 13,
    fontWeight: '700',
  },
  progressSection: {
    backgroundColor: COLORS.obsidianElevated,
    borderRadius: RADII.lg,
    padding: 12,
    borderWidth: 1,
    borderColor: COLORS.obsidianBorder,
  },
  progressLabelsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  progressLabel: {
    fontSize: 12,
    color: COLORS.inkOnDarkMuted,
    fontWeight: '600',
  },
  progressHighlight: {
    color: COLORS.inkOnDark,
    fontWeight: '800',
  },
  progressPercentText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.volt,
  },
  overspentText: {
    color: '#F87171',
  },
  heroTrack: {
    height: 9,
    backgroundColor: COLORS.obsidianBorder,
    borderRadius: RADII.pill,
    overflow: 'hidden',
    marginBottom: 8,
  },
  heroFill: {
    height: '100%',
    backgroundColor: COLORS.volt,
    borderRadius: RADII.pill,
  },
  heroFillOverspent: {
    backgroundColor: COLORS.danger,
  },
  remainingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  remainingText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkOnDark,
  },
  remainingPctText: {
    fontSize: 11,
    color: COLORS.inkOnDarkMuted,
    fontWeight: '600',
  },
  formCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.volt,
    ...SHADOWS.card,
  },
  formTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 12,
  },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 6,
    marginTop: 8,
  },
  currencySegmentRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },
  currencyOption: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    borderRadius: RADII.pill,
    paddingVertical: 10,
    alignItems: 'center',
  },
  currencyOptionActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  currencyOptionText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkSecondary,
  },
  currencyOptionTextActive: {
    color: COLORS.inkOnDark,
  },
  inputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
  },
  inputErrorBorder: {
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
    fontSize: 20,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    paddingVertical: 10,
  },
  textInput: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.inkPrimary,
  },
  errorText: {
    color: COLORS.dangerText,
    fontSize: 12,
    fontWeight: '600',
    marginTop: 4,
  },
  formActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  cancelFormButton: {
    flex: 1,
    backgroundColor: COLORS.surfaceMuted,
    paddingVertical: 12,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  cancelFormButtonText: {
    color: COLORS.inkPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  saveFormButton: {
    flex: 2,
    backgroundColor: COLORS.volt,
    paddingVertical: 12,
    borderRadius: RADII.pill,
    alignItems: 'center',
  },
  saveFormButtonText: {
    color: COLORS.voltText,
    fontSize: 14,
    fontWeight: '800',
  },
  sectionCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 18,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 4,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    marginBottom: 14,
  },
  categoryRow: {
    marginBottom: 14,
  },
  categoryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  categoryName: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  categoryPercent: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.blueText,
  },
  categoryAmountsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 2,
    marginBottom: 6,
  },
  categorySpentAmount: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  categorySubAmount: {
    fontSize: 11,
    color: COLORS.inkSecondary,
  },
  categoryTrack: {
    height: 8,
    backgroundColor: COLORS.surfaceMuted,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  categoryFill: {
    height: '100%',
    backgroundColor: COLORS.blue,
    borderRadius: RADII.pill,
  },
  categoryFillHigh: {
    backgroundColor: COLORS.warning,
  },
  unspentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceBorderSubtle,
  },
  unspentLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.emeraldText,
  },
  unspentValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.emeraldText,
  },
  emptyIncomesBox: {
    alignItems: 'center',
    paddingVertical: 14,
  },
  emptyIncomesText: {
    fontSize: 13,
    color: COLORS.inkSecondary,
    marginBottom: 12,
    textAlign: 'center',
  },
  emptyAddIncomeButton: {
    backgroundColor: COLORS.obsidian,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: RADII.pill,
  },
  emptyAddIncomeButtonText: {
    color: COLORS.inkOnDark,
    fontSize: 13,
    fontWeight: '700',
  },
  incomeEntryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.surfaceBorder,
  },
  incomeEntryLeft: {
    flex: 1,
    marginRight: 10,
  },
  incomeEntrySource: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  incomeEntryDate: {
    fontSize: 11,
    color: COLORS.inkSecondary,
    marginTop: 2,
  },
  incomeEntryRight: {
    alignItems: 'flex-end',
  },
  incomeEntryAmount: {
    fontSize: 15,
    fontWeight: '800',
    color: COLORS.emeraldText,
    marginBottom: 4,
  },
  incomeEntryActions: {
    flexDirection: 'row',
    gap: 6,
  },
  entryActionBtn: {
    backgroundColor: COLORS.surfaceMuted,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
  },
  entryEditText: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.inkPrimary,
  },
  entryDeleteBtn: {
    backgroundColor: COLORS.dangerSoft,
  },
  entryDeleteText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.dangerText,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(20, 22, 25, 0.55)',
  },
  modalCenterContainer: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  dialogCard: {
    width: '100%',
    maxWidth: 340,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 22,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    ...SHADOWS.hero,
  },
  dialogTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 8,
  },
  dialogMessage: {
    fontSize: 13,
    color: COLORS.inkSecondary,
    textAlign: 'center',
    marginBottom: 18,
  },
  dialogActions: {
    flexDirection: 'row',
    width: '100%',
    gap: 10,
  },
  dialogCancelButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
  },
  dialogCancelText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.inkPrimary,
  },
  dialogConfirmButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
  },
  dialogConfirmText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});
