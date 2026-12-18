export type RoleName =
  | 'Super Admin'
  | 'Store Owner'
  | 'Store Manager'
  | 'Cashier'
  | 'Inventory Manager'
  | 'Accountant';

export interface Store {
  id: string;
  code: string;
  name: string;
  city: string;
  address: string;
  phone: string;
  email: string;
  gstin: string;
  managerId: string;
  active: boolean;
  openedAt: string;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  gstRate: number;
  description: string;
}

export interface Brand {
  id: string;
  name: string;
  country: string;
  active: boolean;
}

export interface Product {
  id: string;
  sku: string;
  barcode: string;
  name: string;
  categoryId: string;
  brandId: string;
  unit: 'pcs' | 'kg' | 'g' | 'L' | 'ml' | 'pack' | 'box' | 'dozen';
  isWeightBased: boolean;
  variant?: string;
  purchasePrice: number;
  sellingPrice: number;
  mrp: number;
  taxRate: number; // GST %
  minStockLevel: number;
  storePrices?: Record<string, number>;
  imageUrl?: string;
  active: boolean;
  createdAt: string;
}

export interface StockBatch {
  id: string;
  productId: string;
  storeId: string;
  batchNumber: string;
  mfgDate: string;
  expiryDate: string;
  quantity: number;
  costPrice: number;
}

export type StockMovementType =
  | 'OPENING'
  | 'STOCK_IN'
  | 'STOCK_OUT'
  | 'SALE'
  | 'PURCHASE_GRN'
  | 'TRANSFER_OUT'
  | 'TRANSFER_IN'
  | 'RETURN_IN'
  | 'RETURN_OUT'
  | 'ADJUSTMENT'
  | 'DAMAGED'
  | 'EXPIRED'
  | 'MISSING';

export interface StockMovement {
  id: string;
  productId: string;
  storeId: string;
  batchNumber: string;
  movementType: StockMovementType;
  previousQty: number;
  movementQty: number;
  updatedQty: number;
  reason: string;
  staffName: string;
  timestamp: string;
  referenceNo: string;
}

export type PaymentMethod = 'CASH' | 'UPI' | 'CARD' | 'SPLIT' | 'UDHAAR';

export interface SaleItem {
  productId: string;
  productName: string;
  sku: string;
  unit: string;
  quantity: number;
  unitPrice: number;
  costPrice: number;
  discount: number;
  taxRate: number;
  taxAmount: number;
  total: number;
}

export interface Sale {
  id: string;
  invoiceNo: string;
  storeId: string;
  customerId: string | null;
  customerName: string;
  cashierId: string;
  cashierName: string;
  items: SaleItem[];
  subtotal: number;
  itemDiscount: number;
  invoiceDiscount: number;
  couponCode?: string;
  taxTotal: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  paymentBreakdown?: { cash?: number; upi?: number; card?: number; udhaar?: number };
  cashReceived?: number;
  changeGiven?: number;
  status: 'COMPLETED' | 'PARTIAL_RETURN' | 'RETURNED';
  createdAt: string;
}

export interface HeldOrder {
  id: string;
  label: string;
  storeId: string;
  customerId: string | null;
  items: { productId: string; quantity: number; discount: number }[];
  invoiceDiscount: number;
  couponCode: string;
  createdAt: string;
}

export interface CashRegisterSession {
  id: string;
  storeId: string;
  cashierName: string;
  openedAt: string;
  closedAt?: string;
  openingCash: number;
  cashSales: number;
  cashRefunds: number;
  expectedClosingCash: number;
  actualClosingCash?: number;
  status: 'OPEN' | 'CLOSED';
}

export interface Supplier {
  id: string;
  name: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  gstin: string;
  paymentTerms: string;
  totalPurchases: number;
  outstandingBalance: number;
  active: boolean;
}

export type POStatus = 'DRAFT' | 'ORDERED' | 'PARTIALLY_RECEIVED' | 'RECEIVED' | 'COMPLETED';

export interface PurchaseOrderItem {
  productId: string;
  productName: string;
  orderedQty: number;
  receivedQty: number;
  unitCost: number;
  taxRate: number;
}

export interface PurchaseOrder {
  id: string;
  poNumber: string;
  supplierId: string;
  storeId: string;
  status: POStatus;
  paymentStatus: 'UNPAID' | 'PARTIAL' | 'PAID';
  paidAmount: number;
  items: PurchaseOrderItem[];
  subtotal: number;
  taxTotal: number;
  grandTotal: number;
  createdAt: string;
  expectedDate: string;
  grnNumbers: string[];
}

export type TransferStatus = 'REQUESTED' | 'APPROVED' | 'DISPATCHED' | 'IN_TRANSIT' | 'RECEIVED' | 'CANCELLED';

export interface StockTransfer {
  id: string;
  transferNo: string;
  sourceStoreId: string;
  destinationStoreId: string;
  items: { productId: string; productName: string; quantity: number }[];
  status: TransferStatus;
  requestedBy: string;
  approvedBy?: string;
  createdAt: string;
  updatedAt: string;
  notes?: string;
}

export interface Employee {
  id: string;
  employeeCode: string;
  name: string;
  email: string;
  phone: string;
  storeId: string;
  role: RoleName;
  shift: 'Morning (7AM–3PM)' | 'Evening (3PM–11PM)' | 'General (9AM–6PM)';
  salary: number;
  attendancePercent: number;
  joinedAt: string;
  active: boolean;
}

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  membership: 'Regular' | 'Silver' | 'Gold' | 'Platinum';
  loyaltyPoints: number;
  totalSpent: number;
  udhaarBalance: number;
  joinedAt: string;
}

export interface CustomerLedgerEntry {
  id: string;
  customerId: string;
  date: string;
  type: 'PURCHASE_UDHAAR' | 'REPAYMENT' | 'REFUND';
  amount: number;
  reference: string;
  note: string;
}

export type ExpenseCategory =
  | 'Rent'
  | 'Electricity'
  | 'Employee salaries'
  | 'Transportation'
  | 'Maintenance'
  | 'Miscellaneous';

export interface Expense {
  id: string;
  storeId: string;
  category: ExpenseCategory;
  description: string;
  amount: number;
  date: string;
  paymentMode: 'CASH' | 'UPI' | 'BANK';
  recordedBy: string;
}

export interface ReturnRecord {
  id: string;
  returnNo: string;
  type: 'CUSTOMER' | 'SUPPLIER';
  storeId: string;
  referenceNo: string;
  partyName: string;
  items: { productId: string; productName: string; quantity: number; refundAmount: number; restockable: boolean }[];
  totalAmount: number;
  reason: string;
  refundMethod: 'CASH' | 'UPI' | 'STORE_CREDIT' | 'UDHAAR_ADJUST';
  status: 'PENDING' | 'APPROVED' | 'COMPLETED';
  createdAt: string;
}

export interface Offer {
  id: string;
  name: string;
  code: string;
  type: 'PERCENTAGE' | 'FIXED' | 'BOGO';
  value: number;
  scope: 'ALL' | 'CATEGORY' | 'PRODUCT';
  scopeId?: string;
  storeId: string | 'ALL';
  minOrderAmount: number;
  startDate: string;
  endDate: string;
  active: boolean;
}

export interface AuditLog {
  id: string;
  timestamp: string;
  actor: string;
  role: RoleName;
  module: string;
  action: string;
  details: string;
  storeId: string;
}

export interface SystemSettings {
  businessName: string;
  brandName: string;
  brandLogoUrl: string;
  tagline: string;
  gstin: string;
  phone: string;
  email: string;
  currency: 'INR';
  defaultGstRate: number;
  invoicePrefix: string;
  nextInvoiceNumber: number;
  receiptHeader: string;
  receiptFooter: string;
  barcodeFormat: 'EAN-13' | 'CODE-128';
  barcodePrefix: string;
  printerWidth: '58mm' | '80mm';
  printCopies: number;
  autoPrintReceipt: boolean;
  lowStockAlertEnabled: boolean;
  expiryAlertEnabled: boolean;
  expiryWarningDays: number;
}

export interface ErpDataset {
  stores: Store[];
  categories: Category[];
  brands: Brand[];
  products: Product[];
  stock: Record<string, Record<string, number>>; // storeId -> productId -> qty
  inTransitStock: Record<string, number>; // productId -> qty
  batches: StockBatch[];
  movements: StockMovement[];
  sales: Sale[];
  heldOrders: HeldOrder[];
  registerSessions: CashRegisterSession[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  transfers: StockTransfer[];
  employees: Employee[];
  customers: Customer[];
  customerLedger: CustomerLedgerEntry[];
  expenses: Expense[];
  returns: ReturnRecord[];
  offers: Offer[];
  auditLogs: AuditLog[];
  settings: SystemSettings;
}
