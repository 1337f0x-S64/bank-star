/**
 * @file useExpenseFormViewModel.js
 * @description ViewModel for AddEditExpenseScreen — manages form state, input validation,
 *   and delegates persistence to ExpenseService.
 * @standards SRS Alignment: FR-01 (Create), FR-02 (Validation), FR-04 (Edit), Section 4.1, Section 7.1
 * @constitutional-mandates
 *   1. Reactive MVVM: Zero network/database logic in View layer; all state lives here.
 *   2. Integer Minor-Unit Math: amountInput is a string in major units; conversion to minor units
 *      uses toMinorUnits() (Math.round(val * 100)) exclusively. No floating-point arithmetic.
 *   3. Defensive Safety: Runtime type validation, explicit precondition checks, try/catch on
 *      every async operation.
 *   4. Lifecycle Disposal: Callers must call reset() on unmount when editing mode may leave
 *      residual state; AbortController pattern used for async guard.
 */

'use strict';

import { useState, useCallback, useRef, useEffect } from 'react';
import defaultExpenseService from '../../domain/services/ExpenseService';
import defaultCategoryRepository from '../../data/repositories/CategoryRepository';
import defaultAppSettingsRepository from '../../data/repositories/AppSettingsRepository';
import { toMinorUnits } from '../../domain/calculations/MoneyMath';
import { CURRENCIES, DEFAULT_CATEGORIES, VIEW_STATES, MAX_AMOUNT_MINOR } from '../../domain/models/schemas';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Default fallback category used when no category is selected. */
const DEFAULT_CATEGORY_ID = 7; // "Other" (SRS Section 6.1)

/** Regex: accepts digits with an optional single decimal point and up to 2 decimal places. */
const AMOUNT_PATTERN = /^\d+(\.\d{0,2})?$/;

// ---------------------------------------------------------------------------
// Validation helpers
// ---------------------------------------------------------------------------

/**
 * Validates the raw major-unit amount string entered by the user.
 *
 * Rules (SRS FR-02):
 *  - Must not be blank / empty.
 *  - Must match numeric decimal format (digits + up to 2 dp).
 *  - Parsed value must be > 0.
 *  - Converted minor unit must be a positive integer <= MAX_AMOUNT_MINOR.
 *
 * @param {string} raw - User-entered amount string.
 * @returns {string|null} Error message, or null when valid.
 */
function validateAmountRaw(raw) {
  if (!raw || raw.trim() === '') {
    return 'Amount is required.';
  }
  if (!AMOUNT_PATTERN.test(raw.trim())) {
    return 'Enter a valid number (e.g. 12.50).';
  }
  const parsed = Number(raw.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 'Amount must be greater than zero.';
  }
  let minor;
  try {
    minor = toMinorUnits(parsed);
  } catch {
    return 'Amount is not a valid monetary value.';
  }
  if (!Number.isInteger(minor) || minor <= 0) {
    return 'Amount must be a positive value.';
  }
  if (minor > MAX_AMOUNT_MINOR) {
    return `Amount must not exceed ${(MAX_AMOUNT_MINOR / 100).toFixed(2)}.`;
  }
  return null;
}

/**
 * Validates the ISO date string.
 *
 * @param {string} date - ISO 8601 date string.
 * @returns {string|null} Error message, or null when valid.
 */
function validateDate(date) {
  if (!date || date.trim() === '') {
    return 'Date is required.';
  }
  const d = new Date(date);
  if (isNaN(d.getTime())) {
    return 'Date must be a valid calendar date.';
  }
  return null;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

/**
 * ViewModel hook for Add / Edit Expense form.
 *
 * @param {{
 *   expenseService?: object,
 *   categoryRepository?: object,
 *   initialExpense?: import('../../domain/models/schemas').Expense | null,
 * }} [options]
 * @returns {{
 *   amountInput: string,
 *   currency: 'USD' | 'NIO',
 *   date: string,
 *   category: import('../../domain/models/schemas').Category | null,
 *   categories: import('../../domain/models/schemas').Category[],
 *   description: string,
 *   validationErrors: { amount?: string, date?: string, general?: string },
 *   isSubmitting: boolean,
 *   screenState: import('../../domain/models/schemas').ViewState,
 *   isEditMode: boolean,
 *   setAmountInput: (v: string) => void,
 *   setCurrency: (c: 'USD' | 'NIO') => void,
 *   setDate: (d: string) => void,
 *   setCategory: (cat: object | null) => void,
 *   setDescription: (d: string) => void,
 *   submit: () => Promise<void>,
 *   reset: () => void,
 *   loadCategories: () => Promise<void>,
 *   isFormValid: boolean,
 * }}
 */
export function useExpenseFormViewModel({
  expenseService = defaultExpenseService,
  categoryRepository = defaultCategoryRepository,
  settingsRepository = defaultAppSettingsRepository,
  initialExpense = null,
} = {}) {
  // -------------------------------------------------------------------------
  // Derive initial values from an existing expense (edit mode)
  // -------------------------------------------------------------------------
  const isEditMode = initialExpense !== null && initialExpense !== undefined;

  const getInitialAmount = () => {
    if (isEditMode && Number.isInteger(initialExpense.amount_minor) && initialExpense.amount_minor > 0) {
      return (initialExpense.amount_minor / 100).toFixed(2);
    }
    return '';
  };

  const getInitialCurrency = () => {
    if (isEditMode && Object.values(CURRENCIES).includes(initialExpense.currency_code)) {
      return initialExpense.currency_code;
    }
    return CURRENCIES.USD;
  };

  const getInitialDate = () => {
    if (isEditMode && initialExpense.expense_date) {
      return initialExpense.expense_date.slice(0, 10); // keep YYYY-MM-DD
    }
    return new Date().toISOString().slice(0, 10);
  };

  // -------------------------------------------------------------------------
  // State
  // -------------------------------------------------------------------------

  /** Raw major-unit string as typed by the user. */
  const [amountInput, setAmountInputRaw] = useState(getInitialAmount);

  /** Selected currency code. */
  const [currency, setCurrencyRaw] = useState(getInitialCurrency);

  /** ISO 8601 date string (YYYY-MM-DD). */
  const [date, setDateRaw] = useState(getInitialDate);

  /** Selected Category object (null means "Other" / default). */
  const [category, setCategoryRaw] = useState(/** @type {import('../../domain/models/schemas').Category | null} */ (null));

  /** All categories loaded from the repository. */
  const [categories, setCategories] = useState(/** @type {import('../../domain/models/schemas').Category[]} */ ([]));

  /** Optional free-text description. */
  const [description, setDescriptionRaw] = useState(
    isEditMode && typeof initialExpense.description === 'string' ? initialExpense.description : ''
  );

  /** Field-level validation error messages. */
  const [validationErrors, setValidationErrors] = useState(
    /** @type {{ amount?: string, date?: string, general?: string }} */ ({})
  );

  /** Whether an async save operation is in-flight. */
  const [isSubmitting, setIsSubmitting] = useState(false);

  /** Overall screen state for ScreenStateWrapper. */
  const [screenState] = useState(VIEW_STATES.SUCCESS);

  /**
   * AbortController & mount refs — cancel pending async operations and prevent unmounted setState.
   * @type {React.MutableRefObject<boolean>}
   */
  const isMountedRef = useRef(true);
  /** @type {React.MutableRefObject<AbortController|null>} */
  const abortControllerRef = useRef(null);
  const hasUserSelectedCurrencyRef = useRef(false);

  useEffect(() => {
    isMountedRef.current = true;
    abortControllerRef.current =
      typeof AbortController !== 'undefined' ? new AbortController() : null;

    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort?.();
      abortControllerRef.current = null;
    };
  }, []);

  // -------------------------------------------------------------------------
  // Derived state
  // -------------------------------------------------------------------------

  const amountError = validateAmountRaw(amountInput);
  const dateError = validateDate(date);
  const isFormValid = amountError === null && dateError === null && !isSubmitting;

  // -------------------------------------------------------------------------
  // Setters with inline real-time validation clearing
  // -------------------------------------------------------------------------

  const setAmountInput = useCallback((value) => {
    setAmountInputRaw(value);
    setValidationErrors((prev) => ({ ...prev, amount: undefined }));
  }, []);

  const setCurrency = useCallback((code) => {
    if (Object.values(CURRENCIES).includes(code)) {
      hasUserSelectedCurrencyRef.current = true;
      setCurrencyRaw(code);
    }
  }, []);

  const setDate = useCallback((value) => {
    setDateRaw(value);
    setValidationErrors((prev) => ({ ...prev, date: undefined }));
  }, []);

  const setCategory = useCallback((cat) => {
    setCategoryRaw(cat);
  }, []);

  const setDescription = useCallback((value) => {
    setDescriptionRaw(typeof value === 'string' ? value : '');
  }, []);

  // -------------------------------------------------------------------------
  // Load categories from repository
  // -------------------------------------------------------------------------

  const loadCategories = useCallback(async () => {
    const signal = abortControllerRef.current?.signal;
    try {
      const [rows, preferredCurrency] = await Promise.all([
        categoryRepository.getAll(),
        !isEditMode && typeof settingsRepository?.getPreferredCurrency === 'function'
          ? settingsRepository.getPreferredCurrency().catch(() => CURRENCIES.USD)
          : Promise.resolve(null),
      ]);
      if (!isMountedRef.current || signal?.aborted) return;

      if (
        !isEditMode &&
        !hasUserSelectedCurrencyRef.current &&
        preferredCurrency &&
        Object.values(CURRENCIES).includes(preferredCurrency)
      ) {
        setCurrencyRaw(preferredCurrency);
      }

      const loaded = Array.isArray(rows) && rows.length > 0 ? rows : DEFAULT_CATEGORIES;
      setCategories(loaded);

      // Pre-select the initial category in edit mode
      if (isEditMode && initialExpense.category_id !== null && initialExpense.category_id !== undefined) {
        const found = loaded.find((c) => String(c.id) === String(initialExpense.category_id));
        if (found) setCategoryRaw(found);
      } else {
        // Default to "Other"
        const other = loaded.find((c) => c.name === 'Other') || loaded[loaded.length - 1] || null;
        setCategoryRaw(other);
      }
    } catch {
      if (!isMountedRef.current || signal?.aborted) return;
      // Fall back to static defaults so the UI is never empty
      setCategories([...DEFAULT_CATEGORIES]);
      const other = DEFAULT_CATEGORIES.find((c) => c.name === 'Other') || null;
      setCategoryRaw(other);
    }
  }, [categoryRepository, settingsRepository, isEditMode, initialExpense]);

  // -------------------------------------------------------------------------
  // Submit (create or update)
  // -------------------------------------------------------------------------

  const submit = useCallback(async () => {
    const signal = abortControllerRef.current?.signal;

    // 1. Run validation and collect errors
    const errors = {};
    const aErr = validateAmountRaw(amountInput);
    if (aErr) errors.amount = aErr;
    const dErr = validateDate(date);
    if (dErr) errors.date = dErr;

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      return { ok: false, error: errors.amount || errors.date };
    }

    setIsSubmitting(true);
    setValidationErrors({});

    try {
      // 2. Convert major units -> integer minor units (zero float drift)
      const amountMinor = toMinorUnits(amountInput.trim());

      // 3. Precondition: assertIntegerMinor is called inside toMinorUnits; we also guard here
      if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
        throw new Error('Invalid converted minor unit amount.');
      }

      // 4. Resolve category ID (fall back to default "Other")
      const categoryId =
        category && category.id !== null && category.id !== undefined
          ? category.id
          : DEFAULT_CATEGORY_ID;

      // 5. Build input payload
      const payload = {
        amount_minor: amountMinor,
        currency_code: currency,
        expense_date: date,
        description: description.trim(),
        category_id: categoryId,
      };

      // 6. Delegate to domain service
      if (isEditMode && initialExpense.id !== null && initialExpense.id !== undefined) {
        await expenseService.updateExpense({ id: initialExpense.id, ...payload });
      } else {
        await expenseService.createExpense(payload);
      }

      if (!isMountedRef.current || signal?.aborted) {
        return { ok: false, error: 'Aborted after unmount.' };
      }

      // 7. Reset form after successful create (edit mode caller navigates away)
      if (!isEditMode) {
        setAmountInputRaw('');
        setDateRaw(new Date().toISOString().slice(0, 10));
        setDescriptionRaw('');
        setCurrencyRaw(CURRENCIES.USD);
        const other = categories.find((c) => c.name === 'Other') || categories[0] || null;
        setCategoryRaw(other);
      }

      return { ok: true };
    } catch (err) {
      if (!isMountedRef.current || signal?.aborted) {
        return { ok: false, error: 'Aborted after unmount.' };
      }
      const message =
        err instanceof Error ? err.message : 'An unexpected error occurred while saving.';
      setValidationErrors({ general: message });
      return { ok: false, error: message };
    } finally {
      if (isMountedRef.current && !signal?.aborted) {
        setIsSubmitting(false);
      }
    }
  }, [
    amountInput,
    currency,
    date,
    category,
    categories,
    description,
    isEditMode,
    initialExpense,
    expenseService,
  ]);

  // -------------------------------------------------------------------------
  // Reset — call in useEffect cleanup when screen unmounts (no setState!)
  // -------------------------------------------------------------------------

  const reset = useCallback(() => {
    isMountedRef.current = false;
    abortControllerRef.current?.abort?.();
  }, []);

  // -------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------

  return {
    // State
    amountInput,
    currency,
    date,
    category,
    categories,
    description,
    validationErrors,
    isSubmitting,
    screenState,
    isEditMode,
    // Setters
    setAmountInput,
    setCurrency,
    setDate,
    setCategory,
    setDescription,
    // Actions
    submit,
    reset,
    loadCategories,
    // Derived
    isFormValid,
  };
}

export default useExpenseFormViewModel;
