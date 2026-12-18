import { Store } from 'lucide-react';
import { Badge } from '@/components/ui/badge';

/** Compact hint that page data follows the header outlet filter. */
export function OutletScopeHint({
  label,
  isAllOutlets,
}: {
  label: string;
  isAllOutlets: boolean;
}) {
  return (
    <Badge tone={isAllOutlets ? 'slate' : 'emerald'} className="gap-1 font-normal normal-case">
      <Store className="h-3 w-3" />
      {label}
    </Badge>
  );
}
