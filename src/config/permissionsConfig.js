/**
 * Granular Permissions Configuration
 * Defines screens, modules, and granular actions accessible in Faizan Body Workshop.
 */
export const APP_MODULES = [
  {
    id: 'orders',
    name: 'Work Orders & Job Sheets',
    description: 'Vehicle fabrication, chassis checkoff, parts checklist & delivery',
    icon: 'orders',
    color: '#2563eb',
    permissions: [
      {
        key: 'orders:view',
        label: 'View Orders',
        description: 'View orders list, statuses, chassis numbers, and open detail sheets',
      },
      {
        key: 'orders:create',
        label: 'Add New Order',
        description: 'Create new fabrication work orders and customer job sheets',
      },
      {
        key: 'orders:edit',
        label: 'Edit Order',
        description: 'Modify truck specs, party info, shade color, rates, and task lists',
      },
      {
        key: 'orders:tasks',
        label: 'Checkoff Tasks (✓)',
        description: 'Mark body building and cabin fabrication tasks as done / pending',
      },
      {
        key: 'orders:worker_dates',
        label: 'Worker & Dates (3 Boxes)',
        description: 'Assign worker name, start date & end date in all order sections',
      },
      {
        key: 'orders:photos',
        label: 'Upload / Manage Photos',
        description: 'Upload live progress vehicle photos & remove uploaded images',
      },
      {
        key: 'orders:signatures',
        label: 'Digital Signatures',
        description: 'Capture MD & Party Owner touch signatures on job sheets',
      },
      {
        key: 'orders:print',
        label: 'PDF स्लिप & WhatsApp शेयर (Job Sheet)',
        description: 'Download, print, and share Job Sheet PDF slips on WhatsApp (Full & 1-6 Functions)',
      },
      {
        key: 'orders:delete',
        label: 'Delete Order',
        description: 'Permanently remove work orders from the database',
      },
    ],
  },
  {
    id: 'stock',
    name: 'Stock & Inventory',
    description: 'Raw materials, channels, angles, paints, hardware & in/out adjustments',
    icon: 'stock',
    color: '#0284c7',
    permissions: [
      {
        key: 'stock:view',
        label: 'View Stock & Summary',
        description: 'View raw material catalog, quantities, low stock alerts, and summary',
      },
      {
        key: 'stock:create',
        label: 'Add Material Item',
        description: 'Register new steel items, hardware, or paints into inventory',
      },
      {
        key: 'stock:edit',
        label: 'Edit Material Details',
        description: 'Modify item name, unit, category, and alert thresholds',
      },
      {
        key: 'stock:unit_price',
        label: 'View & Edit Unit Price (₹)',
        description: 'View and modify unit price (₹) and total stock value calculations',
      },
      {
        key: 'stock:adjust',
        label: 'Stock IN / OUT Adjustment',
        description: 'Record incoming material shipments (+) and workshop consumption (-)',
      },
      {
        key: 'stock:direct_sell',
        label: 'Direct Sell (Stock to Truck Account)',
        description: 'Sell stock items directly to a Truck Account with rate and auto khata entry',
      },
      {
        key: 'stock:transactions',
        label: 'View Audit History',
        description: 'View complete transaction log of material additions & deductions',
      },
      {
        key: 'stock:order',
        label: 'Order Materials (WhatsApp PO Slip)',
        description: 'Generate and send Purchase Order slips for materials directly on WhatsApp',
      },
      {
        key: 'stock:category',
        label: 'Manage Categories',
        description: 'Add and remove material classification categories',
      },
      {
        key: 'stock:delete',
        label: 'Delete Material Item',
        description: 'Permanently delete material records from stock',
      },
    ],
  },
  {
    id: 'workers',
    name: 'Workers Directory & Khata',
    description: 'Staff profiles, coming/going dates, Aadhar cards and Jama-Udhar ledger',
    icon: 'workers',
    color: '#059669',
    permissions: [
      {
        key: 'workers:view',
        label: 'View Workers Directory',
        description: 'Browse worker list, attendance status, and profile records',
      },
      {
        key: 'workers:create',
        label: 'Add Worker',
        description: 'Register new craftsmen and workshop technicians',
      },
      {
        key: 'workers:edit',
        label: 'Edit Worker Profile',
        description: 'Modify contact numbers, salary/daily wage, and leaving dates',
      },
      {
        key: 'workers:aadhar',
        label: 'Upload Aadhar Photo',
        description: 'Capture or upload government identity proof for workers',
      },
      {
        key: 'workers:khata',
        label: 'Manage Khata Ledger',
        description: 'Record Jama (wage earnings) and Udhar (advances) payouts',
      },
      {
        key: 'workers:khata_delete',
        label: 'Delete Khata Entry (Jama/Udhar)',
        description: 'Permanently delete Jama or Udhar entries from worker khata',
      },
      {
        key: 'workers:delete',
        label: 'Delete Worker',
        description: 'Permanently delete worker records from workshop directory',
      },
    ],
  },
  {
    id: 'quotations',
    name: 'Quotations & Body Estimates',
    description: 'Truck body specifications, sizes, material items, and quotation slips',
    icon: 'quotations',
    color: '#d97706',
    permissions: [
      {
        key: 'quotations:view',
        label: 'View Quotations (Worker Job View)',
        description: 'View quotations, body sizes, item quantities, and final total (rates and weights hidden)',
      },
      {
        key: 'quotations:create',
        label: 'Create Quotation (Add Specs)',
        description: 'Create new quotations with vehicle sizes and items',
      },
      {
        key: 'quotations:edit',
        label: 'Edit Quotation Details',
        description: 'Modify truck body dimensions, items list, and chassis info',
      },
      {
        key: 'quotations:print',
        label: 'Print & WhatsApp Slip',
        description: 'Print worker job slip or share on WhatsApp',
      },
      {
        key: 'quotations:delete',
        label: 'Delete Quotation',
        description: 'Permanently remove quotation records from the database',
      },
    ],
  },
  {
    id: 'truck_accounts',
    name: 'Truck Account (ગાડી વાળા નું ખાતાવહી)',
    description: 'Vehicle customer khata, single page ledger, Jama (payments) & Udhar (charges)',
    icon: 'truck_accounts',
    color: '#0284c7',
    permissions: [
      {
        key: 'truck_accounts:view',
        label: 'View Truck Accounts',
        description: 'Browse vehicle customer accounts and open ledger sheets',
      },
      {
        key: 'truck_accounts:create',
        label: 'Add Truck Account',
        description: 'Create new vehicle customer account with page number',
      },
      {
        key: 'truck_accounts:edit',
        label: 'Edit Truck Account',
        description: 'Modify party name, truck number, phone, address, and page number',
      },
      {
        key: 'truck_accounts:khata',
        label: 'Manage Khata Ledger',
        description: 'Record Jama (payment received) and Udhar (charges/expenses) entries',
      },
      {
        key: 'truck_accounts:khata_delete',
        label: 'Delete Khata Entry (Jama/Udhar)',
        description: 'Permanently delete Jama or Udhar entries from truck account ledger',
      },
      {
        key: 'truck_accounts:print',
        label: 'WhatsApp Share & PDF',
        description: 'Share vehicle ledger on WhatsApp and export PDF statement',
      },
      {
        key: 'truck_accounts:delete',
        label: 'Delete Truck Account',
        description: 'Permanently remove vehicle customer accounts from the system',
      },
    ],
  },
  {
    id: 'vyapari',
    name: 'Vyapari Khata (વેપારી ખાતાવહી)',
    description: 'Merchant & supplier khata, single page ledger, Jama (payments) & Udhar (bills)',
    icon: 'vyapari',
    color: '#0d9488',
    permissions: [
      {
        key: 'vyapari:view',
        label: 'View Vyapari Accounts',
        description: 'Browse vyapari/merchant accounts and open ledger sheets',
      },
      {
        key: 'vyapari:create',
        label: 'Add Vyapari Account',
        description: 'Create new vyapari/merchant account with page number',
      },
      {
        key: 'vyapari:edit',
        label: 'Edit Vyapari Account',
        description: 'Modify party name, firm name, phone, address, and page number',
      },
      {
        key: 'vyapari:khata',
        label: 'Manage Vyapari Khata Ledger',
        description: 'Record Jama (payments) and Udhar (bills/purchases) entries',
      },
      {
        key: 'vyapari:khata_delete',
        label: 'Delete Khata Entry (Jama/Udhar)',
        description: 'Permanently delete Jama or Udhar entries from vyapari account ledger',
      },
      {
        key: 'vyapari:print',
        label: 'WhatsApp Share & PDF',
        description: 'Share vyapari ledger on WhatsApp and export PDF statement',
      },
      {
        key: 'vyapari:delete',
        label: 'Delete Vyapari Account',
        description: 'Permanently remove vyapari accounts from the system',
      },
    ],
  },
  {
    id: 'rojmed',
    name: 'Daily Rojmed (રોજમેળ)',
    description: 'Daily cash book (Silak, Aavak, Javak) synced with Worker & Truck Khata',
    icon: 'rojmed',
    color: '#7c3aed',
    permissions: [
      {
        key: 'rojmed:view',
        label: 'View Daily Rojmed & Summary',
        description: 'View daily cash book, opening/closing Silak, and monthly summaries',
      },
      {
        key: 'rojmed:create',
        label: 'Add Rojmed Entries',
        description: 'Add daily Aavak/Javak entries to Daily Rojmed',
      },
      {
        key: 'rojmed:edit',
        label: 'Edit Rojmed Entries',
        description: 'Modify existing Rojmed entries',
      },
      {
        key: 'rojmed:opening',
        label: 'Set Opening Silak (ઓપનિંગ સિલક)',
        description: 'Set, adjust, or revert daily Opening Silak (opening balance)',
      },
      {
        key: 'rojmed:delete',
        label: 'Delete Rojmed Entries',
        description: 'Delete Rojmed entries (also removes linked Khata entries)',
      },
      {
        key: 'rojmed:print',
        label: 'WhatsApp Share & PDF',
        description: 'Share daily Rojmed report on WhatsApp and export A4 PDF sheet',
      },
    ],
  },
  {
    id: 'notes',
    name: 'Notes & Reminders',
    description: 'Write, save, pin, and manage general workshop notes',
    icon: 'notes',
    color: '#ca8a04',
    permissions: [
      {
        key: 'notes:view',
        label: 'View Notes',
        description: 'View saved workshop notes and pinned reminders',
      },
      {
        key: 'notes:create',
        label: 'Create Notes',
        description: 'Write and save new notes',
      },
      {
        key: 'notes:edit',
        label: 'Edit & Pin Notes',
        description: 'Modify existing notes, change color tags, and pin/unpin notes',
      },
      {
        key: 'notes:delete',
        label: 'Delete Notes',
        description: 'Permanently delete saved notes',
      },
    ],
  },
];

/**
 * Returns a flat array of all registered permission keys
 */
export function getAllPermissionKeys() {
  const keys = [];
  APP_MODULES.forEach((mod) => {
    mod.permissions.forEach((p) => {
      keys.push(p.key);
    });
  });
  return keys;
}

/**
 * Returns all permission keys belonging to a specific module
 */
export function getModulePermissionKeys(moduleId) {
  const mod = APP_MODULES.find((m) => m.id === moduleId);
  if (!mod) return [];
  return mod.permissions.map((p) => p.key);
}

/**
 * Calculates how many permissions are enabled per module for a user
 */
export function calculatePermissionCounts(userPermissions = []) {
  const permsSet = new Set(Array.isArray(userPermissions) ? userPermissions : []);
  return APP_MODULES.map((mod) => {
    const total = mod.permissions.length;
    const granted = mod.permissions.filter((p) => permsSet.has(p.key)).length;
    return {
      moduleId: mod.id,
      moduleName: mod.name,
      granted,
      total,
      hasFull: granted === total,
      hasNone: granted === 0,
      hasPartial: granted > 0 && granted < total,
    };
  });
}
