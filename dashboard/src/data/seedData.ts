import {
  AuditLog, Brand, Category, Customer, CustomerLedgerEntry, Employee, ErpDataset,
  Expense, ExpenseCategory, Offer, PaymentMethod, Product, PurchaseOrder,
  ReturnRecord, RoleName, Sale, StockBatch, StockMovement, StockTransfer, Store, Supplier,
} from '@/types/erp';

function seededRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function isoDaysAgo(days: number, hourOffset = 10): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  d.setHours(hourOffset, Math.floor((days * 17) % 60), 0, 0);
  return d.toISOString();
}

function isoDaysFromNow(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function createSeedData(): ErpDataset {
  const rand = seededRand(42077);

  const stores: Store[] = [
    {
      id: 'STR-CHD',
      code: 'FM-CHD-01',
      name: 'FreshMart Sector 17 (Flagship)',
      city: 'Chandigarh',
      address: 'SCO 42-43, Sector 17-E, Chandigarh 160017',
      phone: '+91 172 4012201',
      email: 'sector17@freshmarterp.in',
      gstin: '04AABCF4512K1Z5',
      managerId: 'EMP-003',
      active: true,
      openedAt: '2022-04-12',
    },
    {
      id: 'STR-MOH',
      code: 'FM-MOH-02',
      name: 'FreshMart Mohali Phase 7',
      city: 'Mohali',
      address: 'SCF 18, Phase 7 Market, SAS Nagar, Mohali 160062',
      phone: '+91 172 4012202',
      email: 'mohali7@freshmarterp.in',
      gstin: '03AABCF4512K1Z8',
      managerId: 'EMP-004',
      active: true,
      openedAt: '2023-08-05',
    },
    {
      id: 'STR-PKL',
      code: 'FM-PKL-03',
      name: 'FreshMart Panchkula Sec 11',
      city: 'Panchkula',
      address: 'SCO 9, Sector 11 Main Market, Panchkula 134109',
      phone: '+91 172 4012203',
      email: 'panchkula11@freshmarterp.in',
      gstin: '06AABCF4512K1Z1',
      managerId: 'EMP-005',
      active: true,
      openedAt: '2024-02-20',
    },
  ];

  const categories: Category[] = [
    { id: 'CAT-01', name: 'Atta, Rice & Grains', slug: 'atta-rice-grains', gstRate: 5, description: 'Staple flours, basmati rice, and millets' },
    { id: 'CAT-02', name: 'Pulses & Dal', slug: 'pulses-dal', gstRate: 5, description: 'Unpolished lentils, chana, rajma, and dals' },
    { id: 'CAT-03', name: 'Cooking Oil & Ghee', slug: 'oil-ghee', gstRate: 5, description: 'Mustard, refined, olive oils, and desi ghee' },
    { id: 'CAT-04', name: 'Dairy & Paneer', slug: 'dairy-paneer', gstRate: 5, description: 'Fresh milk, curd, butter, cheese, and paneer' },
    { id: 'CAT-05', name: 'Fresh Vegetables & Fruits', slug: 'fresh-produce', gstRate: 0, description: 'Farm-fresh daily produce (weight-based)' },
    { id: 'CAT-06', name: 'Spices & Masala', slug: 'spices-masala', gstRate: 5, description: 'Whole spices and blended Indian masalas' },
    { id: 'CAT-07', name: 'Tea, Coffee & Beverages', slug: 'beverages', gstRate: 12, description: 'CTC tea, instant coffee, juices, soft drinks' },
    { id: 'CAT-08', name: 'Biscuits & Snacks', slug: 'snacks', gstRate: 12, description: 'Biscuits, namkeen, chips, noodles' },
    { id: 'CAT-09', name: 'Sugar, Salt & Bakery', slug: 'sugar-bakery', gstRate: 5, description: 'Sugar, jaggery, salt, bread, and rusks' },
    { id: 'CAT-10', name: 'Household & Cleaning', slug: 'household', gstRate: 18, description: 'Detergents, dishwash, floor cleaners' },
    { id: 'CAT-11', name: 'Personal Care', slug: 'personal-care', gstRate: 18, description: 'Soaps, shampoos, toothpaste, skincare' },
    { id: 'CAT-12', name: 'Dry Fruits & Packaged', slug: 'dry-fruits', gstRate: 12, description: 'Almonds, cashews, kishmish, sauces, honey' },
  ];

  const brands: Brand[] = [
    'Aashirvaad', 'India Gate', 'Fortune', 'Amul', 'Verka', 'Tata Sampann',
    'MDH', 'Everest', 'Brooke Bond', 'Britannia', 'Haldiram', 'Surf Excel',
    'Dabur', 'HUL / Dove', 'FarmFresh Local',
  ].map((name, i) => ({
    id: `BRD-${String(i + 1).padStart(2, '0')}`,
    name,
    country: 'India',
    active: true,
  }));

  // 105 realistic Indian grocery SKUs
  const rawCatalog: [string, string, string, Product['unit'], boolean, number, number, number][] = [
    // [name, categoryId, brandId, unit, isWeightBased, purchasePrice, sellingPrice, mrp]
    ['Aashirvaad Shudh Chakki Atta 10kg', 'CAT-01', 'BRD-01', 'pack', false, 415, 465, 495],
    ['Aashirvaad Multigrain Atta 5kg', 'CAT-01', 'BRD-01', 'pack', false, 265, 305, 325],
    ['India Gate Classic Basmati Rice 5kg', 'CAT-01', 'BRD-02', 'pack', false, 780, 890, 960],
    ['India Gate Tibar Basmati Rice 5kg', 'CAT-01', 'BRD-02', 'pack', false, 520, 595, 640],
    ['Loose Sharbati Wheat Grain', 'CAT-01', 'BRD-15', 'kg', true, 34, 42, 46],
    ['Loose Sona Masoori Rice', 'CAT-01', 'BRD-15', 'kg', true, 54, 66, 72],
    ['Fortune Besan Chana Flour 1kg', 'CAT-01', 'BRD-03', 'pack', false, 92, 112, 125],
    ['Tata Sampann Poha Thick 500g', 'CAT-01', 'BRD-06', 'pack', false, 42, 54, 60],
    ['Rajdhani Sooji / Rava 500g', 'CAT-01', 'BRD-15', 'pack', false, 32, 40, 45],
    ['Organic Ragi Flour 1kg', 'CAT-01', 'BRD-06', 'pack', false, 88, 108, 120],

    ['Tata Sampann Toor Dal 1kg', 'CAT-02', 'BRD-06', 'pack', false, 158, 185, 205],
    ['Tata Sampann Moong Dal 1kg', 'CAT-02', 'BRD-06', 'pack', false, 134, 158, 175],
    ['Tata Sampann Chana Dal 1kg', 'CAT-02', 'BRD-06', 'pack', false, 96, 118, 130],
    ['Kashmiri Red Rajma Loose', 'CAT-02', 'BRD-15', 'kg', true, 148, 178, 195],
    ['Kabuli Chana Bold Loose', 'CAT-02', 'BRD-15', 'kg', true, 140, 168, 185],
    ['Black Urad Dal Sabut 1kg', 'CAT-02', 'BRD-06', 'pack', false, 144, 169, 185],
    ['Masoor Dal Malka 1kg', 'CAT-02', 'BRD-06', 'pack', false, 110, 132, 145],
    ['Kala Chana Desi 1kg', 'CAT-02', 'BRD-15', 'pack', false, 84, 102, 115],
    ['Lobia / Black Eyed Beans 500g', 'CAT-02', 'BRD-06', 'pack', false, 64, 78, 88],

    ['Fortune Kachi Ghani Mustard Oil 1L', 'CAT-03', 'BRD-03', 'L', false, 138, 162, 178],
    ['Fortune Sunlite Refined Oil 1L', 'CAT-03', 'BRD-03', 'L', false, 124, 146, 160],
    ['Fortune Soyabean Oil 5L Jar', 'CAT-03', 'BRD-03', 'pack', false, 610, 695, 760],
    ['Amul Pure Desi Ghee 1L Tin', 'CAT-03', 'BRD-04', 'L', false, 565, 625, 660],
    ['Verka Cow Ghee 500ml', 'CAT-03', 'BRD-05', 'pack', false, 295, 335, 360],
    ['Borges Extra Virgin Olive Oil 500ml', 'CAT-03', 'BRD-03', 'pack', false, 520, 610, 699],
    ['Cold Pressed Groundnut Oil 1L', 'CAT-03', 'BRD-03', 'L', false, 215, 255, 280],
    ['Coconut Cooking Oil 500ml', 'CAT-03', 'BRD-13', 'pack', false, 128, 155, 170],

    ['Verka Full Cream Milk 1L', 'CAT-04', 'BRD-05', 'L', false, 61, 66, 68],
    ['Amul Taaza Toned Milk 1L Tetra', 'CAT-04', 'BRD-04', 'L', false, 66, 74, 76],
    ['Verka Fresh Paneer 200g', 'CAT-04', 'BRD-05', 'pack', false, 78, 92, 96],
    ['Amul Malai Paneer 200g', 'CAT-04', 'BRD-04', 'pack', false, 82, 95, 100],
    ['Amul Salted Butter 500g', 'CAT-04', 'BRD-04', 'pack', false, 255, 285, 295],
    ['Amul Cheese Slices 200g', 'CAT-04', 'BRD-04', 'pack', false, 126, 145, 155],
    ['Verka Dahi / Curd 400g Cup', 'CAT-04', 'BRD-05', 'pack', false, 36, 44, 46],
    ['Amul Masti Buttermilk 200ml', 'CAT-04', 'BRD-04', 'pack', false, 12, 15, 15],
    ['Amul Fresh Cream 250ml', 'CAT-04', 'BRD-04', 'pack', false, 60, 70, 72],

    ['Fresh Red Onions', 'CAT-05', 'BRD-15', 'kg', true, 28, 40, 45],
    ['Fresh Pahadi Potatoes', 'CAT-05', 'BRD-15', 'kg', true, 22, 32, 36],
    ['Hybrid Red Tomatoes', 'CAT-05', 'BRD-15', 'kg', true, 30, 44, 50],
    ['Fresh Green Shimla Mirch', 'CAT-05', 'BRD-15', 'kg', true, 55, 76, 85],
    ['Fresh Cauliflower / Gobhi', 'CAT-05', 'BRD-15', 'kg', true, 36, 52, 60],
    ['Green Peas / Matar', 'CAT-05', 'BRD-15', 'kg', true, 68, 92, 100],
    ['Himachali Royal Apples', 'CAT-05', 'BRD-15', 'kg', true, 135, 175, 195],
    ['Fresh Robusta Bananas', 'CAT-05', 'BRD-15', 'dozen', false, 42, 60, 65],
    ['Fresh Kinnow Oranges', 'CAT-05', 'BRD-15', 'kg', true, 58, 82, 90],
    ['Fresh Ginger / Adrak', 'CAT-05', 'BRD-15', 'kg', true, 110, 145, 160],
    ['Fresh Garlic / Lehsun', 'CAT-05', 'BRD-15', 'kg', true, 165, 210, 230],

    ['MDH Deggi Mirch 100g', 'CAT-06', 'BRD-07', 'pack', false, 74, 92, 98],
    ['MDH Garam Masala 100g', 'CAT-06', 'BRD-07', 'pack', false, 78, 96, 104],
    ['MDH Kitchen King 100g', 'CAT-06', 'BRD-07', 'pack', false, 72, 88, 95],
    ['MDH Chana Masala 100g', 'CAT-06', 'BRD-07', 'pack', false, 68, 84, 90],
    ['Everest Turmeric / Haldi Powder 200g', 'CAT-06', 'BRD-08', 'pack', false, 58, 72, 78],
    ['Everest Coriander / Dhania 200g', 'CAT-06', 'BRD-08', 'pack', false, 54, 68, 74],
    ['Everest Pav Bhaji Masala 100g', 'CAT-06', 'BRD-08', 'pack', false, 70, 86, 92],
    ['Whole Jeera / Cumin Seeds 200g', 'CAT-06', 'BRD-06', 'pack', false, 112, 138, 150],
    ['Whole Green Elaichi 50g', 'CAT-06', 'BRD-06', 'pack', false, 145, 180, 199],

    ['Brooke Bond Red Label Tea 500g', 'CAT-07', 'BRD-09', 'pack', false, 238, 278, 295],
    ['Tata Tea Gold 500g', 'CAT-07', 'BRD-06', 'pack', false, 255, 298, 320],
    ['Nescafe Classic Coffee Jar 100g', 'CAT-07', 'BRD-09', 'pack', false, 295, 345, 370],
    ['Real Mixed Fruit Juice 1L', 'CAT-07', 'BRD-13', 'L', false, 98, 122, 135],
    ['Real Orange Juice 1L', 'CAT-07', 'BRD-13', 'L', false, 98, 122, 135],
    ['Coca-Cola 2.25L Bottle', 'CAT-07', 'BRD-09', 'pcs', false, 78, 95, 99],
    ['Thums Up 750ml Bottle', 'CAT-07', 'BRD-09', 'pcs', false, 34, 42, 45],
    ['Bisleri Mineral Water 1L', 'CAT-07', 'BRD-15', 'pcs', false, 14, 20, 20],
    ['Bournvita Health Drink 500g', 'CAT-07', 'BRD-09', 'pack', false, 210, 248, 265],

    ['Britannia Good Day Butter 200g', 'CAT-08', 'BRD-10', 'pack', false, 34, 42, 45],
    ['Britannia Marie Gold 250g', 'CAT-08', 'BRD-10', 'pack', false, 30, 38, 40],
    ['Parle-G Gold Family Pack 1kg', 'CAT-08', 'BRD-10', 'pack', false, 82, 98, 105],
    ['Haldiram Aloo Bhujia 400g', 'CAT-08', 'BRD-11', 'pack', false, 92, 112, 120],
    ['Haldiram Khatta Meetha 400g', 'CAT-08', 'BRD-11', 'pack', false, 88, 108, 115],
    ['Haldiram Moong Dal Namkeen 200g', 'CAT-08', 'BRD-11', 'pack', false, 48, 60, 65],
    ['Maggi 2-Minute Noodles 6-Pack', 'CAT-08', 'BRD-11', 'pack', false, 72, 84, 88],
    ['Lays Classic Salted 90g', 'CAT-08', 'BRD-11', 'pack', false, 38, 48, 50],
    ['Kurkure Masala Munch 85g', 'CAT-08', 'BRD-11', 'pack', false, 16, 20, 20],

    ['Uttam Refined Sugar 5kg', 'CAT-09', 'BRD-15', 'pack', false, 215, 248, 265],
    ['Loose White Sugar', 'CAT-09', 'BRD-15', 'kg', true, 42, 49, 52],
    ['Organic Kolhapur Jaggery / Gud 1kg', 'CAT-09', 'BRD-15', 'pack', false, 78, 98, 110],
    ['Tata Iodised Salt 1kg', 'CAT-09', 'BRD-06', 'pack', false, 22, 27, 28],
    ['Tata Rock Salt / Sendha Namak 1kg', 'CAT-09', 'BRD-06', 'pack', false, 76, 95, 105],
    ['Britannia Whole Wheat Bread 400g', 'CAT-09', 'BRD-10', 'pack', false, 42, 52, 55],
    ['Britannia Toastea Rusk 300g', 'CAT-09', 'BRD-10', 'pack', false, 44, 55, 60],
    ['Harvest Gold Brown Bread 400g', 'CAT-09', 'BRD-10', 'pack', false, 45, 55, 55],

    ['Surf Excel Easy Wash 1.5kg', 'CAT-10', 'BRD-12', 'pack', false, 185, 218, 235],
    ['Surf Excel Matic Liquid Top Load 1L', 'CAT-10', 'BRD-12', 'L', false, 205, 245, 265],
    ['Vim Dishwash Liquid Gel 750ml', 'CAT-10', 'BRD-12', 'pack', false, 148, 178, 195],
    ['Lizol Citrus Floor Cleaner 1L', 'CAT-10', 'BRD-12', 'L', false, 172, 205, 225],
    ['Harpic Power Plus Toilet Cleaner 1L', 'CAT-10', 'BRD-12', 'L', false, 175, 208, 225],
    ['Colin Glass Cleaner Spray 500ml', 'CAT-10', 'BRD-12', 'pack', false, 88, 108, 118],
    ['Scotch-Brite Scrub Pad 3-Pack', 'CAT-10', 'BRD-12', 'pack', false, 44, 56, 60],
    ['Garbage Bags Medium 30pcs Roll', 'CAT-10', 'BRD-15', 'pack', false, 65, 85, 99],

    ['Dove Cream Beauty Bar 4x100g', 'CAT-11', 'BRD-14', 'pack', false, 210, 248, 270],
    ['Dettol Original Soap 4x125g', 'CAT-11', 'BRD-14', 'pack', false, 165, 195, 215],
    ['Colgate Strong Teeth 200g', 'CAT-11', 'BRD-14', 'pack', false, 108, 128, 138],
    ['Dabur Red Toothpaste 200g', 'CAT-11', 'BRD-13', 'pack', false, 102, 122, 130],
    ['Dove Intense Repair Shampoo 340ml', 'CAT-11', 'BRD-14', 'pack', false, 265, 315, 350],
    ['Parachute Pure Coconut Hair Oil 300ml', 'CAT-11', 'BRD-14', 'pack', false, 122, 145, 158],
    ['Nivea Soft Moisturizing Cream 200ml', 'CAT-11', 'BRD-14', 'pack', false, 245, 295, 325],
    ['Dettol Liquid Handwash Refill 750ml', 'CAT-11', 'BRD-14', 'pack', false, 105, 128, 140],

    ['California Almonds / Badam 500g', 'CAT-12', 'BRD-15', 'pack', false, 385, 465, 520],
    ['Goa Whole Cashews / Kaju W320 500g', 'CAT-12', 'BRD-15', 'pack', false, 440, 525, 580],
    ['Green Raisins / Kishmish 500g', 'CAT-12', 'BRD-15', 'pack', false, 195, 245, 280],
    ['Dabur Pure Honey 500g Jar', 'CAT-12', 'BRD-13', 'pack', false, 192, 232, 255],
    ['Kissan Fresh Tomato Ketchup 950g', 'CAT-12', 'BRD-14', 'pack', false, 118, 142, 155],
    ['Kissan Mixed Fruit Jam 500g', 'CAT-12', 'BRD-14', 'pack', false, 142, 168, 180],
    ['Chings Dark Soy Sauce 200g', 'CAT-12', 'BRD-11', 'pack', false, 46, 58, 65],
    ['Saffola Oats Rolled 1kg', 'CAT-12', 'BRD-03', 'pack', false, 158, 188, 210],
  ];

  const catMap = Object.fromEntries(categories.map((c) => [c.id, c]));

  const products: Product[] = rawCatalog.map((row, idx) => {
    const num = idx + 1;
    const cat = catMap[row[1]];
    return {
      id: `PRD-${String(num).padStart(3, '0')}`,
      sku: `FM-${row[1].slice(4)}-${String(num).padStart(3, '0')}`,
      barcode: `8901234${String(100000 + num * 7).slice(0, 6)}`,
      name: row[0],
      categoryId: row[1],
      brandId: row[2],
      unit: row[3],
      isWeightBased: row[4],
      purchasePrice: row[5],
      sellingPrice: row[6],
      mrp: row[7],
      taxRate: cat.gstRate,
      minStockLevel: row[1] === 'CAT-04' || row[1] === 'CAT-05' ? 15 : 20,
      storePrices: {
        'STR-CHD': row[6],
        'STR-MOH': row[6],
        'STR-PKL': Math.round(row[6] * 1.01),
      },
      active: true,
      createdAt: isoDaysAgo(120 - (idx % 90)),
    };
  });

  // Store-isolated stock + batches (with deliberate low-stock, out-of-stock, expiring & expired items)
  const stock: Record<string, Record<string, number>> = {};
  const batches: StockBatch[] = [];
  const movements: StockMovement[] = [];

  stores.forEach((st, sIdx) => {
    stock[st.id] = {};
    products.forEach((p, pIdx) => {
      let qty = Math.floor(25 + rand() * 85);
      // Create realistic low-stock & out-of-stock scenarios
      if ((pIdx + sIdx) % 13 === 0) qty = Math.floor(3 + rand() * 9); // Low stock
      if ((pIdx + sIdx * 3) % 37 === 0) qty = 0; // Out of stock
      stock[st.id][p.id] = qty;

      if (qty > 0) {
        let expDays = 120 + Math.floor(rand() * 240);
        if (p.categoryId === 'CAT-04') expDays = (pIdx + sIdx) % 4 === 0 ? -3 : 6 + (pIdx % 14);
        else if (p.categoryId === 'CAT-05') expDays = 4 + (pIdx % 7);
        else if ((pIdx + sIdx) % 19 === 0) expDays = 10 + (pIdx % 18); // Expiring soon

        batches.push({
          id: `BCH-${st.id.slice(4)}-${String(pIdx + 1).padStart(3, '0')}`,
          productId: p.id,
          storeId: st.id,
          batchNumber: `B${2600 + pIdx}${sIdx + 1}`,
          mfgDate: isoDaysAgo(45 + (pIdx % 40)).slice(0, 10),
          expiryDate: isoDaysFromNow(expDays),
          quantity: qty,
          costPrice: p.purchasePrice,
        });
      }
    });
  });

  // Suppliers (15)
  const suppliers: Supplier[] = [
    ['Punjab Agro Distributors Pvt Ltd', 'Harpreet Singh Gill', '03AAACP2134F1Z2', 'Net 15 Days', 645000, 82400],
    ['Tricity FMCG Wholesale Hub', 'Rajesh Aggarwal', '04AABCT8841M1Z7', 'Net 30 Days', 912000, 145000],
    ['Shivalik Dairy & Cold Chain', 'Sukhdev Sharma', '03AAECS5521Q1Z9', 'Net 7 Days', 428000, 34200],
    ['Kisan Mandi Fresh Produce Co.', 'Gurmeet Singh', '03AAAFK9912R1Z4', 'COD / Weekly', 310000, 18500],
    ['Chandigarh Spice & Masala Depot', 'Vikas Bansal', '04AABCS1120E1Z1', 'Net 15 Days', 245000, 41000],
    ['Haryana Edible Oils Agency', 'Manoj Mittal', '06AAACH6723L1Z3', 'Net 30 Days', 534000, 96000],
    ['North India Beverage Supply', 'Rohan Kapoor', '04AABCN4451P1Z8', 'Net 15 Days', 380000, 29000],
    ['Mohali Staples & Pulses Mill', 'Balwinder Kaur', '03AAECM7718A1Z5', 'Net 21 Days', 492000, 63500],
    ['Satluj Home & Hygiene Trade', 'Deepak Jindal', '03AAECS2214G1Z0', 'Net 30 Days', 298000, 52000],
    ['Panchkula Confectionery Mart', 'Anil Verma', '06AABCP3349N1Z6', 'Net 15 Days', 215000, 19800],
    ['Himalayan Dry Fruits Traders', 'Farooq Ahmed', '04AAACH9012B1Z2', 'Net 30 Days', 340000, 74000],
    ['Amrit Bakery & Confectioners', 'Navjot Sandhu', '03AAECA6612T1Z1', 'Weekly', 142000, 8900],
    ['Apex Personal Care Agencies', 'Pooja Malhotra', '04AABCA1982D1Z4', 'Net 30 Days', 276000, 38000],
    ['GrainLine Basmati Exports', 'Satish Jindal', '06AAACG4421H1Z9', 'Net 21 Days', 418000, 55000],
    ['EcoPack Retail Supplies', 'Nitin Arora', '03AAECE7789K1Z3', 'Net 15 Days', 95000, 0],
  ].map((s, i) => ({
    id: `SUP-${String(i + 1).padStart(2, '0')}`,
    name: s[0] as string,
    contactPerson: s[1] as string,
    phone: `+91 98${String(14000000 + i * 712341).slice(0, 8)}`,
    email: `orders@${(s[0] as string).toLowerCase().replace(/[^a-z]/g, '').slice(0, 12)}.in`,
    address: `Plot ${12 + i * 3}, Industrial Area Phase ${(i % 2) + 1}, Chandigarh`,
    gstin: s[2] as string,
    paymentTerms: s[3] as string,
    totalPurchases: s[4] as number,
    outstandingBalance: s[5] as number,
    active: true,
  }));

  // Employees (20)
  const staffDefs: [string, string, RoleName, Employee['shift'], number][] = [
    ['Yashdeep Singh', 'STR-CHD', 'Super Admin', 'General (9AM–6PM)', 95000],
    ['Ravinder Singh', 'STR-CHD', 'Store Owner', 'General (9AM–6PM)', 85000],
    ['Simranjit Kaur', 'STR-CHD', 'Store Manager', 'Morning (7AM–3PM)', 42000],
    ['Amit Sharma', 'STR-MOH', 'Store Manager', 'Morning (7AM–3PM)', 40000],
    ['Neha Thakur', 'STR-PKL', 'Store Manager', 'Morning (7AM–3PM)', 39000],
    ['Karan Malhotra', 'STR-CHD', 'Inventory Manager', 'General (9AM–6PM)', 34000],
    ['Priya Bansal', 'STR-CHD', 'Accountant', 'General (9AM–6PM)', 38000],
    ['Rohit Verma', 'STR-CHD', 'Cashier', 'Morning (7AM–3PM)', 22000],
    ['Anjali Chauhan', 'STR-CHD', 'Cashier', 'Evening (3PM–11PM)', 22000],
    ['Gurpreet Singh', 'STR-CHD', 'Inventory Manager', 'Evening (3PM–11PM)', 30000],
    ['Manish Kumar', 'STR-MOH', 'Cashier', 'Morning (7AM–3PM)', 21000],
    ['Sonia Devi', 'STR-MOH', 'Cashier', 'Evening (3PM–11PM)', 21000],
    ['Harjinder Singh', 'STR-MOH', 'Inventory Manager', 'General (9AM–6PM)', 31000],
    ['Deepika Joshi', 'STR-MOH', 'Accountant', 'General (9AM–6PM)', 35000],
    ['Vikramjit Gill', 'STR-PKL', 'Cashier', 'Morning (7AM–3PM)', 20500],
    ['Meenakshi Rani', 'STR-PKL', 'Cashier', 'Evening (3PM–11PM)', 20500],
    ['Arjun Mehta', 'STR-PKL', 'Inventory Manager', 'General (9AM–6PM)', 29500],
    ['Rakesh Yadav', 'STR-CHD', 'Cashier', 'Evening (3PM–11PM)', 19500],
    ['Komal Sharma', 'STR-MOH', 'Cashier', 'Morning (7AM–3PM)', 20000],
    ['Sandeep Kumar', 'STR-PKL', 'Cashier', 'Evening (3PM–11PM)', 19500],
  ];

  const employees: Employee[] = staffDefs.map((e, i) => ({
    id: `EMP-${String(i + 1).padStart(3, '0')}`,
    employeeCode: `FM-EMP-${101 + i}`,
    name: e[0],
    email: `${e[0].toLowerCase().replace(/\s+/g, '.')}@freshmarterp.in`,
    phone: `+91 9876${String(100000 + i * 4321).slice(0, 6)}`,
    storeId: e[1],
    role: e[2],
    shift: e[3],
    salary: e[4],
    attendancePercent: Math.round(88 + rand() * 11),
    joinedAt: isoDaysAgo(90 + i * 24).slice(0, 10),
    active: true,
  }));

  // Customers (50)
  const firstNames = ['Aarav', 'Rohan', 'Priya', 'Simran', 'Vikram', 'Neha', 'Karan', 'Pooja', 'Gaurav', 'Ananya', 'Jaspreet', 'Harsh', 'Meera', 'Tarun', 'Kavita', 'Siddharth', 'Divya', 'Nikhil', 'Ritu', 'Manpreet'];
  const lastNames = ['Sharma', 'Gill', 'Verma', 'Bansal', 'Sandhu', 'Kapoor', 'Aggarwal', 'Mehta', 'Kaur', 'Chauhan', 'Joshi', 'Malhotra', 'Arora', 'Thakur', 'Sidhu'];
  const memberships: Customer['membership'][] = ['Regular', 'Silver', 'Gold', 'Platinum'];

  const customers: Customer[] = Array.from({ length: 50 }, (_, i) => {
    const fn = firstNames[i % firstNames.length];
    const ln = lastNames[(i * 3) % lastNames.length];
    const spent = Math.round(2500 + rand() * 48000);
    const udhaar = i % 5 === 0 ? Math.round(450 + rand() * 3800) : 0;
    return {
      id: `CUS-${String(i + 1).padStart(3, '0')}`,
      name: `${fn} ${ln}`,
      phone: `+91 9815${String(100000 + i * 1987).slice(0, 6)}`,
      email: `${fn.toLowerCase()}.${ln.toLowerCase()}${i}@gmail.com`,
      address: `House ${104 + i * 7}, Sector ${15 + (i % 35)}, ${stores[i % 3].city}`,
      membership: memberships[Math.min(3, Math.floor(spent / 14000))],
      loyaltyPoints: Math.floor(spent / 50),
      totalSpent: spent,
      udhaarBalance: udhaar,
      joinedAt: isoDaysAgo(20 + i * 6).slice(0, 10),
    };
  });

  const customerLedger: CustomerLedgerEntry[] = customers
    .filter((c) => c.udhaarBalance > 0)
    .map((c, i) => ({
      id: `CLG-${i + 1}`,
      customerId: c.id,
      date: isoDaysAgo(2 + (i % 12)),
      type: 'PURCHASE_UDHAAR',
      amount: c.udhaarBalance,
      reference: `INV-26-${1040 + i}`,
      note: 'Monthly grocery credit balance',
    }));

  // Historical Sales (200 transactions across last 30 days)
  const payMethods: PaymentMethod[] = ['UPI', 'UPI', 'CASH', 'CASH', 'CARD', 'SPLIT', 'UDHAAR'];
  const sales: Sale[] = [];
  for (let i = 0; i < 200; i++) {
    const dayAgo = i < 18 ? 0 : Math.floor(rand() * 29) + 1;
    const store = stores[i % 3];
    const storeCashiers = employees.filter((e) => e.storeId === store.id);
    const cashier = storeCashiers[i % storeCashiers.length];
    const cust = i % 4 === 0 ? null : customers[Math.floor(rand() * customers.length)];
    const itemCount = 2 + Math.floor(rand() * 5);
    const items = [];
    let subtotal = 0;
    let taxTotal = 0;
    let itemDiscount = 0;
    for (let j = 0; j < itemCount; j++) {
      const p = products[Math.floor(rand() * products.length)];
      const qty = p.isWeightBased ? Number((0.5 + Math.floor(rand() * 5) * 0.5).toFixed(2)) : 1 + Math.floor(rand() * 3);
      const disc = rand() > 0.85 ? Math.round(p.sellingPrice * 0.05) : 0;
      const lineSub = p.sellingPrice * qty - disc;
      const tax = Number(((lineSub * p.taxRate) / (100 + p.taxRate)).toFixed(2));
      subtotal += p.sellingPrice * qty;
      itemDiscount += disc;
      taxTotal += tax;
      items.push({
        productId: p.id,
        productName: p.name,
        sku: p.sku,
        unit: p.unit,
        quantity: qty,
        unitPrice: p.sellingPrice,
        costPrice: p.purchasePrice,
        discount: disc,
        taxRate: p.taxRate,
        taxAmount: tax,
        total: Number(lineSub.toFixed(2)),
      });
    }
    const invoiceDiscount = rand() > 0.8 ? 50 : 0;
    const grandTotal = Math.max(0, Number((subtotal - itemDiscount - invoiceDiscount).toFixed(2)));
    const pm = cust ? payMethods[Math.floor(rand() * payMethods.length)] : payMethods[Math.floor(rand() * 5)];
    sales.push({
      id: `SAL-${String(200 - i).padStart(4, '0')}`,
      invoiceNo: `FM-INV-${260100 + (200 - i)}`,
      storeId: store.id,
      customerId: cust?.id ?? null,
      customerName: cust?.name ?? 'Walk-in Customer',
      cashierId: cashier.id,
      cashierName: cashier.name,
      items,
      subtotal: Number(subtotal.toFixed(2)),
      itemDiscount: Number(itemDiscount.toFixed(2)),
      invoiceDiscount,
      taxTotal: Number(taxTotal.toFixed(2)),
      grandTotal,
      paymentMethod: pm,
      status: 'COMPLETED',
      createdAt: isoDaysAgo(dayAgo, 9 + (i % 12)),
    });
  }
  sales.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  // Initial stock movements (including damaged & expired entries)
  for (let i = 0; i < 24; i++) {
    const p = products[i * 3];
    const st = stores[i % 3];
    const types: StockMovement['movementType'][] = ['STOCK_IN', 'SALE', 'DAMAGED', 'EXPIRED', 'ADJUSTMENT', 'PURCHASE_GRN'];
    const mt = types[i % types.length];
    const prev = stock[st.id][p.id] ?? 30;
    const delta = mt === 'STOCK_IN' || mt === 'PURCHASE_GRN' ? 20 : -3;
    movements.push({
      id: `MOV-${1000 + i}`,
      productId: p.id,
      storeId: st.id,
      batchNumber: `B26${10 + i}`,
      movementType: mt,
      previousQty: Math.max(0, prev - delta),
      movementQty: delta,
      updatedQty: prev,
      reason:
        mt === 'DAMAGED'
          ? 'Torn packaging during unloading'
          : mt === 'EXPIRED'
          ? 'Passed shelf-life expiry date'
          : mt === 'PURCHASE_GRN'
          ? 'GRN Stock Received from Supplier'
          : 'Routine store inventory operation',
      staffName: employees[i % 6].name,
      timestamp: isoDaysAgo(i % 14, 11),
      referenceNo: mt === 'PURCHASE_GRN' ? `GRN-260${i}` : `REF-${4500 + i}`,
    });
  }

  // Purchase Orders
  const purchaseOrders: PurchaseOrder[] = [
    {
      id: 'PO-001',
      poNumber: 'PO-2026-081',
      supplierId: 'SUP-01',
      storeId: 'STR-CHD',
      status: 'ORDERED',
      paymentStatus: 'UNPAID',
      paidAmount: 0,
      items: [
        { productId: 'PRD-001', productName: products[0].name, orderedQty: 50, receivedQty: 0, unitCost: 415, taxRate: 5 },
        { productId: 'PRD-003', productName: products[2].name, orderedQty: 30, receivedQty: 0, unitCost: 780, taxRate: 5 },
      ],
      subtotal: 44150,
      taxTotal: 2207.5,
      grandTotal: 46357.5,
      createdAt: isoDaysAgo(3),
      expectedDate: isoDaysFromNow(2),
      grnNumbers: [],
    },
    {
      id: 'PO-002',
      poNumber: 'PO-2026-082',
      supplierId: 'SUP-03',
      storeId: 'STR-MOH',
      status: 'PARTIALLY_RECEIVED',
      paymentStatus: 'PARTIAL',
      paidAmount: 15000,
      items: [
        { productId: 'PRD-028', productName: products[27].name, orderedQty: 120, receivedQty: 80, unitCost: 61, taxRate: 5 },
        { productId: 'PRD-032', productName: products[31].name, orderedQty: 60, receivedQty: 60, unitCost: 255, taxRate: 5 },
      ],
      subtotal: 22620,
      taxTotal: 1131,
      grandTotal: 23751,
      createdAt: isoDaysAgo(5),
      expectedDate: isoDaysFromNow(1),
      grnNumbers: ['GRN-26082-1'],
    },
    {
      id: 'PO-003',
      poNumber: 'PO-2026-083',
      supplierId: 'SUP-06',
      storeId: 'STR-PKL',
      status: 'COMPLETED',
      paymentStatus: 'PAID',
      paidAmount: 38220,
      items: [
        { productId: 'PRD-020', productName: products[19].name, orderedQty: 100, receivedQty: 100, unitCost: 138, taxRate: 5 },
        { productId: 'PRD-023', productName: products[22].name, orderedQty: 40, receivedQty: 40, unitCost: 565, taxRate: 5 },
      ],
      subtotal: 36400,
      taxTotal: 1820,
      grandTotal: 38220,
      createdAt: isoDaysAgo(10),
      expectedDate: isoDaysAgo(7).slice(0, 10),
      grnNumbers: ['GRN-26083-1'],
    },
  ];

  // Stock Transfers
  const transfers: StockTransfer[] = [
    {
      id: 'TRF-001',
      transferNo: 'TRF-2026-101',
      sourceStoreId: 'STR-CHD',
      destinationStoreId: 'STR-MOH',
      items: [
        { productId: 'PRD-001', productName: products[0].name, quantity: 15 },
        { productId: 'PRD-020', productName: products[19].name, quantity: 20 },
      ],
      status: 'REQUESTED',
      requestedBy: 'Amit Sharma',
      createdAt: isoDaysAgo(1),
      updatedAt: isoDaysAgo(1),
      notes: 'Weekend rush restock for Mohali Phase 7',
    },
    {
      id: 'TRF-002',
      transferNo: 'TRF-2026-102',
      sourceStoreId: 'STR-CHD',
      destinationStoreId: 'STR-PKL',
      items: [{ productId: 'PRD-057', productName: products[56].name, quantity: 12 }],
      status: 'IN_TRANSIT',
      requestedBy: 'Neha Thakur',
      approvedBy: 'Simranjit Kaur',
      createdAt: isoDaysAgo(2),
      updatedAt: isoDaysAgo(1),
      notes: 'Dispatched via Mini-Tempo PB65-AB-4412',
    },
    {
      id: 'TRF-003',
      transferNo: 'TRF-2026-103',
      sourceStoreId: 'STR-MOH',
      destinationStoreId: 'STR-PKL',
      items: [{ productId: 'PRD-083', productName: products[82].name, quantity: 10 }],
      status: 'RECEIVED',
      requestedBy: 'Neha Thakur',
      approvedBy: 'Amit Sharma',
      createdAt: isoDaysAgo(6),
      updatedAt: isoDaysAgo(5),
      notes: 'Received in full condition',
    },
  ];

  const inTransitStock: Record<string, number> = { 'PRD-057': 12 };

  // Expenses
  const expenseDefs: [string, ExpenseCategory, string, number, number][] = [
    ['STR-CHD', 'Rent', 'Sector 17 Showroom Monthly Lease', 115000, 5],
    ['STR-MOH', 'Rent', 'Mohali Phase 7 Store Lease', 78000, 5],
    ['STR-PKL', 'Rent', 'Panchkula Sec 11 Store Lease', 68000, 5],
    ['STR-CHD', 'Electricity', 'PSPCL Commercial Electricity & Cold Storage', 26400, 8],
    ['STR-MOH', 'Electricity', 'Store Lighting & Deep Freezers Bill', 18900, 8],
    ['STR-PKL', 'Electricity', 'UHBVN Commercial Meter Bill', 16200, 8],
    ['STR-CHD', 'Employee salaries', 'Monthly Staff Payroll — Sector 17', 210000, 10],
    ['STR-MOH', 'Employee salaries', 'Monthly Staff Payroll — Mohali', 148000, 10],
    ['STR-PKL', 'Employee salaries', 'Monthly Staff Payroll — Panchkula', 132000, 10],
    ['STR-CHD', 'Transportation', 'Inter-store logistics & Mandi tempo freight', 14500, 3],
    ['STR-MOH', 'Maintenance', 'POS thermal printer & chiller servicing', 6800, 6],
    ['STR-PKL', 'Miscellaneous', 'Carry bags, barcode rolls & housekeeping', 5400, 2],
  ];

  const expenses: Expense[] = expenseDefs.map((e, i) => ({
    id: `EXP-${String(i + 1).padStart(3, '0')}`,
    storeId: e[0],
    category: e[1],
    description: e[2],
    amount: e[3],
    date: isoDaysAgo(e[4]).slice(0, 10),
    paymentMode: i % 3 === 0 ? 'BANK' : i % 3 === 1 ? 'UPI' : 'CASH',
    recordedBy: 'Priya Bansal',
  }));

  // Returns
  const returns: ReturnRecord[] = [
    {
      id: 'RET-001',
      returnNo: 'RTN-2026-011',
      type: 'CUSTOMER',
      storeId: 'STR-CHD',
      referenceNo: sales[4]?.invoiceNo ?? 'FM-INV-260295',
      partyName: customers[2].name,
      items: [{ productId: 'PRD-020', productName: products[19].name, quantity: 1, refundAmount: 162, restockable: true }],
      totalAmount: 162,
      reason: 'Customer bought wrong variant, seal intact',
      refundMethod: 'UPI',
      status: 'COMPLETED',
      createdAt: isoDaysAgo(2),
    },
    {
      id: 'RET-002',
      returnNo: 'RTN-2026-012',
      type: 'SUPPLIER',
      storeId: 'STR-MOH',
      referenceNo: 'PO-2026-082',
      partyName: suppliers[2].name,
      items: [{ productId: 'PRD-030', productName: products[29].name, quantity: 6, refundAmount: 468, restockable: false }],
      totalAmount: 468,
      reason: 'Short expiry batch delivered',
      refundMethod: 'UDHAAR_ADJUST',
      status: 'APPROVED',
      createdAt: isoDaysAgo(1),
    },
  ];

  // Offers & Coupons
  const offers: Offer[] = [
    {
      id: 'OFF-01',
      name: 'FreshMart Welcome 10% Off',
      code: 'FRESH10',
      type: 'PERCENTAGE',
      value: 10,
      scope: 'ALL',
      storeId: 'ALL',
      minOrderAmount: 500,
      startDate: isoDaysAgo(15).slice(0, 10),
      endDate: isoDaysFromNow(45),
      active: true,
    },
    {
      id: 'OFF-02',
      name: 'Monthly Ration Flat ₹150 Off',
      code: 'RATION150',
      type: 'FIXED',
      value: 150,
      scope: 'ALL',
      storeId: 'ALL',
      minOrderAmount: 1500,
      startDate: isoDaysAgo(10).slice(0, 10),
      endDate: isoDaysFromNow(30),
      active: true,
    },
    {
      id: 'OFF-03',
      name: 'Biscuits & Snacks Buy 1 Get 1',
      code: 'SNACKBOGO',
      type: 'BOGO',
      value: 50,
      scope: 'CATEGORY',
      scopeId: 'CAT-08',
      storeId: 'STR-CHD',
      minOrderAmount: 200,
      startDate: isoDaysAgo(5).slice(0, 10),
      endDate: isoDaysFromNow(20),
      active: true,
    },
  ];

  const auditLogs: AuditLog[] = [
    {
      id: 'AUD-001',
      timestamp: isoDaysAgo(0, 9),
      actor: 'Yashdeep Singh',
      role: 'Super Admin',
      module: 'System',
      action: 'INITIALIZE_WORKSPACE',
      details: 'Loaded 3 grocery branches, 105 products, and 200 historical sales records.',
      storeId: 'STR-CHD',
    },
    {
      id: 'AUD-002',
      timestamp: isoDaysAgo(1, 14),
      actor: 'Simranjit Kaur',
      role: 'Store Manager',
      module: 'Stock Transfer',
      action: 'DISPATCH_TRANSFER',
      details: 'Dispatched TRF-2026-102 (12 units Brooke Bond Red Label Tea) to Panchkula.',
      storeId: 'STR-CHD',
    },
    {
      id: 'AUD-003',
      timestamp: isoDaysAgo(2, 16),
      actor: 'Priya Bansal',
      role: 'Accountant',
      module: 'Finance',
      action: 'RECORD_EXPENSE',
      details: 'Recorded monthly commercial electricity bills across all 3 stores.',
      storeId: 'STR-CHD',
    },
  ];

  const registerSessions = [
    {
      id: 'REG-001',
      storeId: 'STR-CHD',
      cashierName: 'Rohit Verma',
      openedAt: isoDaysAgo(0, 8),
      openingCash: 10000,
      cashSales: 14250,
      cashRefunds: 0,
      expectedClosingCash: 24250,
      status: 'OPEN' as const,
    },
  ];

  return {
    stores,
    categories,
    brands,
    products,
    stock,
    inTransitStock,
    batches,
    movements,
    sales,
    heldOrders: [],
    registerSessions,
    suppliers,
    purchaseOrders,
    transfers,
    employees,
    customers,
    customerLedger,
    expenses,
    returns,
    offers,
    auditLogs,
    settings: {
      businessName: 'FreshMart Retail Pvt. Ltd.',
      brandName: 'FreshMart Retail',
      brandLogoUrl: '',
      tagline: 'Freshness & Savings Everyday',
      gstin: '04AABCF4512K1Z5',
      phone: '+91 172 4012200',
      email: 'support@freshmarterp.in',
      currency: 'INR',
      defaultGstRate: 5,
      invoicePrefix: 'FM-INV',
      nextInvoiceNumber: 1,
      receiptHeader: 'FreshMart Retail',
      receiptFooter: 'Thank you for shopping at FreshMart! Exchange within 7 days with bill.',
      barcodeFormat: 'EAN-13',
      barcodePrefix: '890',
      printerWidth: '80mm',
      printCopies: 1,
      autoPrintReceipt: false,
      lowStockAlertEnabled: true,
      expiryAlertEnabled: true,
      expiryWarningDays: 30,
    },
  };
}
