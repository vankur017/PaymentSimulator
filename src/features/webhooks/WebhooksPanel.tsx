import { useMemo, useState } from 'react';
import { Repeat, Search } from 'lucide-react';
import type { WebhookOutcome } from '../../types/payment';
import { usePayFlowStore } from '../../store/usePayFlowStore';
import { formatIst, formatIstFull } from '../../lib/format';
import { toast } from '../../lib/toast';
import { OutcomeBadge } from '../../components/StatusBadge';
import { CopyButton } from '../../components/CopyButton';
import { btnPrimary, input, muted, OUTCOME_LABEL, panel, panelHeader, sectionTitle, select, STATUS_LABEL, td, th } from '../../components/ui';

export function WebhooksPanel() {
  const webhooks = usePayFlowStore((s) => s.webhooks);
  const processedEventKeys = usePayFlowStore((s) => s.processedEventKeys);
  const replayWebhook = usePayFlowStore((s) => s.replayWebhook);

  const [query, setQuery] = useState('');
  const [outcome, setOutcome] = useState<WebhookOutcome | 'ALL'>('ALL');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return webhooks.filter((w) => {
      if (outcome !== 'ALL' && w.outcome !== outcome) return false;
      if (!q) return true;
      return [w.id, w.event, w.utr, w.correlationId, w.idempotencyKey].join(' ').toLowerCase().includes(q);
    });
  }, [webhooks, query, outcome]);

  const selected = webhooks.find((w) => w.id === selectedId) ?? rows[0];
  const keyProcessed = selected ? processedEventKeys.includes(selected.idempotencyKey) : false;

  const replay = () => {
    if (!selected) return;
    const result = replayWebhook(selected.id);
    if (!result) return;
    const { event, applied } = result;
    if (event.outcome === 'DUPLICATE_IGNORED') {
      toast({
        tone: 'info',
        title: 'Replay received: duplicate, ignored',
        detail: 'This idempotency key was already processed, so the receiver returned 200 and changed nothing.',
        lines: [{ label: 'Key', value: event.idempotencyKey }],
      });
    } else {
      toast({
        tone: 'success',
        title: 'Replay processed',
        detail: applied
          ? `Transaction moved to ${STATUS_LABEL[event.toStatus]}.`
          : `Key recorded. The transaction's current status doesn't allow a move to ${STATUS_LABEL[event.toStatus]}, so nothing changed.`,
        lines: [
          { label: 'Key', value: event.idempotencyKey },
          { label: 'Correlation', value: event.correlationId },
        ],
      });
    }
  };

  return (
    <div className="space-y-5">
      <p className="max-w-3xl text-sm text-stone-600">
        Simulated gateway webhooks. Each delivery has an idempotency key (<code className="font-mono text-xs">transaction:event:sequence</code>).
        The receiver keeps the keys it has processed: a replay with a known key is acknowledged and dropped. A 5xx delivery
        isn't recorded, so the first replay of it is processed. Signatures aren't verified here; see the README.
      </p>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_28rem]">
        <section className={panel}>
          <div className={`${panelHeader} gap-3`}>
            <div className="flex flex-1 flex-wrap gap-2">
              <label className="relative min-w-52 flex-1 sm:max-w-xs">
                <span className="sr-only">Search events</span>
                <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 mt-0.5 -translate-y-1/2 text-stone-400" aria-hidden />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Event, UTR, correlation, key"
                  className={`${input} pl-8`}
                />
              </label>
              <label className="w-44">
                <span className="sr-only">Outcome</span>
                <select value={outcome} onChange={(e) => setOutcome(e.target.value as WebhookOutcome | 'ALL')} className={select}>
                  <option value="ALL">All outcomes</option>
                  {(Object.keys(OUTCOME_LABEL) as WebhookOutcome[]).map((o) => (
                    <option key={o} value={o}>
                      {OUTCOME_LABEL[o]}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <span className={`${muted} tabular-nums`}>{rows.length} events</span>
          </div>

          <div className="max-h-[34rem] overflow-auto">
            <table className="w-full min-w-[40rem] text-sm">
              <thead className="sticky top-0 border-b border-stone-200 bg-stone-50">
                <tr>
                  <th className={th}>Time (IST)</th>
                  <th className={th}>Event</th>
                  <th className={th}>UTR</th>
                  <th className={th}>HTTP</th>
                  <th className={th}>Outcome</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={5} className="px-3 py-8 text-center text-stone-500">
                      No events match.
                    </td>
                  </tr>
                )}
                {rows.map((w) => (
                  <tr
                    key={w.id}
                    tabIndex={0}
                    aria-selected={selected?.id === w.id}
                    onClick={() => setSelectedId(w.id)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelectedId(w.id);
                      }
                    }}
                    className={`cursor-pointer hover:bg-stone-50 ${selected?.id === w.id ? 'bg-ink-50' : ''}`}
                  >
                    <td className={`${td} whitespace-nowrap tabular-nums text-stone-600`}>{formatIst(w.timestamp)}</td>
                    <td className={`${td} font-mono text-xs`}>
                      {w.event}
                      {w.delivery === 'REPLAY' && <span className="ml-1.5 font-sans text-stone-500">replay</span>}
                    </td>
                    <td className={`${td} font-mono text-xs text-stone-600`}>{w.utr}</td>
                    <td className={`${td} tabular-nums ${w.statusCode >= 500 ? 'text-red-700' : 'text-stone-600'}`}>{w.statusCode}</td>
                    <td className={td}>
                      <OutcomeBadge outcome={w.outcome} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className={`${panel} self-start`} aria-label="Event inspector">
          {!selected ? (
            <p className="p-4 text-sm text-stone-500">Select an event to inspect it.</p>
          ) : (
            <>
              <div className={panelHeader}>
                <h2 className={`${sectionTitle} font-mono`}>{selected.event}</h2>
                <OutcomeBadge outcome={selected.outcome} />
              </div>
              <dl className="divide-y divide-stone-100 px-4 py-2 text-sm">
                <Field k="Event ID" v={selected.id} copy="event ID" />
                <Field k="Correlation ID" v={selected.correlationId} copy="correlation ID" />
                <Field k="Idempotency key" v={selected.idempotencyKey} copy="idempotency key" />
                {selected.replayOf && <Field k="Replay of" v={selected.replayOf} />}
                <div className="grid grid-cols-[8rem_1fr] gap-3 py-1.5">
                  <dt className="text-stone-500">Received</dt>
                  <dd>{formatIstFull(selected.timestamp)}</dd>
                </div>
                <div className="grid grid-cols-[8rem_1fr] gap-3 py-1.5">
                  <dt className="text-stone-500">Receiver state</dt>
                  <dd className={keyProcessed ? 'text-stone-700' : 'text-amber-800'}>
                    {keyProcessed ? 'Key processed; a replay will be ignored' : 'Key not processed yet; a replay will be applied'}
                  </dd>
                </div>
              </dl>
              <div className="border-t border-stone-200">
                <div className="flex items-center justify-between px-4 py-2">
                  <span className="text-xs font-medium text-stone-500">Payload</span>
                  <CopyButton value={JSON.stringify(selected.payload, null, 2)} what="payload JSON" showText />
                </div>
                <pre className="max-h-80 overflow-auto bg-stone-900 px-4 py-3 font-mono text-xs leading-relaxed text-stone-100">
                  {JSON.stringify(selected.payload, null, 2)}
                </pre>
              </div>
              <div className="flex items-center gap-3 border-t border-stone-200 px-4 py-3">
                <button type="button" onClick={replay} className={btnPrimary}>
                  <Repeat size={14} aria-hidden />
                  Replay delivery
                </button>
                <span className={muted}>Sends the same key again.</span>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}

function Field({ k, v, copy }: { k: string; v: string; copy?: string }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] gap-3 py-1.5">
      <dt className="text-stone-500">{k}</dt>
      <dd className="flex min-w-0 items-center gap-1">
        <span className="truncate font-mono text-xs">{v}</span>
        {copy && <CopyButton value={v} what={copy} />}
      </dd>
    </div>
  );
}
