# BankStar PFM — SRS Traceability Matrix & Test Execution Log

- **Issue:** #22 (GitHub #46) — Traceability Matrix Verification & Capstone Documentation Finalization
- **SRS Alignment:** Appendix A, Appendix B, Section 1.5
- **Last Verified:** 2026-12-03

---

## 1. SRS Appendix B — Test Case Execution Matrix (`TC-01` through `TC-11`)

All 11 SRS test cases are automated and verified in the Jest test suite (`npm test`).

| Test Case | Requirement(s) | Verification Summary | Automated Test File | Status |
|---|---|---|---|---|
| **TC-01** | FR-07, FR-11 | Add `USD 10.25` (1025 minor) + `USD 4.75` (475 minor) = `USD 15.00` (1500 minor) | `tests/unit/SummaryService.test.js` | **PASS** |
| **TC-02** | FR-07, FR-11 | Add `NIO 100.00` (10000 minor) + `NIO 50.00` (5000 minor) = `NIO 150.00` (15000 minor) | `tests/unit/SummaryService.test.js` | **PASS** |
| **TC-03** | FR-11 | Combined USD & NIO expenses return strictly separated subtotals (zero cross-currency addition) | `tests/unit/SummaryService.test.js` | **PASS** |
| **TC-04** | FR-13, FR-14 | `1 USD = 36.50 NIO`; convert `USD 10.00` (1000 minor) → `NIO 365.00` (36500 minor) | `tests/unit/CurrencyService.test.js` | **PASS** |
| **TC-05** | FR-13, FR-14 | `1 USD = 36.50 NIO`; convert `NIO 730.00` (73000 minor) → `USD 20.00` (2000 minor) | `tests/unit/CurrencyService.test.js` | **PASS** |
| **TC-06** | NFR-06, NFR-07 | Process-kill persistence recovery + 1,000-record dashboard (<500ms) & summary (<2,000ms) benchmark | `tests/integration/PerformanceBenchmark.integration.test.js` | **PASS** |
| **TC-07** | FR-16, NFR-04 | Full 6-step Airplane Mode user journey with `fetch`/`XHR`/`WebSocket` disabled | `tests/integration/OfflineDropDefense.integration.test.js` | **PASS** |
| **TC-08** | FR-26, FR-27, FR-28, NFR-01 | Fail-closed SQLCipher enforcement (`PRAGMA cipher_version` + `PRAGMA key` via `KeyManager`) | `tests/data/database/SqlCipherClient.test.js`, `tests/data/security/KeyManager.test.js` | **PASS** |
| **TC-09** | FR-23, FR-24, FR-25 | Biometric prompt + safe non-destructive passcode fallback + zero template storage | `tests/presentation/viewmodels/useAuthViewModel.test.js`, `tests/presentation/screens/BiometricGateScreen.test.js`, `tests/data/security/BiometricAuth.test.js` | **PASS** |
| **TC-10** | FR-29, FR-32, NFR-08 | Orientation retention (`portrait <-> landscape`), AppState resume auto-lock, and `useEffect` disposal | `tests/presentation/screens/OrientationAndLifecycle.test.js`, `tests/presentation/screens/MemoryDisposalAudit.test.js`, `tests/presentation/context/AppLifecycleContext.test.js` | **PASS** |
| **TC-11** | FR-35, NFR-02, NFR-13 | Red-Team static binary secret grep, `console.*` audit, and `AndroidManifest.xml`/`app.json` intent hardening | `tests/security/RedTeamAudit.test.js` | **PASS** |

---

## 2. SRS Appendix A — Functional & Non-Functional Traceability

| SRS ID | Capability | Primary Implementation | Test Coverage |
|---|---|---|---|
| **FR-01 – FR-05** | Expense CRUD, validation, chronological history, ID-confirmed delete | `src/data/repositories/ExpenseRepository.js`, `src/domain/services/ExpenseService.js`, `src/presentation/screens/AddEditExpenseScreen.jsx`, `src/presentation/screens/ExpenseHistoryScreen.jsx` | `ExpenseRepository.test.js`, `ExpenseRepository.integration.test.js`, `ExpenseService.test.js`, `ExpenseHistoryScreen.test.js` |
| **FR-06, FR-20 – FR-22** | Preset category filtering & separated USD/NIO category bar chart | `src/domain/services/SummaryService.js`, `src/presentation/viewmodels/useExpensesViewModel.js`, `src/presentation/screens/ExpenseHistoryScreen.jsx`, `src/presentation/screens/ReportsScreen.jsx` | `CategoryFilteringAndChart.test.js` |
| **FR-07 – FR-12** | Daily, Mon–Sun Weekly, Monthly, Yearly summaries & Reports UI | `src/domain/services/SummaryService.js`, `src/utils/calendar.js`, `src/presentation/viewmodels/useSummaryViewModel.js`, `src/presentation/screens/ReportsScreen.jsx` | `SummaryService.test.js`, `calendar.test.js`, `useSummaryViewModel.test.js`, `ReportsScreen.test.js` |
| **FR-13 – FR-16** | Bidirectional USD/NIO converter, SQLCipher rate caching, stale indicators | `src/data/repositories/ExchangeRateRepository.js`, `src/domain/services/CurrencyService.js`, `src/presentation/viewmodels/useCurrencyViewModel.js`, `src/presentation/screens/ConverterScreen.jsx` | `ExchangeRateRepository.test.js`, `CurrencyService.test.js`, `useCurrencyViewModel.test.js`, `ConverterScreen.test.js` |
| **FR-18, FR-30, FR-31** | Preset category seeding, atomic transactions, versioned migrations | `src/data/migrations/index.js`, `src/data/repositories/CategoryRepository.js` | `index.test.js`, `CategoryRepository.test.js` |
| **FR-23 – FR-28, NFR-01 – NFR-03** | Biometric gate, passcode fallback, SQLCipher AES-256, `KeyManager`, Settings disclosures | `src/data/security/BiometricAuth.js`, `src/data/security/KeyManager.js`, `src/data/database/SqlCipherClient.js`, `src/data/repositories/AppSettingsRepository.js`, `src/presentation/screens/SettingsScreen.jsx` | `BiometricAuth.test.js`, `KeyManager.test.js`, `SqlCipherClient.test.js`, `AppSettingsRepository.test.js`, `SettingsScreen.test.js` |
| **FR-29, FR-32, NFR-08** | AppState resume lock, orientation safety, listener disposal | `src/presentation/context/AppLifecycleContext.jsx`, `src/presentation/navigation/AppNavigator.jsx` | `AppLifecycleContext.test.js`, `OrientationAndLifecycle.test.js`, `MemoryDisposalAudit.test.js`, `AppNavigator.test.js` |
| **FR-33, FR-35, NFR-13** | Dependency RFC governance & Red-Team static/intent audit | `docs/rfc/DEPENDENCY_RFC.md`, `docs/security/RED_TEAM_AUDIT_REPORT.md`, `app.json`, `android/app/src/main/AndroidManifest.xml` | `RedTeamAudit.test.js` |
| **NFR-05** | Exact integer minor-unit arithmetic (`Math.round`) | `src/domain/calculations/MoneyMath.js`, `src/domain/models/schemas.js` | `MoneyMath.test.js`, `schemas.test.js` |
| **NFR-06, NFR-07** | 1,000-record performance benchmark & integrity recovery | `scripts/seedBenchmark.js` | `PerformanceBenchmark.integration.test.js` |

---

## 3. COP3655 Capstone Matrix Compliance (5 Grading Categories)

1. **Architecture & MVVM Separation**: Strict 3-layer separation (`src/presentation/` -> `src/domain/` -> `src/data/`); zero SQL/network logic in `.jsx` views; documented in `CLAUDE.md`, `GEMINI.md`, and `README.md`.
2. **Monetary Precision & Currency Isolation**: All values stored and computed in integer minor units via `MoneyMath.js`; USD and NIO subtotals never mixed without explicit `CurrencyService` conversion.
3. **Security & Red-Team Hardening**: Fail-closed SQLCipher AES-256, hardware `KeyManager` (`expo-secure-store` + `expo-crypto`), biometric gate with safe fallback, `DEPENDENCY_RFC.md`, and zero-finding `RED_TEAM_AUDIT_REPORT.md` (`TC-11`).
4. **Offline-First Resilience & Performance**: 100% Airplane Mode operation (`TC-07`), crash recovery & 1,000-record SQLite benchmark (`TC-06`), and lifecycle/orientation disposal (`TC-10`).
5. **Academic Deliverables & Verification**: `README.md`, `CLAUDE.md`, `GEMINI.md`, `docs/rfc/DEPENDENCY_RFC.md`, `docs/defense/OFFLINE_DROP_DEFENSE_RUNBOOK.md`, and `SRS_TRACEABILITY_MATRIX.md` verified against 35 passing Jest suites.
