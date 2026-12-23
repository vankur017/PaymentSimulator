import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { copyText } from '../lib/clipboard';

interface CopyButtonProps {
  value: string;
  what?: string;
  showText?: boolean;
}

export function CopyButton({ value, what = 'value', showText = false }: CopyButtonProps) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');

  useEffect(() => {
    if (state === 'idle') return;
    const t = setTimeout(() => setState('idle'), 1500);
    return () => clearTimeout(t);
  }, [state]);

  const text = state === 'copied' ? 'Copied' : state === 'failed' ? 'Copy failed' : 'Copy';

  return (
    <button
      type="button"
      onClick={async () => setState((await copyText(value)) ? 'copied' : 'failed')}
      aria-label={`Copy ${what}`}
      title={`Copy ${what}`}
      className="inline-flex shrink-0 items-center gap-1 rounded px-1 py-0.5 text-xs text-stone-500 hover:bg-stone-100 hover:text-stone-900"
    >
      {state === 'copied' ? <Check size={13} aria-hidden /> : <Copy size={13} aria-hidden />}
      {showText ? <span>{text}</span> : <span className="sr-only" aria-live="polite">{state === 'idle' ? '' : text}</span>}
    </button>
  );
}
