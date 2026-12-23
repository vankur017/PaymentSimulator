import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { PAYMENT_RAILS, type TransactionRecord } from '../../types/payment';
import { formatPaiseCompact, formatPaiseINR } from '../../lib/money';
import { CHART_COLORS } from '../../components/ui';

interface RailRow {
  rail: string;
  SETTLED: number;
  PENDING: number;
  FAILED: number;
  REFUNDED: number;
}

const SERIES = [
  { key: 'SETTLED', label: 'Settled' },
  { key: 'PENDING', label: 'Pending' },
  { key: 'FAILED', label: 'Failed' },
  { key: 'REFUNDED', label: 'Refunded' },
] as const;

export function RailVolumeChart({ transactions }: { transactions: TransactionRecord[] }) {
  const data: RailRow[] = PAYMENT_RAILS.map((rail) => {
    const row: RailRow = { rail, SETTLED: 0, PENDING: 0, FAILED: 0, REFUNDED: 0 };
    for (const t of transactions) {
      if (t.rail !== rail || t.status === 'INITIATED') continue;
      row[t.status] += t.amountPaise;
    }
    return row;
  });

  const hasData = data.some((d) => d.SETTLED + d.PENDING + d.FAILED + d.REFUNDED > 0);

  if (!hasData) {
    return <p className="flex h-56 items-center justify-center text-sm text-stone-500">No volume for the current filter.</p>;
  }

  return (
    <div className="h-56 w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 8 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} stroke="#e7e5e4" />
          <XAxis dataKey="rail" tickLine={false} axisLine={{ stroke: '#d6d3d1' }} tick={{ fontSize: 12, fill: '#57534e' }} />
          <YAxis
            tickFormatter={(v) => formatPaiseCompact(Number(v))}
            tickLine={false}
            axisLine={false}
            width={64}
            tick={{ fontSize: 11, fill: '#78716c' }}
          />
          <Tooltip
            cursor={{ fill: '#f5f5f4' }}
            formatter={(value) => formatPaiseINR(Number(value ?? 0))}
            contentStyle={{ borderRadius: 4, borderColor: '#d6d3d1', fontSize: 12 }}
          />
          <Legend iconType="square" iconSize={9} wrapperStyle={{ fontSize: 12 }} />
          {SERIES.map((s) => (
            <Bar key={s.key} dataKey={s.key} name={s.label} stackId="volume" fill={CHART_COLORS[s.key]} isAnimationActive={false} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
