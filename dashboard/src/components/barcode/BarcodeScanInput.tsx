import * as React from 'react';
import { Barcode, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { createScanBurstDetector } from '@/lib/barcode';
import { cn } from '@/lib/utils';

export interface BarcodeScanInputProps {
  value?: string;
  onChange?: (value: string) => void;
  /** Called when Enter is pressed or a scanner burst finishes with a non-empty code. */
  onScan: (code: string) => void | Promise<void>;
  placeholder?: string;
  disabled?: boolean;
  loading?: boolean;
  autoFocus?: boolean;
  className?: string;
  inputClassName?: string;
  /** External ref to the underlying input (e.g. F2 focus). */
  inputRef?: React.Ref<HTMLInputElement>;
  /** Minimum burst length before treating Enter as a hardware scan (default 4). */
  minScanLength?: number;
  /** Clear the input after a successful scan (default true). Set false when the field holds the barcode. */
  clearOnScan?: boolean;
}

/**
 * Keyboard-wedge barcode scanner field.
 * USB scanners type digits rapidly and send Enter — we submit on Enter and
 * optionally clear after a successful scan callback.
 */
export function BarcodeScanInput({
  value: controlledValue,
  onChange,
  onScan,
  placeholder = 'Scan barcode or type SKU, then Enter…',
  disabled,
  loading,
  autoFocus,
  className,
  inputClassName,
  inputRef: externalRef,
  minScanLength = 4,
  clearOnScan = true,
}: BarcodeScanInputProps) {
  const [internal, setInternal] = React.useState('');
  const isControlled = controlledValue !== undefined;
  const value = isControlled ? controlledValue : internal;
  const localRef = React.useRef<HTMLInputElement | null>(null);
  const burst = React.useRef(createScanBurstDetector());
  const [pending, setPending] = React.useState(false);

  const setRefs = React.useCallback(
    (node: HTMLInputElement | null) => {
      localRef.current = node;
      if (!externalRef) return;
      if (typeof externalRef === 'function') {
        externalRef(node);
        return;
      }
      // MutableRefObject and legacy RefObject both expose `.current`.
      const mutable = externalRef as { current: HTMLInputElement | null };
      mutable.current = node;
    },
    [externalRef]
  );

  const setValue = (next: string) => {
    if (!isControlled) setInternal(next);
    onChange?.(next);
  };

  const submit = async (raw: string) => {
    const code = raw.trim();
    if (!code || disabled || loading || pending) return;
    setPending(true);
    try {
      await onScan(code);
      if (clearOnScan) setValue('');
      burst.current.reset();
      requestAnimationFrame(() => localRef.current?.focus());
    } finally {
      setPending(false);
    }
  };

  return (
    <form
      className={cn('relative flex-1 min-w-[200px]', className)}
      onSubmit={(e) => {
        e.preventDefault();
        void submit(value);
      }}
    >
      <Barcode className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-emerald-600" />
      <Input
        ref={setRefs}
        value={value}
        disabled={disabled || loading || pending}
        autoFocus={autoFocus}
        autoComplete="off"
        spellCheck={false}
        className={cn('pl-8 font-mono pr-8', inputClassName)}
        placeholder={placeholder}
        onChange={(e) => {
          burst.current.noteKey();
          setValue(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          // Always submit on Enter (scanner or manual).
          e.preventDefault();
          const code = value.trim();
          if (code.length >= minScanLength || burst.current.length >= minScanLength) {
            void submit(code);
          } else if (code) {
            void submit(code);
          }
        }}
      />
      {(loading || pending) && (
        <Loader2 className="absolute right-2.5 top-2.5 h-4 w-4 animate-spin text-muted-foreground" />
      )}
    </form>
  );
}
