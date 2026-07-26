// â”€â”€â”€ ROLES â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export const ROLES = {
  SUPER_ADMIN:    'super_admin',
  CLIENT_ADMIN:   'client_admin',
  BRANCH_MANAGER: 'branch_manager',
  COUNTER:        'counter',
  EDITOR:         'editor',
  VIEWER:         'viewer',
  KITCHEN:        'kitchen',
};

export const INVITE_ROLES = [
  ROLES.BRANCH_MANAGER,
  ROLES.COUNTER,
  ROLES.EDITOR,
  ROLES.VIEWER,
  ROLES.KITCHEN,
];

/** Map nav page id â†’ permission prefixes that grant access */
export const PAGE_PERMISSION_HINTS = {
  dashboard:  ["analytics.view", "orders.view", "counter.view"],
  counter:    ["counter."],
  orders:     ["orders."],
  kitchen:    ["kitchen."],
  products:   ["products."],
  categories: ["categories."],
  branches:   ["branches."],
  inventory:  ["inventory."],
  staff:      ["staff."],
  analytics:  ["analytics."],
  reports:    ["reports."],
  settings:   ["settings."],
  pos:        ["pos."],
};

export const getDefaultPermissionsForRole = (role) => {
  const p = PERMISSIONS[role];
  if (!p?.actions) return [];
  if (p.actions.includes("*")) return Object.keys(ACTION_LABELS);
  return p.actions;
};

export const getDefaultNavForRole = (role) => {
  if (role === ROLES.COUNTER || role === "counter") return "counter";
  if (role === ROLES.KITCHEN || role === "kitchen") return "kitchen";
  const pages = PERMISSIONS[role]?.pages;
  if (pages?.includes("*")) return "dashboard";
  if (pages?.length) return pages[0];
  return "dashboard";
};

export const ROLE_LABELS = {
  super_admin:    'Super Admin',
  client_admin:   'Client Admin',
  branch_manager: 'Branch Manager',
  counter:        'Counter Manager',
  editor:         'Menu Editor',
  viewer:         'Viewer',
  kitchen:        'Kitchen Staff',
};

export const ROLE_COLORS = {
  super_admin:    'purple',
  client_admin:   'orange',
  branch_manager: 'blue',
  counter:        'green',
  editor:         'cyan',
  viewer:         'gray',
  kitchen:        'yellow',
};

// â”€â”€â”€ GRANULAR PERMISSIONS â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Each permission key maps to a feature/action in the system.
// Pages = which nav pages the role can visit
// Actions = what they can do within those pages
export const PERMISSIONS = {
  super_admin: {
    pages:   ['*'],
    actions: ['*'],
  },
  client_admin: {
    pages:   ['dashboard','branches','products','orders','staff','analytics','settings','reports','inventory','categories','counter','kitchen','pos'],
    actions: [
      'orders.view','orders.create','orders.accept','orders.reject','orders.advance','orders.delete',
      'products.view','products.create','products.edit','products.delete','products.toggle',
      'categories.view','categories.create','categories.edit','categories.delete',
      'branches.view','branches.edit',
      'staff.view','staff.create','staff.edit','staff.delete',
      'inventory.view','inventory.create','inventory.edit','inventory.restock',
      'analytics.view','reports.view','reports.export',
      'settings.profile','settings.notifications','settings.pos','settings.payment','settings.tax','settings.branding','settings.security','settings.api','settings.delivery',
      'counter.view','counter.accept','counter.reject','counter.call_log',
      'kitchen.view','kitchen.advance',
      'pos.view','pos.sync','pos.config',
    ],
  },
  branch_manager: {
    pages:   ['dashboard','products','orders','staff','analytics','inventory','categories','counter','kitchen','pos'],
    actions: [
      'orders.view','orders.create','orders.accept','orders.reject','orders.advance',
      'products.view','products.create','products.edit','products.toggle',
      'categories.view',
      'branches.view',
      'staff.view','staff.create','staff.edit',
      'inventory.view','inventory.create','inventory.edit','inventory.restock',
      'analytics.view','reports.view',
      'settings.profile','settings.notifications',
      'counter.view','counter.accept','counter.reject','counter.call_log',
      'kitchen.view','kitchen.advance',
      'pos.view','pos.sync',
    ],
  },
  counter: {
    pages:   ['counter','orders','dashboard','pos'],
    actions: [
      'orders.view','orders.create','orders.accept','orders.reject',
      'counter.view','counter.accept','counter.reject','counter.call_log',
      'pos.view',
      'settings.profile',
    ],
  },
  editor: {
    pages:   ['products','inventory','categories'],
    actions: [
      'products.view','products.create','products.edit','products.toggle',
      'categories.view','categories.create','categories.edit',
      'inventory.view','inventory.edit',
      'settings.profile',
    ],
  },
  viewer: {
    pages:   ['dashboard','analytics'],
    actions: [
      'orders.view','analytics.view','reports.view',
      'settings.profile',
    ],
  },
  kitchen: {
    pages:   ['kitchen','orders'],
    actions: [
      'orders.view',
      'kitchen.view','kitchen.advance',
      'settings.profile',
    ],
  },
};

// Role-level action descriptions for the UI
export const ACTION_LABELS = {
  'orders.view':           'View Orders',
  'orders.create':         'Create New Orders',
  'orders.accept':         'Accept Orders',
  'orders.reject':         'Reject Orders',
  'orders.advance':        'Advance Order Status',
  'orders.delete':         'Delete Orders',
  'products.view':         'View Menu Products',
  'products.create':       'Add New Products',
  'products.edit':         'Edit Products',
  'products.delete':       'Delete Products',
  'products.toggle':       'Enable/Disable Products',
  'categories.view':       'View Categories',
  'categories.create':     'Add New Categories',
  'categories.edit':       'Edit Categories',
  'categories.delete':     'Delete Categories',
  'branches.view':         'View Branches',
  'branches.edit':         'Edit Branch Settings',
  'staff.view':            'View Staff List',
  'staff.create':          'Invite Staff',
  'staff.edit':            'Edit Staff Details',
  'staff.delete':          'Remove Staff',
  'inventory.view':        'View Inventory',
  'inventory.create':      'Add Inventory Items',
  'inventory.edit':        'Edit Inventory',
  'inventory.restock':     'Restock Items',
  'analytics.view':        'View Analytics',
  'reports.view':          'View Reports',
  'reports.export':        'Export Reports',
  'settings.profile':      'Edit Own Profile',
  'settings.notifications':'Notification Settings',
  'settings.pos':          'POS & Printing Settings',
  'settings.payment':      'Payment Method Settings',
  'settings.tax':          'Tax & Billing Settings',
  'settings.branding':     'Branding Settings',
  'settings.security':     'Security Settings',
  'settings.api':          'API & Integrations',
  'settings.delivery':     'Delivery Zone Settings',
  'counter.view':          'Access Counter Panel',
  'counter.accept':        'Accept COD Orders',
  'counter.reject':        'Reject COD Orders',
  'counter.call_log':      'Log Call Attempts',
  'kitchen.view':          'Access Kitchen Display',
  'kitchen.advance':       'Advance Kitchen Status',
  'pos.view':              'View POS Integration',
  'pos.sync':              'Sync POS Orders',
  'pos.config':            'Configure POS Settings',
};

export const ACTION_GROUPS = {
  'Orders':     ['orders.view','orders.create','orders.accept','orders.reject','orders.advance','orders.delete'],
  'Products':   ['products.view','products.create','products.edit','products.delete','products.toggle'],
  'Categories': ['categories.view','categories.create','categories.edit','categories.delete'],
  'Branches':   ['branches.view','branches.edit'],
  'Staff':      ['staff.view','staff.create','staff.edit','staff.delete'],
  'Inventory':  ['inventory.view','inventory.create','inventory.edit','inventory.restock'],
  'Analytics':  ['analytics.view','reports.view','reports.export'],
  'Settings':   ['settings.profile','settings.notifications','settings.pos','settings.payment','settings.tax','settings.branding','settings.security','settings.api','settings.delivery'],
  'Counter':    ['counter.view','counter.accept','counter.reject','counter.call_log'],
  'Kitchen':    ['kitchen.view','kitchen.advance'],
  'POS':        ['pos.view','pos.sync','pos.config'],
};

export const CONFIRM_STATUS = {
  PENDING_CALL: 'pending_call',
  CALL_DONE:    'call_done',
  CONFIRMED:    'confirmed',
  REJECTED:     'rejected',
  NO_ANSWER:    'no_answer',
};

export const ORDER_SOURCES = {
  COUNTER:   'counter',
  WEBSITE:   'website',
  APP:       'app',
  PHONE:     'phone',
  FOODPANDA: 'foodpanda',
  CAREEM:    'careem',
  POS:       'pos',
};

export const SOURCE_LABELS = {
  counter: 'Counter', website: 'Website', app: 'Mobile App',
  phone: 'Phone', foodpanda: 'Foodpanda', careem: 'Careem Food', pos: 'POS Terminal',
};

export const SOURCE_ICONS = {
  counter: 'ðŸª', website: 'ðŸŒ', app: 'ðŸ“±', phone: 'ðŸ“ž', foodpanda: 'ðŸ¼', careem: 'ðŸš—', pos: 'ðŸ–¥',
};

export const SOURCE_COLORS = {
  counter: '#22c55e', website: '#3b82f6', app: '#a855f7',
  phone: '#eab308', foodpanda: '#ef4444', careem: '#06b6d4', pos: '#10d97e',
};

export const PAYMENT_METHODS = {
  COD: 'cod', CARD: 'card', JAZZCASH: 'jazzcash', EASYPAISA: 'easypaisa', ONLINE: 'online', POS_CASH: 'pos_cash',
};

export const PAYMENT_LABELS = {
  cod: 'Cash on Delivery', card: 'Card / POS',
  jazzcash: 'JazzCash', easypaisa: 'Easypaisa', online: 'Online Banking', pos_cash: 'POS Cash',
};

export const ORDER_TYPES = {
  DINE_IN:   'dine-in',
  TAKEAWAY:  'takeaway',
  DELIVERY:  'delivery',
};

export const ORDER_TYPE_LABELS = { 'dine-in': 'Dine-in', takeaway: 'Takeaway', delivery: 'Delivery' };

export const CITIES = ['Karachi', 'Lahore', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan', 'Peshawar', 'Quetta', 'Hyderabad', 'Sialkot'];

export const CUISINES = ['Fast Food', 'Pakistani', 'Chinese', 'BBQ', 'Pizza', 'Seafood', 'Continental', 'Desi', 'Desserts', 'Beverages'];

export const ALLERGENS_LIST = ['gluten', 'dairy', 'egg', 'nuts', 'soy', 'shellfish', 'sesame'];

export const STOCK_OPTIONS = ['unlimited', 'limited', 'out_of_stock'];

export const POS_SYSTEMS = ['None', 'FoodPOS Pro', 'RestoPOS', 'Odoo', 'Oracle MICROS', 'Lightspeed', 'Square', 'Custom API'];

export const PRINTER_MODELS = ['Epson TM-T88VI', 'Star TSP650II', 'Bixolon SRP-350', 'Citizen CT-S651', 'Custom TK302'];

export const CURRENCIES = ['PKR', 'USD', 'EUR', 'GBP', 'AED', 'SAR'];

export const TAX_TYPES = ['Inclusive', 'Exclusive'];

// Fake datasets removed — all dashboard data comes from live APIs.
