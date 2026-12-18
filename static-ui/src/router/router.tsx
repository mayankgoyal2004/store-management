import { createRootRoute, createRoute, createRouter, Outlet } from '@tanstack/react-router';
import { AppShell } from '@/components/layout/AppShell';
import { DashboardPage } from '@/pages/DashboardPage';
import { PosTerminalPage } from '@/pages/PosTerminalPage';
import { ProductsPage } from '@/pages/ProductsPage';
import { CatalogMetaPage } from '@/pages/CatalogMetaPage';
import { InventoryPage } from '@/pages/InventoryPage';
import { StockTransfersPage } from '@/pages/StockTransfersPage';
import { ProcurementPage } from '@/pages/ProcurementPage';
import { SalesReturnsPage } from '@/pages/SalesReturnsPage';
import { CustomersOffersPage } from '@/pages/CustomersOffersPage';
import { StoresStaffPage } from '@/pages/StoresStaffPage';
import { FinanceReportsPage } from '@/pages/FinanceReportsPage';
import { AdminPage } from '@/pages/AdminPage';

const rootRoute = createRootRoute({
  component: () => (
    <AppShell>
      <Outlet />
    </AppShell>
  ),
});

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/', component: DashboardPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/pos', component: PosTerminalPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/products', component: ProductsPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/catalog', component: CatalogMetaPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/inventory', component: () => <InventoryPage initialTab="stock" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/batches', component: () => <InventoryPage initialTab="batches" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/ledger', component: () => <InventoryPage initialTab="ledger" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/transfers', component: StockTransfersPage }),
  createRoute({ getParentRoute: () => rootRoute, path: '/procurement', component: () => <ProcurementPage initialTab="po" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/suppliers', component: () => <ProcurementPage initialTab="suppliers" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/sales', component: () => <SalesReturnsPage initialTab="sales" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/returns', component: () => <SalesReturnsPage initialTab="returns" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/customers', component: () => <CustomersOffersPage initialTab="customers" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/offers', component: () => <CustomersOffersPage initialTab="offers" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/stores', component: () => <StoresStaffPage initialTab="stores" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/staff', component: () => <StoresStaffPage initialTab="staff" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/finance', component: () => <FinanceReportsPage initialTab="finance" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/reports', component: () => <FinanceReportsPage initialTab="reports" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/notifications', component: () => <AdminPage initialTab="notifications" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/audit', component: () => <AdminPage initialTab="audit" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/settings', component: () => <AdminPage initialTab="settings" /> }),
  createRoute({ getParentRoute: () => rootRoute, path: '/admin', component: () => <AdminPage initialTab="settings" /> }),
]);

export const router = createRouter({ routeTree });
