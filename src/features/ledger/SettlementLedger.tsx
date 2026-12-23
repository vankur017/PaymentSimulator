import { useCallback, useMemo, useState } from 'react';
import Papa from 'papaparse';
import { ChevronRight, Download, Search } from 'lucide-react';
import {
  GATEWAY_LABEL,
  PAYMENT_RAILS,
  PAYMENT_STATUSES,
  type PaymentRail,
  type PaymentStatus,
  type TransactionRecord,
} from '../../types/payment';
import { usePayFlowStore } from '../../store/usePayFlowStore';
import { formatPaiseINR, paiseToRupeeString, sumPaise } from '../../lib/money';
import { formatIst, todayStamp } from '../../lib/format';
import { displayRef } from '../../lib/pii';
import { downloadTextFile } from '../../lib/csv';
import { toast } from '../../lib/toast';
import { StatusBadge } from '../../components/StatusBadge';
import {
  btnSecondary,
  input,
  muted,
  panel,
  panelHeader,
  sectionTitle,
  select,
  STATUS_LABEL,
  td,
  tdNum,
  th,
  thNum,
} from '../../components/ui';
import { RailVolumeChart } from './RailVolumeChart';
import { TransactionDrawer } from './TransactionDrawer';

interface SettlementLedgerProps {
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}

export function SettlementLedger({ selectedId, onSelect }: SettlementLedgerProps) {
  const transactions = usePayFlowStore((s) => s.transactions);
  const maskPii = usePayFlowStore((s) => s.maskPii);

  const [query, setQuery] = useState('');
  const [rail, setRail] = useState<PaymentRail | 'ALL'>('ALL');
  const [status, setStatus] = useState<PaymentStatus | 'ALL'>('ALL');

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return transactions
      .filter((t) => rail === 'ALL' || t.rail === rail)
      .filter((t) => status === 'ALL' || t.status === status)
      .filter((t) => {
        if (!q) return true;
        const haystack = [t.utr, t.id, t.correlationId, GATEWAY_LABEL[t.gateway], displayRef(t.customerRef, maskPii)]
          .join(' ')
          .toLowerCase();
        return haystack.includes(q);
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [transactions, query, rail, status, maskPii]);

  const kpis = useMemo(() => {
    const settled = rows.filter((t) => t.status === 'SETTLED');
    const pending = rows.filter((t) => t.status === 'PENDING');
    return {
      gross: sumPaise(settled.map((t) => t.amountPaise)),
      fees: sumPaise(settled.map((t) => t.feePaise)),
      gst: sumPaise(settled.map((t) => t.gstPaise)),
      net: sumPaise(settled.map((t) => t.netSettledPaise)),
      settledCount: settled.length,
      pendingCount: pending.length,
      pendingAmount: sumPaise(pending.map((t) => t.amountPaise)),
    };
  }, [rows]);

  const selected = selectedId ? transactions.find((t) => t.id === selectedId) : undefined;
  const closeDrawer = useCallback(() => onSelect(null), [onSelect]);
  const filtered = query !== '' || rail !== 'ALL' || status !== 'ALL';

  const exportCsv = () => {
    const csv = Papa.unparse(
      rows.map((t: TransactionRecord) => ({
        transaction_id: t.id,
        utr: t.utr,
        created_at: t.createdAt,
        rail: t.rail,
        gateway: t.gateway,
        status: t.status,
        amount_inr: paiseToRupeeString(t.amountPaise),
        fee_inr: paiseToRupeeString(t.feePaise),
        gst_inr: paiseToRupeeString(t.gstPaise),
        net_inr: paiseToRupeeString(t.netSettledPaise),
        customer_ref: displayRef(t.customerRef, maskPii),
        correlation_id: t.correlationId,
        settlement_batch: t.settlementBatch ?? '',
        simulated: 'true',
      }))
    );
    downloadTextFile(`payflow-ledger-${todayStamp()}.csv`, csv);
    toast({
      tone: 'info',
      title: `Exported ${rows.length} rows`,
      detail: maskPii ? 'Customer refs are masked in the file.' : 'Customer refs are unmasked in the file.',
    });
  };

  return (
    <div className="space-y-5">
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-stone-200 bg-stone-200 lg:grid-cols-4">
        <Kpi label="Gross settled" value={formatPaiseINR(kpis.gross)} sub={`${kpis.settledCount} payments`} />
        <Kpi label="Fees + GST" value={formatPaiseINR(kpis.fees + kpis.gst)} sub={`${formatPaiseINR(kpis.fees)} fee · ${formatPaiseINR(kpis.gst)} GST`} />
        <Kpi label="Net settled" value={formatPaiseINR(kpis.net)} sub="Gross minus fees and GST" />
        <Kpi
          label="Pending"
          value={String(kpis.pendingCount)}
          sub={kpis.pendingCount ? `${formatPaiseINR(kpis.pendingAmount)} awaiting confirmation` : 'Nothing waiting'}
          warn={kpis.pendingCount > 0}
        />
      </section>

      <section className={panel}>
        <div className={panelHeader}>
          <h2 className={sectionTitle}>Volume by rail</h2>
          <span className={muted}>{filtered ? 'Current filter' : 'All transactions'} · gross amount by status</span>
        </div>
        <div className="px-2 py-3">
          <RailVolumeChart transactions={rows} />
        </div>
      </section>

      <section className={panel}>
        <div className={`${panelHeader} gap-3`}>
          <div className="flex flex-1 flex-wrap items-end gap-2">
            <label className="relative min-w-52 flex-1 sm:max-w-xs">
              <span className="sr-only">Search transactions</span>
              <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 mt-0.5 -translate-y-1/2 text-stone-400" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="UTR, ID, correlation, customer"
                className={`${input} pl-8`}
              />
            </label>
            <label className="w-32">
              <span className="sr-only">Rail</span>
              <select value={rail} onChange={(e) => setRail(e.target.value as PaymentRail | 'ALL')} className={select}>
                <option value="ALL">All rails</option>
                {PAYMENT_RAILS.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </label>
            <label className="w-36">
              <span className="sr-only">Status</span>
              <select value={status} onChange={(e) => setStatus(e.target.value as PaymentStatus | 'ALL')} className={select}>
                <option value="ALL">All statuses</option>
                {PAYMENT_STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setRail('ALL');
                  setStatus('ALL');
                }}
                className="mb-1.5 text-sm text-stone-600 underline underline-offset-2 hover:text-stone-900"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex items-center gap-3">
            <span className={`${muted} tabular-nums`}>
              {rows.length} of {transactions.length}
            </span>
            <button type="button" onClick={exportCsv} disabled={rows.length === 0} className={btnSecondary}>
              <Download size={14} aria-hidden />
              Export CSV
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-sm">
            <thead className="border-b border-stone-200 bg-stone-50">
              <tr>
                <th className={th}>Created (IST)</th>
                <th className={th}>UTR</th>
                <th className={th}>Rail</th>
                <th className={th}>Gateway</th>
                <th className={th}>Customer</th>
                <th className={thNum}>Amount</th>
                <th className={thNum}>Net</th>
                <th className={th}>Status</th>
                <th className={th}>
                  <span className="sr-only">Open</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-3 py-8 text-center text-stone-500">
                    No transactions match. Try clearing the filters.
                  </td>
                </tr>
              )}
              {rows.map((t) => (
                <tr
                  key={t.id}
                  tabIndex={0}
                  onClick={() => onSelect(t.id)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelect(t.id);
                    }
                  }}
                  aria-label={`Open ${t.utr}`}
                  className={`cursor-pointer hover:bg-stone-50 focus-visible:bg-stone-50 ${selectedId === t.id ? 'bg-ink-50' : ''}`}
                >
                  <td className={`${td} whitespace-nowrap tabular-nums text-stone-600`}>{formatIst(t.createdAt)}</td>
                  <td className={`${td} font-mono text-xs`}>{t.utr}</td>
                  <td className={td}>{t.rail}</td>
                  <td className={`${td} text-stone-600`}>{GATEWAY_LABEL[t.gateway]}</td>
                  <td className={`${td} max-w-48 truncate font-mono text-xs text-stone-600`}>{displayRef(t.customerRef, maskPii)}</td>
                  <td className={tdNum}>{formatPaiseINR(t.amountPaise)}</td>
                  <td className={`${tdNum} text-stone-600`}>{formatPaiseINR(t.netSettledPaise)}</td>
                  <td className={td}>
                    <StatusBadge status={t.status} />
                  </td>
                  <td className={`${td} w-8 text-stone-400`}>
                    <ChevronRight size={15} aria-hidden />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {selected && <TransactionDrawer tx={selected} onClose={closeDrawer} />}
    </div>
  );
}

function Kpi({ label, value, sub, warn = false }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="min-w-0 bg-white px-4 py-3">
      <p className="text-xs text-stone-500">{label}</p>
      <p className={`mt-0.5 text-lg font-semibold tabular-nums ${warn ? 'text-amber-800' : 'text-stone-900'}`}>{value}</p>
      <p className="mt-0.5 truncate text-xs text-stone-500">{sub}</p>
    </div>
  );
}
