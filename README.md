# PayFlow Hub

A frontend-only payments operations sandbox for Indian rails: UPI, IMPS, NEFT, RTGS, cards and wallets, across Razorpay, Cashfree and PayU style gateways. It covers checkout validation, a settlement ledger, webhook inspection and replay, and bank statement reconciliation.

> **Sandbox disclaimer.** Every payment, UTR, QR code and webhook in this app is simulated in the browser. No money moves, no gateway or bank API is called, and the QR payee (`sandbox.merchant@payflow`) does not exist. Card fields accept test PANs only, and only the last four digits are ever stored.

**Stack:** React 19, TypeScript (strict), Vite, Tailwind CSS v4, Zustand (with `persist`), Recharts, PapaParse, qrcode.react.

## What to try

1. **Checkout** – click a test scenario (valid UPI, RTGS below the ₹2 lakh floor, Luhn pass and fail, IMPS over limit, bad IFSC or VPA). Switch **Network** in the header to *Pending, then poll* or *Gateway timeout (504)* and run again.
2. **Settlement ledger** – filter, open a row, then settle or refund it. Illegal transitions are disabled and explained.
3. **Webhooks** – replay an event. A processed key comes back as *Duplicate, ignored*. A 504 delivery is processed on its first replay only.
4. **Reconciliation** – click *Download sample bank CSV (with mismatches)* and upload it, or click *Check the sample now*.

State persists in `localStorage` (`payflow-hub:demo`). **Reset demo data** restores the deterministic seed.

## Run, build, deploy

```bash
npm install
npm run dev       # http://localhost:5173
npm run build     # tsc -b && vite build -> dist/
npm run preview   # serve dist/ locally
```

`vite.config.ts` sets `base: './'` and tabs use the URL hash (`#ledger`, `#webhooks`), so `dist/` works on any static host with no rewrites:

- **Vercel / Netlify:** framework "Vite", build command `npm run build`, output directory `dist`.
- **GitHub Pages:** publish `dist/` (for example with `actions/upload-pages-artifact` + `actions/deploy-pages`, or push `dist/` to a `gh-pages` branch). It works under `/<repo>/` as is.

## Design notes

### Payment state machine

```
INITIATED ──► PENDING ──► SETTLED ──► REFUNDED
    │            │
    │            └──► FAILED ──► PENDING (retry)
    └──► SETTLED / FAILED
```

`src/lib/webhookSimulator.ts` defines `ALLOWED_TRANSITIONS`. Every status change goes through `updateTransactionStatus`, which:

1. rejects any transition `canTransition` doesn't allow,
2. cancels a scheduled status poll for that payment, and
3. emits a webhook with a new idempotency key.

Manual actions, the PENDING_POLL timer and webhook replays all use this same path.

PENDING_POLL timers live in a module-level registry (`src/lib/pendingTimers.ts`), not in React state. A manual settle, a reset, or unmounting the app clears them. After a reload, payments whose poll time has passed settle a moment after load. Seeded pending rows have no poll and wait for an operator.

### Paise arithmetic

All amounts are integer paise. `parseRupeesToPaise("12,50,000.50")` parses the string directly, with no `Number * 100`, and rejects more than two decimals. Fees are `round(amount × bps / 10 000)`, and GST is `round(fee × 18 / 100)`. Floats appear only at display time, through `Intl.NumberFormat('en-IN')`, which also gives lakh/crore grouping. CSV output uses `paiseToRupeeString`, so exported amounts are exact.

Fee rates are demo pricing (`RAIL_FEE_BPS`; UPI is 0 bps because P2M UPI is zero-MDR in India).

### Webhook dedupe

Each delivery carries `idempotencyKey = transactionId:event:sequence`. The simulated receiver keeps a set of processed keys (`processedEventKeys`, persisted):

- `2xx` original → key recorded.
- `5xx` original → delivery failed, key not recorded.
- Replay with a known key → `200`, recorded as *duplicate, ignored*, no state change.
- Replay with an unknown key → processed once; the status is applied only if the state machine allows it.

### Validation

`src/lib/validators.ts` holds the Luhn check, the IFSC format (`AAAA0XXXXXX`), the VPA format, account number length, the Indian mobile format, and rail limits (RTGS ≥ ₹2,00,000; IMPS ≤ ₹5,00,000; UPI ≤ ₹1,00,000). Checkout shows every check as a pre-flight list before anything is recorded.

### PII

The **PII masked** toggle masks VPAs, account numbers and wallet mobiles in tables, the drawer, search and CSV export. Card numbers are reduced to the last four digits at capture and are never stored in full.

## What would move to a backend in production

| Here (browser) | Production |
| --- | --- |
| `recordPayment` creates the payment | Server creates the order with the gateway's API (server-side keys) and the client only opens the gateway's checkout |
| Webhooks generated locally | Public webhook endpoint that verifies the HMAC signature (e.g. `X-Razorpay-Signature`) over the raw body before parsing |
| `processedEventKeys` in localStorage | Idempotency store (unique constraint in Postgres or Redis `SETNX` with TTL), written in the same transaction as the status change |
| `setTimeout` status poll | Durable job queue that polls the gateway's status API with backoff for stuck payments |
| State machine in a Zustand action | Same transitions enforced in the database (conditional `UPDATE … WHERE status = :from`) with an append-only ledger and audit log |
| CSV upload and in-memory recon | Scheduled ingestion of bank MT940/CSV statements via SFTP or bank API, matching jobs, and an exceptions queue |
| Masking in the UI | Tokenisation and a PII vault (card data handled only by the PCI-DSS-compliant gateway), field-level encryption, and role-based unmasking with audit |
| UTRs and correlation IDs from `crypto.getRandomValues` | UTRs from the bank or NPCI; correlation IDs propagated through request headers and logs for tracing |

## Project layout

```
src/
  App.tsx                     header, sandbox banner, hash tabs
  store/usePayFlowStore.ts    Zustand store + persist (versioned, migrate -> fresh seed)
  lib/                        money, validators, ids/UTRs, seed, webhookSimulator, qrIntent, pii, timers, toast
  features/checkout/          CheckoutPanel (presets, pre-flight checks, test QR)
  features/ledger/            SettlementLedger, TransactionDrawer, RailVolumeChart
  features/webhooks/          WebhooksPanel (inspector, replay)
  features/reconciliation/    ReconciliationPanel (sample CSV, matcher)
  components/                 Toaster, StatusBadge, CopyButton, shared class strings
```

## Code reference

Every function in `src/`, grouped by file. Internal (non-exported) helpers are marked *internal*.

### `src/lib/money.ts`: integer-paise arithmetic

| Function / constant | What it does |
| --- | --- |
| `parseRupeesToPaise(input)` | Parses a rupee string (`"2500"`, `"2,500.5"`, `"₹ 12,50,000.00"`) straight into integer paise, with no float multiplication. Returns `null` for non-numeric input, negatives, more than two decimals, or values past `Number.MAX_SAFE_INTEGER`. |
| `rupeesToPaise(input)` | Backwards-compatible wrapper that accepts a string or number and returns `0` instead of `null` for invalid or non-positive input. |
| `paiseToRupeeString(paise)` | `250050` → `"2500.50"`. Exact conversion for CSV output, with no currency symbol or grouping. |
| `formatPaiseINR(paise)` | Display format via `Intl.NumberFormat('en-IN')`, e.g. `₹2,50,000.00` (lakh/crore grouping). |
| `formatPaiseCompact(paise)` | Short display format for chart axes, e.g. `₹2.5L`. |
| `sumPaise(values)` | Sums an array of paise values (integers only, so no rounding drift). |
| `computeFeeBreakdown(amountPaise, bps)` | Returns `{ feePaise, gstPaise, netSettledPaise }`. Fee = `round(amount × bps / 10 000)`, GST = `round(fee × 18 / 100)`, net = amount − fee − GST (never below 0). |
| `RAIL_FEE_BPS` | Demo fee rate per rail in basis points (UPI 0, CARD 190, WALLET 175, IMPS 50, NEFT 30, RTGS 10). |
| `GST_ON_FEES_PERCENT` | 18. |

### `src/lib/validators.ts`: beneficiary and limit checks

| Function / constant | What it does |
| --- | --- |
| `isValidLuhn(cardNumber)` | Luhn checksum on 12–19 digits; non-digits are ignored. |
| `isValidIfsc(value)` | Matches `AAAA0XXXXXX` (4 letters, a zero, 6 letters or digits). Case-insensitive. |
| `isValidVpa(value)` | Matches `name@handle` UPI IDs. |
| `isValidAccountNumber(value)` | 9–18 digits. |
| `isValidIndianMobile(value)` | 10 digits starting with 6–9 (used for wallets). |
| `validateRailAmountPaise(rail, paise)` | Returns an error message or `null`: amount > 0, RTGS ≥ ₹2,00,000, IMPS ≤ ₹5,00,000, UPI ≤ ₹1,00,000. |
| `isRtgsBelowMinimum(rail, paise)` | True for an RTGS amount under the floor. Drives the "Switch to NEFT" suggestion in checkout. |
| `isBankRail(rail)` | True for IMPS, NEFT and RTGS (rails that need account + IFSC). |
| `validateBeneficiary(rail, input)` | Picks the right check for the rail (VPA for UPI, mobile for WALLET, Luhn for CARD, account + IFSC for bank rails) and returns the first error or `null`. |
| `cardNetwork(cardNumber)` | Guesses Visa, Mastercard, RuPay or Amex from the BIN prefix. |
| `maskCardNumber(cardNumber)` | `XXXX XXXX XXXX 1234`. Only the last four digits survive. |
| `buildCustomerRef(rail, input)` | Builds the reference stored on the transaction: lowercased VPA, `wallet:<mobile>`, `<network> XXXX XXXX XXXX 1234`, or `<account> / <IFSC>`. A full PAN is never stored. |
| `IFSC_REGEX`, `UPI_VPA_REGEX`, `ACCOUNT_NUMBER_REGEX`, `INDIAN_MOBILE_REGEX` | The patterns behind the checks above. |
| `RTGS_MIN_PAISE`, `IMPS_MAX_PAISE`, `UPI_MAX_PAISE` | Rail limits in paise. |

### `src/lib/webhookSimulator.ts`: state machine and webhook builder

| Function / constant | What it does |
| --- | --- |
| `ALLOWED_TRANSITIONS` | The payment state machine (see the diagram above). |
| `canTransition(from, to)` | True if `to` is an allowed next status from `from`. Every status change in the store calls this first. |
| `allowedNextStatuses(from)` | The list of legal next statuses; the drawer uses it to enable or disable action buttons. |
| `EVENT_FOR_STATUS` | Maps a status to its webhook event name (`SETTLED` → `settlement.processed`, etc.). |
| `isPaymentStatus(value)` | Type guard for values read back from persisted or replayed data. |
| `buildMockWebhook(tx, event, statusCode, options)` | Builds a simulated gateway webhook for the transaction's current status, with a gateway-style JSON payload, idempotency key, correlation ID, and `simulated: true`. A 5xx `statusCode` marks the delivery as failed, so it is not treated as processed and can be replayed. |

### `src/lib/ids.ts`: IDs and simulated UTRs

| Function | What it does |
| --- | --- |
| `cryptoByte()` *internal* | One random byte from `crypto.getRandomValues`. |
| `cryptoDigit` | Unbiased random digit 0–9 (rejects bytes ≥ 250 to avoid modulo bias). Works over plain http, unlike `crypto.randomUUID`. |
| `digits(count, source)` | A string of `count` digits from a digit source. Seeds pass a deterministic source. |
| `randomHex(length)` | Random lowercase hex string. |
| `randomId(prefix, length)` | `pay_…`, `evt_…`, `corr_…`, `qr_…` style IDs. |
| `makeUtr(rail, source)` | A UTR or RRN in the shape each rail uses: 12-digit RRN for UPI/IMPS/CARD, `WLT` + 12 digits for wallets, bank code + `N` + 11 digits for NEFT, bank code + `R` + 17 digits for RTGS. |

### `src/lib/seed.ts`: deterministic demo data

| Function | What it does |
| --- | --- |
| `mulberry32(seed)` *internal* | Small deterministic PRNG, so every first visit gets identical data. |
| `stepsFor(row)` *internal* | The status history for a seeded row (for example PENDING then SETTLED after 45 minutes for NEFT), used to generate one webhook per step. |
| `buildSeedData()` | Builds 22 transactions and their webhooks from fixed rows and fixed timestamps (from 14 Dec 2026, IST), plus the set of processed idempotency keys. One NEFT payment's settlement webhook is seeded as a failed 504 delivery, so it stays PENDING until replayed. |

### `src/lib/qrIntent.ts`: test UPI QR

| Function / constant | What it does |
| --- | --- |
| `createFakeQrDraft(input)` | Builds a `upi://pay` intent with a fake payee, a "SIMULATED - do not pay" note, a pre-generated UTR and a 5-minute expiry. |
| `SANDBOX_PAYEE_VPA` | `sandbox.merchant@payflow` (not a real PSP handle). |
| `QR_TTL_MS` | QR lifetime, 5 minutes. |

### `src/lib/pii.ts`: masking

| Function | What it does |
| --- | --- |
| `maskDigits(value)` *internal* | Replaces every digit except the last four with `X`. |
| `maskVpa(vpa)` *internal* | `rahul.sharma@okhdfcbank` → `ra••••••@okhdfcbank`. |
| `maskRef(ref)` | Masks any stored customer reference: VPA, `account / IFSC` (account masked, IFSC kept), or wallet mobile. |
| `displayRef(ref, maskPii)` | Returns the masked or raw reference depending on the header toggle. Used by tables, the drawer, search and CSV export. |

### `src/lib/pendingTimers.ts`: PENDING_POLL timer registry

Timers live in a module-level `Map` keyed by transaction ID, outside React and outside persisted state.

| Function | What it does |
| --- | --- |
| `schedulePendingTimer(id, delayMs, onFire)` | Schedules the simulated status poll, replacing any existing timer for that payment. |
| `cancelPendingTimer(id)` | Cancels one payment's timer (called on manual settle, fail or replay). |
| `cancelAllPendingTimers()` | Cancels everything (called on reset and on app unmount). |
| `hasPendingTimer(id)` | True if a poll is already scheduled, so the poller doesn't schedule twice. |

### `src/lib/format.ts`: dates in IST

| Function | What it does |
| --- | --- |
| `formatIst(iso)` | `14 Dec, 09:30` in Asia/Kolkata. |
| `formatIstFull(iso)` | `14 Dec 2026, 09:30:12 IST`. |
| `istDateIso(iso)` | `2026-12-14`, the IST calendar date. |
| `settlementBatchFor(iso)` | Settlement batch ID for that IST date, e.g. `STL-20261214`. |
| `todayStamp()` | Today's IST date as `YYYYMMDD`, used in export filenames. |

### `src/lib/csv.ts`, `src/lib/clipboard.ts`, `src/lib/toast.ts`

| Function | What it does |
| --- | --- |
| `downloadTextFile(filename, content, mime)` | Triggers a browser download from a string via a Blob URL, then revokes the URL. |
| `copyText(text)` | Copies with the async Clipboard API on secure origins and falls back to a hidden textarea and `execCommand('copy')`. Returns `true` on success. |
| `useToastStore` | Small Zustand store holding up to 4 toasts, each with its own auto-dismiss timer. `push` adds one and returns its ID; `dismiss` removes one and clears its timer. |
| `toast(input)` | Shortcut for `useToastStore.getState().push(input)`, callable from anywhere (including timers outside React). |

### `src/store/usePayFlowStore.ts`: app state

Persisted to `localStorage` under `payflow-hub:demo` (version 2) with Zustand `persist`.

| Action / helper | What it does |
| --- | --- |
| `recordPayment(input)` | Creates a transaction (UTR, correlation ID, per-rail fees and GST, settlement batch if SETTLED, `autoSettleAt` if it should be polled) and its first webhook. Returns the transaction. |
| `updateTransactionStatus(id, status, source)` | The single path for status changes. Rejects anything `canTransition` disallows, cancels a scheduled poll, updates the row and emits a webhook with a fresh idempotency key. Returns `{ ok, tx, event }` or `{ ok: false, reason }`. |
| `replayWebhook(eventId)` | Re-delivers an event. A known idempotency key is logged as *Duplicate, ignored* with no state change. An unprocessed key (e.g. a failed 504) is processed once, and the status is applied only if the state machine allows it. Returns `{ event, applied }`. |
| `resetDemoData()` | Cancels all poll timers and restores the seed. |
| `setNetworkMode(mode)` | NORMAL, SLOW, PENDING_POLL or TIMEOUT_504; read by checkout at submit time. |
| `toggleMaskPii()` | Flips PII masking. |
| `freshSlice()` *internal* | Seed data plus default settings. |
| `isPersistedSlice(value)` *internal* | Shape check on saved data; anything invalid is replaced with fresh seed data. |
| `nextIdempotencyKey(webhooks, txId, event)` *internal* | Builds `transactionId:event:sequence`, incrementing the sequence per original delivery. |
| `applyStatus(tx, status, at)` *internal* | Returns the updated row: new status, `updatedAt`, settlement batch on SETTLED, failure reason on FAILED, poll cleared. |
| `addProcessedKey(keys, event)` *internal* | Records the event's idempotency key if it was processed and not already recorded. |

### `src/hooks/`

| Hook | What it does |
| --- | --- |
| `usePendingPoller()` | Mounted once in `App`. Schedules a poll for every PENDING row with `autoSettleAt`; when it fires, settles the payment through `updateTransactionStatus(…, 'poll')` and shows a toast. After a reload, overdue polls fire 1.5 s after load so the change is visible. Clears all timers on unmount. |
| `useNow(active, intervalMs)` | Current time, refreshed every second while `active`. Drives the QR expiry countdown and the pending timer display. |

### `src/components/`

| Component / export | What it does |
| --- | --- |
| `Toaster` | Renders the toast stack (bottom right), with a coloured left edge per tone, an optional UTR/correlation detail list and a dismiss button. |
| `StatusBadge({ status })` | Payment status pill. |
| `OutcomeBadge({ outcome })` | Webhook outcome pill: Processed, Duplicate ignored, or Delivery failed. |
| `CopyButton({ value, what, showText })` | Copies a value with `copyText` and shows Copied or Copy failed for 1.5 s; `what` sets the accessible label. |
| `ui.ts` | Shared Tailwind class strings (buttons, inputs, panels, table cells), status/outcome labels and styles, and chart colours. |

### `src/features/checkout/CheckoutPanel.tsx`

| Function | What it does |
| --- | --- |
| `CheckoutPanel({ onViewInLedger })` | The checkout form: rail and gateway pickers, rail-specific beneficiary fields, a live fee preview, the pre-flight check list, scenario buttons, test QR and the result panel. |
| `runChecks(form)` *internal* | Runs the amount, rail-limit and beneficiary checks and returns one row per check plus the parsed amount in paise. |
| `run(form)` | Blocks with a toast if any check fails. Otherwise waits per network mode (about 0.45 s, or 2.5 s in SLOW), then records SETTLED, PENDING (polled) or FAILED with a 504 webhook, and shows the UTR and correlation ID. |
| `handleSubmit(e)` | Form submit → `run(form)`. |
| `applyPreset(preset)` | Fills the form with a scenario (valid UPI ₹2,500, RTGS ₹50,000, Luhn pass/fail, IMPS over limit, bad IFSC, bad VPA) and runs it in one click. |
| `handleGenerateQr()` | Creates a test QR draft (UPI only) once checks pass. |
| `handleFakeQrOutcome(status)` | Records the QR payment as SETTLED or FAILED using the draft's UTR, then shows the result. |
| `update(key, value)` | Typed single-field form update; clears the active preset. |
| `sleep(ms)` *internal* | Promise-based delay for the simulated network latency. |

### `src/features/ledger/`

| Function | What it does |
| --- | --- |
| `SettlementLedger({ selectedId, onSelect })` | Search, rail and status filters, KPI cards, volume chart, CSV export and the transaction table. Opens the drawer for the selected row. |
| `rows` (memo) | Applies the filters and the search (UTR, ID, correlation ID, gateway, displayed customer ref), newest first. Search matches masked text when masking is on. |
| `kpis` (memo) | Gross, fees, GST and net for settled rows, plus pending count and amount, over the filtered rows. |
| `exportCsv()` | Exports the filtered rows with PapaParse, exact rupee amounts and masked refs if masking is on. |
| `Kpi(props)` *internal* | One KPI card. |
| `RailVolumeChart({ transactions })` | Recharts stacked bar chart of amount by rail, split into settled, pending, failed and refunded. Shows an empty state when there is no volume. |
| `TransactionDrawer({ tx, onClose })` | Slide-over with amounts, fees, IDs (copyable), failure reason and the payment's webhook timeline. Esc closes it and focus returns to the row. |
| `act(to)` | Runs a drawer action (Settle, Mark failed, Retry, Refund) through `updateTransactionStatus` and reports success or the rejection reason in a toast. Disallowed actions are disabled. |
| `Mono(props)` *internal* | Monospace value with a copy button. |

### `src/features/webhooks/WebhooksPanel.tsx`

| Function | What it does |
| --- | --- |
| `WebhooksPanel()` | Event list with search and outcome filter, a detail pane (IDs, idempotency key, whether the key is processed) and a pretty-printed JSON payload. |
| `rows` (memo) | Filters by outcome and searches event ID, event name, UTR, correlation ID and idempotency key. |
| `replay()` | Calls `replayWebhook` for the selected event and toasts whether it was applied or ignored as a duplicate. The replay appears at the top of the list. |
| `Field(props)` *internal* | Label/value row with an optional copy button. |

### `src/features/reconciliation/ReconciliationPanel.tsx`

| Function | What it does |
| --- | --- |
| `ReconciliationPanel()` | CSV upload, sample download, "Check the sample now", result counts and the exceptions table. |
| `buildSampleBankCsv(ledger)` *internal* | Builds a `utr,amount_inr,value_date,narration` CSV from settled ledger rows with deliberate problems: two amounts off (−₹10 and +₹1), two rows dropped and one unknown UTR. |
| `reconcile(bankRows, ledger, source)` *internal* | Matches bank rows to the ledger by UTR and classifies each as matched, amount mismatch (with ledger and bank amounts), missing in ledger, or missing in bank (settled ledger rows absent from the statement). |
| `handleRows(rows, fields, source)` | Checks for `utr` and `amount_inr` headers, runs `reconcile`, stores the report and toasts the exception count. |
| `handleFileChange(e)` | Parses an uploaded CSV with PapaParse (headers trimmed and lowercased), then resets the input so the same file can be uploaded again. |
| `downloadSample()` | Downloads the sample CSV. |
| `checkSample()` | Reconciles the sample in memory, with no download or upload. |

### `src/App.tsx`

| Function | What it does |
| --- | --- |
| `App()` | Sandbox banner, header (network mode, PII toggle, reset), tabs with pending and failed-delivery count badges, the active panel and the toaster. Mounts `usePendingPoller`. |
| `readHashTab()` / `isTab(value)` *internal* | Reads the active tab from the URL hash (`#ledger`, `#webhooks`, …), falling back to checkout. |
| `setTab(tab)` | Switches tab and updates the hash without adding history entries. |
| `onHash()` | Keeps the tab in sync with back/forward navigation. |
| `openInLedger(txId)` | Opens the ledger with that transaction's drawer (used by checkout's "View in ledger"). |
| `handleReset()` | Confirms, resets demo data, closes the drawer and shows a toast. |
