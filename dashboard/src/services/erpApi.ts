import { apiRequest, apiTextRequest } from './apiClient';
import {
  ApiAuditLog,
  ApiAuthSessionData,
  ApiCouponPreview,
  ApiDashboardSummary,
  ApiPosRegister,
  ApiRegisterSession,
  ApiReturnDisposition,
  ApiSale,
  ApiSalesReturn,
  ApiTenderMethod,
  ApiBrand,
  ApiCategory,
  ApiCustomer,
  ApiEmployee,
  ApiItemResponse,
  ApiListResponse,
  ApiOffer,
  ApiOfferScope,
  ApiOfferType,
  ApiPermissionItem,
  ApiProduct,
  ApiProductUnit,
  ApiRegisterKind,
  ApiRoleTemplate,
  ApiShiftTemplate,
  ApiStaffShift,
  ApiStockBalance,
  ApiStockBatch,
  ApiStockMovement,
  ApiStockMovementType,
  ApiStockReconciliation,
  ApiStore,
  ApiStoreProduct,
  ApiSupplier,
  ApiSystemSettings,
  ApiCafeMenuCategory,
  ApiCafeMenuItem,
  ApiCafeBoard,
  ApiCafeServiceMode,
  ApiSalesChannel,
} from '@/types/api';

export const erpApi = {
  // Auth
  getPublicBranding: () =>
    apiRequest<ApiItemResponse<{ name: string; brandName: string | null; brandLogoUrl: string | null }>>(
      '/admin/auth/branding',
      { skipAuthRefresh: true }
    ),

  login: (payload: { email: string; password: string }) =>
    apiRequest<ApiItemResponse<ApiAuthSessionData>>('/admin/auth/login', {
      method: 'POST',
      body: payload,
      skipAuthRefresh: true,
    }),

  getMe: () => apiRequest<ApiItemResponse<ApiAuthSessionData>>('/admin/auth/me'),

  logout: () =>
    apiRequest<{ success: boolean; message: string }>('/admin/auth/logout', {
      method: 'POST',
      skipAuthRefresh: true,
    }),

  changePassword: (payload: { currentPassword: string; newPassword: string }) =>
    apiRequest<
      ApiItemResponse<{
        accessToken: string;
        tokenType: string;
        expiresIn: string;
        mustChangePassword: boolean;
      }>
    >('/admin/auth/change-password', {
      method: 'POST',
      body: payload,
    }),

  // Stores & Outlet Catalog
  listStores: (query?: { search?: string; city?: string; isActive?: string; page?: number; limit?: number }) =>
    apiRequest<ApiListResponse<ApiStore>>('/admin/stores/read', { query }),

  getStore: (id: string) => apiRequest<ApiItemResponse<ApiStore>>(`/admin/stores/read/${id}`),

  createStore: (payload: {
    code: string;
    name: string;
    city: string;
    address: string;
    phone: string;
    email?: string | null;
    gstin?: string | null;
    timezone?: string | null;
    businessDayCutoffMinute?: number | null;
    is24x7?: boolean;
    groceryEnabled?: boolean;
    cafeEnabled?: boolean;
  }) =>
    apiRequest<ApiItemResponse<ApiStore>>('/admin/stores/create', {
      method: 'POST',
      body: payload,
    }),

  updateStore: (
    id: string,
    payload: Partial<{
      code: string;
      name: string;
      city: string;
      address: string;
      phone: string;
      email: string | null;
      gstin: string | null;
      timezone: string | null;
      businessDayCutoffMinute: number | null;
      is24x7: boolean;
      groceryEnabled: boolean;
      cafeEnabled: boolean;
    }>
  ) =>
    apiRequest<ApiItemResponse<ApiStore>>(`/admin/stores/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveStore: (id: string) =>
    apiRequest<ApiItemResponse<ApiStore>>(`/admin/stores/archive/${id}`, {
      method: 'POST',
    }),

  restoreStore: (id: string) =>
    apiRequest<ApiItemResponse<ApiStore>>(`/admin/stores/restore/${id}`, {
      method: 'POST',
    }),

  listStoreProducts: (
    storeId: string,
    query?: {
      availableOnly?: string;
      productId?: string;
      catalogKind?: 'GROCERY' | 'CAFE';
      search?: string;
      page?: number;
      limit?: number;
    }
  ) => apiRequest<ApiListResponse<ApiStoreProduct>>(`/admin/stores/products/read/${storeId}`, { query }),

  upsertStoreProduct: (
    storeId: string,
    productId: string,
    payload: {
      isAvailable: boolean;
      sellingPriceOverride?: number | null;
      minStockLevelOverride?: number | null;
    }
  ) =>
    apiRequest<
      ApiItemResponse<{
        id: string;
        storeId: string;
        productId: string;
        isAvailable: boolean;
        sellingPriceOverride: number | null;
        minStockLevelOverride: number | null;
        updatedAt: string;
      }>
    >(`/admin/stores/products/update/${storeId}/${productId}`, {
      method: 'PUT',
      body: payload,
    }),

  // Staff, Placements, Assignments & Shifts
  listStaff: (query?: {
    storeId?: string;
    isActive?: string;
    hasLogin?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiEmployee>>('/admin/staff/read', { query }),

  getStaff: (id: string) => apiRequest<ApiItemResponse<ApiEmployee>>(`/admin/staff/read/${id}`),

  createStaff: (payload: {
    employeeCode: string;
    name: string;
    email?: string | null;
    phone: string;
    designation?: string | null;
    primaryStoreId?: number | null;
    storeIds: number[];
    joinedAt?: string;
  }) =>
    apiRequest<ApiItemResponse<ApiEmployee>>('/admin/staff/create', {
      method: 'POST',
      body: payload,
    }),

  updateStaff: (
    id: string,
    payload: Partial<{
      name: string;
      email: string | null;
      phone: string;
      designation: string | null;
      primaryStoreId: number | null;
      joinedAt: string | null;
    }>
  ) =>
    apiRequest<ApiItemResponse<ApiEmployee>>(`/admin/staff/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveStaff: (id: string) =>
    apiRequest<ApiItemResponse<{ id: string; isActive: boolean }>>(`/admin/staff/archive/${id}`, {
      method: 'POST',
    }),

  restoreStaff: (id: string) =>
    apiRequest<ApiItemResponse<{ id: string; isActive: boolean }>>(`/admin/staff/restore/${id}`, {
      method: 'POST',
    }),

  activateStaffAccount: (
    id: string,
    payload: { email: string; phone?: string; password: string; mustChangePassword?: boolean }
  ) =>
    apiRequest<ApiItemResponse<{ employeeId: string; adminId: string; email: string }>>(
      `/admin/staff/activate-account/${id}`,
      { method: 'POST', body: payload }
    ),

  resetStaffPassword: (
    id: string,
    payload: { newPassword: string; mustChangePassword?: boolean }
  ) =>
    apiRequest<ApiItemResponse<{ employeeId: string; adminId: string; mustChangePassword: boolean }>>(
      `/admin/staff/reset-password/${id}`,
      { method: 'POST', body: payload }
    ),

  updateStaffPlacements: (
    id: string,
    payload: { primaryStoreId?: number | null; storeIds: number[] }
  ) =>
    apiRequest<
      ApiItemResponse<{ employeeId: string; primaryStoreId: string | null; storeIds: string[] }>
    >(`/admin/staff/placements/update/${id}`, {
      method: 'PUT',
      body: payload,
    }),

  updateStaffAssignments: (
    id: string,
    payload: {
      orgRoleIds?: number[];
      storeGrants?: { storeId: number; roleId: number; isPrimary: boolean }[];
    }
  ) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/staff/assignments/update/${id}`, {
      method: 'PUT',
      body: payload,
    }),

  listRoles: () => apiRequest<ApiItemResponse<ApiRoleTemplate[]>>('/admin/staff/roles/read'),

  listPermissions: () =>
    apiRequest<ApiItemResponse<ApiPermissionItem[]>>('/admin/staff/permissions/read'),

  updateRolePermissions: (roleId: string, permissionKeys: string[]) =>
    apiRequest<ApiItemResponse<ApiRoleTemplate>>(`/admin/staff/roles/update/${roleId}`, {
      method: 'PUT',
      body: { permissionKeys },
    }),

  listShiftTemplates: () =>
    apiRequest<ApiItemResponse<ApiShiftTemplate[]>>('/admin/staff/shift-templates/read'),

  listShifts: (query?: {
    storeId?: string;
    employeeId?: string;
    businessDate?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiStaffShift>>('/admin/staff/shifts/read', { query }),

  createShift: (payload: {
    storeId: number;
    employeeId: number;
    shiftTemplateId?: number | null;
    businessDate: string;
    startsAt: string;
    endsAt: string;
    notes?: string | null;
  }) =>
    apiRequest<ApiItemResponse<ApiStaffShift>>('/admin/staff/shifts/create', {
      method: 'POST',
      body: payload,
    }),

  updateShift: (
    shiftId: string,
    payload: {
      status?: 'SCHEDULED' | 'COMPLETED' | 'ABSENT' | 'CANCELLED';
      startsAt?: string;
      endsAt?: string;
      notes?: string | null;
    }
  ) =>
    apiRequest<ApiItemResponse<ApiStaffShift>>(`/admin/staff/shifts/update/${shiftId}`, {
      method: 'PATCH',
      body: payload,
    }),

  // Categories & Brands
  listCategories: (query?: { isActive?: string; search?: string; page?: number; limit?: number }) =>
    apiRequest<ApiListResponse<ApiCategory>>('/admin/categories/read', { query }),

  createCategory: (payload: {
    name: string;
    slug: string;
    defaultGstRate: number;
    description?: string | null;
  }) =>
    apiRequest<ApiItemResponse<ApiCategory>>('/admin/categories/create', {
      method: 'POST',
      body: payload,
    }),

  updateCategory: (
    id: string,
    payload: Partial<{
      name: string;
      slug: string;
      defaultGstRate: number;
      description: string | null;
    }>
  ) =>
    apiRequest<ApiItemResponse<ApiCategory>>(`/admin/categories/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveCategory: (id: string) =>
    apiRequest<ApiItemResponse<ApiCategory>>(`/admin/categories/archive/${id}`, {
      method: 'POST',
    }),

  restoreCategory: (id: string) =>
    apiRequest<ApiItemResponse<ApiCategory>>(`/admin/categories/restore/${id}`, {
      method: 'POST',
    }),

  deleteCategory: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/categories/delete/${id}`, {
      method: 'POST',
    }),

  listBrands: (query?: { isActive?: string; search?: string; page?: number; limit?: number }) =>
    apiRequest<ApiListResponse<ApiBrand>>('/admin/brands/read', { query }),

  createBrand: (payload: { name: string; country?: string | null }) =>
    apiRequest<ApiItemResponse<ApiBrand>>('/admin/brands/create', {
      method: 'POST',
      body: payload,
    }),

  updateBrand: (id: string, payload: Partial<{ name: string; country: string | null }>) =>
    apiRequest<ApiItemResponse<ApiBrand>>(`/admin/brands/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveBrand: (id: string) =>
    apiRequest<ApiItemResponse<ApiBrand>>(`/admin/brands/archive/${id}`, {
      method: 'POST',
    }),

  restoreBrand: (id: string) =>
    apiRequest<ApiItemResponse<ApiBrand>>(`/admin/brands/restore/${id}`, {
      method: 'POST',
    }),

  deleteBrand: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/brands/delete/${id}`, {
      method: 'POST',
    }),

  // Products
  listProducts: (query?: {
    storeId?: string;
    categoryId?: string;
    brandId?: string;
    catalogKind?: 'GROCERY' | 'CAFE' | 'ALL';
    isActive?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiProduct>>('/admin/products/read', { query }),

  getProduct: (id: string) => apiRequest<ApiItemResponse<ApiProduct>>(`/admin/products/read/${id}`),

  suggestProductSku: (categoryId?: string) =>
    apiRequest<ApiItemResponse<{ sku: string }>>('/admin/products/read/next-sku', {
      query: categoryId ? { categoryId } : undefined,
    }),

  suggestProductBarcode: () =>
    apiRequest<ApiItemResponse<{ barcode: string; format: 'EAN-13' | 'CODE-128' }>>(
      '/admin/products/read/next-barcode'
    ),

  getProductByBarcode: (code: string) =>
    apiRequest<ApiItemResponse<ApiProduct>>('/admin/products/read/by-barcode', {
      query: { code },
    }),

  createProduct: (payload: {
    categoryId: number;
    brandId: number;
    sku?: string | null;
    barcode?: string | null;
    hsnCode?: string | null;
    name: string;
    variant?: string | null;
    catalogKind?: 'GROCERY' | 'CAFE';
    unitQuantity?: number | null;
    isVeg?: boolean;
    baseUnit: ApiProductUnit;
    isWeightBased: boolean;
    trackBatches?: boolean;
    requiresExpiry?: boolean;
    purchasePrice?: number | null;
    sellingPrice: number;
    mrp?: number | null;
    taxRate?: number | null;
    minStockLevel?: number | null;
    storeId: number;
    sellingPriceOverride?: number | null;
    openingQty?: number | null;
    batchNumber?: string | null;
    expiryDate?: string | null;
  }) =>
    apiRequest<
      ApiItemResponse<ApiProduct> & {
        stockOpening?: { posted: boolean; message?: string };
      }
    >('/admin/products/create', {
      method: 'POST',
      body: payload,
    }),

  updateProduct: (
    id: string,
    payload: Partial<{
      categoryId: number;
      brandId: number;
      sku: string;
      barcode: string | null;
      hsnCode: string | null;
      name: string;
      variant: string | null;
      catalogKind: 'GROCERY' | 'CAFE';
      unitQuantity: number | null;
      isVeg: boolean;
      baseUnit: ApiProductUnit;
      isWeightBased: boolean;
      trackBatches: boolean;
      requiresExpiry: boolean;
      purchasePrice: number;
      sellingPrice: number;
      mrp: number | null;
      taxRate: number;
      minStockLevel: number;
    }>
  ) =>
    apiRequest<ApiItemResponse<ApiProduct>>(`/admin/products/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveProduct: (id: string) =>
    apiRequest<ApiItemResponse<ApiProduct>>(`/admin/products/archive/${id}`, {
      method: 'POST',
    }),

  bulkArchiveProducts: (ids: string[]) =>
    apiRequest<ApiItemResponse<{ archived: number; skipped: number }>>('/admin/products/archive/bulk', {
      method: 'POST',
      body: { ids: ids.map((id) => Number(id)) },
    }),

  restoreProduct: (id: string) =>
    apiRequest<ApiItemResponse<ApiProduct>>(`/admin/products/restore/${id}`, {
      method: 'POST',
    }),

  deleteProduct: (id: string) =>
    apiRequest<{ success: boolean; message: string }>(`/admin/products/delete/${id}`, {
      method: 'POST',
    }),

  bulkDeleteProducts: (ids: string[]) =>
    apiRequest<
      ApiItemResponse<{
        deleted: number;
        skipped: Array<{ id: string; sku: string; message: string }>;
      }>
    >('/admin/products/delete/bulk', {
      method: 'POST',
      body: { ids: ids.map((id) => Number(id)) },
    }),

  importProducts: (
    payload: {
      storeId: number;
      items: Array<{
        categoryId: number;
        brandId: number;
        sku?: string | null;
        barcode?: string | null;
        name: string;
        hsnCode?: string | null;
        variant?: string | null;
        catalogKind?: 'GROCERY' | 'CAFE';
        unitQuantity?: number | null;
        isVeg?: boolean;
        baseUnit: ApiProductUnit;
        isWeightBased: boolean;
        trackBatches?: boolean;
        requiresExpiry?: boolean;
        purchasePrice?: number | null;
        sellingPrice: number;
        mrp?: number | null;
        taxRate?: number | null;
        minStockLevel?: number | null;
        sellingPriceOverride?: number | null;
        openingQty?: number | null;
        batchNumber?: string | null;
        expiryDate?: string | null;
      }>;
    }
  ) =>
    apiRequest<
      ApiItemResponse<{
        imported: number;
        skipped: number;
        errors: { row: number; sku: string; message: string }[];
      }>
    >('/admin/products/import', {
      method: 'POST',
      body: payload,
    }),

  // Suppliers & Customers
  listSuppliers: (query?: { isActive?: string; search?: string; page?: number; limit?: number }) =>
    apiRequest<ApiListResponse<ApiSupplier>>('/admin/suppliers/read', { query }),

  suggestSupplierCode: () =>
    apiRequest<ApiItemResponse<{ code: string }>>('/admin/suppliers/read/next-code'),

  createSupplier: (payload: {
    code: string;
    name: string;
    contactPerson?: string | null;
    phone: string;
    email?: string | null;
    address?: string | null;
    gstin?: string | null;
    paymentTerms?: string | null;
  }) =>
    apiRequest<ApiItemResponse<ApiSupplier>>('/admin/suppliers/create', {
      method: 'POST',
      body: payload,
    }),

  updateSupplier: (
    id: string,
    payload: Partial<{
      code: string;
      name: string;
      contactPerson: string | null;
      phone: string;
      email: string | null;
      address: string | null;
      gstin: string | null;
      paymentTerms: string | null;
    }>
  ) =>
    apiRequest<ApiItemResponse<ApiSupplier>>(`/admin/suppliers/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveSupplier: (id: string) =>
    apiRequest<ApiItemResponse<ApiSupplier>>(`/admin/suppliers/archive/${id}`, {
      method: 'POST',
    }),

  listCustomers: (query?: {
    isActive?: string;
    search?: string;
    sortBy?: 'newest' | 'name' | 'code';
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiCustomer>>('/admin/customers/read', { query }),

  createCustomer: (payload: {
    name: string;
    phone: string;
    email?: string | null;
    address?: string | null;
  }) =>
    apiRequest<ApiItemResponse<ApiCustomer>>('/admin/customers/create', {
      method: 'POST',
      body: payload,
    }),

  updateCustomer: (
    id: string,
    payload: Partial<{
      name: string;
      phone: string;
      email: string | null;
      address: string | null;
    }>
  ) =>
    apiRequest<ApiItemResponse<ApiCustomer>>(`/admin/customers/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveCustomer: (id: string) =>
    apiRequest<ApiItemResponse<ApiCustomer>>(`/admin/customers/archive/${id}`, {
      method: 'POST',
    }),

  restoreCustomer: (id: string) =>
    apiRequest<ApiItemResponse<ApiCustomer>>(`/admin/customers/restore/${id}`, {
      method: 'POST',
    }),

  // Offers & Discounts
  listOffers: (query?: {
    search?: string;
    type?: ApiOfferType;
    scope?: ApiOfferScope;
    storeId?: string;
    isActive?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiOffer>>('/admin/offers/read', { query }),

  getOffer: (id: string) => apiRequest<ApiItemResponse<ApiOffer>>(`/admin/offers/read/${id}`),

  createOffer: (payload: {
    code: string;
    name: string;
    type: ApiOfferType;
    value: number;
    scope: ApiOfferScope;
    categoryId?: string | null;
    productId?: string | null;
    storeId?: string | null;
    minOrderAmount: number;
    startDate: string;
    endDate: string;
    isActive?: boolean;
  }) =>
    apiRequest<ApiItemResponse<ApiOffer>>('/admin/offers/create', {
      method: 'POST',
      body: payload,
    }),

  updateOffer: (
    id: string,
    payload: Partial<{
      code: string;
      name: string;
      type: ApiOfferType;
      value: number;
      scope: ApiOfferScope;
      categoryId: string | null;
      productId: string | null;
      storeId: string | null;
      minOrderAmount: number;
      startDate: string;
      endDate: string;
      isActive: boolean;
    }>
  ) =>
    apiRequest<ApiItemResponse<ApiOffer>>(`/admin/offers/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveOffer: (id: string) =>
    apiRequest<ApiItemResponse<ApiOffer>>(`/admin/offers/archive/${id}`, {
      method: 'POST',
    }),

  // Administration / Audit Logs
  listAuditLogs: (query?: {
    search?: string;
    resource?: string;
    action?: string;
    storeId?: string;
    startDate?: string;
    endDate?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiAuditLog>>('/admin/audit-logs/read', { query }),

  getAuditLog: (id: string) => apiRequest<ApiItemResponse<ApiAuditLog>>(`/admin/audit-logs/read/${id}`),

  // Administration / System Settings
  getSettings: () => apiRequest<ApiItemResponse<ApiSystemSettings>>('/admin/settings/read'),

  updateSettings: (payload: {
    businessName: string;
    brandName: string;
    brandLogoUrl?: string | null;
    tagline?: string | null;
    gstin?: string | null;
    phone?: string | null;
    email?: string | null;
    currency?: 'INR';
    timezone?: string;
    defaultGstRate: 0 | 5 | 12 | 18;
    invoicePrefix: string;
    nextInvoiceNumber?: number;
    receiptHeader?: string | null;
    receiptFooter?: string | null;
    barcodeFormat: 'EAN-13' | 'CODE-128';
    barcodePrefix?: string | null;
    printerWidth: '58mm' | '80mm';
    printCopies?: number;
    autoPrintReceipt?: boolean;
    lowStockAlertEnabled?: boolean;
    expiryAlertEnabled?: boolean;
    expiryWarningDays?: number;
  }) =>
    apiRequest<ApiItemResponse<ApiSystemSettings>>('/admin/settings/update', {
      method: 'PATCH',
      body: payload,
    }),

  // POS Registers, Sessions, Sales & Returns (Phase 4B)
  listPosRegisters: (storeId?: string, registerKind?: ApiRegisterKind) =>
    apiRequest<ApiItemResponse<{ registers: ApiPosRegister[]; openSessions: ApiRegisterSession[] }>>(
      '/admin/pos/registers/read',
      {
        query:
          storeId || registerKind
            ? { ...(storeId ? { storeId } : {}), ...(registerKind ? { registerKind } : {}) }
            : undefined,
      }
    ),

  createPosRegister: (
    storeId: string,
    payload: { code: string; name: string; registerKind?: ApiRegisterKind }
  ) =>
    apiRequest<
      ApiItemResponse<{
        id: string;
        storeId: string;
        code: string;
        name: string;
        registerKind: ApiRegisterKind;
      }>
    >(`/admin/pos/registers/create/${storeId}`, { method: 'POST', body: payload }),

  updatePosRegister: (
    storeId: string,
    registerId: string,
    payload: { name?: string; isActive?: boolean }
  ) =>
    apiRequest<
      ApiItemResponse<{ id: string; storeId: string; code: string; name: string; isActive: boolean }>
    >(`/admin/pos/registers/update/${storeId}/${registerId}`, {
      method: 'PATCH',
      body: payload,
    }),

  archivePosRegister: (storeId: string, registerId: string) =>
    apiRequest<ApiItemResponse<{ id: string; archived: boolean }>>(
      `/admin/pos/registers/archive/${storeId}/${registerId}`,
      { method: 'POST' }
    ),

  updatePosRegisterAssignments: (
    storeId: string,
    registerId: string,
    payload: { assignments: Array<{ adminId: number; isPrimary?: boolean }> }
  ) =>
    apiRequest<ApiItemResponse<{ registerId: string; assignmentCount: number }>>(
      `/admin/pos/registers/assignments/${storeId}/${registerId}`,
      { method: 'PUT', body: payload }
    ),

  listPosSessions: (query?: {
    storeId?: string;
    registerId?: string;
    status?: 'ALL' | 'OPEN' | 'CLOSED' | 'FORCE_CLOSED';
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiRegisterSession>>('/admin/pos/sessions/read', { query }),

  openRegisterSession: (
    storeId: string,
    payload: { registerId: number; openingFloat: number },
    idempotencyKey: string
  ) =>
    apiRequest<ApiItemResponse<ApiRegisterSession>>(`/admin/pos/sessions/open/${storeId}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    }),

  closeRegisterSession: (
    storeId: string,
    sessionId: string,
    payload: { actualClosingCash: number; closeNotes?: string | null; forceClose?: boolean },
    idempotencyKey: string
  ) =>
    apiRequest<ApiItemResponse<ApiRegisterSession>>(
      `/admin/pos/sessions/close/${storeId}/${sessionId}`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: payload,
      }
    ),

  postCashDrawerEvent: (
    storeId: string,
    sessionId: string,
    payload: { eventType: 'PAID_IN' | 'PAID_OUT' | 'SAFE_DROP'; amount: number; reason: string },
    idempotencyKey: string
  ) =>
    apiRequest<ApiItemResponse<ApiRegisterSession>>(
      `/admin/pos/sessions/cash-event/${storeId}/${sessionId}`,
      {
        method: 'POST',
        headers: { 'Idempotency-Key': idempotencyKey },
        body: payload,
      }
    ),

  validatePosCoupon: (
    storeId: string,
    payload: { couponCode: string; items: Array<{ productId: number; quantity: number }> }
  ) =>
    apiRequest<ApiItemResponse<ApiCouponPreview>>(`/admin/pos/sales/validate-coupon/${storeId}`, {
      method: 'POST',
      body: payload,
    }),

  createPosSale: (
    storeId: string,
    payload: {
      registerSessionId: number;
      customerId?: number | null;
      couponCode?: string | null;
      invoiceDiscount?: number;
      items: Array<{ productId: number; quantity: number; discountAmount?: number }>;
      payments: Array<{ method: ApiTenderMethod; amount: number; referenceNo?: string | null }>;
    },
    idempotencyKey: string
  ) =>
    apiRequest<ApiItemResponse<ApiSale>>(`/admin/pos/sales/create/${storeId}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    }),

  listPosSales: (query?: {
    storeId?: string;
    registerId?: string;
    registerSessionId?: string;
    module?: 'ALL' | 'GROCERY' | 'CAFE';
    status?: 'ALL' | 'COMPLETED' | 'PARTIAL_RETURN' | 'RETURNED';
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiSale>>('/admin/pos/sales/read', { query }),

  getPosSale: (id: string) => apiRequest<ApiItemResponse<ApiSale>>(`/admin/pos/sales/read/${id}`),

  exportPosSalesCsv: (query?: { storeId?: string }) =>
    apiTextRequest('/admin/pos/sales/export', { query }),

  listPosReturns: (query?: {
    storeId?: string;
    originalSaleId?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiSalesReturn>>('/admin/pos/returns/read', { query }),

  createPosReturn: (
    storeId: string,
    payload: {
      registerSessionId: number;
      originalSaleId: number;
      reason: string;
      items: Array<{
        originalSaleItemId: number;
        quantity: number;
        disposition: ApiReturnDisposition;
      }>;
      refundMethod?: ApiTenderMethod;
      referenceNo?: string | null;
    },
    idempotencyKey: string
  ) =>
    apiRequest<ApiItemResponse<ApiSalesReturn>>(`/admin/pos/returns/create/${storeId}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    }),

  // Inventory (Phase 4A)
  listStockBalances: (query?: {
    storeId?: string;
    productId?: string;
    stockStatus?: 'ALL' | 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiStockBalance>>('/admin/inventory/balances/read', { query }),

  listStockBatches: (query?: {
    storeId?: string;
    productId?: string;
    status?: 'ACTIVE' | 'QUARANTINED' | 'DEPLETED';
    expiryStatus?: 'ALL' | 'EXPIRED' | 'EXPIRING_SOON' | 'HEALTHY';
    expiryWindowDays?: number;
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiStockBatch>>('/admin/inventory/batches/read', { query }),

  listStockLedger: (query?: {
    storeId?: string;
    productId?: string;
    batchId?: string;
    movementType?: ApiStockMovementType;
    businessDateFrom?: string;
    businessDateTo?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) => apiRequest<ApiListResponse<ApiStockMovement>>('/admin/inventory/ledger/read', { query }),

  exportStockLedgerCsv: (query?: {
    storeId?: string;
    productId?: string;
    batchId?: string;
    movementType?: ApiStockMovementType;
    businessDateFrom?: string;
    businessDateTo?: string;
    search?: string;
  }) =>
    apiTextRequest('/admin/inventory/ledger/export', {
      query: { ...query, format: 'csv' },
    }),

  reconcileStoreInventory: (storeId: string) =>
    apiRequest<ApiItemResponse<ApiStockReconciliation>>(`/admin/inventory/reconcile/read/${storeId}`),

  postOpeningStock: (
    storeId: string,
    payload: {
      reason: string;
      referenceNo?: string | null;
      lines: Array<{
        productId: number;
        quantity: number | string;
        unitCost?: number | string | null;
        batchNumber?: string | null;
        mfgDate?: string | null;
        expiryDate?: string | null;
        bestBeforeDate?: string | null;
      }>;
    },
    idempotencyKey: string
  ) =>
    apiRequest<
      ApiItemResponse<{
        storeId: string;
        storeCode: string;
        referenceNo: string;
        businessDate: string;
        outletCalendarDate: string;
        movements: Array<Record<string, unknown>>;
      }>
    >(`/admin/inventory/opening/create/${storeId}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    }),

  postStockMovements: (
    storeId: string,
    payload: {
      reason: string;
      referenceNo?: string | null;
      lines: Array<{
        productId: number;
        movementType: 'STOCK_IN' | 'STOCK_OUT' | 'ADJUSTMENT' | 'DAMAGED' | 'EXPIRED' | 'MISSING';
        quantity: number | string;
        direction?: 'IN' | 'OUT';
        unitCost?: number | string | null;
        batchId?: number | null;
        batchNumber?: string | null;
        mfgDate?: string | null;
        expiryDate?: string | null;
        bestBeforeDate?: string | null;
        reason?: string;
      }>;
    },
    idempotencyKey: string
  ) =>
    apiRequest<
      ApiItemResponse<{
        storeId: string;
        storeCode: string;
        referenceNo: string;
        businessDate: string;
        outletCalendarDate: string;
        movements: Array<Record<string, unknown>>;
      }>
    >(`/admin/inventory/movements/create/${storeId}`, {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    }),

  updateBatchStatus: (
    storeId: string,
    batchId: string,
    payload: { status: 'ACTIVE' | 'QUARANTINED'; quarantineReason?: string | null },
    idempotencyKey: string
  ) =>
    apiRequest<
      ApiItemResponse<{
        id: string;
        storeId: string;
        productId: string;
        batchNumber: string;
        status: 'ACTIVE' | 'QUARANTINED' | 'DEPLETED';
        quarantineReason: string | null;
        remainingQty: number;
      }>
    >(`/admin/inventory/batches/update/${storeId}/${batchId}`, {
      method: 'PATCH',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    }),

  getDashboardSummary: (query?: { storeId?: string; rangeDays?: 7 | 14 | 30 | 90 }) =>
    apiRequest<ApiItemResponse<ApiDashboardSummary>>('/admin/report/read/dashboard', { query }),

  // Cafe menu & counter billing
  listCafeMenuCategories: (query: { storeId: string; includeArchived?: boolean }) =>
    apiRequest<{ success: boolean; data: ApiCafeMenuCategory[] }>('/admin/cafe/categories/read', {
      query: {
        storeId: query.storeId,
        ...(query.includeArchived ? { includeArchived: 'true' } : {}),
      },
    }),

  createCafeMenuCategory: (payload: { storeId: number; name: string; sortOrder?: number }) =>
    apiRequest<ApiItemResponse<ApiCafeMenuCategory>>('/admin/cafe/categories/create', {
      method: 'POST',
      body: payload,
    }),

  updateCafeMenuCategory: (
    id: string,
    payload: { name?: string; sortOrder?: number; isActive?: boolean }
  ) =>
    apiRequest<ApiItemResponse<ApiCafeMenuCategory>>(`/admin/cafe/categories/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveCafeMenuCategory: (id: string) =>
    apiRequest<ApiItemResponse<ApiCafeMenuCategory>>(`/admin/cafe/categories/archive/${id}`, {
      method: 'POST',
    }),

  listCafeMenuItems: (query: {
    storeId: string;
    menuCategoryId?: string;
    channel?: ApiSalesChannel;
    serviceMode?: ApiCafeServiceMode;
    availableOnly?: boolean;
  }) =>
    apiRequest<{ success: boolean; data: ApiCafeMenuItem[] }>('/admin/cafe/items/read', {
      query: {
        storeId: query.storeId,
        ...(query.menuCategoryId ? { menuCategoryId: query.menuCategoryId } : {}),
        ...(query.channel ? { channel: query.channel } : {}),
        ...(query.serviceMode ? { serviceMode: query.serviceMode } : {}),
        ...(query.availableOnly ? { availableOnly: 'true' } : {}),
      },
    }),

  getCafeBoard: (query: {
    storeId: string;
    channel?: ApiSalesChannel;
    serviceMode?: ApiCafeServiceMode;
  }) =>
    apiRequest<ApiItemResponse<ApiCafeBoard>>('/admin/cafe/board/read', {
      query: {
        storeId: query.storeId,
        channel: query.channel ?? 'COUNTER',
        serviceMode: query.serviceMode ?? 'TAKEAWAY',
      },
    }),

  createCafeMenuItem: (payload: {
    storeId: number;
    menuCategoryId: number;
    productId: number;
    displayName: string;
    description?: string | null;
    sortOrder?: number;
    isAvailable?: boolean;
    isVeg?: boolean;
    prices: Array<{
      channel: ApiSalesChannel;
      serviceMode: ApiCafeServiceMode;
      unitPrice: number;
      packagingCharge?: number;
      isActive?: boolean;
    }>;
    variants?: Array<{
      name: string;
      priceDelta?: number;
      sortOrder?: number;
      isDefault?: boolean;
      isActive?: boolean;
    }>;
    addons?: Array<{
      name: string;
      priceDelta?: number;
      maxQuantity?: number;
      sortOrder?: number;
      isActive?: boolean;
    }>;
  }) =>
    apiRequest<ApiItemResponse<ApiCafeMenuItem>>('/admin/cafe/items/create', {
      method: 'POST',
      body: payload,
    }),

  updateCafeMenuItem: (
    id: string,
    payload: {
      menuCategoryId?: number;
      displayName?: string;
      description?: string | null;
      sortOrder?: number;
      isAvailable?: boolean;
      isVeg?: boolean;
      prices?: Array<{
        channel: ApiSalesChannel;
        serviceMode: ApiCafeServiceMode;
        unitPrice: number;
        packagingCharge?: number;
        isActive?: boolean;
      }>;
      variants?: Array<{
        name: string;
        priceDelta?: number;
        sortOrder?: number;
        isDefault?: boolean;
        isActive?: boolean;
      }>;
      addons?: Array<{
        name: string;
        priceDelta?: number;
        maxQuantity?: number;
        sortOrder?: number;
        isActive?: boolean;
      }>;
    }
  ) =>
    apiRequest<ApiItemResponse<ApiCafeMenuItem>>(`/admin/cafe/items/update/${id}`, {
      method: 'PATCH',
      body: payload,
    }),

  archiveCafeMenuItem: (id: string) =>
    apiRequest<ApiItemResponse<ApiCafeMenuItem>>(`/admin/cafe/items/archive/${id}`, {
      method: 'POST',
    }),

  createCafeSale: (
    payload: {
      storeId: number;
      registerSessionId: number;
      channel?: ApiSalesChannel;
      serviceMode: ApiCafeServiceMode;
      customerId?: number | null;
      couponCode?: string | null;
      invoiceDiscount?: number;
      items: Array<{
        menuItemId: number;
        quantity: number;
        discountAmount?: number;
        variantId?: number | null;
        addons?: Array<{ addonId: number; quantity: number }>;
      }>;
      payments: Array<{ method: ApiTenderMethod; amount: number; referenceNo?: string | null }>;
    },
    idempotencyKey: string
  ) =>
    apiRequest<ApiItemResponse<ApiSale>>('/admin/cafe/sales/create', {
      method: 'POST',
      headers: { 'Idempotency-Key': idempotencyKey },
      body: payload,
    }),
};
