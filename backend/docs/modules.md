# Project: Multi-Store Grocery ERP & POS Management System

Act as a senior frontend engineer and SaaS UI/UX designer. Build a complete, modern, interactive grocery store management application for a client demonstration.

The client operates multiple grocery stores and wants centralized software to manage POS billing, inventory, products, purchases, stock movements, employees, revenue and business operations.

## 1. Technology Stack

Use the following technologies:

- React with TypeScript
- Vite
- TanStack Router
- TanStack Table
- TanStack Query where appropriate
- Tailwind CSS
- shadcn/ui
- Lucide React icons
- Recharts for data visualization
- Zustand for global state management
- React Hook Form and Zod for form validation
- Sonner for toast notifications
- LocalStorage for mock data persistence

This is a frontend-only application. Do not implement a backend, real database or external API integrations.

Create a mock service layer that can easily be replaced with real backend APIs in the future.

## 2. UI/UX Design Requirements

Build a premium, enterprise-grade retail management dashboard.

- Clean, minimalist and professional SaaS design.
- Use modern typography such as Inter or Geist.
- Collapsible sidebar navigation.
- Global search with command palette.
- Store switching dropdown.
- Breadcrumb navigation.
- Notification dropdown.
- User profile dropdown.
- Light and dark mode.
- Responsive desktop, tablet and mobile layouts.
- Consistent spacing and typography.
- Subtle shadows and neutral borders.
- Emerald green accent color.
- Skeleton loaders, empty states and error states.
- Interactive dialogs, drawers, dropdowns and tooltips.
- Avoid excessive gradients, rounded cards, oversized headings and unnecessary animations.
- Use compact, information-rich layouts suitable for enterprise software.

Take design inspiration from Shopify Admin, Linear, Square POS and modern shadcn/ui dashboards without directly copying their branding.

## 3. Dashboard Module

Create a centralized dashboard with the following:

- Today's revenue
- Total sales
- Gross profit
- Total expenses
- Inventory valuation
- Total products
- Low-stock products
- Expiring products
- Total stores
- Active employees
- Sales trend chart
- Revenue versus expenses chart
- Store-wise performance
- Category-wise sales
- Payment method breakdown
- Top-selling products
- Recent transactions
- Inventory alerts
- Date range and store filters

All charts and metrics should respond to relevant mock data and filters.

## 4. POS & Billing Module

Create a dedicated, professional, full-screen POS interface optimized for fast checkout.

Include:

- Barcode scanner input
- Automatic product lookup after scanning
- Manual product search
- Category filters
- Product grid and list view
- Product images
- Shopping cart
- Quantity increase/decrease
- Weight-based product billing
- Remove cart items
- Product-level discounts
- Invoice-level discounts
- Tax calculation
- Customer selection
- Walk-in customer option
- Hold and resume orders
- Cash payments
- UPI payments
- Card payments
- Split payments
- Credit/Udhaar payments
- Cash received and change calculation
- Receipt preview
- Print-friendly invoice
- Transaction history
- Return and refund interface
- Cash register opening and closing

When checkout is completed, automatically deduct inventory, create a sales transaction and update dashboard revenue.

Support keyboard shortcuts for frequently used POS operations.

## 5. Product Management Module

Create a complete product management interface using TanStack Table.

Include:

- Product listing
- Single product creation
- Product editing
- Product details
- Bulk product upload using CSV or Excel
- Downloadable import template
- Import preview and validation
- Bulk product editing
- Bulk product deletion with confirmation
- Product export
- Barcode scanning
- Barcode generation
- Barcode label preview
- SKU management
- Category management
- Brand management
- Unit management
- Product variants
- Product images
- Purchase price
- Selling price
- MRP
- Tax rate
- Minimum stock level
- Active/inactive status

Support pagination, column visibility, sorting, filtering, search and row selection.

Prevent duplicate SKU and barcode entries.

## 6. Inventory Management Module

Build a complete inventory management system with store-specific stock.

Include:

- Current stock
- Stock IN
- Stock OUT
- Single stock entry
- Bulk stock entry
- Barcode-based stock entry
- Opening stock
- Inventory adjustments
- Physical stock verification
- Damaged stock
- Expired stock
- Missing stock
- Low-stock alerts
- Out-of-stock alerts
- Batch management
- Manufacturing date
- Expiry date
- Inventory valuation
- Stock movement history
- Store-wise stock availability
- Stock ledger
- Inventory export

Every inventory movement must record:

- Product
- Store
- Batch
- Movement type
- Previous quantity
- Movement quantity
- Updated quantity
- Reason
- Staff member
- Date and time
- Reference number

Prevent negative inventory.

## 7. Purchase Management Module

Include:

- Purchase orders
- Create purchase order
- Supplier selection
- Product selection
- Purchase quantity and cost
- Purchase invoice
- Goods Received Note (GRN)
- Partial stock receiving
- Purchase returns
- Purchase history
- Payment status
- Outstanding payments

Purchase order lifecycle:

Draft → Ordered → Partially Received → Received → Completed

Receiving goods should automatically update inventory.

## 8. Supplier Management Module

Include:

- Supplier directory
- Add/edit supplier
- Contact information
- Business information
- GST number
- Supplied products
- Purchase history
- Total purchases
- Outstanding balance
- Payment history
- Supplier returns
- Supplier transaction ledger
- Active/inactive status

## 9. Multi-Store Management Module

Support multiple grocery stores from a centralized dashboard.

Include:

- Create and edit stores
- Store name and code
- Store address
- Store manager
- Store contact information
- Store-specific inventory
- Store-specific selling prices
- Store-specific staff
- Store-specific sales
- Store-specific expenses
- Store performance comparison
- Active/inactive status

Maintain a centralized product catalogue while keeping inventory separate for every store.

Global store switching should update the relevant application data.

## 10. Stock Transfer Module

Include:

- Create transfer request
- Source store
- Destination store
- Product selection
- Transfer quantity
- Available stock validation
- Transfer approval
- Dispatch confirmation
- Receive confirmation
- Transfer history
- Transfer cancellation

Transfer lifecycle:

Requested → Approved → Dispatched → In Transit → Received

Deduct source inventory on dispatch and increase destination inventory on receipt. Track in-transit inventory separately.

## 11. Staff Management Module

Include:

- Employee directory
- Create/edit employee
- Employee profile
- Store assignment
- Role assignment
- Shift management
- Attendance
- Salary records
- Employee performance
- Cashier transaction history
- Staff activity logs
- Active/inactive status

Create a role-based permission management interface.

Default roles:

- Super Admin
- Store Owner
- Store Manager
- Cashier
- Inventory Manager
- Accountant

Provide a demo role switcher to preview different permissions.

## 12. Customer Management Module

Include:

- Customer directory
- Add/edit customers
- Customer contact details
- Purchase history
- Total spending
- Loyalty points
- Membership
- Credit/Udhaar balance
- Credit repayment
- Customer transaction ledger

## 13. Finance & Revenue Module

Include:

- Total revenue
- Net sales
- Gross profit
- Operating profit
- Cost of goods sold
- Expense management
- Expense categories
- Supplier outstanding payments
- Customer outstanding balances
- Cash flow overview
- Daily cash register summary
- Payment method breakdown
- Store-wise profitability
- Profit and loss statement

Expense categories should include:

- Rent
- Electricity
- Employee salaries
- Transportation
- Maintenance
- Miscellaneous

Calculate financial metrics from mock transactions rather than using unrelated hardcoded values.

## 14. Returns & Refunds Module

Include:

- Customer returns
- Supplier returns
- Invoice lookup
- Product selection
- Partial returns
- Return reasons
- Refund amount
- Refund payment method
- Restockable/non-restockable products
- Approval workflow
- Return history

Only restock products that are eligible for resale. Update financial records accordingly.

## 15. Offers & Discounts Module

Include:

- Percentage discounts
- Fixed amount discounts
- Product-specific discounts
- Category-specific discounts
- Buy one get one offers
- Coupon codes
- Store-specific offers
- Offer start and expiry dates
- Active/inactive status

## 16. Reports & Analytics Module

Create separate reports for:

- Sales report
- Purchase report
- Inventory report
- Stock movement report
- Profit and loss report
- Expense report
- Tax report
- Staff performance report
- Store performance report
- Supplier report
- Customer report
- Damaged stock report
- Expired product report
- Best-selling products
- Slow-moving products

Support date range selection, store filters, category filters, CSV export and print-friendly report layouts.

## 17. Notifications & Audit Logs

Include notifications for:

- Low stock
- Out of stock
- Expiring products
- Expired products
- Pending purchase orders
- Pending stock transfers
- Outstanding supplier payments

Create an audit log interface recording staff actions, stock changes, product updates, refunds and financial adjustments.

## 18. Settings Module

Include:

- Business profile
- Company branding
- Currency settings
- Tax configuration
- Invoice settings
- Receipt customization
- POS preferences
- Barcode settings
- Printer configuration interface
- Notification preferences
- Roles and permissions
- Mock data reset
- Theme preferences

Use INR as the default currency and configurable GST tax rates.

## 19. Sidebar Navigation

Organize navigation into logical groups:

**Overview**
- Dashboard

**Retail Operations**
- POS Terminal
- Sales
- Returns & Refunds
- Customers
- Offers & Discounts

**Inventory**
- Products
- Categories
- Brands
- Current Stock
- Stock IN
- Stock OUT
- Stock Transfers
- Batch & Expiry
- Stock Ledger

**Procurement**
- Purchase Orders
- Goods Receiving
- Suppliers
- Purchase Returns

**Business Management**
- Stores
- Staff
- Roles & Permissions
- Expenses
- Finance
- Reports

**Administration**
- Notifications
- Audit Logs
- Settings

## 20. Demo Data Requirements

Generate realistic Indian grocery business data.

Include:

- 3 grocery store branches
- At least 100 products
- 12 product categories
- 15 suppliers
- 20 employees
- 50 customers
- 200 historical sales transactions
- Multiple purchase orders
- Stock transfer records
- Expense records
- Low-stock products
- Expiring products
- Damaged stock records

Use realistic products such as rice, atta, sugar, milk, tea, cooking oil, biscuits, vegetables, beverages and household products.

Persist changes in LocalStorage so that refreshing the browser does not reset the demonstration.

## 21. Functional Requirements

Do not build a static dashboard with non-functional buttons.

Ensure that:

- Products can be created, edited and deleted.
- Bulk upload imports valid product records.
- POS checkout updates inventory and revenue.
- Stock IN increases inventory.
- Stock OUT decreases inventory.
- Store switching changes store-specific data.
- Purchase receiving updates stock.
- Stock transfers update both stores correctly.
- Staff can be created and assigned to stores.
- Expenses affect operating profit.
- Returns update inventory and sales records appropriately.
- Search, sorting, pagination and filters work.
- Forms provide proper validation.
- All major actions display success or error feedback.
- Destructive actions require confirmation.

All modules should use interconnected mock data.

## 22. Project Structure

Use a scalable, feature-based architecture.

```text
src/
├── app/
├── assets/
├── components/
│   ├── ui/
│   ├── shared/
│   └── layout/
├── features/
│   ├── dashboard/
│   ├── pos/
│   ├── products/
│   ├── inventory/
│   ├── purchases/
│   ├── suppliers/
│   ├── stores/
│   ├── transfers/
│   ├── staff/
│   ├── customers/
│   ├── finance/
│   ├── reports/
│   └── settings/
├── hooks/
├── lib/
├── routes/
├── services/
├── stores/
├── mocks/
├── types/
└── utils/
```

Use reusable components, strongly typed interfaces and centralized utility functions. Avoid oversized components and duplicated business logic.

## 23. Development Instructions

- Initialize the project using Vite and TypeScript.
- Install and configure all required dependencies.
- Build the application shell and design system first.
- Implement routing and sidebar navigation.
- Build centralized mock data and service layers.
- Implement all modules with interconnected functionality.
- Prioritize dashboard, POS, products and inventory.
- Ensure consistent design across every page.
- Run TypeScript checks and linting.
- Run the production build and fix errors.
- Verify navigation and major business workflows.
- Include a README with installation and usage instructions.

Do not stop after creating the project structure or dashboard. Implement the actual application.

Do not ask unnecessary questions. Make reasonable technical decisions and document assumptions.

## Final Deliverable

Deliver a polished, fully navigable, interactive frontend application suitable for a professional client demonstration.

The application should look and behave like a real commercial grocery ERP product, not a generic admin template or a collection of disconnected UI screens.

The application must run using:

```bash
npm install
npm run dev
```

Use FreshLedger ERP as the temporary application name.