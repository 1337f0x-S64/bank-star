/**
 * @file ExpenseHistoryScreen.jsx
 * @description Chronological expense history list with pagination, category badges, delete confirmation dialog, and edit navigation.
 * @standards SRS Alignment: FR-03 (View), FR-04 (Edit), FR-05 (Delete), FR-06 (Chronological), FR-34, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Pure presentation only; all state and mutations delegated to useExpensesViewModel.
 *   2. Integer Minor-Unit Math: Amounts rendered via toMajorUnits(minor) strictly.
 *   3. Destructive Delete Confirmation: Explicit modal dialog requiring confirmation before deletion.
 *   4. Instant UI Update: List displays new entries immediately and removes deleted items instantly.
 */

import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useExpensesViewModel } from '../viewmodels/useExpensesViewModel';
import { toMajorUnits } from '../../domain/calculations/MoneyMath';
import { CURRENCIES } from '../../domain/models/schemas';
import { COLORS, RADII, SHADOWS } from '../theme/theme';

/**
 * Single Expense List Item Component.
 *
 * @param {object} props
 * @param {import('../../domain/models/schemas').Expense} props.item
 * @param {(catId: any) => string} props.getCategoryName
 * @param {(item: object) => void} props.onEdit
 * @param {(item: object) => void} props.onDelete
 */
function ExpenseListItem({ item, getCategoryName, onEdit, onDelete }) {
  const isUsd = item.currency_code === CURRENCIES.USD;
  const currencySymbol = isUsd ? '$' : 'C$';
  const formattedAmount = `${currencySymbol}${toMajorUnits(item.amount_minor)}`;
  const categoryName = getCategoryName(item.category_id);

  return (
    <View
      style={styles.card}
      testID={`expense-item-${item.id}`}
      accessible
      accessibilityLabel={`Expense: ${formattedAmount} in ${categoryName} on ${item.expense_date}`}
    >
      {/* Top Header: Category badge & Date */}
      <View style={styles.cardHeader}>
        <View style={styles.categoryBadge} testID={`category-badge-${item.id}`}>
          <Text style={styles.categoryBadgeText}>{categoryName}</Text>
        </View>
        <Text style={styles.dateText}>{item.expense_date}</Text>
      </View>

      {/* Main Content: Description and Amount */}
      <View style={styles.cardBody}>
        <View style={styles.cardLeft}>
          <Text
            style={[styles.descriptionText, !item.description && styles.placeholderDescription]}
            numberOfLines={2}
          >
            {item.description || 'No description provided'}
          </Text>
        </View>

        <View style={styles.amountContainer}>
          <View style={[styles.currencyPill, isUsd ? styles.usdPill : styles.nioPill]}>
            <Text style={[styles.currencyPillText, isUsd ? styles.usdPillText : styles.nioPillText]}>
              {item.currency_code}
            </Text>
          </View>
          <Text style={styles.amountText} testID={`expense-amount-${item.id}`}>
            {formattedAmount}
          </Text>
        </View>
      </View>

      {/* Action Buttons: Edit & Delete */}
      <View style={styles.cardActions}>
        <TouchableOpacity
          style={styles.actionButton}
          onPress={() => onEdit(item)}
          accessibilityRole="button"
          accessibilityLabel={`Edit expense ${formattedAmount}`}
          testID={`edit-expense-${item.id}`}
          activeOpacity={0.7}
        >
          <Text style={styles.editButtonText}>✏️ Edit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.actionButton, styles.deleteActionButton]}
          onPress={() => onDelete(item)}
          accessibilityRole="button"
          accessibilityLabel={`Delete expense ${formattedAmount}`}
          testID={`delete-expense-${item.id}`}
          activeOpacity={0.7}
        >
          <Text style={styles.deleteButtonText}>🗑️ Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

/**
 * Modal Confirmation Dialog for Destructive Delete.
 * Complies with SRS FR-05 requirement for explicit confirmation.
 *
 * @param {object} props
 * @param {boolean} props.visible
 * @param {import('../../domain/models/schemas').Expense | null} props.expense
 * @param {(catId: any) => string} props.getCategoryName
 * @param {() => void} props.onConfirm
 * @param {() => void} props.onCancel
 * @param {boolean} props.isDeleting
 */
function DeleteConfirmationModal({
  visible,
  expense,
  getCategoryName,
  onConfirm,
  onCancel,
  isDeleting,
}) {
  if (!expense) return null;

  const isUsd = expense.currency_code === CURRENCIES.USD;
  const currencySymbol = isUsd ? '$' : 'C$';
  const formattedAmount = `${currencySymbol}${toMajorUnits(expense.amount_minor)}`;
  const categoryName = getCategoryName(expense.category_id);

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      statusBarTranslucent
    >
      <TouchableWithoutFeedback onPress={onCancel} testID="delete-modal-overlay">
        <View style={styles.modalOverlay} />
      </TouchableWithoutFeedback>

      <View style={styles.modalCenterContainer} pointerEvents="box-none">
        <View style={styles.dialogCard} testID="delete-confirmation-dialog">
          <View style={styles.dialogIconContainer}>
            <Text style={styles.dialogIcon}>⚠️</Text>
          </View>

          <Text style={styles.dialogTitle}>Delete Expense?</Text>
          <Text style={styles.dialogMessage}>
            Are you sure you want to permanently delete this expense? This action cannot be undone.
          </Text>

          {/* Target Expense Summary Card */}
          <View style={styles.dialogExpenseSummary}>
            <View style={styles.dialogSummaryRow}>
              <Text style={styles.dialogSummaryLabel}>Amount:</Text>
              <Text style={styles.dialogSummaryValue}>{formattedAmount} ({expense.currency_code})</Text>
            </View>
            <View style={styles.dialogSummaryRow}>
              <Text style={styles.dialogSummaryLabel}>Category:</Text>
              <Text style={styles.dialogSummaryValue}>{categoryName}</Text>
            </View>
            <View style={styles.dialogSummaryRow}>
              <Text style={styles.dialogSummaryLabel}>Date:</Text>
              <Text style={styles.dialogSummaryValue}>{expense.expense_date}</Text>
            </View>
          </View>

          {/* Modal Actions */}
          <View style={styles.dialogActions}>
            <TouchableOpacity
              style={styles.dialogCancelButton}
              onPress={onCancel}
              disabled={isDeleting}
              accessibilityRole="button"
              accessibilityLabel="Cancel deletion"
              testID="cancel-delete-button"
              activeOpacity={0.8}
            >
              <Text style={styles.dialogCancelText}>Cancel</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.dialogConfirmButton, isDeleting && styles.buttonDisabled]}
              onPress={onConfirm}
              disabled={isDeleting}
              accessibilityRole="button"
              accessibilityLabel="Confirm permanent deletion"
              testID="confirm-delete-button"
              activeOpacity={0.8}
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
 * ExpenseHistoryScreen - Chronological List View
 *
 * @param {object} props
 * @param {object} props.navigation - Navigation prop
 */
export default function ExpenseHistoryScreen({ navigation }) {
  const vm = useExpensesViewModel();
  const [pendingDeleteExpense, setPendingDeleteExpense] = useState(null);

  const { refresh } = vm;

  // Immediately refresh list when screen comes into focus (e.g. after committing a new expense)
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

  const handleEdit = useCallback(
    (item) => {
      navigation.navigate('AddEditExpense', { expense: item });
    },
    [navigation]
  );

  const handleDeletePrompt = useCallback((item) => {
    setPendingDeleteExpense(item);
  }, []);

  const handleConfirmDelete = useCallback(async () => {
    if (!pendingDeleteExpense) return;
    const targetId = pendingDeleteExpense.id;
    setPendingDeleteExpense(null);
    await vm.deleteExpense(targetId);
  }, [pendingDeleteExpense, vm]);

  const handleCancelDelete = useCallback(() => {
    setPendingDeleteExpense(null);
  }, []);

  const renderItem = useCallback(
    ({ item }) => (
      <ExpenseListItem
        item={item}
        getCategoryName={vm.getCategoryName}
        onEdit={handleEdit}
        onDelete={handleDeletePrompt}
      />
    ),
    [vm.getCategoryName, handleEdit, handleDeletePrompt]
  );

  const renderFooter = useCallback(() => {
    if (!vm.isLoadingMore) return <View style={styles.listFooterSpacer} />;
    return (
      <View style={styles.footerLoader} testID="history-footer-loader">
        <ActivityIndicator size="small" color={COLORS.obsidian} />
      </View>
    );
  }, [vm.isLoadingMore]);

  const renderEmpty = useCallback(() => {
    if (vm.isRefreshing) return null;
    return (
      <View style={styles.emptyContainer} testID="empty-expenses-view">
        <Text style={styles.emptyIcon}>📋</Text>
        <Text style={styles.emptyTitle}>No Expenses Recorded</Text>
        <Text style={styles.emptySubtitle}>
          Your encrypted expenses will appear here chronologically.
        </Text>
        <TouchableOpacity
          style={styles.emptyAddButton}
          onPress={() => navigation.navigate('AddEditExpense')}
          accessibilityRole="button"
          accessibilityLabel="Add first expense"
          activeOpacity={0.8}
        >
          <Text style={styles.emptyAddButtonText}>+ Add First Expense</Text>
        </TouchableOpacity>
      </View>
    );
  }, [vm.isRefreshing, navigation]);

  return (
    <View style={styles.outerContainer}>
      <ScreenStateWrapper
        state={vm.screenState}
        loadingLabel="Loading encrypted expense records..."
        errorMessage={vm.errorMessage || 'Failed to retrieve expense history.'}
        errorDetails="Query execution error on expenses repository."
        onRetry={vm.refresh}
        offlineMessage="Offline Mode: Displaying records stored in SQLCipher."
        scrollable={false}
      >
        <View style={styles.content}>
          {/* Header */}
          <View style={styles.header}>
            <View>
              <Text style={styles.headerTitle}>Expense History</Text>
              <Text style={styles.headerSubtitle}>
                {(vm.filteredExpenses ?? vm.expenses).length}{' '}
                {(vm.filteredExpenses ?? vm.expenses).length === 1 ? 'record' : 'records'} logged
              </Text>
            </View>

            <TouchableOpacity
              style={styles.backButton}
              onPress={() => navigation.goBack()}
              accessibilityRole="button"
              accessibilityLabel="Back to Dashboard"
              testID="back-to-dashboard-button"
              activeOpacity={0.7}
            >
              <Text style={styles.backButtonText}>← Back</Text>
            </TouchableOpacity>
          </View>

          {/* Preset Category Filter Chip Selector */}
          <View style={styles.filterChipsWrapper}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterChipsRow}
              style={styles.filterChipsContainer}
              testID="category-filter-bar"
            >
              <TouchableOpacity
                style={[
                  styles.filterChip,
                  (vm.selectedCategoryId === null || vm.selectedCategoryId === undefined) &&
                    styles.filterChipActive,
                ]}
                onPress={() => vm.setSelectedCategoryId?.(null)}
                accessibilityRole="button"
                accessibilityLabel="Filter by All categories"
                testID="category-filter-all"
                activeOpacity={0.75}
              >
                <Text
                  style={[
                    styles.filterChipText,
                    (vm.selectedCategoryId === null || vm.selectedCategoryId === undefined) &&
                      styles.filterChipTextActive,
                  ]}
                >
                  All
                </Text>
              </TouchableOpacity>

              {(vm.categories || []).map((cat) => {
                const isSelected = String(vm.selectedCategoryId) === String(cat.id);
                return (
                  <TouchableOpacity
                    key={String(cat.id)}
                    style={[styles.filterChip, isSelected && styles.filterChipActive]}
                    onPress={() => vm.setSelectedCategoryId?.(cat.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`Filter by ${cat.name}`}
                    testID={`category-filter-${cat.id}`}
                    activeOpacity={0.75}
                  >
                    <Text style={[styles.filterChipText, isSelected && styles.filterChipTextActive]}>
                      {cat.name}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Category / Overall Summary Card */}
          {vm.filteredTotals ? (
            <View
              style={styles.summaryCard}
              testID="history-totals-card"
              accessible
              accessibilityLabel={`Overall total: ${vm.filteredTotals.overallFormatted}, USD: ${vm.filteredTotals.usdFormatted}, NIO: ${vm.filteredTotals.nioFormatted}`}
            >
              <View style={styles.summaryTopRow}>
                <View style={styles.summaryTitleBlock}>
                  <Text style={styles.summaryTitle}>
                    {vm.selectedCategoryId !== null && vm.selectedCategoryId !== undefined
                      ? `${vm.getCategoryName(vm.selectedCategoryId)} Summary`
                      : 'Overall Expenses'}
                  </Text>
                  <Text style={styles.summaryMeta} testID="history-totals-rate">
                    {vm.filteredTotals.count}{' '}
                    {vm.filteredTotals.count === 1 ? 'entry' : 'entries'}
                    {vm.hasMore ? ' shown' : ''} • {vm.filteredTotals.rateLabel}
                    {vm.filteredTotals.isFallbackRate ? ' (est.)' : ''}
                  </Text>
                </View>

                <View style={styles.summaryOverallBlock}>
                  <Text style={styles.summaryOverallAmount} testID="history-overall-amount">
                    {vm.filteredTotals.overallFormatted}
                  </Text>
                  <Text style={styles.summaryOverallAlt} testID="history-overall-alt">
                    ≈ {vm.filteredTotals.overallAltFormatted}
                  </Text>
                </View>
              </View>

              <View style={styles.summarySubtotalsRow}>
                <View style={styles.summarySubtotalItem}>
                  <Text style={styles.summaryUsdBadge}>USD</Text>
                  <Text style={styles.summarySubtotalText} testID="history-usd-amount">
                    {vm.filteredTotals.usdFormatted}
                  </Text>
                </View>
                <View style={styles.summarySubtotalDivider} />
                <View style={styles.summarySubtotalItem}>
                  <Text style={styles.summaryNioBadge}>NIO</Text>
                  <Text style={styles.summarySubtotalText} testID="history-nio-amount">
                    {vm.filteredTotals.nioFormatted}
                  </Text>
                </View>
              </View>
            </View>
          ) : null}

          {/* Chronological Expenses FlatList */}
          <FlatList
            style={styles.expensesList}
            data={vm.filteredExpenses ?? vm.expenses}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderItem}
            contentContainerStyle={styles.listContent}
            refreshing={vm.isRefreshing}
            onRefresh={vm.refresh}
            onEndReached={vm.loadMore}
            onEndReachedThreshold={0.3}
            ListEmptyComponent={renderEmpty}
            ListFooterComponent={renderFooter}
            showsVerticalScrollIndicator={false}
            testID="expenses-flatlist"
          />
        </View>
      </ScreenStateWrapper>

      {/* Floating Action Button (FAB) for Quick Add */}
      <TouchableOpacity
        style={styles.fabButton}
        onPress={() => navigation.navigate('AddEditExpense')}
        accessibilityRole="button"
        accessibilityLabel="Add New Expense"
        testID="history-add-fab"
        activeOpacity={0.85}
      >
        <Text style={styles.fabIcon}>+</Text>
      </TouchableOpacity>

      {/* Destructive Delete Confirmation Modal Dialog */}
      <DeleteConfirmationModal
        visible={pendingDeleteExpense !== null}
        expense={pendingDeleteExpense}
        getCategoryName={vm.getCategoryName}
        onConfirm={handleConfirmDelete}
        onCancel={handleCancelDelete}
        isDeleting={vm.isDeleting}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  filterChipsWrapper: {
    flexShrink: 0,
    minHeight: 44,
    marginBottom: 10,
    justifyContent: 'center',
  },
  filterChipsContainer: {
    flexGrow: 0,
    flexShrink: 0,
  },
  filterChipsRow: {
    paddingHorizontal: 0,
    paddingVertical: 4,
    gap: 8,
    alignItems: 'center',
  },
  filterChip: {
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  filterChipActive: {
    backgroundColor: COLORS.obsidian,
    borderColor: COLORS.obsidian,
  },
  filterChipText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
    color: COLORS.inkPrimary,
  },
  filterChipTextActive: {
    color: COLORS.inkOnDark,
  },
  expensesList: {
    flex: 1,
  },
  summaryCard: {
    marginBottom: 12,
    backgroundColor: COLORS.obsidian,
    borderRadius: RADII.lg,
    padding: 14,
    ...SHADOWS.card,
  },
  summaryTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.volt,
    borderRadius: RADII.md,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 10,
  },
  summaryTitleBlock: {
    flex: 1,
    marginRight: 10,
  },
  summaryTitle: {
    color: COLORS.voltText,
    fontSize: 13,
    fontWeight: '800',
  },
  summaryMeta: {
    color: '#374151',
    fontSize: 11,
    marginTop: 2,
    fontWeight: '600',
  },
  summaryOverallBlock: {
    alignItems: 'flex-end',
  },
  summaryOverallAmount: {
    color: COLORS.voltText,
    fontSize: 21,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  summaryOverallAlt: {
    color: '#374151',
    fontSize: 11,
    fontWeight: '700',
    marginTop: 1,
  },
  summarySubtotalsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.obsidianElevated,
    borderRadius: RADII.md,
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.obsidianBorder,
  },
  summarySubtotalItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 6,
  },
  summarySubtotalDivider: {
    width: 1,
    height: 16,
    backgroundColor: COLORS.obsidianBorder,
    marginHorizontal: 10,
  },
  summaryUsdBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.voltText,
    backgroundColor: COLORS.volt,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  summaryNioBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: COLORS.inkOnDark,
    backgroundColor: COLORS.obsidianBorder,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: RADII.pill,
    overflow: 'hidden',
  },
  summarySubtotalText: {
    color: COLORS.inkOnDark,
    fontSize: 13,
    fontWeight: '700',
  },
  content: {
    flex: 1,
    paddingTop: 6,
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
  headerSubtitle: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    marginTop: 2,
    fontWeight: '500',
  },
  backButton: {
    backgroundColor: COLORS.surface,
    paddingVertical: 8,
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
  listContent: {
    paddingBottom: 88,
  },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  categoryBadge: {
    backgroundColor: COLORS.surfaceMuted,
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: RADII.pill,
  },
  categoryBadgeText: {
    color: COLORS.inkPrimary,
    fontSize: 12,
    fontWeight: '700',
  },
  dateText: {
    color: COLORS.inkSecondary,
    fontSize: 12,
    fontWeight: '600',
  },
  cardBody: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  cardLeft: {
    flex: 1,
    marginRight: 12,
  },
  descriptionText: {
    color: COLORS.inkPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  placeholderDescription: {
    color: COLORS.inkTertiary,
    fontStyle: 'italic',
  },
  amountContainer: {
    alignItems: 'flex-end',
  },
  currencyPill: {
    paddingVertical: 2,
    paddingHorizontal: 7,
    borderRadius: 6,
    marginBottom: 3,
  },
  usdPill: {
    backgroundColor: COLORS.emeraldSoft,
  },
  nioPill: {
    backgroundColor: COLORS.blueSoft,
  },
  currencyPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  usdPillText: {
    color: COLORS.emeraldText,
  },
  nioPillText: {
    color: COLORS.blueText,
  },
  amountText: {
    color: COLORS.inkPrimary,
    fontSize: 18,
    fontWeight: '800',
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: COLORS.surfaceBorder,
  },
  actionButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceMuted,
  },
  editButtonText: {
    color: COLORS.inkPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  deleteActionButton: {
    backgroundColor: COLORS.dangerSoft,
  },
  deleteButtonText: {
    color: COLORS.dangerText,
    fontSize: 12,
    fontWeight: '700',
  },
  emptyContainer: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 32,
    alignItems: 'center',
    marginTop: 20,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorderSubtle,
    ...SHADOWS.card,
  },
  emptyIcon: {
    fontSize: 44,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: COLORS.inkSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  emptyAddButton: {
    backgroundColor: COLORS.volt,
    paddingVertical: 11,
    paddingHorizontal: 22,
    borderRadius: RADII.pill,
  },
  emptyAddButtonText: {
    color: COLORS.voltText,
    fontSize: 14,
    fontWeight: '700',
  },
  footerLoader: {
    paddingVertical: 16,
    alignItems: 'center',
  },
  listFooterSpacer: {
    height: 16,
  },
  fabButton: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: COLORS.volt,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 2,
    borderColor: COLORS.obsidian,
    ...SHADOWS.fab,
  },
  fabIcon: {
    fontSize: 30,
    color: COLORS.voltText,
    fontWeight: '600',
    lineHeight: 32,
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
    maxWidth: 360,
    backgroundColor: COLORS.surface,
    borderRadius: RADII.xl,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    ...SHADOWS.hero,
  },
  dialogIconContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: COLORS.dangerSoft,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  dialogIcon: {
    fontSize: 26,
  },
  dialogTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    marginBottom: 8,
    textAlign: 'center',
  },
  dialogMessage: {
    fontSize: 13,
    color: COLORS.inkSecondary,
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  dialogExpenseSummary: {
    width: '100%',
    backgroundColor: COLORS.canvas,
    borderRadius: RADII.md,
    padding: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
  },
  dialogSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  dialogSummaryLabel: {
    fontSize: 12,
    color: COLORS.inkSecondary,
    fontWeight: '500',
  },
  dialogSummaryValue: {
    fontSize: 12,
    color: COLORS.inkPrimary,
    fontWeight: '700',
  },
  dialogActions: {
    flexDirection: 'row',
    width: '100%',
    gap: 12,
  },
  dialogCancelButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.surfaceMuted,
    alignItems: 'center',
  },
  dialogCancelText: {
    color: COLORS.inkPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  dialogConfirmButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.danger,
    alignItems: 'center',
  },
  dialogConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  buttonDisabled: {
    opacity: 0.5,
  },
});
