import { useErpStore } from '@/store/useErpStore';

/**
 * Global header outlet filter (`activeStoreId`) → API `storeId` scope.
 * `ALL` / empty means every authorized outlet (backend omits storeId).
 */
export function useOutletScope() {
  const { activeStoreId, accessibleStores, isOrgWide, setActiveStore } = useErpStore();

  const scopedStoreId =
    activeStoreId && activeStoreId !== 'ALL' ? activeStoreId : undefined;
  const isAllOutlets = !scopedStoreId;
  const activeOutlet = scopedStoreId
    ? accessibleStores.find((s) => s.id === scopedStoreId) ?? null
    : null;
  const showOutletSwitcher = isOrgWide || accessibleStores.length > 1;

  const scopeLabel = activeOutlet
    ? `${activeOutlet.name} (${activeOutlet.code})`
    : isOrgWide
      ? `All outlets (${accessibleStores.length})`
      : accessibleStores.length > 1
        ? `All assigned (${accessibleStores.length})`
        : accessibleStores[0]
          ? `${accessibleStores[0].name} (${accessibleStores[0].code})`
          : 'No outlet';

  return {
    scopedStoreId,
    isAllOutlets,
    activeOutlet,
    accessibleStores,
    isOrgWide,
    showOutletSwitcher,
    scopeLabel,
    setActiveStore,
    activeStoreId: activeStoreId || 'ALL',
  };
}
