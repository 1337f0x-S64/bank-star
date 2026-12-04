/**
 * @file AddEditExpenseScreen.jsx
 * @description Pure-presentation screen for creating or editing a single expense.
 *   All state, validation, and persistence logic is delegated to useExpenseFormViewModel.
 * @standards SRS Alignment: FR-01, FR-02, FR-04, Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: NO SQL, database, or network calls inside this file.
 *   2. Lifecycle Disposal: useEffect cleanup calls vm.reset() and unregisters listeners.
 *   3. 4 Explicit Screen States: loading, success, error, offline via ScreenStateWrapper.
 *   4. <= 5-tap flow: Currency toggle (1) → Amount (2) → Category (3) → Date (4) → Save (5).
 */

import React, { useEffect, useCallback, useRef } from 'react';
import {
  Alert,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  TouchableWithoutFeedback,
  View,
} from 'react-native';
import ScreenStateWrapper from '../components/ScreenStateWrapper';
import { useExpenseFormViewModel } from '../viewmodels/useExpenseFormViewModel';
import { CURRENCIES } from '../../domain/models/schemas';
import { COLORS, RADII, SHADOWS } from '../theme/theme';

// ---------------------------------------------------------------------------
// Sub-components (pure presentation, no state)
// ---------------------------------------------------------------------------

/**
 * Segmented control for USD / NIO toggle.
 *
 * @param {{ value: string, onChange: (c: string) => void, disabled: boolean }} props
 */
function CurrencySegment({ value, onChange, disabled }) {
  return (
    <View style={styles.segmentRow} accessibilityRole="radiogroup" accessibilityLabel="Currency selection">
      {Object.values(CURRENCIES).map((code) => {
        const isActive = value === code;
        return (
          <TouchableOpacity
            key={code}
            style={[styles.segmentButton, isActive && styles.segmentButtonActive]}
            onPress={() => onChange(code)}
            disabled={disabled}
            accessibilityRole="radio"
            accessibilityLabel={`Select ${code}`}
            accessibilityState={{ checked: isActive, disabled }}
            activeOpacity={0.75}
          >
            <Text style={[styles.segmentText, isActive && styles.segmentTextActive]}>
              {code === CURRENCIES.USD ? '🇺🇸 USD' : '🇳🇮 NIO'}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

/**
 * Currency symbol prefix label.
 *
 * @param {{ currency: string }} props
 */
function CurrencyPrefix({ currency }) {
  return (
    <Text style={styles.amountPrefix} accessibilityElementsHidden>
      {currency === CURRENCIES.USD ? '$' : 'C$'}
    </Text>
  );
}

/**
 * Inline field-level error alert text.
 *
 * @param {{ message?: string, testID?: string }} props
 */
function FieldError({ message, testID }) {
  if (!message) return null;
  return (
    <Text style={styles.fieldError} accessibilityRole="alert" testID={testID}>
      ⚠ {message}
    </Text>
  );
}

/**
 * Section label above each input group.
 *
 * @param {{ children: React.ReactNode }} props
 */
function SectionLabel({ children }) {
  return <Text style={styles.sectionLabel}>{children}</Text>;
}

// ---------------------------------------------------------------------------
// Date picker helpers — React Native core DateTimePicker is not bundled;
// we use a lightweight inline date text input that accepts YYYY-MM-DD
// and validates on blur, keeping the dependency count zero.
// ---------------------------------------------------------------------------

/**
 * Simple date input field (YYYY-MM-DD).
 *
 * @param {{
 *   value: string,
 *   onChange: (v: string) => void,
 *   disabled: boolean,
 *   error?: string,
 * }} props
 */
function DateField({ value, onChange, disabled, error }) {
  return (
    <View>
      <TextInput
        style={[styles.input, error ? styles.inputError : null, disabled && styles.inputDisabled]}
        value={value}
        onChangeText={onChange}
        placeholder="YYYY-MM-DD"
        placeholderTextColor={COLORS.inkTertiary}
        keyboardType="numbers-and-punctuation"
        maxLength={10}
        editable={!disabled}
        accessibilityLabel="Expense date input"
        accessibilityHint="Enter date as YYYY-MM-DD"
        testID="date-input"
        returnKeyType="done"
        onSubmitEditing={Keyboard.dismiss}
      />
      <FieldError message={error} testID="date-error" />
    </View>
  );
}

// ---------------------------------------------------------------------------
// Category Picker Modal
// ---------------------------------------------------------------------------

/**
 * Full-screen modal for selecting a category.
 *
 * @param {{
 *   visible: boolean,
 *   categories: import('../../domain/models/schemas').Category[],
 *   selected: import('../../domain/models/schemas').Category | null,
 *   onSelect: (cat: object) => void,
 *   onClose: () => void,
 * }} props
 */
function CategoryPickerModal({ visible, categories, selected, onSelect, onClose }) {
  return (
    <Modal
      visible={visible}
      animationType="slide"
      transparent
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <TouchableWithoutFeedback onPress={onClose} accessibilityLabel="Close category picker">
        <View style={styles.modalOverlay} />
      </TouchableWithoutFeedback>

      <View style={styles.modalSheet}>
        <View style={styles.modalHandle} />
        <Text style={styles.modalTitle}>Select Category</Text>

        <ScrollView
          style={styles.modalScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {categories.map((cat) => {
            const isSelected = selected && String(selected.id) === String(cat.id);
            return (
              <TouchableOpacity
                key={String(cat.id)}
                style={[styles.categoryRow, isSelected && styles.categoryRowSelected]}
                onPress={() => onSelect(cat)}
                accessibilityRole="menuitem"
                accessibilityLabel={`Category ${cat.name}`}
                accessibilityState={{ selected: Boolean(isSelected) }}
                activeOpacity={0.7}
              >
                <Text style={[styles.categoryName, isSelected && styles.categoryNameSelected]}>
                  {cat.name}
                </Text>
                {isSelected && <Text style={styles.categoryCheck}>✓</Text>}
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        <TouchableOpacity style={styles.modalCloseButton} onPress={onClose} activeOpacity={0.8}>
          <Text style={styles.modalCloseText}>Done</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Main Screen
// ---------------------------------------------------------------------------

/**
 * AddEditExpenseScreen
 *
 * Navigation params:
 *  - `expense` (optional): existing Expense object to edit.
 *
 * Tap flow (≤ 5 steps from launch):
 *  Tap 1 → Currency toggle (USD / NIO)
 *  Tap 2 → Amount field (keyboard appears)
 *  Tap 3 → Category picker open
 *  Tap 4 → Category selection (closes picker)
 *  Tap 5 → Save button
 *
 * @param {{ navigation: object, route: { params?: { expense?: import('../../domain/models/schemas').Expense } } }} props
 */
export default function AddEditExpenseScreen({ navigation, route }) {
  const initialExpense = route?.params?.expense ?? null;

  const vm = useExpenseFormViewModel({ initialExpense });

  /** Local UI state for category modal visibility. */
  const [categoryModalVisible, setCategoryModalVisible] = React.useState(false);
  const isMountedRef = useRef(true);
  const navTimeoutRef = useRef(null);

  // -------------------------------------------------------------------------
  // Lifecycle: load categories, set header title, cleanup on unmount
  // -------------------------------------------------------------------------

  useEffect(() => {
    isMountedRef.current = true;
    navigation.setOptions({
      title: vm.isEditMode ? 'Edit Expense' : 'Add Expense',
    });

    vm.loadCategories();

    return () => {
      isMountedRef.current = false;
      if (navTimeoutRef.current !== null) {
        clearTimeout(navTimeoutRef.current);
        navTimeoutRef.current = null;
      }
      vm.reset();
    };
    // vm.loadCategories and vm.reset are stable callbacks (useCallback)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -------------------------------------------------------------------------
  // Handlers
  // -------------------------------------------------------------------------

  const handleCategorySelect = useCallback(
    (cat) => {
      vm.setCategory(cat);
      setCategoryModalVisible(false);
    },
    [vm]
  );

  const handleSubmit = useCallback(async () => {
    Keyboard.dismiss();
    const outcome = await vm.submit();

    if (outcome?.ok && isMountedRef.current) {
      if (navTimeoutRef.current !== null) {
        clearTimeout(navTimeoutRef.current);
      }
      navTimeoutRef.current = setTimeout(() => {
        navTimeoutRef.current = null;
        if (isMountedRef.current && navigation.canGoBack()) {
          navigation.goBack();
        }
      }, 0);
    }
  }, [vm, navigation]);

  // Show general error as an Alert
  useEffect(() => {
    let isActive = true;
    if (vm.validationErrors.general && isActive) {
      Alert.alert(
        'Save Failed',
        vm.validationErrors.general,
        [{ text: 'OK', style: 'default' }],
        { cancelable: true }
      );
    }
    return () => {
      isActive = false;
    };
  }, [vm.validationErrors.general]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------

  return (
    <ScreenStateWrapper
      state={vm.screenState}
      loadingLabel="Saving expense…"
      errorMessage="Failed to save expense."
      onRetry={vm.loadCategories}
      scrollable={false}
    >
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 90 : 0}
      >
        <ScrollView
          style={styles.scroll}
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          testID="add-edit-expense-scroll"
        >
          {/* ── Step 1: Currency Toggle ─────────────────────────── */}
          <View style={styles.section}>
            <SectionLabel>Currency</SectionLabel>
            <CurrencySegment
              value={vm.currency}
              onChange={vm.setCurrency}
              disabled={vm.isSubmitting}
            />
          </View>

          {/* ── Step 2: Amount Input ────────────────────────────── */}
          <View style={styles.section}>
            <SectionLabel>Amount</SectionLabel>
            <View style={styles.amountRow}>
              <CurrencyPrefix currency={vm.currency} />
              <TextInput
                style={[
                  styles.amountInput,
                  vm.validationErrors.amount ? styles.inputError : null,
                  vm.isSubmitting && styles.inputDisabled,
                ]}
                value={vm.amountInput}
                onChangeText={vm.setAmountInput}
                placeholder="0.00"
                placeholderTextColor={COLORS.inkTertiary}
                keyboardType="decimal-pad"
                returnKeyType="done"
                onSubmitEditing={Keyboard.dismiss}
                editable={!vm.isSubmitting}
                maxLength={15}
                accessibilityLabel={`Amount in ${vm.currency}`}
                accessibilityHint="Enter a positive monetary amount"
                testID="amount-input"
                selectTextOnFocus
              />
            </View>
            <FieldError message={vm.validationErrors.amount} testID="amount-error" />
          </View>

          {/* ── Step 3 & 4: Category Picker ─────────────────────── */}
          <View style={styles.section}>
            <SectionLabel>Category</SectionLabel>
            <TouchableOpacity
              style={[styles.pickerButton, vm.isSubmitting && styles.inputDisabled]}
              onPress={() => setCategoryModalVisible(true)}
              disabled={vm.isSubmitting}
              accessibilityRole="combobox"
              accessibilityLabel="Open category picker"
              accessibilityHint={`Currently selected: ${vm.category?.name ?? 'Other'}`}
              testID="category-picker-button"
              activeOpacity={0.75}
            >
              <Text style={styles.pickerButtonText}>
                {vm.category?.name ?? 'Other'}
              </Text>
              <Text style={styles.pickerChevron}>›</Text>
            </TouchableOpacity>
          </View>

          {/* ── Date Picker ─────────────────────────────────────── */}
          <View style={styles.section}>
            <SectionLabel>Date</SectionLabel>
            <DateField
              value={vm.date}
              onChange={vm.setDate}
              disabled={vm.isSubmitting}
              error={vm.validationErrors.date}
            />
          </View>

          {/* ── Description (optional) ──────────────────────────── */}
          <View style={styles.section}>
            <SectionLabel>Description (optional)</SectionLabel>
            <TextInput
              style={[styles.input, styles.descriptionInput, vm.isSubmitting && styles.inputDisabled]}
              value={vm.description}
              onChangeText={vm.setDescription}
              placeholder="e.g. Grocery run, taxi fare…"
              placeholderTextColor={COLORS.inkTertiary}
              multiline
              numberOfLines={3}
              maxLength={200}
              editable={!vm.isSubmitting}
              accessibilityLabel="Expense description"
              testID="description-input"
              returnKeyType="done"
              blurOnSubmit
            />
          </View>

          {/* ── Step 5: Save Button ─────────────────────────────── */}
          <TouchableOpacity
            style={[
              styles.saveButton,
              (!vm.isFormValid || vm.isSubmitting) && styles.saveButtonDisabled,
            ]}
            onPress={handleSubmit}
            disabled={!vm.isFormValid || vm.isSubmitting}
            accessibilityRole="button"
            accessibilityLabel={vm.isEditMode ? 'Update expense' : 'Save expense'}
            accessibilityState={{ disabled: !vm.isFormValid || vm.isSubmitting }}
            testID="save-button"
            activeOpacity={0.8}
          >
            <Text style={styles.saveButtonText}>
              {vm.isSubmitting
                ? 'Saving…'
                : vm.isEditMode
                ? '✓  Update Expense'
                : '✓  Save Expense'}
            </Text>
          </TouchableOpacity>

          {/* Bottom spacer for keyboard clearance */}
          <View style={styles.bottomSpacer} />
        </ScrollView>
      </KeyboardAvoidingView>

      {/* ── Category Picker Modal (steps 3 & 4) ─────────────── */}
      <CategoryPickerModal
        visible={categoryModalVisible}
        categories={vm.categories}
        selected={vm.category}
        onSelect={handleCategorySelect}
        onClose={() => setCategoryModalVisible(false)}
      />
    </ScreenStateWrapper>
  );
}

// ---------------------------------------------------------------------------
// Styles
// ---------------------------------------------------------------------------

const styles = StyleSheet.create({
  keyboardAvoid: {
    flex: 1,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    padding: 4,
    paddingTop: 8,
  },

  // ── Section ───────────────────────────────────────────────
  section: {
    marginBottom: 18,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    marginBottom: 8,
  },

  // ── Segmented Control ─────────────────────────────────────
  segmentRow: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.pill,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    padding: 4,
    ...SHADOWS.card,
  },
  segmentButton: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: RADII.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentButtonActive: {
    backgroundColor: COLORS.obsidian,
  },
  segmentText: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.inkSecondary,
  },
  segmentTextActive: {
    color: COLORS.inkOnDark,
    fontWeight: '700',
  },

  // ── Amount ────────────────────────────────────────────────
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    paddingHorizontal: 16,
    ...SHADOWS.card,
  },
  amountPrefix: {
    fontSize: 28,
    fontWeight: '700',
    color: COLORS.inkSecondary,
    marginRight: 8,
  },
  amountInput: {
    flex: 1,
    fontSize: 36,
    fontWeight: '800',
    color: COLORS.inkPrimary,
    paddingVertical: 14,
    letterSpacing: -0.5,
  },

  // ── Generic Input ─────────────────────────────────────────
  input: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    color: COLORS.inkPrimary,
    ...SHADOWS.card,
  },
  inputError: {
    borderColor: COLORS.danger,
    borderWidth: 1.5,
  },
  inputDisabled: {
    opacity: 0.5,
  },
  descriptionInput: {
    minHeight: 86,
    textAlignVertical: 'top',
  },

  // ── Picker Button ─────────────────────────────────────────
  pickerButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    paddingHorizontal: 14,
    paddingVertical: 14,
    ...SHADOWS.card,
  },
  pickerButtonText: {
    flex: 1,
    fontSize: 16,
    color: COLORS.inkPrimary,
    fontWeight: '600',
  },
  pickerChevron: {
    fontSize: 22,
    color: COLORS.inkSecondary,
    fontWeight: '400',
  },

  // ── Field Error ───────────────────────────────────────────
  fieldError: {
    marginTop: 6,
    fontSize: 13,
    color: COLORS.danger,
    fontWeight: '600',
  },

  // ── Save Button ───────────────────────────────────────────
  saveButton: {
    backgroundColor: COLORS.volt,
    borderRadius: RADII.pill,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 8,
    ...SHADOWS.card,
  },
  saveButtonDisabled: {
    backgroundColor: COLORS.surfaceMuted,
    borderWidth: 1,
    borderColor: COLORS.surfaceBorder,
    shadowOpacity: 0,
    elevation: 0,
  },
  saveButtonText: {
    color: COLORS.voltText,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: 0.2,
  },

  // ── Category Modal ────────────────────────────────────────
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(20, 22, 25, 0.55)',
  },
  modalSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingBottom: Platform.OS === 'ios' ? 34 : 16,
    maxHeight: '70%',
  },
  modalHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: COLORS.surfaceBorder,
    alignSelf: 'center',
    marginTop: 10,
    marginBottom: 4,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.inkPrimary,
    textAlign: 'center',
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceBorderSubtle,
  },
  modalScroll: {
    maxHeight: 360,
  },
  categoryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 15,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: COLORS.surfaceBorderSubtle,
  },
  categoryRowSelected: {
    backgroundColor: COLORS.voltSoft,
  },
  categoryName: {
    flex: 1,
    fontSize: 16,
    color: COLORS.inkPrimary,
    fontWeight: '500',
  },
  categoryNameSelected: {
    color: COLORS.inkPrimary,
    fontWeight: '800',
  },
  categoryCheck: {
    fontSize: 16,
    color: COLORS.obsidian,
    fontWeight: '800',
  },
  modalCloseButton: {
    marginHorizontal: 20,
    marginTop: 12,
    backgroundColor: COLORS.obsidian,
    borderRadius: RADII.pill,
    paddingVertical: 13,
    alignItems: 'center',
  },
  modalCloseText: {
    color: COLORS.inkOnDark,
    fontSize: 16,
    fontWeight: '700',
  },

  // ── Bottom Spacer ─────────────────────────────────────────
  bottomSpacer: {
    height: 32,
  },
});
