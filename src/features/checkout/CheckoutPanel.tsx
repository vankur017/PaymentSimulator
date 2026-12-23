import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { CircleCheck, CircleX, QrCode } from 'lucide-react';
import {
  GATEWAY_LABEL,
  GATEWAYS,
  PAYMENT_RAILS,
  type GatewayProvider,
  type PaymentRail,
  type PaymentStatus,
} from '../../types/payment';
import {
  computeFeeBreakdown,
  formatPaiseINR,
  parseRupeesToPaise,
  RAIL_FEE_BPS,
} from '../../lib/money';
import {
  buildCustomerRef,
  isBankRail,
  isRtgsBelowMinimum,
  isValidAccountNumber,
  isValidIfsc,
  isValidIndianMobile,
  isValidLuhn,
  isValidVpa,
  validateRailAmountPaise,
} from '../../lib/validators';
import { PENDING_POLL_DELAY_MS, usePayFlowStore } from '../../store/usePayFlowStore';
import { createFakeQrDraft, QR_TTL_MS, type FakeQrDraft } from '../../lib/qrIntent';
import { toast } from '../../lib/toast';
import { displayRef } from '../../lib/pii';
import { useNow } from '../../hooks/useNow';
import { StatusBadge } from '../../components/StatusBadge';
import { CopyButton } from '../../components/CopyButton';
import {
  btnPrimary,
  btnSecondary,
  btnGhost,
  input,
  label,
  muted,
  panel,
  panelHeader,
  sectionTitle,
  select,
} from '../../components/ui';

interface FormState {
  rail: PaymentRail;
  gateway: GatewayProvider;
  amountRupees: string;
  vpa: string;
  accountNumber: string;
  ifsc: string;
  cardNumber: string;
  walletMobile: string;
}

const DEFAULT_FORM: FormState = {
  rail: 'UPI',
  gateway: 'RAZORPAY',
  amountRupees: '2500',
  vpa: 'priya.iyer@okicici',
  accountNumber: '50100234567812',
  ifsc: 'HDFC0001234',
  cardNumber: '4111 1111 1111 1111',
  walletMobile: '9876501234',
};

interface Preset {
  id: string;
  label: string;
  expect: string;
  form: Partial<FormState>;
}

const PRESETS: Preset[] = [
  {
    id: 'upi-ok',
    label: 'Valid UPI ₹2,500',
    expect: 'Passes VPA check and follows the network mode',
    form: { rail: 'UPI', amountRupees: '2500', vpa: 'priya.iyer@okicici' },
  },
  {
    id: 'rtgs-min',
    label: 'RTGS limit warning ₹50,000',
    expect: 'Blocked: below the ₹2,00,000 RTGS floor',
    form: { rail: 'RTGS', amountRupees: '50000', accountNumber: '918010045678923', ifsc: 'UTIB0000342' },
  },
  {
    id: 'card-ok',
    label: 'Card Luhn check (pass)',
    expect: '4111 1111 1111 1111, a standard test PAN',
    form: { rail: 'CARD', amountRupees: '1499', cardNumber: '4111 1111 1111 1111' },
  },
  {
    id: 'card-bad',
    label: 'Card Luhn check (fail)',
    expect: 'Last digit changed, so the checksum fails',
    form: { rail: 'CARD', amountRupees: '1499', cardNumber: '4111 1111 1111 1112' },
  },
  {
    id: 'imps-max',
    label: 'IMPS over limit ₹6,00,000',
    expect: 'Blocked: above the ₹5,00,000 IMPS cap',
    form: { rail: 'IMPS', amountRupees: '600000', accountNumber: '00011020004567', ifsc: 'SBIN0004521' },
  },
  {
    id: 'ifsc-bad',
    label: 'Invalid IFSC',
    expect: 'HDFC1234567: 5th character must be 0',
    form: { rail: 'NEFT', amountRupees: '18000', accountNumber: '50100234567812', ifsc: 'HDFC1234567' },
  },
  {
    id: 'vpa-bad',
    label: 'Invalid VPA',
    expect: '"rahul sharma@okaxis" contains a space',
    form: { rail: 'UPI', amountRupees: '750', vpa: 'rahul sharma@okaxis' },
  },
];

const NETWORK_HINT: Record<string, string> = {
  NORMAL: 'Settles immediately.',
  SLOW: 'Waits about 2.5 s, then settles.',
  PENDING_POLL: 'Records as pending, then a simulated status poll settles it after about 6 s.',
  TIMEOUT_504: 'The gateway returns 504; the payment is recorded as failed.',
};

interface CheckRow {
  id: string;
  label: string;
  ok: boolean;
  message?: string;
}

function runChecks(f: FormState): { rows: CheckRow[]; amountPaise: number | null } {
  const amountPaise = parseRupeesToPaise(f.amountRupees);
  const rows: CheckRow[] = [];

  rows.push(
    amountPaise === null || amountPaise === 0
      ? { id: 'amount', label: 'Amount', ok: false, message: 'Enter a rupee amount above ₹0 with at most 2 decimals.' }
      : { id: 'amount', label: 'Amount', ok: true }
  );

  if (amountPaise) {
    const railError = validateRailAmountPaise(f.rail, amountPaise);
    rows.push({ id: 'limit', label: `${f.rail} limits`, ok: railError === null, message: railError ?? undefined });
  }

  if (f.rail === 'UPI') {
    const ok = isValidVpa(f.vpa);
    rows.push({ id: 'vpa', label: 'VPA format', ok, message: ok ? undefined : 'Should look like name@bank, with no spaces.' });
  } else if (f.rail === 'WALLET') {
    const ok = isValidIndianMobile(f.walletMobile);
    rows.push({ id: 'mobile', label: 'Wallet mobile', ok, message: ok ? undefined : '10 digits, starting with 6-9.' });
  } else if (f.rail === 'CARD') {
    const ok = isValidLuhn(f.cardNumber);
    rows.push({ id: 'luhn', label: 'Luhn checksum', ok, message: ok ? undefined : 'Card number fails the Luhn check.' });
  } else {
    const accOk = isValidAccountNumber(f.accountNumber);
    const ifscOk = isValidIfsc(f.ifsc);
    rows.push({ id: 'account', label: 'Account number', ok: accOk, message: accOk ? undefined : 'Should be 9-18 digits.' });
    rows.push({
      id: 'ifsc',
      label: 'IFSC format',
      ok: ifscOk,
      message: ifscOk ? undefined : '4 letters, then 0, then 6 letters or digits.',
    });
  }

  return { rows, amountPaise };
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

type Result =
  | { kind: 'tx'; txId: string; via: 'checkout' | 'qr' }
  | { kind: 'blocked'; check: string; message: string };

interface CheckoutPanelProps {
  onViewInLedger?: (txId: string) => void;
}

export function CheckoutPanel({ onViewInLedger }: CheckoutPanelProps) {
  const [form, setForm] = useState<FormState>(DEFAULT_FORM);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [qrDraft, setQrDraft] = useState<FakeQrDraft | null>(null);
  const [activePreset, setActivePreset] = useState<string | null>(null);

  const networkMode = usePayFlowStore((s) => s.networkMode);
  const maskPii = usePayFlowStore((s) => s.maskPii);
  const recordPayment = usePayFlowStore((s) => s.recordPayment);
  const transactions = usePayFlowStore((s) => s.transactions);

  const checks = useMemo(() => runChecks(form), [form]);
  const allOk = checks.rows.every((r) => r.ok);
  const amountPaise = checks.amountPaise ?? 0;
  const fees = computeFeeBreakdown(amountPaise, RAIL_FEE_BPS[form.rail]);

  const resultTx = result?.kind === 'tx' ? transactions.find((t) => t.id === result.txId) : undefined;
  const now = useNow(Boolean(qrDraft) || resultTx?.status === 'PENDING');

  const update = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setActivePreset(null);
    setForm((f) => ({ ...f, [key]: value }));
  };

  const run = async (f: FormState) => {
    const { rows, amountPaise: paise } = runChecks(f);
    const failed = rows.find((r) => !r.ok);
    if (failed || !paise) {
      const message = failed?.message ?? 'Invalid amount.';
      const check = failed?.label ?? 'Amount';
      setResult({ kind: 'blocked', check, message });
      toast({ tone: 'warning', title: 'Blocked before the gateway call', detail: `${check}: ${message}` });
      return;
    }

    setSubmitting(true);
    setResult(null);
    const mode = usePayFlowStore.getState().networkMode;
    try {
      await sleep(mode === 'SLOW' ? 2500 : 450);
      const customerRef = buildCustomerRef(f.rail, f);
      const status: PaymentStatus =
        mode === 'TIMEOUT_504' ? 'FAILED' : mode === 'PENDING_POLL' ? 'PENDING' : 'SETTLED';

      const tx = recordPayment({
        rail: f.rail,
        gateway: f.gateway,
        amountPaise: paise,
        customerRef,
        status,
        origin: 'checkout',
        autoSettle: status === 'PENDING',
        failureReason: status === 'FAILED' ? 'Gateway timeout: 504 from simulated gateway' : undefined,
        webhookStatusCode: status === 'FAILED' ? 504 : 200,
      });
      setResult({ kind: 'tx', txId: tx.id, via: 'checkout' });

      const lines = [
        { label: 'UTR', value: tx.utr },
        { label: 'Correlation', value: tx.correlationId },
      ];
      if (status === 'FAILED') {
        toast({ tone: 'error', title: `${f.rail} ${formatPaiseINR(paise)} failed (504)`, detail: 'Webhook delivery also failed; replay it from the Webhooks tab.', lines });
      } else if (status === 'PENDING') {
        toast({ tone: 'info', title: `${f.rail} ${formatPaiseINR(paise)} pending`, detail: 'A simulated status poll will settle it in about 6 s.', lines });
      } else {
        toast({ tone: 'success', title: `${f.rail} ${formatPaiseINR(paise)} settled`, lines });
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    void run(form);
  };

  const applyPreset = (preset: Preset) => {
    const next: FormState = { ...form, ...preset.form };
    setForm(next);
    setActivePreset(preset.id);
    setQrDraft(null);
    void run(next);
  };

  const handleGenerateQr = () => {
    const failed = checks.rows.find((r) => !r.ok);
    if (failed || !checks.amountPaise) {
      setResult({ kind: 'blocked', check: failed?.label ?? 'Amount', message: failed?.message ?? 'Invalid amount.' });
      return;
    }
    setResult(null);
    setQrDraft(
      createFakeQrDraft({
        rail: form.rail,
        gateway: form.gateway,
        amountPaise: checks.amountPaise,
        customerRef: buildCustomerRef(form.rail, form),
      })
    );
  };

  const handleFakeQrOutcome = (status: 'SETTLED' | 'FAILED') => {
    if (!qrDraft) return;
    const tx = recordPayment({
      rail: qrDraft.rail,
      gateway: qrDraft.gateway,
      amountPaise: qrDraft.amountPaise,
      customerRef: qrDraft.customerRef,
      status,
      utr: qrDraft.utr,
      origin: 'qr',
      failureReason: status === 'FAILED' ? 'QR expired or payer abandoned (simulated)' : undefined,
    });
    setQrDraft(null);
    setResult({ kind: 'tx', txId: tx.id, via: 'qr' });
    toast({
      tone: status === 'SETTLED' ? 'success' : 'error',
      title: status === 'SETTLED' ? `QR paid, ${formatPaiseINR(tx.amountPaise)} settled` : 'QR payment failed',
      lines: [
        { label: 'UTR', value: tx.utr },
        { label: 'Correlation', value: tx.correlationId },
      ],
    });
  };

  const qrSecondsLeft = qrDraft ? Math.max(0, Math.ceil(Math.min(QR_TTL_MS, qrDraft.expiresAt - now) / 1000)) : 0;
  const qrExpired = qrDraft !== null && qrSecondsLeft === 0;
  const suggestNeft = checks.amountPaise !== null && isRtgsBelowMinimum(form.rail, checks.amountPaise);

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-5">
        <form onSubmit={handleSubmit} className={panel} noValidate>
          <div className={panelHeader}>
            <h2 className={sectionTitle}>New payment</h2>
            <span className={muted}>Simulated. Nothing is sent to a gateway.</span>
          </div>

          <div className="space-y-4 p-4">
            <fieldset>
              <legend className={label}>Rail</legend>
              <div className="mt-1 inline-flex flex-wrap overflow-hidden rounded-md border border-stone-300">
                {PAYMENT_RAILS.map((r, i) => (
                  <button
                    key={r}
                    type="button"
                    aria-pressed={form.rail === r}
                    onClick={() => update('rail', r)}
                    className={`px-3 py-1.5 text-sm ${i > 0 ? 'border-l border-stone-300' : ''} ${
                      form.rail === r ? 'bg-stone-900 text-white' : 'bg-white text-stone-700 hover:bg-stone-100'
                    }`}
                  >
                    {r}
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>
                Amount (₹)
                <input
                  value={form.amountRupees}
                  onChange={(e) => update('amountRupees', e.target.value)}
                  inputMode="decimal"
                  className={`${input} tabular-nums`}
                />
              </label>
              <label className={label}>
                Gateway
                <select
                  value={form.gateway}
                  onChange={(e) => update('gateway', e.target.value as GatewayProvider)}
                  className={select}
                >
                  {GATEWAYS.map((g) => (
                    <option key={g} value={g}>
                      {GATEWAY_LABEL[g]} (sandbox)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {form.rail === 'UPI' && (
              <label className={label}>
                Payer VPA
                <input
                  value={form.vpa}
                  onChange={(e) => update('vpa', e.target.value)}
                  autoComplete="off"
                  className={`${input} font-mono`}
                />
              </label>
            )}
            {form.rail === 'WALLET' && (
              <label className={label}>
                Wallet mobile number
                <input
                  value={form.walletMobile}
                  onChange={(e) => update('walletMobile', e.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  className={`${input} font-mono`}
                />
              </label>
            )}
            {form.rail === 'CARD' && (
              <label className={label}>
                Card number (test PANs only; only the last 4 are stored)
                <input
                  value={form.cardNumber}
                  onChange={(e) => update('cardNumber', e.target.value)}
                  inputMode="numeric"
                  autoComplete="off"
                  className={`${input} font-mono`}
                />
              </label>
            )}
            {isBankRail(form.rail) && (
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={label}>
                  Beneficiary account
                  <input
                    value={form.accountNumber}
                    onChange={(e) => update('accountNumber', e.target.value)}
                    inputMode="numeric"
                    autoComplete="off"
                    className={`${input} font-mono`}
                  />
                </label>
                <label className={label}>
                  IFSC
                  <input
                    value={form.ifsc}
                    onChange={(e) => update('ifsc', e.target.value.toUpperCase())}
                    autoComplete="off"
                    className={`${input} font-mono uppercase`}
                  />
                </label>
              </div>
            )}

            <div className="rounded border border-stone-200 bg-stone-50">
              <p className="flex justify-between border-b border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600">
                <span>Pre-flight checks</span>
                <span className={allOk ? 'text-emerald-700' : 'text-red-700'}>
                  {allOk ? 'Ready to send' : `${checks.rows.filter((r) => !r.ok).length} failing`}
                </span>
              </p>
              <ul className="divide-y divide-stone-200 text-sm">
                {checks.rows.map((row) => (
                  <li key={row.id} className="flex items-start gap-2 px-3 py-1.5">
                    {row.ok ? (
                      <CircleCheck size={15} className="mt-0.5 shrink-0 text-emerald-700" aria-hidden />
                    ) : (
                      <CircleX size={15} className="mt-0.5 shrink-0 text-red-600" aria-hidden />
                    )}
                    <span className="w-32 shrink-0 text-stone-700">{row.label}</span>
                    <span className={row.ok ? 'text-stone-400' : 'text-red-700'}>{row.ok ? 'OK' : row.message}</span>
                  </li>
                ))}
              </ul>
              {suggestNeft && (
                <div className="border-t border-stone-200 px-3 py-2 text-sm text-stone-700">
                  Under ₹2 lakh, banks route this over NEFT.{' '}
                  <button type="button" onClick={() => update('rail', 'NEFT')} className="font-medium text-ink-700 underline underline-offset-2">
                    Switch to NEFT
                  </button>
                </div>
              )}
            </div>

            {amountPaise > 0 && (
              <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                <div>
                  <dt className={muted}>Amount</dt>
                  <dd className="tabular-nums">{formatPaiseINR(amountPaise)}</dd>
                </div>
                <div>
                  <dt className={muted}>Fee ({RAIL_FEE_BPS[form.rail]} bps)</dt>
                  <dd className="tabular-nums">{formatPaiseINR(fees.feePaise)}</dd>
                </div>
                <div>
                  <dt className={muted}>GST 18% on fee</dt>
                  <dd className="tabular-nums">{formatPaiseINR(fees.gstPaise)}</dd>
                </div>
                <div>
                  <dt className={muted}>Net to merchant</dt>
                  <dd className="font-medium tabular-nums">{formatPaiseINR(fees.netSettledPaise)}</dd>
                </div>
              </dl>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 border-t border-stone-200 px-4 py-3">
            <button type="submit" disabled={submitting} className={btnPrimary}>
              {submitting ? 'Waiting on gateway…' : `Simulate ${form.rail} payment`}
            </button>
            <button
              type="button"
              onClick={handleGenerateQr}
              disabled={form.rail !== 'UPI' || submitting}
              title={form.rail !== 'UPI' ? 'QR intents are UPI only' : undefined}
              className={btnSecondary}
            >
              <QrCode size={15} aria-hidden />
              Generate test QR
            </button>
            <span className={`${muted} ml-auto`}>
              Network: <span className="font-medium text-stone-700">{networkMode.replace('_', ' ').toLowerCase()}</span>.{' '}
              {NETWORK_HINT[networkMode]}
            </span>
          </div>
        </form>

        {qrDraft && (
          <section className={panel} aria-label="Simulated UPI QR">
            <div className={panelHeader}>
              <h2 className={sectionTitle}>Test QR · {formatPaiseINR(qrDraft.amountPaise)}</h2>
              <span className={`text-xs tabular-nums ${qrExpired ? 'text-red-700' : 'text-stone-500'}`}>
                {qrExpired
                  ? 'Expired'
                  : `Expires in ${Math.floor(qrSecondsLeft / 60)}:${String(qrSecondsLeft % 60).padStart(2, '0')}`}
              </span>
            </div>
            <div className="flex flex-col gap-4 p-4 sm:flex-row">
              <div className="relative w-fit shrink-0 border border-stone-200 bg-white p-2">
                <QRCodeSVG value={qrDraft.upiUri} size={144} className={qrExpired ? 'opacity-30' : undefined} />
                <span className="absolute inset-x-2 bottom-2 bg-amber-100 py-0.5 text-center text-[10px] font-semibold tracking-wide text-amber-900">
                  SANDBOX · DO NOT PAY
                </span>
              </div>
              <div className="min-w-0 space-y-2 text-sm">
                <p className="text-stone-700">
                  The payee <code className="font-mono text-xs">sandbox.merchant@payflow</code> doesn't exist, so a real UPI app
                  will reject this QR. Use the buttons to simulate the PSP callback.
                </p>
                <p className="break-all font-mono text-xs text-stone-500">{qrDraft.upiUri}</p>
                <p className="text-xs text-stone-500">
                  Pre-assigned UTR <span className="font-mono text-stone-700">{qrDraft.utr}</span>
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleFakeQrOutcome('SETTLED')}
                    disabled={qrExpired}
                    className="inline-flex items-center rounded-md bg-emerald-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-50"
                  >
                    Simulate paid
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFakeQrOutcome('FAILED')}
                    className="inline-flex items-center rounded-md border border-red-300 bg-white px-3 py-1.5 text-sm font-medium text-red-700 hover:bg-red-50"
                  >
                    {qrExpired ? 'Record as expired' : 'Simulate failed'}
                  </button>
                  <button type="button" onClick={() => setQrDraft(null)} className={btnGhost}>
                    Discard
                  </button>
                </div>
              </div>
            </div>
          </section>
        )}

        {result?.kind === 'blocked' && (
          <div role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-medium">Not sent: {result.check} check failed</p>
            <p className="mt-0.5">{result.message}</p>
          </div>
        )}

        {resultTx && (
          <section className={panel} aria-live="polite">
            <div className={panelHeader}>
              <h2 className={sectionTitle}>
                Last result {result?.kind === 'tx' && result.via === 'qr' ? '(QR)' : ''}
              </h2>
              <StatusBadge status={resultTx.status} />
            </div>
            <dl className="grid gap-x-6 gap-y-2 p-4 text-sm sm:grid-cols-2">
              <div className="min-w-0">
                <dt className={muted}>UTR (simulated)</dt>
                <dd className="flex items-center gap-1 font-mono">
                  <span className="truncate">{resultTx.utr}</span>
                  <CopyButton value={resultTx.utr} what="UTR" />
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={muted}>Correlation ID</dt>
                <dd className="flex items-center gap-1 font-mono">
                  <span className="truncate">{resultTx.correlationId}</span>
                  <CopyButton value={resultTx.correlationId} what="correlation ID" />
                </dd>
              </div>
              <div>
                <dt className={muted}>Amount · net</dt>
                <dd className="tabular-nums">
                  {formatPaiseINR(resultTx.amountPaise)} · {formatPaiseINR(resultTx.netSettledPaise)}
                </dd>
              </div>
              <div className="min-w-0">
                <dt className={muted}>Customer</dt>
                <dd className="truncate font-mono text-xs leading-5">{displayRef(resultTx.customerRef, maskPii)}</dd>
              </div>
              {resultTx.status === 'PENDING' && resultTx.autoSettleAt && (
                <div className="sm:col-span-2">
                  <dt className={muted}>Status poll</dt>
                  <dd className="tabular-nums text-amber-800">
                    Settles in about {Math.max(0, Math.ceil(Math.min(PENDING_POLL_DELAY_MS, Date.parse(resultTx.autoSettleAt) - now) / 1000))} s. Settling it by
                    hand from the ledger cancels the poll.
                  </dd>
                </div>
              )}
              {resultTx.failureReason && resultTx.status === 'FAILED' && (
                <div className="sm:col-span-2">
                  <dt className={muted}>Failure</dt>
                  <dd className="text-red-700">{resultTx.failureReason}</dd>
                </div>
              )}
            </dl>
            {onViewInLedger && (
              <div className="border-t border-stone-200 px-4 py-2.5">
                <button type="button" onClick={() => onViewInLedger(resultTx.id)} className="text-sm font-medium text-ink-700 hover:underline">
                  Open in ledger →
                </button>
              </div>
            )}
          </section>
        )}
      </div>

      <aside className="space-y-5">
        <section className={panel}>
          <div className={panelHeader}>
            <h2 className={sectionTitle}>Test scenarios</h2>
          </div>
          <p className="px-4 pt-3 text-xs text-stone-500">Each one fills the form and runs it once.</p>
          <ul className="p-2">
            {PRESETS.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onClick={() => applyPreset(p)}
                  disabled={submitting}
                  className={`w-full rounded px-2 py-2 text-left hover:bg-stone-100 disabled:opacity-50 ${
                    activePreset === p.id ? 'bg-stone-100' : ''
                  }`}
                >
                  <span className="block text-sm font-medium text-stone-900">{p.label}</span>
                  <span className="block text-xs text-stone-500">{p.expect}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-md border border-stone-200 bg-stone-100/60 p-4 text-xs leading-relaxed text-stone-600">
          <p className="font-medium text-stone-800">How it works</p>
          <p className="mt-1">
            Amounts are parsed straight into integer paise, so there is no floating point. Rail limits, VPA, IFSC and Luhn checks
            run before anything is recorded. Every status change goes through the state machine and emits a webhook you can
            inspect and replay.
          </p>
        </section>
      </aside>
    </div>
  );
}
