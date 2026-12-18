export type ApiRoleType =
  | 'SUPER_ADMIN'
  | 'STORE_OWNER'
  | 'STORE_MANAGER'
  | 'CASHIER'
  | 'INVENTORY_MANAGER'
  | 'ACCOUNTANT';

export type ApiRoleScope = 'ORGANIZATION' | 'STORE';

export interface ApiAuthRoleSummary {
  roleId: number;
  roleType: ApiRoleType;
  roleName: string;
  scope: ApiRoleScope;
}

export interface ApiAuthUser {
  id: string;
  name: string;
  email: string;
  mustChangePassword: boolean;
}

export interface ApiOrganization {
  id: string;
  code: string;
  name: string;
  brandName?: string | null;
  brandLogoUrl?: string | null;
  tagline?: string | null;
  phone?: string | null;
  currency: string;
  timezone: string;
  businessDayCutoffMinute?: number | null;
  receiptHeader?: string | null;
  receiptFooter?: string | null;
  printerWidth?: '58mm' | '80mm';
  printCopies?: number;
  autoPrintReceipt?: boolean;
}

export interface ApiSystemSettings {
  organizationId: string;
  businessName: string;
  brandName: string;
  brandLogoUrl: string | null;
  tagline: string | null;
  gstin: string | null;
  phone: string | null;
  email: string | null;
  currency: string;
  timezone: string;
  defaultGstRate: number;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  receiptHeader: string | null;
  receiptFooter: string | null;
  barcodeFormat: 'EAN-13' | 'CODE-128';
  barcodePrefix: string | null;
  printerWidth: '58mm' | '80mm';
  printCopies: number;
  autoPrintReceipt: boolean;
  lowStockAlertEnabled: boolean;
  expiryAlertEnabled: boolean;
  expiryWarningDays: number;
  updatedAt: string;
}

export interface ApiAccessibleStore {
  id: string;
  code: string;
  name: string;
  city: string;
  timezone: string | null;
  groceryEnabled: boolean;
  cafeEnabled: boolean;
  isPrimary: boolean;
  roles: ApiAuthRoleSummary[];
  permissions: string[];
}

export type ApiSalesChannel = 'COUNTER' | 'SWIGGY' | 'ZOMATO';
export type ApiCafeServiceMode = 'DINE_IN' | 'TAKEAWAY' | 'DELIVERY';

export interface ApiAuthSessionData {
  accessToken?: string;
  tokenType?: string;
  expiresIn?: string;
  user: ApiAuthUser;
  organization: ApiOrganization;
  isOrgWide: boolean;
  orgRoles: ApiAuthRoleSummary[];
  orgPermissions: string[];
  accessibleStores: ApiAccessibleStore[];
}

export interface ApiPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}

export interface ApiListResponse<T> {
  success: boolean;
  data: T[];
  pagination: ApiPagination;
}

export interface ApiItemResponse<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface ApiStore {
  id: string;
  organizationId: string;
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
  openedAt: string | null;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiCafeMenuCategory {
  id: string;
  organizationId: string;
  storeId: string;
  name: string;
  sortOrder: number;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  itemCount?: number;
}

export type ApiRegisterKind = 'GROCERY' | 'CAFE';

export interface ApiCafeMenuItemPrice {
  id: string;
  channel: ApiSalesChannel;
  serviceMode: ApiCafeServiceMode;
  unitPrice: number;
  packagingCharge: number;
  isActive: boolean;
}

export interface ApiCafeMenuVariant {
  id: string;
  name: string;
  priceDelta: number;
  sortOrder?: number;
  isDefault: boolean;
  isActive?: boolean;
}

export interface ApiCafeMenuAddon {
  id: string;
  name: string;
  priceDelta: number;
  maxQuantity: number;
  sortOrder?: number;
  isActive?: boolean;
}

export interface ApiCafeMenuItem {
  id: string;
  organizationId: string;
  storeId: string;
  menuCategoryId: string;
  productId: string;
  displayName: string;
  description: string | null;
  sortOrder: number;
  isAvailable: boolean;
  isVeg?: boolean;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  category: { id: string; name: string } | null;
  product: {
    id: string;
    sku: string;
    name: string;
    catalogKind?: ApiProductCatalogKind;
    isVeg?: boolean;
    taxRate: number;
    baseUnit: string;
    isActive: boolean;
  } | null;
  prices: ApiCafeMenuItemPrice[];
  variants: ApiCafeMenuVariant[];
  addons: ApiCafeMenuAddon[];
}

export interface ApiCafeBoardItem {
  id: string;
  displayName: string;
  description: string | null;
  productId: string;
  isVeg?: boolean;
  taxRate: number;
  baseUnit: string;
  unitPrice: number;
  packagingCharge: number;
  variants: Array<{ id: string; name: string; priceDelta: number; isDefault: boolean }>;
  addons: Array<{ id: string; name: string; priceDelta: number; maxQuantity: number }>;
}

export interface ApiCafeBoard {
  store: {
    id: string;
    code: string;
    name: string;
    cafeEnabled: boolean;
    groceryEnabled: boolean;
  };
  channel: ApiSalesChannel;
  serviceMode: ApiCafeServiceMode;
  categories: Array<{
    id: string;
    name: string;
    sortOrder: number;
    items: ApiCafeBoardItem[];
  }>;
}

export interface ApiAuditLog {
  id: string;
  organizationId: string;
  storeId: string | null;
  store: { id: string; code: string; name: string } | null;
  actorAdminId: string | null;
  actor: { id: string; name: string; email: string } | null;
  actorRole: string;
  resource: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  ipAddress: string | null;
  summary: string;
  changes: Record<string, unknown> | null;
  createdAt: string;
}



export interface ApiStoreProduct {
  id: string;
  storeId: string;
  productId: string;
  isAvailable: boolean;
  sellingPriceOverride: number | null;
  minStockLevelOverride: number | null;
  effectiveSellingPrice: number;
  effectiveMinStockLevel: number;
  product: {
    id: string;
    sku: string;
    barcode: string | null;
    name: string;
    catalogKind?: ApiProductCatalogKind;
    isVeg?: boolean;
    baseUnit: string;
    isWeightBased: boolean;
    sellingPrice: number;
    mrp: number | null;
    taxRate: number;
    isActive: boolean;
    categoryName: string;
    brandName: string;
  };
  updatedAt: string;
}

export interface ApiEmployee {
  id: string;
  organizationId: string;
  employeeCode: string;
  name: string;
  email: string | null;
  phone: string;
  designation: string | null;
  primaryStoreId: string | null;
  isActive: boolean;
  joinedAt: string;
  archivedAt: string | null;
  hasLoginAccount: boolean;
  account: {
    id: string;
    email: string;
    isActive: boolean;
    lastLoginAt: string | null;
    orgRoles: { roleId: string; roleType: ApiRoleType; roleName: string }[];
    storeRoles: {
      storeId: string;
      storeCode?: string;
      roleId: string;
      roleType: ApiRoleType;
      roleName: string;
      isPrimary: boolean;
    }[];
  } | null;
  storePlacements: {
    storeId: string;
    storeCode?: string;
    storeName?: string;
  }[];
}

export interface ApiPermissionItem {
  id: string;
  resource: string;
  action: string;
  name: string;
  key: string;
  description: string | null;
}

export interface ApiRoleTemplate {
  id: string;
  name: string;
  roleType: ApiRoleType;
  scope: ApiRoleScope;
  priority: number;
  isSystem?: boolean;
  isLocked?: boolean;
  permissions: { id?: string; name: string; key: string; description?: string | null }[];
}

export interface ApiShiftTemplate {
  id: string;
  name: string;
  startTime: string;
  endTime: string;
  crossesMidnight: boolean;
}

export interface ApiStaffShift {
  id: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  employeeId: string;
  employeeCode: string;
  employeeName: string;
  shiftTemplateId: string | null;
  shiftTemplateName: string | null;
  businessDate: string;
  startsAt: string;
  endsAt: string;
  status: 'SCHEDULED' | 'COMPLETED' | 'ABSENT' | 'CANCELLED';
  notes: string | null;
}

export interface ApiCategory {
  id: string;
  name: string;
  slug: string;
  defaultGstRate: number;
  description: string | null;
  isActive: boolean;
  archivedAt: string | null;
}

export interface ApiBrand {
  id: string;
  name: string;
  country: string | null;
  isActive: boolean;
  archivedAt: string | null;
}

export type ApiProductUnit = 'PCS' | 'KG' | 'G' | 'L' | 'ML' | 'PACK' | 'BOX' | 'DOZEN';

export type ApiProductCatalogKind = 'GROCERY' | 'CAFE';

export interface ApiProduct {
  id: string;
  organizationId: string;
  categoryId: string;
  categoryName: string | null;
  brandId: string;
  brandName: string | null;
  sku: string;
  barcode: string | null;
  hsnCode: string | null;
  name: string;
  variant: string | null;
  catalogKind: ApiProductCatalogKind;
  unitQuantity: number | null;
  isVeg?: boolean;
  baseUnit: ApiProductUnit;
  isWeightBased: boolean;
  trackBatches: boolean;
  requiresExpiry: boolean;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number | null;
  taxRate: number;
  minStockLevel: number;
  imageUrl: string | null;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
  /** Present when list/create is scoped to an outlet (`storeId`). */
  storeAvailability?: {
    storeId: string;
    isAvailable: boolean;
    sellingPriceOverride: number | null;
    minStockLevelOverride: number | null;
  } | null;
  /** On-hand qty at the scoped outlet when `storeId` was passed to list/create. */
  storeStockOnHand?: number | null;
}

export interface ApiAuditLog {
  id: string;
  organizationId: string;
  storeId: string | null;
  store: { id: string; code: string; name: string } | null;
  actorAdminId: string | null;
  actor: { id: string; name: string; email: string } | null;
  actorRole: string;
  resource: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  ipAddress: string | null;
  summary: string;
  changes: Record<string, unknown> | null;
  createdAt: string;
}



export interface ApiSupplier {
  id: string;
  code: string;
  name: string;
  contactPerson: string | null;
  phone: string;
  email: string | null;
  address: string | null;
  gstin: string | null;
  paymentTerms: string | null;
  isActive: boolean;
  archivedAt: string | null;
}

export interface ApiCustomer {
  id: string;
  code: string;
  name: string;
  phone: string;
  membershipTier: 'REGULAR' | 'SILVER' | 'GOLD' | 'PLATINUM';
  isActive: boolean;
  email?: string | null;
  address?: string | null;
  archivedAt?: string | null;
}

export type ApiBatchStatus = 'ACTIVE' | 'QUARANTINED' | 'DEPLETED';

export type ApiStockMovementType =
  | 'OPENING'
  | 'STOCK_IN'
  | 'PURCHASE_GRN'
  | 'TRANSFER_IN'
  | 'RETURN_IN'
  | 'STOCK_OUT'
  | 'SALE'
  | 'TRANSFER_OUT'
  | 'RETURN_OUT'
  | 'DAMAGED'
  | 'EXPIRED'
  | 'MISSING'
  | 'ADJUSTMENT';

export interface ApiStockBalance {
  id: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  productId: string;
  sku: string;
  barcode: string | null;
  productName: string;
  baseUnit: ApiProductUnit;
  isWeightBased: boolean;
  trackBatches: boolean;
  requiresExpiry: boolean;
  isActiveProduct: boolean;
  isAvailableAtStore: boolean;
  outletCalendarDate: string;
  onHandQty: number;
  reservedQty: number;
  sellableQty: number;
  expiredQty: number;
  quarantinedQty: number;
  averageCost: number;
  valuation: number;
  effectiveMinStockLevel: number;
  earliestActiveExpiryDate: string | null;
  activeBatchCount?: number;
  batchesPreview?: Array<{
    batchNumber: string;
    remainingQty: number;
    expiryDate: string | null;
    status: ApiBatchStatus;
  }>;
  stockStatus: 'IN_STOCK' | 'LOW_STOCK' | 'OUT_OF_STOCK';
  lastMovementAt: string | null;
}

export interface ApiStockBatch {
  id: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  productId: string;
  sku: string;
  productName: string;
  baseUnit: ApiProductUnit;
  batchNumber: string;
  mfgDate: string | null;
  expiryDate: string | null;
  bestBeforeDate: string | null;
  receivedQty: number;
  remainingQty: number;
  costPrice: number;
  status: ApiBatchStatus;
  quarantineReason: string | null;
  isExpired: boolean;
  daysUntilExpiry: number | null;
  expiryHealth: 'EXPIRED' | 'EXPIRING_SOON' | 'HEALTHY';
  isSellableToday: boolean;
  receivedAt: string;
}

export interface ApiStockMovement {
  id: string;
  storeId: string;
  storeCode: string;
  storeName: string;
  productId: string;
  sku: string;
  productName: string;
  baseUnit: ApiProductUnit;
  batchId: string | null;
  batchNumber: string | null;
  movementType: ApiStockMovementType;
  previousQty: number;
  movementQty: number;
  updatedQty: number;
  batchPreviousQty: number | null;
  batchUpdatedQty: number | null;
  unitCost: number;
  reason: string;
  referenceType: string | null;
  referenceId: string | null;
  referenceNo: string | null;
  actorAdminId: string;
  actorName: string;
  occurredAt: string;
  businessDate: string;
}

export interface ApiStockReconciliation {
  ok: boolean;
  storeId: string;
  checkedSkus: number;
  discrepancyCount: number;
  discrepancies: Array<Record<string, unknown>>;
}

export type ApiOfferType = 'PERCENTAGE' | 'FIXED' | 'BOGO';
export type ApiOfferScope = 'ALL' | 'CATEGORY' | 'PRODUCT';

export interface ApiOffer {
  id: string;
  organizationId: string;
  code: string;
  name: string;
  type: ApiOfferType;
  value: number;
  scope: ApiOfferScope;
  categoryId: string | null;
  productId: string | null;
  storeId: string | null;
  category: { id: string; name: string } | null;
  product: { id: string; sku: string; name: string } | null;
  store: { id: string; code: string; name: string } | null;
  minOrderAmount: number;
  startDate: string;
  endDate: string;
  isActive: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiAuditLog {
  id: string;
  organizationId: string;
  storeId: string | null;
  store: { id: string; code: string; name: string } | null;
  actorAdminId: string | null;
  actor: { id: string; name: string; email: string } | null;
  actorRole: string;
  resource: string;
  action: string;
  entityType: string;
  entityId: string;
  requestId: string;
  ipAddress: string | null;
  summary: string;
  changes: Record<string, unknown> | null;
  createdAt: string;
}

export type ApiTenderMethod = 'CASH' | 'UPI' | 'CARD';
export type ApiReturnDisposition = 'RESTOCKABLE' | 'DAMAGED_DISPOSE' | 'EXPIRED_DISPOSE';

export interface ApiPosRegisterAssignment {
  adminId: string;
  adminName: string;
  adminEmail: string;
  employeeCode: string | null;
  designation: string | null;
  isPrimary: boolean;
}

export interface ApiPosRegister {
  id: string;
  storeId: string;
  store: { id: string; code: string; name: string; city: string };
  code: string;
  name: string;
  registerKind?: ApiRegisterKind;
  isActive: boolean;
  assignedToMe?: boolean;
  assignments?: ApiPosRegisterAssignment[];
}

export interface ApiRegisterSession {
  id: string;
  storeId: string;
  store?: { id: string; code: string; name: string };
  registerId: string;
  register: { id: string; code: string; name: string } | null;
  openedByAdminId: string;
  openedByName: string | null;
  closedByAdminId: string | null;
  closedByName?: string | null;
  status: 'OPEN' | 'CLOSED' | 'FORCE_CLOSED';
  openingBusinessDate: string;
  closingBusinessDate: string | null;
  openedAt: string;
  closedAt: string | null;
  openingFloat: number;
  cashSalesTotal: number;
  cashRefundsTotal: number;
  paidInTotal: number;
  paidOutTotal: number;
  safeDropTotal?: number;
  liveDrawerCash: number;
  expectedClosingCash: number | null;
  actualClosingCash: number | null;
  varianceAmount: number | null;
  closeNotes: string | null;
}

export interface ApiSaleItem {
  id: string;
  productId: string;
  menuItemId?: string | null;
  skuSnapshot: string;
  nameSnapshot: string;
  hsnSnapshot: string | null;
  unitSnapshot: string;
  quantity: number;
  returnedQty: number;
  unitPrice: number;
  packagingCharge?: number;
  taxRate: number;
  discountAmount: number;
  taxAmount: number;
  lineTotal: number;
  refundedAmount: number;
}

export interface ApiSalePayment {
  id: string;
  method: ApiTenderMethod;
  status: 'CAPTURED';
  amount: number;
  refundedAmount: number;
  referenceNo: string | null;
  receivedAt: string;
}

export interface ApiSale {
  id: string;
  organizationId: string;
  storeId: string;
  store: { id: string; code: string; name: string; city: string } | null;
  registerId: string;
  registerSessionId: string;
  register?: { id: string; code: string; name: string } | null;
  documentNo: string;
  customerId: string | null;
  customer: { id: string; code: string; name: string; phone: string } | null;
  cashierAdminId: string;
  cashierNameSnapshot: string;
  sellerNameSnapshot: string;
  sellerGstinSnapshot: string | null;
  sellerAddressSnapshot: string;
  currencyCode: string;
  isTaxInclusive: boolean;
  status: 'COMPLETED' | 'PARTIAL_RETURN' | 'RETURNED';
  salesChannel?: ApiSalesChannel;
  serviceMode?: ApiCafeServiceMode | null;
  packagingTotal?: number;
  externalOrderId?: string | null;
  externalChannelRef?: string | null;
  subtotal: number;
  itemDiscountTotal: number;
  invoiceDiscount: number;
  couponCode: string | null;
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
  paidTotal: number;
  changeGiven: number;
  occurredAt: string;
  businessDate: string;
  items: ApiSaleItem[];
  payments: ApiSalePayment[];
}

export interface ApiSalesReturn {
  id: string;
  storeId: string;
  store: { id: string; code: string; name: string } | null;
  registerId: string;
  registerSessionId: string;
  originalSaleId: string;
  originalDocumentNo: string | null;
  documentNo: string;
  status: 'COMPLETED';
  reason: string;
  totalRefundAmount: number;
  processedByName: string | null;
  occurredAt: string;
  businessDate: string;
  items: Array<{
    id: string;
    originalSaleItemId: string;
    productId: string;
    productName: string | null;
    disposition: ApiReturnDisposition;
    quantity: number;
    refundAmount: number;
  }>;
  payments: Array<{
    id: string;
    method: ApiTenderMethod;
    amount: number;
    referenceNo: string | null;
  }>;
}

export interface ApiCouponPreview {
  code: string;
  name: string;
  discountAmount: number;
}

export interface ApiDashboardSummary {
  rangeDays: 7 | 14 | 30 | 90;
  kpis: {
    todayRevenue: number;
    totalSales: number;
    invoiceCount: number;
    grossProfit: number;
    totalReturns: number;
    inventoryValuation: number;
    totalProducts: number;
    lowStockCount: number;
    expiringCount: number;
    activeStores: number;
    activeEmployees: number;
  };
  trend: Array<{
    date: string;
    day: string;
    revenue: number;
    invoices: number;
  }>;
  paymentMix: Array<{ name: string; value: number }>;
  storePerformance: Array<{
    storeId: string;
    code: string;
    name: string;
    revenue: number;
    returns: number;
  }>;
  categorySales: Array<{ name: string; value: number }>;
  topProducts: Array<{
    productId: string;
    name: string;
    sku: string;
    qty: number;
    rev: number;
  }>;
  recentTransactions: Array<{
    id: string;
    documentNo: string;
    storeName: string;
    customerName: string;
    grandTotal: number;
    paymentMethod: string;
    completedAt: string;
  }>;
  lowStockAlerts: Array<{
    productId: string;
    productName: string;
    sku: string;
    storeCode: string;
    storeName: string;
    qty: number;
    min: number;
    unit: string;
  }>;
}
