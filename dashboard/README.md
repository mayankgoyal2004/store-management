# FreshMart ERP — Multi-Store Grocery ERP & POS Management System

Enterprise-grade, frontend-only Multi-Store Grocery ERP & POS web application built with React, TypeScript, Vite, TanStack Router, TanStack Table, TanStack Query, Tailwind CSS, shadcn/ui-inspired components, Recharts, Zustand, React Hook Form, Zod, and Sonner.

## Quick Start

```bash
npm install
npm run dev
```

Build for production:

```bash
npm run build
npm run preview
```

## Included Modules

- **Executive Dashboard**: KPIs, 14-day sales trend, revenue vs. expenses, store comparison, category mix, payment breakdown, alerts, recent transactions.
- **Full-Screen POS Terminal**: Barcode scanner lookup (`F2`), weight-based loose item billing, cart, item/invoice discounts, promo coupons, GST breakdown, customer/walk-in, Hold/Resume (`F4`), Cash/UPI/Card/Split/Udhaar checkout (`F8`), cash register open/close, thermal receipt preview & print.
- **Product Management**: 105 Indian grocery SKUs, TanStack Table (sort, search, filter, pagination, column visibility, row selection), React Hook Form + Zod validation, duplicate SKU/barcode prevention, CSV bulk import with validation preview, CSV export, barcode label preview.
- **Inventory Management**: Store-isolated stock, Stock IN / Stock OUT (Damaged, Expired, Missing), Physical Stock Verification, Batch & Expiry tracking, Stock Ledger with negative-stock prevention.
- **Stock Transfers**: Full inter-store workflow (`Requested → Approved → Dispatched / In Transit → Received`) updating source/destination stock accurately.
- **Procurement & Suppliers**: Purchase Orders, Goods Received Notes (GRN) with partial/full receiving, Supplier Directory & Ledger, Purchase Returns.
- **Returns & Refunds**: Customer & Supplier returns with restockable/non-restockable handling and financial adjustments.
- **Customers & Offers**: Customer directory, loyalty points, Udhaar/Credit repayment & ledger, Offers/Discounts & Coupons.
- **Multi-Store & Staff**: Store management, Employee directory, Shifts, Attendance, Salary records, Role-Based Permission Matrix & live Demo Role Switcher.
- **Finance & Reports**: P&L statement, Expense tracking (6 categories), 15 filterable & CSV-exportable/printable reports.
- **Administration**: Live Notifications, Audit Logs, and System Settings (with LocalStorage data reset).
