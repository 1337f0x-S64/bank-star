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
import { CURRENCIES, VIEW_STATES } from '../../domain/models/schemas';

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
  const [overrideState, setOverrideState] = useState(null);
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

  const activeState = overrideState || vm.screenState;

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
        <ActivityIndicator size="small" color="#0A84FF" />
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
        state={activeState}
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

          {/* Chronological Expenses FlatList */}
          <FlatList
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
    backgroundColor: '#0F172A',
  },
  filterChipsContainer: {
    flexGrow: 0,
    marginBottom: 10,
  },
  filterChipsRow: {
    paddingHorizontal: 16,
    gap: 8,
    alignItems: 'center',
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#334155',
  },
  filterChipActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#38BDF8',
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#94A3B8',
  },
  filterChipTextActive: {
    color: '#FFFFFF',
  },
  content: {
    flex: 1,
    paddingTop: 12,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 16,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: '#F8FAFC',
  },
  headerSubtitle: {
    fontSize: 12,
    color: '#94A3B8',
    marginTop: 2,
  },
  backButton: {
    backgroundColor: '#1E293B',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#334155',
  },
  backButtonText: {
    color: '#38BDF8',
    fontSize: 13,
    fontWeight: '600',
  },
  listContent: {
    paddingHorizontal: 16,
    paddingBottom: 80,
  },
  card: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#334155',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  categoryBadge: {
    backgroundColor: '#0F2D4A',
    paddingVertical: 3,
    paddingHorizontal: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#0284C7',
  },
  categoryBadgeText: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '700',
  },
  dateText: {
    color: '#94A3B8',
    fontSize: 12,
    fontWeight: '500',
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
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '500',
  },
  placeholderDescription: {
    color: '#64748B',
    fontStyle: 'italic',
  },
  amountContainer: {
    alignItems: 'flex-end',
  },
  currencyPill: {
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 6,
    marginBottom: 2,
  },
  usdPill: {
    backgroundColor: '#064E3B',
  },
  nioPill: {
    backgroundColor: '#1E3A8A',
  },
  currencyPillText: {
    fontSize: 10,
    fontWeight: '700',
  },
  usdPillText: {
    color: '#A7F3D0',
  },
  nioPillText: {
    color: '#BFDBFE',
  },
  amountText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
  },
  cardActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: '#334155',
  },
  actionButton: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    backgroundColor: '#334155',
  },
  editButtonText: {
    color: '#E2E8F0',
    fontSize: 12,
    fontWeight: '600',
  },
  deleteActionButton: {
    backgroundColor: '#450A0A',
    borderWidth: 1,
    borderColor: '#991B1B',
  },
  deleteButtonText: {
    color: '#FCA5A5',
    fontSize: 12,
    fontWeight: '600',
  },
  emptyContainer: {
    backgroundColor: '#1E293B',
    borderRadius: 14,
    padding: 32,
    alignItems: 'center',
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  emptyIcon: {
    fontSize: 44,
    marginBottom: 12,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: '#F8FAFC',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#94A3B8',
    textAlign: 'center',
    marginBottom: 16,
  },
  emptyAddButton: {
    backgroundColor: '#0A84FF',
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
  },
  emptyAddButtonText: {
    color: '#FFFFFF',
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
  stateControlsCard: {
    backgroundColor: '#0F172A',
    borderRadius: 12,
    padding: 12,
    marginHorizontal: 16,
    marginTop: 8,
    borderWidth: 1,
    borderColor: '#334155',
    alignItems: 'center',
  },
  stateControlsTitle: {
    fontSize: 11,
    color: '#64748B',
    fontWeight: '600',
    marginBottom: 8,
  },
  stateButtonsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  statePill: {
    paddingVertical: 4,
    paddingHorizontal: 10,
    borderRadius: 6,
    backgroundColor: '#1E293B',
    borderWidth: 1,
    borderColor: '#475569',
  },
  statePillActive: {
    backgroundColor: '#0A84FF',
    borderColor: '#0A84FF',
  },
  statePillText: {
    fontSize: 10,
    color: '#94A3B8',
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  statePillTextActive: {
    color: '#FFFFFF',
  },
  fabButton: {
    position: 'absolute',
    bottom: 24,
    right: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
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
    fontSize: 30,
    color: '#FFFFFF',
    fontWeight: '400',
    lineHeight: 32,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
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
    backgroundColor: '#1E293B',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#334155',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.5,
    shadowRadius: 16,
    elevation: 12,
  },
  dialogIconContainer: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#450A0A',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#991B1B',
  },
  dialogIcon: {
    fontSize: 26,
  },
  dialogTitle: {
    fontSize: 19,
    fontWeight: '800',
    color: '#F8FAFC',
    marginBottom: 8,
    textAlign: 'center',
  },
  dialogMessage: {
    fontSize: 13,
    color: '#CBD5E1',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 16,
  },
  dialogExpenseSummary: {
    width: '100%',
    backgroundColor: '#0F172A',
    borderRadius: 10,
    padding: 12,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#334155',
  },
  dialogSummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 3,
  },
  dialogSummaryLabel: {
    fontSize: 12,
    color: '#94A3B8',
    fontWeight: '500',
  },
  dialogSummaryValue: {
    fontSize: 12,
    color: '#F8FAFC',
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
    borderRadius: 10,
    backgroundColor: '#334155',
    alignItems: 'center',
  },
  dialogCancelText: {
    color: '#F8FAFC',
    fontSize: 14,
    fontWeight: '600',
  },
  dialogConfirmButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#DC2626',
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
