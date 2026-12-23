import { X } from 'lucide-react';
import { useToastStore, type ToastTone } from '../lib/toast';

const TONE: Record<ToastTone, string> = {
  success: 'border-l-emerald-600',
  error: 'border-l-red-600',
  warning: 'border-l-amber-500',
  info: 'border-l-ink-600',
};

export function Toaster() {
  const toasts = useToastStore((s) => s.toasts);
  const dismiss = useToastStore((s) => s.dismiss);

  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 bottom-3 z-50 flex flex-col items-stretch gap-2 sm:inset-x-auto sm:right-4 sm:w-96"
    >
      {toasts.map((t) => (
        <div
          key={t.id}
          role={t.tone === 'error' ? 'alert' : 'status'}
          className={`pointer-events-auto rounded-md border border-l-4 border-stone-200 bg-white px-3 py-2.5 text-sm shadow-sm ${TONE[t.tone]}`}
        >
          <div className="flex items-start justify-between gap-3">
            <p className="font-medium text-stone-900">{t.title}</p>
            <button
              type="button"
              onClick={() => dismiss(t.id)}
              aria-label="Dismiss notification"
              className="-mr-1 rounded p-0.5 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
            >
              <X size={14} aria-hidden />
            </button>
          </div>
          {t.detail && <p className="mt-0.5 text-stone-600">{t.detail}</p>}
          {t.lines && t.lines.length > 0 && (
            <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
              {t.lines.map((line) => (
                <div key={line.label} className="contents">
                  <dt className="text-stone-500">{line.label}</dt>
                  <dd className="truncate font-mono text-stone-800">{line.value}</dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      ))}
    </div>
  );
}
