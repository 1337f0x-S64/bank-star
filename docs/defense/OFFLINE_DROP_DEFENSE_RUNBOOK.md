# BankStar PFM — Live Offline Drop Defense Rehearsal & Airplane Mode Runbook

- **Issue:** #20 (GitHub #44) — Live Offline Drop Defense Rehearsal & Airplane Mode Test Suite
- **SRS Alignment:** FR-16, NFR-04, TC-07, Capstone Section 6.0
- **Assignees:** Developer A & Developer B (Joint Defense Rehearsal)

---

## 1. Pre-Rehearsal Setup (Airplane Mode)

1. Install the release/debug APK on the physical Android test device (or launch the Android emulator).
2. Enable **Airplane Mode** and verify **both Wi-Fi and Cellular Data are completely disabled** (no active network interface).
3. Ensure an initial cached exchange rate (e.g., `1 USD = 36.50 NIO`) is saved or ready for manual entry in the Converter screen.

---

## 2. Mandatory 6-Step Defense Walkthrough (TC-07)

| Step | Action | Expected Result | Automated Test Coverage |
|---|---|---|---|
| **1. Cold Boot & Unlock** | Cold-launch BankStar PFM and authenticate via OS BiometricPrompt (or Passcode fallback). | App unlocks cleanly into Dashboard without network calls or crashes. | `OfflineDropDefense.integration.test.js`, `BiometricGateScreen.test.js` |
| **2. Dual-Currency Expense Entry** | Add a **USD** expense (e.g., `$10.25` — Food) and an **NIO** expense (e.g., `C$100.00` — Transportation). | Both expenses persist immediately to encrypted SQLCipher storage. | `OfflineDropDefense.integration.test.js`, `ExpenseRepository.integration.test.js` |
| **3. Dashboard Subtotals** | Return to Dashboard and inspect today's spending cards. | Separate **USD** (`$10.25`) and **NIO** (`C$100.00`) subtotals display accurately with zero cross-currency addition. | `OfflineDropDefense.integration.test.js`, `DashboardScreen.test.js` |
| **4. Multi-Period Reports** | Navigate to **Reports** and switch across **Day**, **Week** (Mon–Sun), **Month**, and **Year**. | All 4 periods recalculate accurately in integer minor units without lag. | `OfflineDropDefense.integration.test.js`, `ReportsScreen.test.js`, `SummaryService.test.js` |
| **5. Offline Currency Converter** | Open **Converter**, convert USD ↔ NIO using the cached rate, and inspect the timestamp badge. | Exact conversion updates live; `"Offline / Cached Rate"` badge and timestamp render clearly. | `OfflineDropDefense.integration.test.js`, `ConverterScreen.test.js` |
| **6. Edit & Delete Consistency** | Edit the USD expense amount and delete the NIO expense with confirmation. | Dashboard and Reports reflect updated USD subtotal and `C$0.00` NIO immediately. | `OfflineDropDefense.integration.test.js`, `ExpenseHistoryScreen.test.js` |

---

## 3. Backup Rehearsal Video Checklist

Before the live defense presentation, record a continuous screen capture on the physical device showing:
- [ ] Quick Settings swipe-down confirming **Airplane Mode ON** (Wi-Fi off, Mobile Data off).
- [ ] Complete execution of Steps 1–6 above without any crash, redbox, or unhandled network exception.
- [ ] Settings screen showing **"SQLCipher AES-256 Active"** and the **"Local-Only Data Notice"** disclosure card.

---

## 4. Automated CI Verification

Run the automated Airplane Mode E2E test suite (with `fetch`, `XMLHttpRequest`, and `WebSocket` disabled):

```bash
npx jest tests/integration/OfflineDropDefense.integration.test.js
```
