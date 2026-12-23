import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { X } from 'lucide-react';
import type { PaymentStatus, TransactionRecord } from '../../types/payment';
import { GATEWAY_LABEL } from '../../types/payment';
import { usePayFlowStore } from '../../store/usePayFlowStore';
import { allowedNextStatuses, canTransition } from '../../lib/webhookSimulator';
import { formatPaiseINR } from '../../lib/money';
import { formatIstFull } from '../../lib/format';
import { displayRef } from '../../lib/pii';
import { toast } from '../../lib/toast';
import { OutcomeBadge, StatusBadge } from '../../components/StatusBadge';
import { CopyButton } from '../../components/CopyButton';
import { btnDanger, btnPrimary, btnSecondary, muted, STATUS_LABEL } from '../../components/ui';

interface Action {
  to: PaymentStatus;
  label: string;
  className: string;
}

const ACTIONS: Action[] = [
  { to: 'SETTLED', label: 'Settle', className: btnPrimary },
  { to: 'FAILED', label: 'Mark failed', className: btnSecondary },
  { to: 'PENDING', label: 'Retry (back to pending)', className: btnSecondary },
  { to: 'REFUNDED', label: 'Refund', className: btnDanger },
];

interface DrawerProps {
  tx: TransactionRecord;
  onClose: () => void;
}

export function TransactionDrawer({ tx, onClose }: DrawerProps) {
  const maskPii = usePayFlowStore((s) => s.maskPii);
  const webhooks = usePayFlowStore((s) => s.webhooks);
  const updateTransactionStatus = usePayFlowStore((s) => s.updateTransactionStatus);
  const closeRef = useRef<HTMLButtonElement>(null);
  const onCloseRef = useRef(onClose);

  useEffect(() => {
    onCloseRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCloseRef.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previouslyFocused?.focus();
    };
  }, []);

  const events = webhooks
    .filter((w) => w.transactionId === tx.id)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));

  const next = allowedNextStatuses(tx.status);

  const act = (to: PaymentStatus) => {
    const result = updateTransactionStatus(tx.id, to, 'manual');
    if (result.ok) {
      toast({
        tone: to === 'FAILED' ? 'warning' : 'success',
        title: `${tx.utr}: ${STATUS_LABEL[tx.status]} → ${STATUS_LABEL[to]}`,
        detail: `Emitted ${result.event.event}.`,
        lines: [{ label: 'Correlation', value: result.tx.correlationId }],
      });
    } else {
      toast({ tone: 'error', title: 'Transition rejected', detail: result.reason });
    }
  };

  const rows: Array<[string, ReactNode]> = [
    ['Transaction ID', <Mono key="id" value={tx.id} what="transaction ID" />],
    ['UTR (simulated)', <Mono key="utr" value={tx.utr} what="UTR" />],
    ['Correlation ID', <Mono key="corr" value={tx.correlationId} what="correlation ID" />],
    ['Rail · gateway', `${tx.rail} · ${GATEWAY_LABEL[tx.gateway]}`],
    ['Customer', <span key="cust" className="break-all font-mono text-xs">{displayRef(tx.customerRef, maskPii)}</span>],
    ['Created', formatIstFull(tx.createdAt)],
    ['Last update', formatIstFull(tx.updatedAt)],
    ['Settlement batch', tx.settlementBatch ?? '—'],
    ['Source', tx.origin === 'seed' ? 'Seeded demo data' : tx.origin === 'qr' ? 'Test QR' : 'Checkout'],
  ];

  return (
    <div className="fixed inset-0 z-40 flex justify-end" role="presentation">
      <div className="absolute inset-0 bg-stone-900/30" onClick={onClose} aria-hidden />
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="drawer-title"
        className="relative flex h-full w-full max-w-md flex-col border-l border-stone-300 bg-white shadow-xl"
      >
        <header className="flex items-start justify-between gap-3 border-b border-stone-200 px-5 py-4">
          <div>
            <p className={muted}>Transaction</p>
            <h2 id="drawer-title" className="mt-0.5 text-lg font-semibold tabular-nums text-stone-900">
              {formatPaiseINR(tx.amountPaise)}
            </h2>
            <div className="mt-1">
              <StatusBadge status={tx.status} />
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            aria-label="Close details"
            className="rounded p-1 text-stone-500 hover:bg-stone-100 hover:text-stone-900"
          >
            <X size={18} aria-hidden />
          </button>
        </header>

        <div className="flex-1 space-y-6 overflow-y-auto px-5 py-4 text-sm">
          {tx.failureReason && tx.status === 'FAILED' && (
            <p className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">{tx.failureReason}</p>
          )}
          {tx.status === 'PENDING' && !tx.autoSettleAt && (
            <p className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              No status poll is scheduled for this payment. Settle it, mark it failed, or replay its webhook.
            </p>
          )}

          <dl className="divide-y divide-stone-100">
            {rows.map(([k, v]) => (
              <div key={k} className="grid grid-cols-[8.5rem_1fr] gap-3 py-1.5">
                <dt className="text-stone-500">{k}</dt>
                <dd className="min-w-0 text-stone-900">{v}</dd>
              </div>
            ))}
          </dl>

          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-stone-500">Amounts (paise-exact)</h3>
            <table className="mt-1.5 w-full text-sm">
              <tbody className="divide-y divide-stone-100">
                <tr>
                  <td className="py-1 text-stone-600">Gross</td>
                  <td className="py-1 text-right tabular-nums">{formatPaiseINR(tx.amountPaise)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-stone-600">Gateway fee</td>
                  <td className="py-1 text-right tabular-nums">− {formatPaiseINR(tx.feePaise)}</td>
                </tr>
                <tr>
                  <td className="py-1 text-stone-600">GST on fee (18%)</td>
                  <td className="py-1 text-right tabular-nums">− {formatPaiseINR(tx.gstPaise)}</td>
                </tr>
                <tr className="font-medium">
                  <td className="py-1">Net settlement</td>
                  <td className="py-1 text-right tabular-nums">{formatPaiseINR(tx.netSettledPaise)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div>
            <h3 className="text-xs font-medium uppercase tracking-wide text-stone-500">Webhook timeline</h3>
            {events.length === 0 ? (
              <p className="mt-1.5 text-stone-500">No events.</p>
            ) : (
              <ol className="mt-1.5 space-y-1.5">
                {events.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-l-2 border-stone-200 pl-3">
                    <span className="font-mono text-xs text-stone-800">{e.event}</span>
                    <span className="text-xs tabular-nums text-stone-500">HTTP {e.statusCode}</span>
                    {e.delivery === 'REPLAY' && <span className="text-xs text-stone-500">replay</span>}
                    <OutcomeBadge outcome={e.outcome} />
                    <span className="w-full text-xs text-stone-400">{formatIstFull(e.timestamp)}</span>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>

        <footer className="border-t border-stone-200 px-5 py-3">
          <p className="mb-2 text-xs text-stone-500">
            Allowed from {STATUS_LABEL[tx.status]}:{' '}
            {next.length ? next.map((s) => STATUS_LABEL[s]).join(', ') : 'none (terminal state)'}
          </p>
          <div className="flex flex-wrap gap-2">
            {ACTIONS.filter((a) => a.to !== 'PENDING' || tx.status === 'FAILED').map((a) => {
              const allowed = canTransition(tx.status, a.to);
              return (
                <button
                  key={a.to}
                  type="button"
                  disabled={!allowed}
                  onClick={() => act(a.to)}
                  title={allowed ? undefined : `${STATUS_LABEL[tx.status]} → ${STATUS_LABEL[a.to]} isn't allowed`}
                  className={a.className}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </footer>
      </aside>
    </div>
  );
}

function Mono({ value, what }: { value: string; what: string }) {
  return (
    <span className="flex items-center gap-1">
      <span className="truncate font-mono text-xs">{value}</span>
      <CopyButton value={value} what={what} />
    </span>
  );
}
