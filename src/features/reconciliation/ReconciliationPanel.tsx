import { useRef, useState } from 'react';
import type { ChangeEvent } from 'react';
import Papa from 'papaparse';
import { Download, Play, Upload } from 'lucide-react';
import type { TransactionRecord } from '../../types/payment';
import { usePayFlowStore } from '../../store/usePayFlowStore';
import { formatPaiseINR, paiseToRupeeString, parseRupeesToPaise } from '../../lib/money';
import { istDateIso } from '../../lib/format';
import { downloadTextFile } from '../../lib/csv';
import { toast } from '../../lib/toast';
import { btnPrimary, btnSecondary, muted, panel, panelHeader, sectionTitle, td, tdNum, th, thNum } from '../../components/ui';

interface BankRow {
  utr?: string;
  amount_inr?: string;
  value_date?: string;
  narration?: string;
}

type ReconStatus = 'MATCHED' | 'AMOUNT_MISMATCH' | 'MISSING_IN_LEDGER' | 'MISSING_IN_BANK';

interface ReconLine {
  utr: string;
  status: ReconStatus;
  ledgerPaise: number | null;
  bankPaise: number | null;
  note?: string;
}

interface ReconReport {
  source: string;
  bankRowCount: number;
  ledgerSettledCount: number;
  lines: ReconLine[];
}

const STATUS_TEXT: Record<ReconStatus, string> = {
  MATCHED: 'Matched',
  AMOUNT_MISMATCH: 'Amount mismatch',
  MISSING_IN_LEDGER: 'Missing in ledger',
  MISSING_IN_BANK: 'Missing in bank',
};

const STATUS_CLASS: Record<ReconStatus, string> = {
  MATCHED: 'text-emerald-800',
  AMOUNT_MISMATCH: 'text-red-700',
  MISSING_IN_LEDGER: 'text-amber-800',
  MISSING_IN_BANK: 'text-amber-800',
};

const ORDER: Record<ReconStatus, number> = { AMOUNT_MISMATCH: 0, MISSING_IN_LEDGER: 1, MISSING_IN_BANK: 2, MATCHED: 3 };

const SAMPLE_FILENAME = 'sample-bank-statement.csv';
const UNKNOWN_UTR = '699900112233';

function buildSampleBankCsv(ledger: TransactionRecord[]): string {
  const settled = ledger
    .filter((t) => t.status === 'SETTLED')
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

  const dropped = new Set([1, 4]);
  const rows: Required<BankRow>[] = [];

  settled.forEach((t, i) => {
    if (dropped.has(i)) return;
    let amountPaise = t.amountPaise;
    if (i === 2) amountPaise -= 1_000;
    if (i === 6) amountPaise += 100;
    rows.push({
      utr: t.utr,
      amount_inr: paiseToRupeeString(amountPaise),
      value_date: istDateIso(t.updatedAt),
      narration: `${t.rail} CR ${t.gateway} SANDBOX`,
    });
  });

  rows.push({
    utr: UNKNOWN_UTR,
    amount_inr: '4999.00',
    value_date: istDateIso(new Date().toISOString()),
    narration: 'IMPS CR UNKNOWN REMITTER SANDBOX',
  });

  return Papa.unparse(rows, { columns: ['utr', 'amount_inr', 'value_date', 'narration'] });
}

function reconcile(bankRows: BankRow[], ledger: TransactionRecord[], source: string): ReconReport {
  const ledgerByUtr = new Map(ledger.map((t) => [t.utr, t]));
  const seen = new Set<string>();
  const lines: ReconLine[] = [];

  for (const row of bankRows) {
    const utr = row.utr?.trim();
    if (!utr) continue;
    const bankPaise = parseRupeesToPaise(row.amount_inr ?? '');
    const match = ledgerByUtr.get(utr);
    const duplicate = seen.has(utr);
    seen.add(utr);

    if (!match) {
      lines.push({ utr, status: 'MISSING_IN_LEDGER', ledgerPaise: null, bankPaise, note: duplicate ? 'Repeated in bank file' : undefined });
      continue;
    }
    const notes: string[] = [];
    if (duplicate) notes.push('Repeated in bank file');
    if (match.status !== 'SETTLED') notes.push(`Ledger status is ${match.status.toLowerCase()}`);
    if (bankPaise === null) notes.push(`Unreadable amount "${row.amount_inr ?? ''}"`);

    lines.push({
      utr,
      status: bankPaise === match.amountPaise ? 'MATCHED' : 'AMOUNT_MISMATCH',
      ledgerPaise: match.amountPaise,
      bankPaise,
      note: notes.length ? notes.join('; ') : undefined,
    });
  }

  const settled = ledger.filter((t) => t.status === 'SETTLED');
  for (const t of settled) {
    if (!seen.has(t.utr)) {
      lines.push({ utr: t.utr, status: 'MISSING_IN_BANK', ledgerPaise: t.amountPaise, bankPaise: null });
    }
  }

  lines.sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  return { source, bankRowCount: bankRows.length, ledgerSettledCount: settled.length, lines };
}

export function ReconciliationPanel() {
  const transactions = usePayFlowStore((s) => s.transactions);
  const [report, setReport] = useState<ReconReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const handleRows = (rows: BankRow[], fields: string[] | undefined, source: string) => {
    if (!fields?.includes('utr') || !fields.includes('amount_inr')) {
      setReport(null);
      setError(`"${source}" needs a header row with utr and amount_inr columns. Found: ${fields?.join(', ') || 'nothing'}.`);
      return;
    }
    setError(null);
    const next = reconcile(rows, transactions, source);
    setReport(next);
    const issues = next.lines.filter((l) => l.status !== 'MATCHED').length;
    toast({
      tone: issues ? 'warning' : 'success',
      title: issues ? `${issues} exceptions in ${source}` : `${source}: everything matched`,
    });
  };

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    Papa.parse<BankRow>(file, {
      header: true,
      skipEmptyLines: true,
      transformHeader: (h) => h.trim().toLowerCase(),
      complete: (results) => handleRows(results.data, results.meta.fields, file.name),
      error: (err) => setError(`Couldn't read ${file.name}: ${err.message}`),
    });
    e.target.value = '';
  };

  const downloadSample = () => {
    downloadTextFile(SAMPLE_FILENAME, buildSampleBankCsv(transactions));
    toast({
      tone: 'info',
      title: 'Sample bank CSV downloaded',
      detail: 'Built from your current ledger with 2 amount mismatches, 2 dropped rows and 1 unknown UTR.',
    });
  };

  const checkSample = () => {
    const parsed = Papa.parse<BankRow>(buildSampleBankCsv(transactions), { header: true, skipEmptyLines: true });
    handleRows(parsed.data, parsed.meta.fields, SAMPLE_FILENAME);
  };

  const counts = report
    ? (Object.keys(STATUS_TEXT) as ReconStatus[]).map((s) => ({
        status: s,
        count: report.lines.filter((l) => l.status === s).length,
      }))
    : [];

  return (
    <div className="space-y-5">
      <section className={panel}>
        <div className={panelHeader}>
          <h2 className={sectionTitle}>Bank statement reconciliation</h2>
          <span className={muted}>Runs in the browser. Files aren't uploaded anywhere.</span>
        </div>
        <div className="space-y-3 p-4 text-sm">
          <p className="max-w-3xl text-stone-600">
            Matches each bank credit to a ledger row by UTR and compares gross amounts in paise. Settled ledger rows with no bank
            credit are listed as missing in bank. The CSV needs <code className="font-mono text-xs">utr</code> and{' '}
            <code className="font-mono text-xs">amount_inr</code> columns; <code className="font-mono text-xs">value_date</code>{' '}
            and <code className="font-mono text-xs">narration</code> are optional.
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={downloadSample} className={btnSecondary}>
              <Download size={14} aria-hidden />
              Download sample bank CSV (with mismatches)
            </button>
            <button type="button" onClick={checkSample} className={btnSecondary}>
              <Play size={14} aria-hidden />
              Check the sample now
            </button>
            <span className="mx-1 hidden h-5 w-px bg-stone-300 sm:block" aria-hidden />
            <button type="button" onClick={() => fileRef.current?.click()} className={btnPrimary}>
              <Upload size={14} aria-hidden />
              Upload bank CSV
            </button>
            <input ref={fileRef} type="file" accept=".csv,text/csv" onChange={handleFileChange} className="sr-only" tabIndex={-1} />
          </div>
          {error && (
            <p role="alert" className="rounded border border-red-200 bg-red-50 px-3 py-2 text-red-800">
              {error}
            </p>
          )}
        </div>
      </section>

      {report && (
        <section className={panel}>
          <div className={panelHeader}>
            <h2 className={sectionTitle}>Result: {report.source}</h2>
            <span className={`${muted} tabular-nums`}>
              {report.bankRowCount} bank rows vs {report.ledgerSettledCount} settled ledger rows
            </span>
          </div>
          <div className="grid grid-cols-2 gap-px border-b border-stone-200 bg-stone-200 sm:grid-cols-4">
            {counts.map((c) => (
              <div key={c.status} className="bg-white px-4 py-2.5">
                <p className="text-xs text-stone-500">{STATUS_TEXT[c.status]}</p>
                <p className={`text-lg font-semibold tabular-nums ${c.count && c.status !== 'MATCHED' ? STATUS_CLASS[c.status] : 'text-stone-900'}`}>
                  {c.count}
                </p>
              </div>
            ))}
          </div>
          <div className="max-h-[30rem] overflow-auto">
            <table className="w-full min-w-[44rem] text-sm">
              <thead className="sticky top-0 border-b border-stone-200 bg-stone-50">
                <tr>
                  <th className={th}>UTR</th>
                  <th className={th}>Result</th>
                  <th className={thNum}>Ledger</th>
                  <th className={thNum}>Bank</th>
                  <th className={thNum}>Difference</th>
                  <th className={th}>Note</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {report.lines.map((l, i) => {
                  const diff = l.ledgerPaise !== null && l.bankPaise !== null ? l.bankPaise - l.ledgerPaise : null;
                  return (
                    <tr key={`${l.utr}-${i}`}>
                      <td className={`${td} font-mono text-xs`}>{l.utr}</td>
                      <td className={`${td} whitespace-nowrap ${STATUS_CLASS[l.status]}`}>{STATUS_TEXT[l.status]}</td>
                      <td className={tdNum}>{l.ledgerPaise === null ? '—' : formatPaiseINR(l.ledgerPaise)}</td>
                      <td className={tdNum}>{l.bankPaise === null ? '—' : formatPaiseINR(l.bankPaise)}</td>
                      <td className={`${tdNum} ${diff ? 'text-red-700' : 'text-stone-400'}`}>
                        {diff === null ? '—' : diff === 0 ? '0' : `${diff > 0 ? '+' : '−'}${formatPaiseINR(Math.abs(diff))}`}
                      </td>
                      <td className={`${td} text-xs text-stone-500`}>{l.note ?? ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
