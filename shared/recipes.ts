import { ItemType, StaffRole, StationType, StockItem, StockLevels, UpgradeId } from './types.js';

export interface ItemMeta {
  id: ItemType;
  label: string;
  shortLabel: string;
  emoji: string;
  price: number;
  isFinalDish: boolean;
  recipeHint?: string;
  recipeSteps?: string[];
}

export const ITEM_META: Record<ItemType, ItemMeta> = {
  bun: { id: 'bun', label: 'Burger Bun', shortLabel: 'Bun', emoji: '🍞', price: 0, isFinalDish: false },
  raw_patty: { id: 'raw_patty', label: 'Raw Patty', shortLabel: 'Raw', emoji: '🥩', price: 0, isFinalDish: false },
  cooked_patty: { id: 'cooked_patty', label: 'Grilled Patty', shortLabel: 'Patty', emoji: '🍖', price: 0, isFinalDish: false },
  burnt_patty: { id: 'burnt_patty', label: 'Burnt Patty', shortLabel: 'Burnt', emoji: '⬛', price: 0, isFinalDish: false },
  potato: { id: 'potato', label: 'Potato', shortLabel: 'Potato', emoji: '🥔', price: 0, isFinalDish: false },
  cut_potato: { id: 'cut_potato', label: 'Cut Potatoes', shortLabel: 'Cut Pot.', emoji: '🥔', price: 0, isFinalDish: false },
  fries: {
    id: 'fries',
    label: 'Crispy Fries',
    shortLabel: 'Fries',
    emoji: '🍟',
    price: 12,
    isFinalDish: true,
    recipeHint: 'Potato → Prep Board → Fryer',
    recipeSteps: [
      '1. Grab 🥔 Potato from Crate',
      '2. Chop on 🔪 Prep Board → Cut Potatoes',
      '3. Cook in 🍟 Fryer → Crispy Fries'
    ]
  },
  lettuce: { id: 'lettuce', label: 'Lettuce', shortLabel: 'Lettuce', emoji: '🥬', price: 0, isFinalDish: false },
  chopped_lettuce: { id: 'chopped_lettuce', label: 'Chopped Lettuce', shortLabel: 'Ch.Let', emoji: '🥗', price: 0, isFinalDish: false },
  tomato: { id: 'tomato', label: 'Tomato', shortLabel: 'Tomato', emoji: '🍅', price: 0, isFinalDish: false },
  chopped_tomato: { id: 'chopped_tomato', label: 'Chopped Tomato', shortLabel: 'Ch.Tom', emoji: '🍅', price: 0, isFinalDish: false },
  milk: { id: 'milk', label: 'Milk', shortLabel: 'Milk', emoji: '🥛', price: 0, isFinalDish: false },
  milkshake: {
    id: 'milkshake',
    label: 'Milkshake',
    shortLabel: 'Shake',
    emoji: '🥤',
    price: 13,
    isFinalDish: true,
    recipeHint: 'Milk → Blender',
    recipeSteps: [
      '1. Grab 🥛 Milk from Crate',
      '2. Blend in 🥤 Blender → Milkshake'
    ]
  },
  bun_lettuce: { id: 'bun_lettuce', label: 'Bun + Lettuce', shortLabel: 'Bun+Let', emoji: '🥬', price: 0, isFinalDish: false },
  patty_lettuce: { id: 'patty_lettuce', label: 'Patty + Lettuce', shortLabel: 'Pty+Let', emoji: '🍖', price: 0, isFinalDish: false },
  burger: {
    id: 'burger',
    label: 'Classic Burger',
    shortLabel: 'Burger',
    emoji: '🍔',
    price: 16,
    isFinalDish: true,
    recipeHint: 'Bun + Grilled Patty (Grill Raw Patty)',
    recipeSteps: [
      '1. Grab 🥩 Raw Patty → cook on 🔥 Grill',
      '2. Grab 🍞 Bun & combine with 🍖 Grilled Patty on Counter or Pass'
    ]
  },
  deluxe_burger: {
    id: 'deluxe_burger',
    label: 'Deluxe Burger',
    shortLabel: 'Deluxe',
    emoji: '🍔',
    price: 22,
    isFinalDish: true,
    recipeHint: 'Classic Burger + Chopped Lettuce',
    recipeSteps: [
      '1. Make 🍔 Classic Burger (Bun + Grilled Patty)',
      '2. Grab 🥬 Lettuce → chop on 🔪 Prep Board',
      '3. Combine 🍔 Burger + Chopped Lettuce on Counter or Pass'
    ]
  },
  salad: {
    id: 'salad',
    label: 'Garden Salad',
    shortLabel: 'Salad',
    emoji: '🥗',
    price: 17,
    isFinalDish: true,
    recipeHint: 'Chopped Lettuce + Chopped Tomato',
    recipeSteps: [
      '1. Grab 🥬 Lettuce → chop on 🔪 Prep Board',
      '2. Grab 🍅 Tomato → chop on 🔪 Prep Board',
      '3. Combine both on Counter or Pass'
    ]
  },
  dirty_plate: { id: 'dirty_plate', label: 'Dirty Plate', shortLabel: 'Dirty', emoji: '🍽️', price: 0, isFinalDish: false }
};

export interface ProcessRule {
  station: StationType;
  input: ItemType;
  output: ItemType;
  duration: number; // seconds
  burnsInto?: ItemType;
  burnGrace?: number; // seconds after done before burning
}

export const PROCESS_RULES: ProcessRule[] = [
  {
    station: 'grill',
    input: 'raw_patty',
    output: 'cooked_patty',
    duration: 4.0,
    burnsInto: 'burnt_patty',
    burnGrace: 10.0
  },
  {
    station: 'prep_board',
    input: 'potato',
    output: 'cut_potato',
    duration: 1.4
  },
  {
    station: 'prep_board',
    input: 'lettuce',
    output: 'chopped_lettuce',
    duration: 1.4
  },
  {
    station: 'prep_board',
    input: 'tomato',
    output: 'chopped_tomato',
    duration: 1.4
  },
  {
    station: 'fryer',
    input: 'cut_potato',
    output: 'fries',
    duration: 3.2,
    burnsInto: 'burnt_patty',
    burnGrace: 12.0
  },
  {
    station: 'blender',
    input: 'milk',
    output: 'milkshake',
    duration: 2.4
  }
];

export function findProcessRule(station: StationType, input: ItemType): ProcessRule | undefined {
  return PROCESS_RULES.find((r) => r.station === station && r.input === input);
}

const COMBINE_TABLE: Array<[ItemType, ItemType, ItemType]> = [
  ['bun', 'cooked_patty', 'burger'],
  ['burger', 'chopped_lettuce', 'deluxe_burger'],
  ['bun', 'chopped_lettuce', 'bun_lettuce'],
  ['bun_lettuce', 'cooked_patty', 'deluxe_burger'],
  ['cooked_patty', 'chopped_lettuce', 'patty_lettuce'],
  ['patty_lettuce', 'bun', 'deluxe_burger'],
  ['chopped_lettuce', 'chopped_tomato', 'salad']
];

export function combineItems(a: ItemType, b: ItemType): ItemType | null {
  for (const [x, y, result] of COMBINE_TABLE) {
    if ((a === x && b === y) || (a === y && b === x)) {
      return result;
    }
  }
  return null;
}

export function getCrateItem(station: StationType): ItemType | null {
  switch (station) {
    case 'crate_bun':
      return 'bun';
    case 'crate_patty':
      return 'raw_patty';
    case 'crate_potato':
      return 'potato';
    case 'crate_lettuce':
      return 'lettuce';
    case 'crate_tomato':
      return 'tomato';
    case 'crate_milk':
      return 'milk';
    default:
      return null;
  }
}

export function getActiveMenuForShift(shift: number): ItemType[] {
  if (shift <= 1) {
    return ['burger', 'fries'];
  }
  if (shift === 2) {
    return ['burger', 'fries', 'milkshake', 'deluxe_burger'];
  }
  return ['burger', 'fries', 'milkshake', 'deluxe_burger', 'salad'];
}

export interface UpgradeDef {
  id: UpgradeId;
  name: string;
  emoji: string;
  description: string;
  maxTier: number;
  costs: number[];
}

export const UPGRADE_CATALOG: UpgradeDef[] = [
  {
    id: 'turbo_grill',
    name: 'Turbo Appliances',
    emoji: '🔥',
    description: 'Grills, fryers, blenders & prep boards work 30% faster per tier.',
    maxTier: 2,
    costs: [35, 65]
  },
  {
    id: 'non_stick',
    name: 'Non-Stick Timers',
    emoji: '🛡️',
    description: 'Tier 1 doubles burn grace time. Tier 2 prevents burning completely!',
    maxTier: 2,
    costs: [30, 60]
  },
  {
    id: 'extra_tables',
    name: 'Expand Dining',
    emoji: '🪑',
    description: 'Unlocks an extra dining table per tier (up to 6 tables).',
    maxTier: 2,
    costs: [40, 70]
  },
  {
    id: 'speed_shoes',
    name: 'Speedy Sneakers',
    emoji: '👟',
    description: 'All chefs move 25% faster per tier.',
    maxTier: 2,
    costs: [30, 55]
  },
  {
    id: 'comfy_bench',
    name: 'Cozy Waiting Bench',
    emoji: '🛋️',
    description: 'Customers lose patience 25% slower per tier.',
    maxTier: 2,
    costs: [25, 50]
  },
  {
    id: 'auto_sink',
    name: 'Turbo Dishwasher',
    emoji: '🫧',
    description: 'Sink washes dirty plates faster & pays bigger cleanup bonus.',
    maxTier: 2,
    costs: [25, 45]
  },
  {
    id: 'tip_jar',
    name: 'Golden Tip Jar',
    emoji: '💰',
    description: '+25% extra coins & tips on every happy order served.',
    maxTier: 2,
    costs: [40, 75]
  }
];

export function getUpgradeCost(id: UpgradeId, currentTier: number): number | null {
  const def = UPGRADE_CATALOG.find((u) => u.id === id);
  if (!def || currentTier >= def.maxTier) return null;
  return def.costs[currentTier];
}

export interface StaffRoleDef {
  role: StaffRole;
  title: string;
  emoji: string;
  defaultName: string;
  color: string;
  description: string;
  hireCost: number;
  baseWage: number;
  upgradeCosts: number[]; // [Lv1->Lv2, Lv2->Lv3]
  maxLevel: number;
  bonusCost: number;
}

export const STAFF_CATALOG: StaffRoleDef[] = [
  {
    role: 'dishwasher',
    title: 'Dishwasher',
    emoji: '🧽',
    defaultName: 'Pip',
    color: '#38a3d1',
    description: 'Clears dirty plates from tables and washes them at the sink.',
    hireCost: 25,
    baseWage: 8,
    upgradeCosts: [30, 55],
    maxLevel: 3,
    bonusCost: 10
  },
  {
    role: 'host',
    title: 'Host',
    emoji: '💁',
    defaultName: 'Milo',
    color: '#9b5de5',
    description: 'Greets waiting guests at the entrance, seats them, and takes orders.',
    hireCost: 30,
    baseWage: 10,
    upgradeCosts: [35, 60],
    maxLevel: 3,
    bonusCost: 10
  },
  {
    role: 'waiter',
    title: 'Waiter',
    emoji: '🤵',
    defaultName: 'Sam',
    color: '#f15bb5',
    description: 'Delivers ready dishes from Pass & Kitchen counters to tables.',
    hireCost: 35,
    baseWage: 12,
    upgradeCosts: [40, 65],
    maxLevel: 3,
    bonusCost: 12
  },
  {
    role: 'chef',
    title: 'Line Chef',
    emoji: '🧑‍🍳',
    defaultName: 'Remy',
    color: '#ff922b',
    description: 'Preps ingredients, grills patties, fries & assembles orders onto Pass.',
    hireCost: 45,
    baseWage: 15,
    upgradeCosts: [45, 75],
    maxLevel: 3,
    bonusCost: 12
  }
];

export function getStaffRoleDef(role: StaffRole): StaffRoleDef {
  return STAFF_CATALOG.find((r) => r.role === role)!;
}

export function getStaffUpgradeCost(role: StaffRole, currentLevel: number): number | null {
  const def = getStaffRoleDef(role);
  if (currentLevel >= def.maxLevel) return null;
  return def.upgradeCosts[currentLevel - 1] ?? null;
}

export function getStaffWage(role: StaffRole, level: number): number {
  const def = getStaffRoleDef(role);
  return def.baseWage + (level - 1) * 4;
}

export interface StockPackDef {
  id: StockItem | 'bundle';
  name: string;
  emoji: string;
  amount: number;
  cost: number;
  description: string;
}

export const STOCK_CATALOG: StockPackDef[] = [
  {
    id: 'bun',
    name: 'Burger Buns',
    emoji: '🍞',
    amount: 10,
    cost: 6,
    description: '+10 Buns for Classic & Deluxe Burgers.'
  },
  {
    id: 'raw_patty',
    name: 'Fresh Patties',
    emoji: '🥩',
    amount: 10,
    cost: 8,
    description: '+10 Raw Patties for the Grill.'
  },
  {
    id: 'potato',
    name: 'Potatoes',
    emoji: '🥔',
    amount: 10,
    cost: 5,
    description: '+10 Potatoes for Crispy Fries.'
  },
  {
    id: 'lettuce',
    name: 'Crisp Lettuce',
    emoji: '🥬',
    amount: 8,
    cost: 5,
    description: '+8 Lettuce for Deluxe Burgers & Salads.'
  },
  {
    id: 'tomato',
    name: 'Ripe Tomatoes',
    emoji: '🍅',
    amount: 8,
    cost: 5,
    description: '+8 Tomatoes for Garden Salads.'
  },
  {
    id: 'milk',
    name: 'Fresh Milk',
    emoji: '🥛',
    amount: 8,
    cost: 6,
    description: '+8 Milk cartons for Milkshakes.'
  },
  {
    id: 'bundle',
    name: 'Full Pantry Restock',
    emoji: '📦',
    amount: 6,
    cost: 24,
    description: 'Restocks +6 of every ingredient at a discount!'
  }
];

export function createStarterStock(): StockLevels {
  return {
    bun: 12,
    raw_patty: 12,
    potato: 12,
    lettuce: 8,
    tomato: 8,
    milk: 8
  };
}

export function isStockItem(item: ItemType): item is StockItem {
  return (
    item === 'bun' ||
    item === 'raw_patty' ||
    item === 'potato' ||
    item === 'lettuce' ||
    item === 'tomato' ||
    item === 'milk'
  );
}

const CUSTOMER_GREETINGS = [
  'Hi there! Can I get',
  'Everything smells great! One',
  'Hello! I would love',
  'Ooh, please bring me'
];

const SERVER_REPLIES = [
  'Coming right up!',
  'Great choice, right away!',
  'You got it!',
  'On it—fresh from the kitchen!'
];

export function getOrderConvo(order: ItemType[]): { customerLine: string; serverLine: string } {
  const dishList = order.map((item) => ITEM_META[item].label).join(' & ');
  const g = CUSTOMER_GREETINGS[Math.floor(Math.random() * CUSTOMER_GREETINGS.length)];
  const r = SERVER_REPLIES[Math.floor(Math.random() * SERVER_REPLIES.length)];
  return {
    customerLine: `${g} ${dishList}!`,
    serverLine: r
  };
}

export interface MoodInfo {
  emoji: string;
  label: string;
  color: string;
}

export function getCustomerMood(emotion: number): MoodInfo {
  if (emotion >= 80) return { emoji: '🤩', label: 'Delighted', color: '#2b8a3e' };
  if (emotion >= 55) return { emoji: '😊', label: 'Happy', color: '#40c057' };
  if (emotion >= 30) return { emoji: '😐', label: 'Impatient', color: '#fab005' };
  return { emoji: '😠', label: 'Angry', color: '#fa5252' };
}

export interface BistroStandardInfo {
  tier: string;
  emoji: string;
  tipMultiplier: number;
  spawnMultiplier: number;
}

export function getBistroStandard(reputation: number): BistroStandardInfo {
  if (reputation >= 90) {
    return { tier: '5-Star Bistro', emoji: '🏆', tipMultiplier: 1.4, spawnMultiplier: 1.15 };
  }
  if (reputation >= 75) {
    return { tier: 'Acclaimed', emoji: '⭐', tipMultiplier: 1.2, spawnMultiplier: 1.1 };
  }
  if (reputation >= 50) {
    return { tier: 'Popular', emoji: '🍽️', tipMultiplier: 1.05, spawnMultiplier: 1.0 };
  }
  if (reputation >= 25) {
    return { tier: 'Casual', emoji: '🥪', tipMultiplier: 0.95, spawnMultiplier: 0.92 };
  }
  return { tier: 'Struggling', emoji: '🏚️', tipMultiplier: 0.85, spawnMultiplier: 0.82 };
}

const ANGRY_WARNING_TEMPLATES_NAMED = [
  'What the @#$%!, {name}?! Move faster!',
  'Damn it, {name}, where is my food?!',
  'Hey {name}, this wait is total B.S.!',
  'What the hell are you doing, {name}?!',
  'Quit slacking, {name}, this is crap!'
];

const ANGRY_WARNING_TEMPLATES_GENERIC = [
  'What the $#@%! Is anyone cooking?!',
  'Damn it, this service is slow as hell!',
  'Are you #$%@ kidding me with this wait?!',
  'This kitchen is a total @#&*! mess!'
];

const ANGRY_LEAVING_TEMPLATES_NAMED = [
  'Screw this #$%!, {name}! I’m out! (-7 Rep)',
  'B.S. service, {name}! Kiss my ass! (-7 Rep)',
  'Go to hell, {name}! Worst bistro ever! (-7 Rep)',
  'Damn it {name}, I’m starving! Bye! (-7 Rep)'
];

const ANGRY_LEAVING_TEMPLATES_GENERIC = [
  'Screw this @#$%! Never coming back! (-7 Rep)',
  'What a crap-show! I’m outta here! (-7 Rep)',
  'Total B.S.! Fix your damn kitchen! (-7 Rep)'
];

export function getAngryScold(playerNames: string[], isLeaving: boolean): string {
  const useName = playerNames.length > 0 && Math.random() < 0.68;
  const pool = isLeaving
    ? useName
      ? ANGRY_LEAVING_TEMPLATES_NAMED
      : ANGRY_LEAVING_TEMPLATES_GENERIC
    : useName
      ? ANGRY_WARNING_TEMPLATES_NAMED
      : ANGRY_WARNING_TEMPLATES_GENERIC;

  const tpl = pool[Math.floor(Math.random() * pool.length)];
  const chosenName = playerNames.length > 0
    ? playerNames[Math.floor(Math.random() * playerNames.length)]
    : 'Chef';
  return tpl.replace('{name}', chosenName);
}

const BURNT_SCOLD_TEMPLATES = [
  'What the @#$%!, {name}?! This is burnt charcoal!',
  'Are you kidding me, {name}?! Burnt crap! (-5 Rep)',
  'Ew! Go to hell with this burnt garbage, {name}!',
  'Damn it {name}, you served me ashes!'
];

const WRONG_DISH_SCOLD_TEMPLATES = [
  'Hey {name}, I didn’t order this #$%@!',
  'What the hell is this, {name}?! Wrong order!',
  'Take this crap back, {name}! Not what I asked for!',
  'Seriously {name}?! Read the damn ticket!'
];

export function getBadFoodScold(playerNames: string[], isBurnt: boolean): string {
  const pool = isBurnt ? BURNT_SCOLD_TEMPLATES : WRONG_DISH_SCOLD_TEMPLATES;
  const tpl = pool[Math.floor(Math.random() * pool.length)];
  const chosenName = playerNames.length > 0
    ? playerNames[Math.floor(Math.random() * playerNames.length)]
    : 'Chef';
  return tpl.replace('{name}', chosenName);
}
