import * as React from 'react';
import { cn } from '@/lib/utils';

export function VegBadge({
  isVeg = true,
  showLabel = false,
  className,
}: {
  isVeg?: boolean;
  showLabel?: boolean;
  className?: string;
}) {
  return (
    <span
      className={cn('inline-flex items-center gap-1 shrink-0', className)}
      title={isVeg ? 'Vegetarian' : 'Non-Vegetarian'}
    >
      <span
        className={cn(
          'inline-flex h-3.5 w-3.5 items-center justify-center rounded-[3px] border',
          isVeg
            ? 'border-emerald-600 dark:border-emerald-500'
            : 'border-red-600 dark:border-red-500'
        )}
      >
        <span
          className={cn(
            'h-1.5 w-1.5 rounded-full',
            isVeg ? 'bg-emerald-600 dark:bg-emerald-500' : 'bg-red-600 dark:bg-red-500'
          )}
        />
      </span>
      {showLabel ? (
        <span
          className={cn(
            'text-[10px] font-medium',
            isVeg ? 'text-emerald-700 dark:text-emerald-400' : 'text-red-700 dark:text-red-400'
          )}
        >
          {isVeg ? 'Veg' : 'Non-Veg'}
        </span>
      ) : null}
    </span>
  );
}
