# BankStar PFM — Offline-First Dual-Currency Personal Finance Monitor

**Course:** COP3655 — Cross-Platform Mobile Application Development (Fall 2026)  
**Architecture:** Reactive MVVM (React Native + Expo Custom Dev Build + SQLCipher AES-256)  
**Supported Currencies:** `USD` (US Dollar) & `NIO` (Nicaraguan Córdoba) — strictly isolated in integer minor units (cents / centavos).

---

## 1. Team Members & Roles

| Member | GitHub | Role | Primary Responsibilities |
|---|---|---|---|
| **Ximena Ruiz** | `@Starkiller-06` | **Developer A** | Presentation layer (`src/presentation/`): Reactive MVVM screens & ViewModels, React Navigation, Biometric Gate & AppLifecycle auto-lock, Dashboard, Expense Form, Expense History + category filter chips, Reports + bar chart, Converter UI, and Settings/Disclosures. |
| **Luis Garcia** | `@1337f0x-S64` | **Developer B** | Data & Domain architecture (`src/data/`, `src/domain/`): SQLCipher fail-closed client, `KeyManager` (`expo-secure-store` + `expo-crypto`), versioned migrations, parameterized repositories, `MoneyMath`, `ExpenseService`, `SummaryService`, `CurrencyService`, 1,000-record benchmark, Red-Team Audit (`TC-11`), and Traceability Matrix. |

---

## 2. MVVM Architecture Diagram

```mermaid
flowchart TB
  subgraph Presentation["Presentation Layer (src/presentation/)"]
    Views["Screens & Components (*.jsx)\nBiometricGate, Dashboard, AddEditExpense,\nExpenseHistory, Reports, Converter, Settings"]
    VMs["Reactive ViewModels (viewmodels/*.js)\nuseAuthViewModel, useExpensesViewModel,\nuseExpenseFormViewModel, useSummaryViewModel,\nuseCurrencyViewModel, useSettingsViewModel"]
    Lifecycle["AppLifecycleContext.jsx\nAppState background/active auto-lock"]
  end

  subgraph Domain["Domain Layer (src/domain/)"]
    Services["Domain Services (services/*.js)\nExpenseService, SummaryService, CurrencyService"]
    Models["Frozen Contracts (models/schemas.js)\nExpense, Category, ExchangeRate, AppSetting"]
    Math["Pure Math (calculations/MoneyMath.js)\nInteger minor-unit arithmetic (cents/centavos)"]
  end

  subgraph Data["Data & Security Layer (src/data/)"]
    Repos["Repositories (repositories/*.js)\nExpenseRepository, CategoryRepository,\nExchangeRateRepository, AppSettingsRepository"]
    DB["SqlCipherClient.js & migrations/index.js\nFail-closed PRAGMA cipher_version + PRAGMA user_version"]
    Sec["Security (security/*.js)\nKeyManager (expo-secure-store + expo-crypto)\nBiometricAuth (expo-local-authentication)"]
  end

  Views -->|binds state & actions| VMs
  Views -->|guards| Lifecycle
  VMs --> Services
  VMs --> Repos
  Services --> Models
  Services --> Math
  Services --> Repos
  Repos --> DB
  DB --> Sec
```

---

## 3. Running the Custom Development Build

> **Important:** Stock **Expo Go** does **not** include the native SQLCipher C compilation required by `["expo-sqlite", { "useSQLCipher": true }]`. You must build and run using an **Expo Custom Development Build**.

### Prerequisites
- Node.js 20+ & npm
- Android Studio / Android SDK (or Xcode on macOS for iOS)
- Physical Android/iOS device or configured emulator

### Setup & Build Commands

```bash
# 1. Install dependencies
npm install

# 2. Generate native android/ios projects with SQLCipher configured
npx expo prebuild

# 3. Compile and run the Custom Development Build
npx expo run:android
# or on macOS for iOS:
# npx expo run:ios
```

### Verification & Quality Gate

```bash
# Run full Jest unit, integration, lifecycle, benchmark, and security test suite
npm test

# Run TypeScript type check
npx tsc --noEmit

# Run ESLint across src and tests
npx eslint src tests

# Run 1,000-record SQLite benchmark suite
npx jest tests/integration/PerformanceBenchmark.integration.test.js
```

---

## 4. Live Defense Script & Offline Drop Instructions

BankStar PFM is engineered to operate **100% offline** with zero cloud servers, zero account sync, and zero outbound network calls.

### Physical Device / Emulator Airplane Mode Steps (`TC-07`)
1. Enable **Airplane Mode** on the test device and confirm **Wi-Fi and Cellular Data are completely disabled**.
2. **Cold Boot & Unlock**: Launch the app and authenticate via OS BiometricPrompt (or Passcode fallback).
3. **Dual-Currency Expense Entry**: Add a `USD` expense (e.g., `$10.25` — Food) and an `NIO` expense (e.g., `C$100.00` — Transportation).
4. **Dashboard Subtotals**: Verify separate `USD` and `NIO` today subtotals update immediately with zero cross-currency addition.
5. **Multi-Period Reports**: Open **Reports** and cycle across **Day**, **Week (Mon–Sun)**, **Month**, and **Year**; verify category breakdown bar charts obey `USD`/`NIO` separation.
6. **Offline Currency Converter**: Open **Converter**, convert `USD ↔ NIO` using the cached SQLCipher rate, and verify the `"Offline / Cached Rate"` badge and timestamp.
7. **Edit & Delete Consistency**: Edit an expense amount and delete an entry with explicit confirmation; verify immediate UI and summary consistency.
8. **Security Disclosures**: Open **Settings** to show `"SQLCipher AES-256 Active"` and the `"Local-Only Data Notice"` card.

Full rehearsal checklist: [`docs/defense/OFFLINE_DROP_DEFENSE_RUNBOOK.md`](docs/defense/OFFLINE_DROP_DEFENSE_RUNBOOK.md).

---

## 5. Capstone Governance & Audit Artifacts

- [`CLAUDE.md`](CLAUDE.md) & [`GEMINI.md`](GEMINI.md) — Mobile Systems Constitution (MVVM, integer minor-unit math, offline-first resilience, hardware keystore, lifecycle disposal)
- [`docs/rfc/DEPENDENCY_RFC.md`](docs/rfc/DEPENDENCY_RFC.md) — Native Plugin Security Footprint & Permission Scope (`RFC-001`)
- [`docs/security/RED_TEAM_AUDIT_REPORT.md`](docs/security/RED_TEAM_AUDIT_REPORT.md) — Red-Team Static Binary & Intent Hardening Audit Report (`TC-11`)
- [`docs/traceability/SRS_TRACEABILITY_MATRIX.md`](docs/traceability/SRS_TRACEABILITY_MATRIX.md) — Full SRS Appendix A & Appendix B (`TC-01`–`TC-11`) Traceability Matrix
- [`docs/defense/OFFLINE_DROP_DEFENSE_RUNBOOK.md`](docs/defense/OFFLINE_DROP_DEFENSE_RUNBOOK.md) — Live Offline Drop Defense Rehearsal Runbook (`TC-07`)
