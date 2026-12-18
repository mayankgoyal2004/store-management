import * as React from 'react';
import { cn } from '@/lib/utils';

type Tone = 'default' | 'emerald' | 'amber' | 'red' | 'blue' | 'slate';

const toneMap: Record<Tone, string> = {
  default: 'bg-secondary text-secondary-foreground border-border',
  emerald: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
  amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
  red: 'bg-red-500/10 text-red-700 dark:text-red-400 border-red-500/20',
  blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20',
  slate: 'bg-slate-500/10 text-slate-700 dark:text-slate-300 border-slate-500/20',
};

export function Badge({
  tone = 'default',
  className,
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded border px-1.5 py-0.5 text-[11px] font-medium leading-none',
        toneMap[tone],
        className
      )}
      {...props}
    />
  );
}
