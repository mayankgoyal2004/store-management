import { createRootRoute, createRoute, createRouter, Navigate, Outlet } from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPage } from '@/pages/DashboardPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { CatalogMetaPage } from '@/pages/CatalogMetaPage';
import { ProcurementPage } from '@/pages/ProcurementPage';
import { CustomersOffersPage } from '@/pages/CustomersOffersPage';
import { StoresStaffPage } from '@/pages/StoresStaffPage';
import { RolesPermissionsPage } from '@/pages/RolesPermissionsPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { AdminPage } from '@/pages/AdminPage';
import { PosTerminalPage } from '@/pages/PosTerminalPage';
import { CafeMenuPage } from '@/pages/CafeMenuPage';
import { CafeCounterPage } from '@/pages/CafeCounterPage';
import { SalesReturnsPage } from '@/pages/SalesReturnsPage';
import { FinanceReportsPage } from '@/pages/FinanceReportsPage';
import { LoginPage } from '@/pages/LoginPage';
import { useErpStore } from '@/store/useErpStore';

function Guarded({
  requiredPerms,
  children,
}: {
  requiredPerms: string[];
  children: JSX.Element;
}) {
  const { authStatus, hasApiPermission } = useErpStore();
  if (authStatus !== 'authenticated') return children;
  const allowed = requiredPerms.some((p) => hasApiPermission(p));
  if (!allowed) {
    return <Navigate to="/" replace />;
  }
  return children;
}

const rootRoute = createRootRoute({
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/login', component: LoginPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: DashboardPage }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/products',
    component: () => (
      <Guarded requiredPerms={['PRODUCT:READ']}>
        <ProductsPage />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/catalog',
    component: () => (
      <Guarded requiredPerms={['CATEGORY:READ', 'BRAND:READ']}>
        <CatalogMetaPage />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/procurement',
    component: () => (
      <Guarded requiredPerms={['SUPPLIER:READ', 'STOCK:CREATE', 'PRODUCT:READ']}>
        <ProcurementPage initialTab="po" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/suppliers',
    component: () => (
      <Guarded requiredPerms={['SUPPLIER:READ']}>
        <ProcurementPage initialTab="suppliers" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/customers',
    component: () => (
      <Guarded requiredPerms={['CUSTOMER:READ']}>
        <CustomersOffersPage initialTab="customers" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/offers',
    component: () => (
      <Guarded requiredPerms={['OFFER:READ']}>
        <CustomersOffersPage initialTab="offers" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/stores',
    component: () => (
      <Guarded requiredPerms={['STORE:READ']}>
        <StoresStaffPage initialTab="stores" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/staff',
    component: () => (
      <Guarded requiredPerms={['EMPLOYEE:READ', 'SHIFT:READ', 'ROLE:READ']}>
        <StoresStaffPage initialTab="staff" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/roles',
    component: () => (
      <Guarded requiredPerms={['ROLE:READ']}>
        <RolesPermissionsPage />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/counters',
    component: () => (
      <Guarded requiredPerms={['POS_REGISTER:READ']}>
        <StoresStaffPage initialTab="counters" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/inventory',
    component: () => (
      <Guarded requiredPerms={['STOCK:READ']}>
        <InventoryPage initialTab="stock" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/batches',
    component: () => (
      <Guarded requiredPerms={['STOCK:READ']}>
        <InventoryPage initialTab="batches" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/ledger',
    component: () => (
      <Guarded requiredPerms={['STOCK:READ']}>
        <InventoryPage initialTab="ledger" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/finance',
    component: () => (
      <Guarded requiredPerms={['REPORT:READ', 'SALE:READ']}>
        <FinanceReportsPage initialTab="finance" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/reports',
    component: () => (
      <Guarded requiredPerms={['REPORT:READ', 'SALE:READ', 'STOCK:READ']}>
        <FinanceReportsPage initialTab="reports" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/audit',
    component: () => (
      <Guarded requiredPerms={['AUDIT_LOG:READ']}>
        <AdminPage initialTab="audit" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/settings',
    component: () => (
      <Guarded requiredPerms={['SETTING:READ']}>
        <AdminPage initialTab="settings" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/pos',
    component: () => (
      <Guarded requiredPerms={['SALE:CREATE', 'POS_REGISTER:READ']}>
        <PosTerminalPage />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/cafe/menu',
    component: () => (
      <Guarded requiredPerms={['CAFE_MENU:READ']}>
        <CafeMenuPage />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/cafe/counter',
    component: () => (
      <Guarded requiredPerms={['SALE:CREATE', 'CAFE_MENU:READ']}>
        <CafeCounterPage />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/cafe/sales',
    component: () => (
      <Guarded requiredPerms={['SALE:READ']}>
        <SalesReturnsPage initialTab="sales" salesModule="CAFE" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/sales',
    component: () => (
      <Guarded requiredPerms={['SALE:READ']}>
        <SalesReturnsPage initialTab="sales" salesModule="GROCERY" />
      </Guarded>
    ),
  }),
  createRoute({
    getParentRoute: () => rootRoute,
    path: '/returns',
    component: () => (
      <Guarded requiredPerms={['RETURN:READ']}>
        <SalesReturnsPage initialTab="returns" />
      </Guarded>
    ),
  }),
]);

export const router = createRouter({
  routeTree,
  defaultNotFoundComponent: () => <Navigate to="/" replace />,
});
