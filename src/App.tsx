import { useCallback, useEffect, useState } from 'react';
import { Eye, EyeOff, RotateCcw } from 'lucide-react';
import { CheckoutPanel } from './features/checkout/CheckoutPanel';
import { SettlementLedger } from './features/ledger/SettlementLedger';
import { WebhooksPanel } from './features/webhooks/WebhooksPanel';
import { ReconciliationPanel } from './features/reconciliation/ReconciliationPanel';
import { usePayFlowStore } from './store/usePayFlowStore';
import { usePendingPoller } from './hooks/usePendingPoller';
import { Toaster } from './components/Toaster';
import { toast } from './lib/toast';
import type { NetworkMode } from './types/payment';
import { btnSecondary } from './components/ui';

type Tab = 'checkout' | 'ledger' | 'webhooks' | 'recon';

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'checkout', label: 'Checkout' },
  { id: 'ledger', label: 'Settlement ledger' },
  { id: 'webhooks', label: 'Webhooks' },
  { id: 'recon', label: 'Reconciliation' },
];

const NETWORK_OPTIONS: Array<{ value: NetworkMode; label: string }> = [
  { value: 'NORMAL', label: 'Normal' },
  { value: 'SLOW', label: 'Slow (2.5 s)' },
  { value: 'PENDING_POLL', label: 'Pending, then poll' },
  { value: 'TIMEOUT_504', label: 'Gateway timeout (504)' },
];

function isTab(value: string): value is Tab {
  return TABS.some((t) => t.id === value);
}

function readHashTab(): Tab {
  const hash = window.location.hash.replace(/^#/, '');
  return isTab(hash) ? hash : 'checkout';
}

export default function App() {
  const [tab, setTabState] = useState<Tab>(readHashTab);
  const [selectedTxId, setSelectedTxId] = useState<string | null>(null);

  const networkMode = usePayFlowStore((s) => s.networkMode);
  const setNetworkMode = usePayFlowStore((s) => s.setNetworkMode);
  const maskPii = usePayFlowStore((s) => s.maskPii);
  const toggleMaskPii = usePayFlowStore((s) => s.toggleMaskPii);
  const resetDemoData = usePayFlowStore((s) => s.resetDemoData);
  const pendingCount = usePayFlowStore((s) => s.transactions.filter((t) => t.status === 'PENDING').length);
  const failedDeliveries = usePayFlowStore((s) => s.webhooks.filter((w) => w.outcome === 'DELIVERY_FAILED').length);

  usePendingPoller();

  useEffect(() => {
    const onHash = () => setTabState(readHashTab());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const setTab = useCallback((next: Tab) => {
    setTabState(next);
    window.history.replaceState(null, '', `#${next}`);
  }, []);

  const openInLedger = useCallback(
    (txId: string) => {
      setSelectedTxId(txId);
      setTab('ledger');
    },
    [setTab]
  );

  const handleReset = () => {
    const ok = window.confirm('Reset demo data? Your test payments and webhook replays will be replaced with the seeded data set.');
    if (!ok) return;
    resetDemoData();
    setSelectedTxId(null);
    toast({ tone: 'info', title: 'Demo data reset', detail: 'Seeded ledger and webhooks restored.' });
  };

  return (
    <div className="min-h-screen">
      <div role="note" className="border-b border-amber-300 bg-amber-50 text-amber-950">
        <p className="mx-auto max-w-6xl px-4 py-2 text-sm sm:px-6">
          <strong className="font-semibold">Sandbox only.</strong> Every payment, UTR, QR code and webhook here is simulated in
          your browser. No money moves, and nothing is sent to Razorpay, Cashfree, PayU or any bank.
        </p>
      </div>

      <header className="border-b border-stone-200 bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-end justify-between gap-x-6 gap-y-3 px-4 pt-4 sm:px-6">
          <div className="pb-3">
            <h1 className="text-lg font-semibold tracking-tight text-stone-900">PayFlow Hub</h1>
            <p className="text-xs text-stone-500">Payments ops sandbox · INR · UPI, IMPS, NEFT, RTGS, cards, wallets</p>
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-3">
            <label className="flex items-center gap-2 text-xs text-stone-600">
              Network
              <select
                value={networkMode}
                onChange={(e) => setNetworkMode(e.target.value as NetworkMode)}
                className="rounded-md border border-stone-300 bg-white py-1.5 pl-2.5 pr-8 text-sm text-stone-900 focus:border-ink-600 focus:outline-none focus:ring-1 focus:ring-ink-600"
              >
                {NETWORK_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              onClick={toggleMaskPii}
              aria-pressed={maskPii}
              className={btnSecondary}
              title="Mask VPAs, account numbers and mobiles everywhere, including CSV exports"
            >
              {maskPii ? <EyeOff size={14} aria-hidden /> : <Eye size={14} aria-hidden />}
              {maskPii ? 'PII masked' : 'PII visible'}
            </button>
            <button type="button" onClick={handleReset} className={btnSecondary}>
              <RotateCcw size={14} aria-hidden />
              Reset demo data
            </button>
          </div>

          <nav className="-mb-px flex w-full gap-5 overflow-x-auto text-sm" aria-label="Sections">
            {TABS.map((t) => {
              const badge = t.id === 'ledger' ? pendingCount : t.id === 'webhooks' ? failedDeliveries : 0;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  aria-current={active ? 'page' : undefined}
                  className={`flex items-center gap-1.5 whitespace-nowrap border-b-2 pb-2.5 pt-1 ${
                    active ? 'border-ink-700 font-medium text-stone-900' : 'border-transparent text-stone-500 hover:text-stone-800'
                  }`}
                >
                  {t.label}
                  {badge > 0 && (
                    <span
                      className="rounded bg-stone-200 px-1.5 text-xs tabular-nums text-stone-700"
                      title={t.id === 'ledger' ? 'Pending payments' : 'Failed deliveries'}
                    >
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6">
        {tab === 'checkout' && <CheckoutPanel onViewInLedger={openInLedger} />}
        {tab === 'ledger' && <SettlementLedger selectedId={selectedTxId} onSelect={setSelectedTxId} />}
        {tab === 'webhooks' && <WebhooksPanel />}
        {tab === 'recon' && <ReconciliationPanel />}
      </main>

      <footer className="mx-auto max-w-6xl px-4 pb-10 text-xs text-stone-500 sm:px-6">
        Frontend-only demo. State lives in this browser's localStorage; use Reset demo data to start over.
      </footer>

      <Toaster />
    </div>
  );
}
