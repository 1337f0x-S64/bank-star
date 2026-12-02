# BankStar PFM — Red-Team Static Binary & Intent Hardening Audit Report

- **Issue:** #19 (GitHub #43) — Red-Team Static Binary Audit & Intent Hardening
- **SRS Alignment:** FR-35, NFR-02, NFR-13, TC-11, Capstone Section 4.0
- **Date:** 2026-12-02
- **Status:** **PASS — 0 Critical Vulnerabilities**

---

## 1. Executive Summary

A pre-submission static security audit and Android/Expo manifest hardening review was executed across `app.json`, `android/app/src/main/AndroidManifest.xml`, `src/`, `scripts/`, `App.tsx`, and `index.ts`. All checks passed with **zero critical findings**, **zero hardcoded secrets**, **zero unencrypted SQLite fallbacks**, and **zero unprotected exported components or deep-link schemes**.

---

## 2. Intent & Deep-Link Hardening Audit

| Check | Target | Finding / Status |
|---|---|---|
| Unused deep-link URL schemes | `app.json` | **PASS** — No `scheme` or `intentFilters` configured in `expo` config. |
| SQLCipher plugin flag | `app.json` | **PASS** — `expo-sqlite` configured with `"useSQLCipher": true`. |
| Non-launcher `android:exported` activities | `android/app/src/main/AndroidManifest.xml` | **PASS** — Only `.MainActivity` is declared, with `MAIN`/`LAUNCHER` intent filter (`android:exported="true"`). No non-launcher activities are exported. |
| Activity deep-link `<data>` filters | `android/app/src/main/AndroidManifest.xml` | **PASS** — Zero `<data android:scheme=...>` intent filters inside `<activity>`. |
| Backup & Cleartext Traffic Hardening | `android/app/src/main/AndroidManifest.xml` | **HARDENED** — Set `android:allowBackup="false"` and `android:usesCleartextTraffic="false"` on `<application>`. |

---

## 3. Static Secret & Credential Grep

Scanned all files under `src/`, `scripts/`, `app.json`, `App.tsx`, and `index.ts` for:
- Hardcoded API keys, bearer tokens, passwords, or vendor key prefixes (`AIza`, `sk_live`, `pk_live`, `gho_`, `Bearer `, `api_key`, `secret_key`).
- Hardcoded `PRAGMA key = '<literal>'` string literals (must only use dynamic runtime key retrieved from `KeyManager` / hardware-backed `expo-secure-store`).
- Plaintext SQLite fallbacks (`PRAGMA cipher_version` failure must throw and abort fail-closed).

**Result:** **0 findings.** `SqlCipherClient.js` retrieves the 256-bit key dynamically from `KeyManager` (`expo-secure-store`) and enforces fail-closed abortion if `PRAGMA cipher_version` is empty or null.

---

## 4. `console.*` & Sensitive Logging Audit

Inspected all `console.log`, `console.warn`, `console.error`, `console.info`, and `console.debug` calls across `src/` and `App.tsx`:
- `src/data/database/SqlCipherClient.js:112` — Logs `PRAGMA cipher_version` string only (no key material).
- `src/data/migrations/index.js:189` — Logs schema migration version and description only.
- `App.tsx:27, 33` — Logs `cipher_version` string on startup and `error?.message` on fail-closed lock.

**Result:** **0 findings.** Zero encryption keys, sensitive monetary amounts, or raw SQL queries are logged.

---

## 5. Network Isolation Verification

Scanned `src/`, `scripts/`, `App.tsx`, and `index.ts` for `fetch(`, `axios`, `XMLHttpRequest`, `WebSocket`, `Linking.`, and `openURL`.

**Result:** **0 occurrences** — 100% offline local-only architecture confirmed.

---

## 6. Automated Test Verification (TC-11)

Automated regression checks are codified in `tests/security/RedTeamAudit.test.js` and executed as part of the Jest test suite (`npm test`).
