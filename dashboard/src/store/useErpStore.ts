import { create } from 'zustand';
import {
  AuditLog, Brand, Category, Customer, Employee, ErpDataset, Expense, HeldOrder,
  Offer, POStatus, Product, PurchaseOrder, ReturnRecord, RoleName, Sale,
  StockMovementType, StockTransfer, Store, Supplier, SystemSettings, TransferStatus,
} from '@/types/erp';
import {
  ApiAccessibleStore,
  ApiAuthRoleSummary,
  ApiAuthSessionData,
  ApiAuthUser,
  ApiOrganization,
} from '@/types/api';
import { mockApi } from '@/services/mockApi';
import { uid } from '@/lib/utils';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface ErpState {
  data: ErpDataset;
  authStatus: AuthStatus;
  authUser: ApiAuthUser | null;
  organization: ApiOrganization | null;
  isOrgWide: boolean;
  orgRoles: ApiAuthRoleSummary[];
  orgPermissions: string[];
  accessibleStores: ApiAccessibleStore[];
  activeStoreId: string; // 'ALL' (only if multi-outlet / org-wide) or storeId
  activeRole: RoleName;
  activeUser: string;
  theme: 'light' | 'dark';
  sidebarCollapsed: boolean;
  commandOpen: boolean;

  // Live Session & UI Actions
  setSession: (session: ApiAuthSessionData) => void;
  clearSession: () => void;
  patchOrganization: (patch: Partial<ApiOrganization>) => void;
  setMustChangePassword: (required: boolean) => void;
  hasApiPermission: (permissionKey: string, storeId?: string) => boolean;
  setActiveStore: (storeId: string) => void;
  setActiveRole: (role: RoleName) => void;
  toggleTheme: () => void;
  toggleSidebar: () => void;
  setCommandOpen: (open: boolean) => void;
  resetDemoData: () => void;

  // Products & Catalog
  addProduct: (p: Omit<Product, 'id' | 'createdAt'>) => { ok: boolean; error?: string };
  updateProduct: (id: string, patch: Partial<Product>) => { ok: boolean; error?: string };
  deleteProducts: (ids: string[]) => void;
  bulkImportProducts: (items: Omit<Product, 'id' | 'createdAt'>[]) => { imported: number; skipped: number };
  addCategory: (c: Omit<Category, 'id'>) => void;
  addBrand: (b: Omit<Brand, 'id'>) => void;

  // Inventory
  adjustStock: (params: {
    storeId: string;
    productId: string;
    delta: number;
    movementType: StockMovementType;
    reason: string;
    batchNumber?: string;
    mfgDate?: string;
    expiryDate?: string;
    referenceNo?: string;
  }) => { ok: boolean; error?: string };

  // POS & Sales
  completeSale: (sale: Omit<Sale, 'id' | 'invoiceNo' | 'createdAt'>) => { ok: boolean; sale?: Sale; error?: string };
  holdOrder: (order: Omit<HeldOrder, 'id' | 'createdAt'>) => void;
  resumeHeldOrder: (id: string) => HeldOrder | undefined;
  openRegister: (storeId: string, openingCash: number) => void;
  closeRegister: (sessionId: string, actualCash: number) => void;

  // Procurement & Suppliers
  addSupplier: (s: Omit<Supplier, 'id' | 'totalPurchases' | 'outstandingBalance'>) => void;
  updateSupplier: (id: string, patch: Partial<Supplier>) => void;
  paySupplier: (supplierId: string, amount: number) => void;
  createPurchaseOrder: (po: Omit<PurchaseOrder, 'id' | 'poNumber' | 'createdAt' | 'grnNumbers'>) => void;
  receivePOGoods: (poId: string, receivedMap: Record<string, number>) => void;
  updatePOStatus: (poId: string, status: POStatus) => void;

  // Stock Transfers
  createTransfer: (t: Omit<StockTransfer, 'id' | 'transferNo' | 'createdAt' | 'updatedAt' | 'status'>) => { ok: boolean; error?: string };
  advanceTransfer: (transferId: string, nextStatus: TransferStatus) => { ok: boolean; error?: string };

  // Returns
  createReturn: (r: Omit<ReturnRecord, 'id' | 'returnNo' | 'createdAt'>) => void;

  // Customers & Offers
  addCustomer: (c: Omit<Customer, 'id' | 'loyaltyPoints' | 'totalSpent' | 'udhaarBalance' | 'joinedAt'>) => void;
  recordUdhaarRepayment: (customerId: string, amount: number, note: string) => void;
  addOffer: (o: Omit<Offer, 'id'>) => void;
  toggleOffer: (id: string) => void;

  // Stores, Staff, Expenses & Settings
  addStore: (s: Omit<Store, 'id' | 'openedAt'>) => void;
  updateStore: (id: string, patch: Partial<Store>) => void;
  addEmployee: (e: Omit<Employee, 'id' | 'employeeCode' | 'joinedAt'>) => void;
  updateEmployee: (id: string, patch: Partial<Employee>) => void;
  addExpense: (e: Omit<Expense, 'id'>) => void;
  updateSettings: (patch: Partial<SystemSettings>) => void;
}

function withAudit(
  data: ErpDataset,
  actor: string,
  role: RoleName,
  module: string,
  action: string,
  details: string,
  storeId: string
): AuditLog[] {
  return [
    {
      id: uid('AUD'),
      timestamp: new Date().toISOString(),
      actor,
      role,
      module,
      action,
      details,
      storeId,
    },
    ...data.auditLogs.slice(0, 199),
  ];
}

// Remove any legacy demo auth keys so only server sessions authorize access
try {
  localStorage.removeItem('freshmart_auth_v1');
  sessionStorage.removeItem('freshmart_auth_v1');
} catch {
  // Ignore storage access errors
}

function mapRoleLabel(roleName?: string): RoleName {
  const valid: RoleName[] = [
    'Super Admin',
    'Store Owner',
    'Store Manager',
    'Cashier',
    'Inventory Manager',
    'Accountant',
  ];
  return valid.includes(roleName as RoleName) ? (roleName as RoleName) : 'Store Manager';
}

export const useErpStore = create<ErpState>((set, get) => {
  const initial = mockApi.loadDataset();
  const savedTheme = (localStorage.getItem('freshmart_theme') as 'light' | 'dark') || 'light';
  if (savedTheme === 'dark') document.documentElement.classList.add('dark');

  const commit = (next: ErpDataset) => {
    mockApi.saveDataset(next);
    set({ data: next });
  };

  return {
    data: initial,
    authStatus: 'loading',
    authUser: null,
    organization: null,
    isOrgWide: false,
    orgRoles: [],
    orgPermissions: [],
    accessibleStores: [],
    activeStoreId: 'ALL',
    activeRole: 'Cashier',
    activeUser: '',
    theme: savedTheme,
    sidebarCollapsed: false,
    commandOpen: false,

    setSession: (session) => {
      const currentSelected = get().activeStoreId;
      const storeIds = new Set(session.accessibleStores.map((s) => s.id));

      let nextStoreId = 'ALL';
      if (currentSelected !== 'ALL' && storeIds.has(currentSelected)) {
        nextStoreId = currentSelected;
      } else if (session.isOrgWide) {
        nextStoreId = 'ALL';
      } else if (session.accessibleStores.length === 1) {
        nextStoreId = session.accessibleStores[0].id;
      } else if (session.accessibleStores.length > 1) {
        nextStoreId =
          session.accessibleStores.find((s) => s.isPrimary)?.id || session.accessibleStores[0].id;
      } else {
        nextStoreId = '';
      }

      const primaryRoleName =
        session.orgRoles[0]?.roleName ||
        session.accessibleStores[0]?.roles[0]?.roleName ||
        'Cashier';

      set({
        authStatus: 'authenticated',
        authUser: session.user,
        organization: session.organization,
        isOrgWide: session.isOrgWide,
        orgRoles: session.orgRoles,
        orgPermissions: session.orgPermissions,
        accessibleStores: session.accessibleStores,
        activeStoreId: nextStoreId,
        activeRole: mapRoleLabel(primaryRoleName),
        activeUser: session.user.name,
      });
    },

    clearSession: () => {
      set({
        authStatus: 'unauthenticated',
        authUser: null,
        organization: null,
        isOrgWide: false,
        orgRoles: [],
        orgPermissions: [],
        accessibleStores: [],
        activeStoreId: '',
        activeUser: '',
        commandOpen: false,
      });
    },

    patchOrganization: (patch) => {
      const current = get().organization;
      if (!current) return;
      set({ organization: { ...current, ...patch } });
    },

    setMustChangePassword: (required) => {
      const user = get().authUser;
      if (!user) return;
      set({ authUser: { ...user, mustChangePassword: required } });
    },

    hasApiPermission: (permissionKey, storeId) => {
      const { orgPermissions, accessibleStores, activeStoreId } = get();
      if (orgPermissions.includes(permissionKey)) return true;
      const targetId = storeId ?? activeStoreId;
      if (targetId && targetId !== 'ALL') {
        const st = accessibleStores.find((s) => s.id === targetId);
        return st?.permissions.includes(permissionKey) ?? false;
      }
      return accessibleStores.some((s) => s.permissions.includes(permissionKey));
    },

    setActiveStore: (activeStoreId) => set({ activeStoreId }),
    setActiveRole: (activeRole) => set({ activeRole }),
    toggleTheme: () => {
      const next = get().theme === 'light' ? 'dark' : 'light';
      document.documentElement.classList.toggle('dark', next === 'dark');
      localStorage.setItem('freshmart_theme', next);
      set({ theme: next });
    },
    toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
    setCommandOpen: (commandOpen) => set({ commandOpen }),

    resetDemoData: () => {
      const fresh = mockApi.resetDataset();
      set({ data: fresh, activeStoreId: 'ALL' });
    },

    addProduct: (p) => {
      const { data, activeUser, activeRole } = get();
      if (data.products.some((x) => x.sku.toLowerCase() === p.sku.toLowerCase())) {
        return { ok: false, error: `Duplicate SKU "${p.sku}" already exists.` };
      }
      if (data.products.some((x) => x.barcode === p.barcode)) {
        return { ok: false, error: `Duplicate Barcode "${p.barcode}" already exists.` };
      }
      const newProd: Product = { ...p, id: uid('PRD'), createdAt: new Date().toISOString() };
      const nextStock = { ...data.stock };
      data.stores.forEach((st) => {
        nextStock[st.id] = { ...(nextStock[st.id] || {}), [newProd.id]: 0 };
      });
      commit({
        ...data,
        products: [newProd, ...data.products],
        stock: nextStock,
        auditLogs: withAudit(data, activeUser, activeRole, 'Products', 'CREATE_PRODUCT', `Created ${newProd.name} (${newProd.sku})`, 'ALL'),
      });
      return { ok: true };
    },

    updateProduct: (id, patch) => {
      const { data, activeUser, activeRole } = get();
      if (patch.sku && data.products.some((x) => x.id !== id && x.sku.toLowerCase() === patch.sku!.toLowerCase())) {
        return { ok: false, error: `SKU "${patch.sku}" belongs to another product.` };
      }
      if (patch.barcode && data.products.some((x) => x.id !== id && x.barcode === patch.barcode)) {
        return { ok: false, error: `Barcode "${patch.barcode}" belongs to another product.` };
      }
      const nextProducts = data.products.map((p) => (p.id === id ? { ...p, ...patch } : p));
      commit({
        ...data,
        products: nextProducts,
        auditLogs: withAudit(data, activeUser, activeRole, 'Products', 'UPDATE_PRODUCT', `Updated product ${id}`, 'ALL'),
      });
      return { ok: true };
    },

    deleteProducts: (ids) => {
      const { data, activeUser, activeRole } = get();
      const idSet = new Set(ids);
      commit({
        ...data,
        products: data.products.filter((p) => !idSet.has(p.id)),
        auditLogs: withAudit(data, activeUser, activeRole, 'Products', 'DELETE_PRODUCTS', `Deleted ${ids.length} product(s)`, 'ALL'),
      });
    },

    bulkImportProducts: (items) => {
      const { data, activeUser, activeRole } = get();
      const existingSkus = new Set(data.products.map((p) => p.sku.toLowerCase()));
      const existingBarcodes = new Set(data.products.map((p) => p.barcode));
      const added: Product[] = [];
      let skipped = 0;

      for (const item of items) {
        if (!item.name || !item.sku || !item.barcode || existingSkus.has(item.sku.toLowerCase()) || existingBarcodes.has(item.barcode)) {
          skipped++;
          continue;
        }
        existingSkus.add(item.sku.toLowerCase());
        existingBarcodes.add(item.barcode);
        added.push({ ...item, id: uid('PRD'), createdAt: new Date().toISOString() });
      }

      const nextStock = { ...data.stock };
      data.stores.forEach((st) => {
        const stMap = { ...(nextStock[st.id] || {}) };
        added.forEach((p) => { stMap[p.id] = 25; });
        nextStock[st.id] = stMap;
      });

      commit({
        ...data,
        products: [...added, ...data.products],
        stock: nextStock,
        auditLogs: withAudit(data, activeUser, activeRole, 'Products', 'BULK_IMPORT', `Imported ${added.length} products (${skipped} skipped)`, 'ALL'),
      });
      return { imported: added.length, skipped };
    },

    addCategory: (c) => {
      const { data } = get();
      commit({ ...data, categories: [...data.categories, { ...c, id: uid('CAT') }] });
    },

    addBrand: (b) => {
      const { data } = get();
      commit({ ...data, brands: [...data.brands, { ...b, id: uid('BRD') }] });
    },

    adjustStock: ({ storeId, productId, delta, movementType, reason, batchNumber, mfgDate, expiryDate, referenceNo }) => {
      const { data, activeUser, activeRole } = get();
      const current = data.stock[storeId]?.[productId] ?? 0;
      const updated = Number((current + delta).toFixed(2));
      if (updated < 0) {
        return { ok: false, error: `Insufficient stock. Available: ${current}, attempted change: ${delta}. Negative inventory is blocked.` };
      }

      const nextStock = {
        ...data.stock,
        [storeId]: { ...(data.stock[storeId] || {}), [productId]: updated },
      };

      const prod = data.products.find((p) => p.id === productId);
      const nextBatches = [...data.batches];
      if (delta > 0 && batchNumber) {
        nextBatches.unshift({
          id: uid('BCH'),
          productId,
          storeId,
          batchNumber,
          mfgDate: mfgDate || new Date().toISOString().slice(0, 10),
          expiryDate: expiryDate || new Date(Date.now() + 180 * 86400000).toISOString().slice(0, 10),
          quantity: delta,
          costPrice: prod?.purchasePrice ?? 0,
        });
      }

      const mov = {
        id: uid('MOV'),
        productId,
        storeId,
        batchNumber: batchNumber || 'STD-BATCH',
        movementType,
        previousQty: current,
        movementQty: delta,
        updatedQty: updated,
        reason,
        staffName: activeUser,
        timestamp: new Date().toISOString(),
        referenceNo: referenceNo || uid('REF'),
      };

      commit({
        ...data,
        stock: nextStock,
        batches: nextBatches,
        movements: [mov, ...data.movements],
        auditLogs: withAudit(data, activeUser, activeRole, 'Inventory', movementType, `${prod?.name ?? productId}: ${delta > 0 ? '+' : ''}${delta} (${reason})`, storeId),
      });
      return { ok: true };
    },

    completeSale: (saleInput) => {
      const { data, activeUser, activeRole } = get();
      const storeStock = { ...(data.stock[saleInput.storeId] || {}) };

      // Validate stock first
      for (const item of saleInput.items) {
        const avail = storeStock[item.productId] ?? 0;
        if (avail < item.quantity) {
          return { ok: false, error: `Insufficient stock for ${item.productName} (Available: ${avail}).` };
        }
      }

      const invoiceNo = `${data.settings.invoicePrefix}-${260301 + data.sales.length}`;
      const newSale: Sale = {
        ...saleInput,
        id: uid('SAL'),
        invoiceNo,
        createdAt: new Date().toISOString(),
      };

      const newMovements = [...data.movements];
      for (const item of saleInput.items) {
        const prev = storeStock[item.productId] ?? 0;
        const updated = Number((prev - item.quantity).toFixed(2));
        storeStock[item.productId] = updated;
        newMovements.unshift({
          id: uid('MOV'),
          productId: item.productId,
          storeId: saleInput.storeId,
          batchNumber: 'POS-FIFO',
          movementType: 'SALE',
          previousQty: prev,
          movementQty: -item.quantity,
          updatedQty: updated,
          reason: `POS Sale ${invoiceNo}`,
          staffName: saleInput.cashierName,
          timestamp: newSale.createdAt,
          referenceNo: invoiceNo,
        });
      }

      // Update customer loyalty & Udhaar
      let nextCustomers = data.customers;
      let nextLedger = data.customerLedger;
      if (saleInput.customerId) {
        const udhaarAmt =
          saleInput.paymentMethod === 'UDHAAR'
            ? saleInput.grandTotal
            : saleInput.paymentBreakdown?.udhaar ?? 0;
        nextCustomers = data.customers.map((c) =>
          c.id === saleInput.customerId
            ? {
                ...c,
                totalSpent: Number((c.totalSpent + saleInput.grandTotal).toFixed(2)),
                loyaltyPoints: c.loyaltyPoints + Math.floor(saleInput.grandTotal / 50),
                udhaarBalance: Number((c.udhaarBalance + udhaarAmt).toFixed(2)),
              }
            : c
        );
        if (udhaarAmt > 0) {
          nextLedger = [
            {
              id: uid('CLG'),
              customerId: saleInput.customerId,
              date: newSale.createdAt,
              type: 'PURCHASE_UDHAAR',
              amount: udhaarAmt,
              reference: invoiceNo,
              note: 'POS Credit / Udhaar Sale',
            },
            ...nextLedger,
          ];
        }
      }

      // Update open cash register session if Cash
      const cashPortion =
        saleInput.paymentMethod === 'CASH'
          ? saleInput.grandTotal
          : saleInput.paymentBreakdown?.cash ?? 0;
      const nextSessions = data.registerSessions.map((rs) =>
        rs.storeId === saleInput.storeId && rs.status === 'OPEN'
          ? {
              ...rs,
              cashSales: Number((rs.cashSales + cashPortion).toFixed(2)),
              expectedClosingCash: Number((rs.expectedClosingCash + cashPortion).toFixed(2)),
            }
          : rs
      );

      commit({
        ...data,
        stock: { ...data.stock, [saleInput.storeId]: storeStock },
        movements: newMovements,
        sales: [newSale, ...data.sales],
        customers: nextCustomers,
        customerLedger: nextLedger,
        registerSessions: nextSessions,
        auditLogs: withAudit(data, activeUser, activeRole, 'POS', 'COMPLETE_SALE', `${invoiceNo} — ₹${newSale.grandTotal} (${newSale.paymentMethod})`, saleInput.storeId),
      });
      return { ok: true, sale: newSale };
    },

    holdOrder: (order) => {
      const { data } = get();
      const held: HeldOrder = { ...order, id: uid('HLD'), createdAt: new Date().toISOString() };
      commit({ ...data, heldOrders: [held, ...data.heldOrders] });
    },

    resumeHeldOrder: (id) => {
      const { data } = get();
      const target = data.heldOrders.find((h) => h.id === id);
      if (target) {
        commit({ ...data, heldOrders: data.heldOrders.filter((h) => h.id !== id) });
      }
      return target;
    },

    openRegister: (storeId, openingCash) => {
      const { data, activeUser } = get();
      const session = {
        id: uid('REG'),
        storeId,
        cashierName: activeUser,
        openedAt: new Date().toISOString(),
        openingCash,
        cashSales: 0,
        cashRefunds: 0,
        expectedClosingCash: openingCash,
        status: 'OPEN' as const,
      };
      commit({ ...data, registerSessions: [session, ...data.registerSessions] });
    },

    closeRegister: (sessionId, actualCash) => {
      const { data } = get();
      commit({
        ...data,
        registerSessions: data.registerSessions.map((r) =>
          r.id === sessionId ? { ...r, status: 'CLOSED', closedAt: new Date().toISOString(), actualClosingCash: actualCash } : r
        ),
      });
    },

    addSupplier: (s) => {
      const { data, activeUser, activeRole } = get();
      const sup: Supplier = { ...s, id: uid('SUP'), totalPurchases: 0, outstandingBalance: 0 };
      commit({
        ...data,
        suppliers: [sup, ...data.suppliers],
        auditLogs: withAudit(data, activeUser, activeRole, 'Suppliers', 'CREATE_SUPPLIER', `Added supplier ${sup.name}`, 'ALL'),
      });
    },

    updateSupplier: (id, patch) => {
      const { data } = get();
      commit({ ...data, suppliers: data.suppliers.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
    },

    paySupplier: (supplierId, amount) => {
      const { data, activeUser, activeRole } = get();
      const nextSups = data.suppliers.map((s) =>
        s.id === supplierId ? { ...s, outstandingBalance: Math.max(0, Number((s.outstandingBalance - amount).toFixed(2))) } : s
      );
      commit({
        ...data,
        suppliers: nextSups,
        auditLogs: withAudit(data, activeUser, activeRole, 'Suppliers', 'SUPPLIER_PAYMENT', `Paid ₹${amount} to supplier ${supplierId}`, 'ALL'),
      });
    },

    createPurchaseOrder: (poInput) => {
      const { data, activeUser, activeRole } = get();
      const po: PurchaseOrder = {
        ...poInput,
        id: uid('PO'),
        poNumber: `PO-2026-${String(84 + data.purchaseOrders.length).padStart(3, '0')}`,
        createdAt: new Date().toISOString(),
        grnNumbers: [],
      };
      commit({
        ...data,
        purchaseOrders: [po, ...data.purchaseOrders],
        auditLogs: withAudit(data, activeUser, activeRole, 'Procurement', 'CREATE_PO', `Created ${po.poNumber} for ₹${po.grandTotal}`, po.storeId),
      });
    },

    updatePOStatus: (poId, status) => {
      const { data } = get();
      commit({ ...data, purchaseOrders: data.purchaseOrders.map((p) => (p.id === poId ? { ...p, status } : p)) });
    },

    receivePOGoods: (poId, receivedMap) => {
      const { data, activeUser, activeRole } = get();
      const po = data.purchaseOrders.find((p) => p.id === poId);
      if (!po) return;
      const grnNo = `GRN-${po.poNumber.slice(-3)}-${po.grnNumbers.length + 1}`;
      const storeStock = { ...(data.stock[po.storeId] || {}) };
      const newMovements = [...data.movements];
      const newBatches = [...data.batches];
      let receivedValue = 0;

      const updatedItems = po.items.map((item) => {
        const inc = Math.max(0, Math.min(item.orderedQty - item.receivedQty, receivedMap[item.productId] ?? 0));
        if (inc > 0) {
          const prev = storeStock[item.productId] ?? 0;
          const next = Number((prev + inc).toFixed(2));
          storeStock[item.productId] = next;
          receivedValue += inc * item.unitCost * (1 + item.taxRate / 100);
          newMovements.unshift({
            id: uid('MOV'),
            productId: item.productId,
            storeId: po.storeId,
            batchNumber: grnNo,
            movementType: 'PURCHASE_GRN',
            previousQty: prev,
            movementQty: inc,
            updatedQty: next,
            reason: `GRN received against ${po.poNumber}`,
            staffName: activeUser,
            timestamp: new Date().toISOString(),
            referenceNo: grnNo,
          });
          newBatches.unshift({
            id: uid('BCH'),
            productId: item.productId,
            storeId: po.storeId,
            batchNumber: grnNo,
            mfgDate: new Date().toISOString().slice(0, 10),
            expiryDate: new Date(Date.now() + 210 * 86400000).toISOString().slice(0, 10),
            quantity: inc,
            costPrice: item.unitCost,
          });
        }
        return { ...item, receivedQty: item.receivedQty + inc };
      });

      const allDone = updatedItems.every((i) => i.receivedQty >= i.orderedQty);
      const anyDone = updatedItems.some((i) => i.receivedQty > 0);
      const nextStatus: POStatus = allDone ? 'RECEIVED' : anyDone ? 'PARTIALLY_RECEIVED' : po.status;

      const nextSuppliers = data.suppliers.map((s) =>
        s.id === po.supplierId
          ? {
              ...s,
              totalPurchases: Number((s.totalPurchases + receivedValue).toFixed(2)),
              outstandingBalance: Number((s.outstandingBalance + receivedValue).toFixed(2)),
            }
          : s
      );

      commit({
        ...data,
        stock: { ...data.stock, [po.storeId]: storeStock },
        movements: newMovements,
        batches: newBatches,
        suppliers: nextSuppliers,
        purchaseOrders: data.purchaseOrders.map((p) =>
          p.id === poId ? { ...p, items: updatedItems, status: nextStatus, grnNumbers: [...p.grnNumbers, grnNo] } : p
        ),
        auditLogs: withAudit(data, activeUser, activeRole, 'Procurement', 'RECEIVE_GRN', `Processed ${grnNo} for ${po.poNumber}`, po.storeId),
      });
    },

    createTransfer: (t) => {
      const { data, activeUser, activeRole } = get();
      if (t.sourceStoreId === t.destinationStoreId) {
        return { ok: false, error: 'Source and destination stores must be different.' };
      }
      for (const it of t.items) {
        const avail = data.stock[t.sourceStoreId]?.[it.productId] ?? 0;
        if (avail < it.quantity) {
          return { ok: false, error: `Insufficient stock at source for ${it.productName} (Available: ${avail}).` };
        }
      }
      const trf: StockTransfer = {
        ...t,
        id: uid('TRF'),
        transferNo: `TRF-2026-${104 + data.transfers.length}`,
        status: 'REQUESTED',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      commit({
        ...data,
        transfers: [trf, ...data.transfers],
        auditLogs: withAudit(data, activeUser, activeRole, 'Stock Transfer', 'CREATE_TRANSFER', `Requested ${trf.transferNo}`, t.sourceStoreId),
      });
      return { ok: true };
    },

    advanceTransfer: (transferId, nextStatus) => {
      const { data, activeUser, activeRole } = get();
      const trf = data.transfers.find((t) => t.id === transferId);
      if (!trf) return { ok: false, error: 'Transfer not found.' };

      const nextStock = {
        ...data.stock,
        [trf.sourceStoreId]: { ...(data.stock[trf.sourceStoreId] || {}) },
        [trf.destinationStoreId]: { ...(data.stock[trf.destinationStoreId] || {}) },
      };
      const nextInTransit = { ...data.inTransitStock };
      const nextMovements = [...data.movements];

      // Deduct source stock on DISPATCHED / IN_TRANSIT
      if ((nextStatus === 'DISPATCHED' || nextStatus === 'IN_TRANSIT') && trf.status === 'APPROVED') {
        for (const it of trf.items) {
          const avail = nextStock[trf.sourceStoreId][it.productId] ?? 0;
          if (avail < it.quantity) {
            return { ok: false, error: `Insufficient stock at source for ${it.productName} (Available: ${avail}).` };
          }
          const updated = Number((avail - it.quantity).toFixed(2));
          nextStock[trf.sourceStoreId][it.productId] = updated;
          nextInTransit[it.productId] = (nextInTransit[it.productId] ?? 0) + it.quantity;
          nextMovements.unshift({
            id: uid('MOV'),
            productId: it.productId,
            storeId: trf.sourceStoreId,
            batchNumber: trf.transferNo,
            movementType: 'TRANSFER_OUT',
            previousQty: avail,
            movementQty: -it.quantity,
            updatedQty: updated,
            reason: `Dispatched to ${trf.destinationStoreId}`,
            staffName: activeUser,
            timestamp: new Date().toISOString(),
            referenceNo: trf.transferNo,
          });
        }
      }

      // Increase destination stock on RECEIVED
      if (nextStatus === 'RECEIVED' && (trf.status === 'DISPATCHED' || trf.status === 'IN_TRANSIT')) {
        for (const it of trf.items) {
          const prev = nextStock[trf.destinationStoreId][it.productId] ?? 0;
          const updated = Number((prev + it.quantity).toFixed(2));
          nextStock[trf.destinationStoreId][it.productId] = updated;
          nextInTransit[it.productId] = Math.max(0, (nextInTransit[it.productId] ?? 0) - it.quantity);
          nextMovements.unshift({
            id: uid('MOV'),
            productId: it.productId,
            storeId: trf.destinationStoreId,
            batchNumber: trf.transferNo,
            movementType: 'TRANSFER_IN',
            previousQty: prev,
            movementQty: it.quantity,
            updatedQty: updated,
            reason: `Received from ${trf.sourceStoreId}`,
            staffName: activeUser,
            timestamp: new Date().toISOString(),
            referenceNo: trf.transferNo,
          });
        }
      }

      commit({
        ...data,
        stock: nextStock,
        inTransitStock: nextInTransit,
        movements: nextMovements,
        transfers: data.transfers.map((t) =>
          t.id === transferId
            ? { ...t, status: nextStatus, approvedBy: nextStatus === 'APPROVED' ? activeUser : t.approvedBy, updatedAt: new Date().toISOString() }
            : t
        ),
        auditLogs: withAudit(data, activeUser, activeRole, 'Stock Transfer', `TRANSFER_${nextStatus}`, `${trf.transferNo} → ${nextStatus}`, trf.sourceStoreId),
      });
      return { ok: true };
    },

    createReturn: (rInput) => {
      const { data, activeUser, activeRole } = get();
      const rec: ReturnRecord = {
        ...rInput,
        id: uid('RET'),
        returnNo: `RTN-2026-${String(13 + data.returns.length).padStart(3, '0')}`,
        createdAt: new Date().toISOString(),
      };
      const storeStock = { ...(data.stock[rInput.storeId] || {}) };
      const nextMovements = [...data.movements];

      for (const it of rInput.items) {
        if (rInput.type === 'CUSTOMER' && it.restockable) {
          const prev = storeStock[it.productId] ?? 0;
          const updated = Number((prev + it.quantity).toFixed(2));
          storeStock[it.productId] = updated;
          nextMovements.unshift({
            id: uid('MOV'),
            productId: it.productId,
            storeId: rInput.storeId,
            batchNumber: rec.returnNo,
            movementType: 'RETURN_IN',
            previousQty: prev,
            movementQty: it.quantity,
            updatedQty: updated,
            reason: `Customer return (${rInput.reason})`,
            staffName: activeUser,
            timestamp: rec.createdAt,
            referenceNo: rec.returnNo,
          });
        } else if (rInput.type === 'SUPPLIER') {
          const prev = storeStock[it.productId] ?? 0;
          const updated = Math.max(0, Number((prev - it.quantity).toFixed(2)));
          storeStock[it.productId] = updated;
          nextMovements.unshift({
            id: uid('MOV'),
            productId: it.productId,
            storeId: rInput.storeId,
            batchNumber: rec.returnNo,
            movementType: 'RETURN_OUT',
            previousQty: prev,
            movementQty: -(prev - updated),
            updatedQty: updated,
            reason: `Supplier return (${rInput.reason})`,
            staffName: activeUser,
            timestamp: rec.createdAt,
            referenceNo: rec.returnNo,
          });
        }
      }

      const nextSales =
        rInput.type === 'CUSTOMER'
          ? data.sales.map((s) => (s.invoiceNo === rInput.referenceNo ? { ...s, status: 'PARTIAL_RETURN' as const } : s))
          : data.sales;

      commit({
        ...data,
        stock: { ...data.stock, [rInput.storeId]: storeStock },
        movements: nextMovements,
        sales: nextSales,
        returns: [rec, ...data.returns],
        auditLogs: withAudit(data, activeUser, activeRole, 'Returns', 'CREATE_RETURN', `${rec.returnNo} (${rec.type}) — ₹${rec.totalAmount}`, rInput.storeId),
      });
    },

    addCustomer: (c) => {
      const { data } = get();
      const cust: Customer = {
        ...c,
        id: uid('CUS'),
        loyaltyPoints: 0,
        totalSpent: 0,
        udhaarBalance: 0,
        joinedAt: new Date().toISOString().slice(0, 10),
      };
      commit({ ...data, customers: [cust, ...data.customers] });
    },

    recordUdhaarRepayment: (customerId, amount, note) => {
      const { data, activeUser, activeRole } = get();
      const nextCustomers = data.customers.map((c) =>
        c.id === customerId ? { ...c, udhaarBalance: Math.max(0, Number((c.udhaarBalance - amount).toFixed(2))) } : c
      );
      const entry = {
        id: uid('CLG'),
        customerId,
        date: new Date().toISOString(),
        type: 'REPAYMENT' as const,
        amount,
        reference: uid('PAY'),
        note: note || 'Udhaar cash/UPI repayment',
      };
      commit({
        ...data,
        customers: nextCustomers,
        customerLedger: [entry, ...data.customerLedger],
        auditLogs: withAudit(data, activeUser, activeRole, 'Customers', 'UDHAAR_REPAYMENT', `Received ₹${amount} from ${customerId}`, 'ALL'),
      });
    },

    addOffer: (o) => {
      const { data } = get();
      commit({ ...data, offers: [{ ...o, id: uid('OFF') }, ...data.offers] });
    },

    toggleOffer: (id) => {
      const { data } = get();
      commit({ ...data, offers: data.offers.map((o) => (o.id === id ? { ...o, active: !o.active } : o)) });
    },

    addStore: (s) => {
      const { data, activeUser, activeRole } = get();
      const newStore: Store = { ...s, id: uid('STR'), openedAt: new Date().toISOString().slice(0, 10) };
      const initStock: Record<string, number> = {};
      data.products.forEach((p) => { initStock[p.id] = 0; });
      commit({
        ...data,
        stores: [...data.stores, newStore],
        stock: { ...data.stock, [newStore.id]: initStock },
        auditLogs: withAudit(data, activeUser, activeRole, 'Stores', 'CREATE_STORE', `Added branch ${newStore.name}`, newStore.id),
      });
    },

    updateStore: (id, patch) => {
      const { data } = get();
      commit({ ...data, stores: data.stores.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
    },

    addEmployee: (e) => {
      const { data, activeUser, activeRole } = get();
      const emp: Employee = {
        ...e,
        id: uid('EMP'),
        employeeCode: `FM-EMP-${101 + data.employees.length}`,
        joinedAt: new Date().toISOString().slice(0, 10),
      };
      commit({
        ...data,
        employees: [emp, ...data.employees],
        auditLogs: withAudit(data, activeUser, activeRole, 'Staff', 'CREATE_EMPLOYEE', `Added ${emp.name} (${emp.role})`, emp.storeId),
      });
    },

    updateEmployee: (id, patch) => {
      const { data } = get();
      commit({ ...data, employees: data.employees.map((e) => (e.id === id ? { ...e, ...patch } : e)) });
    },

    addExpense: (e) => {
      const { data, activeUser, activeRole } = get();
      const exp: Expense = { ...e, id: uid('EXP') };
      commit({
        ...data,
        expenses: [exp, ...data.expenses],
        auditLogs: withAudit(data, activeUser, activeRole, 'Finance', 'ADD_EXPENSE', `${exp.category}: ₹${exp.amount} — ${exp.description}`, exp.storeId),
      });
    },

    updateSettings: (patch) => {
      const { data, activeUser, activeRole } = get();
      commit({
        ...data,
        settings: { ...data.settings, ...patch },
        auditLogs: withAudit(data, activeUser, activeRole, 'Settings', 'UPDATE_SETTINGS', 'Updated workspace configuration', 'ALL'),
      });
    },
  };
});
