import * as React from 'react';
import { createPortal } from 'react-dom';
import { MoreHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

export type RowActionItem = {
  label: string;
  onClick: () => void;
  icon?: React.ReactNode;
  destructive?: boolean;
  disabled?: boolean;
};

type RowActionsMenuProps = {
  items: RowActionItem[];
  label?: string;
};

type MenuCoords = {
  top: number;
  left: number;
};

export function RowActionsMenu({ items, label = 'Open actions' }: RowActionsMenuProps) {
  const [open, setOpen] = React.useState(false);
  const [coords, setCoords] = React.useState<MenuCoords | null>(null);
  const triggerRef = React.useRef<HTMLButtonElement>(null);
  const menuRef = React.useRef<HTMLDivElement>(null);

  const updatePosition = React.useCallback(() => {
    const trigger = triggerRef.current;
    const menu = menuRef.current;
    if (!trigger || !menu) return;

    const rect = trigger.getBoundingClientRect();
    const menuWidth = Math.max(menu.offsetWidth, 160);
    const menuHeight = Math.max(menu.offsetHeight, 8);
    const gap = 6;
    const pad = 8;

    // Prefer opening directly under the trigger.
    let top = rect.bottom + gap;
    const fitsBelow = top + menuHeight <= window.innerHeight - pad;
    if (!fitsBelow) {
      top = Math.max(pad, rect.top - menuHeight - gap);
    }

    // Keep the menu's right edge flush with the trigger (action column).
    let left = rect.right - menuWidth;
    left = Math.min(left, window.innerWidth - menuWidth - pad);
    left = Math.max(pad, left);

    setCoords((prev) => {
      if (prev && prev.top === top && prev.left === left) return prev;
      return { top, left };
    });
  }, []);

  React.useLayoutEffect(() => {
    if (!open) {
      setCoords(null);
      return;
    }

    updatePosition();
    const raf = window.requestAnimationFrame(() => updatePosition());
    return () => window.cancelAnimationFrame(raf);
  }, [open, updatePosition, items.length]);

  React.useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || menuRef.current?.contains(target)) return;
      setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const onReposition = () => updatePosition();

    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onReposition);
    window.addEventListener('scroll', onReposition, true);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onReposition);
      window.removeEventListener('scroll', onReposition, true);
    };
  }, [open, updatePosition]);

  if (items.length === 0) return null;

  return (
    <>
      <Button
        ref={triggerRef}
        type="button"
        variant="ghost"
        size="icon"
        className={cn(
          'relative z-10 h-7 w-7 text-muted-foreground hover:text-foreground',
          open && 'bg-muted text-foreground'
        )}
        aria-label={label}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        <MoreHorizontal className="h-4 w-4" />
      </Button>
      {open &&
        createPortal(
          <div
            ref={menuRef}
            role="menu"
            style={{
              position: 'fixed',
              top: coords?.top ?? 0,
              left: coords?.left ?? 0,
              visibility: coords ? 'visible' : 'hidden',
              zIndex: 9999,
            }}
            className="w-max min-w-[11rem] overflow-hidden rounded-md border border-border bg-card text-foreground shadow-lg"
          >
            <div className="p-1">
              {items.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  className={cn(
                    'flex w-full items-center gap-2 whitespace-nowrap rounded-sm px-2.5 py-1.5 text-left text-xs outline-none transition-colors',
                    'hover:bg-muted focus:bg-muted disabled:pointer-events-none disabled:opacity-50',
                    item.destructive
                      ? 'text-destructive hover:bg-destructive/10 focus:bg-destructive/10'
                      : 'text-foreground'
                  )}
                  onClick={(e) => {
                    e.stopPropagation();
                    setOpen(false);
                    item.onClick();
                  }}
                >
                  {item.icon ? (
                    <span className="inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center">
                      {item.icon}
                    </span>
                  ) : null}
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          </div>,
          document.body
        )}
    </>
  );
}
