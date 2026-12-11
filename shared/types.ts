export type ItemType =
  | 'bun'
  | 'raw_patty'
  | 'cooked_patty'
  | 'burnt_patty'
  | 'potato'
  | 'cut_potato'
  | 'fries'
  | 'lettuce'
  | 'chopped_lettuce'
  | 'tomato'
  | 'chopped_tomato'
  | 'milk'
  | 'milkshake'
  | 'bun_lettuce'
  | 'patty_lettuce'
  | 'burger'
  | 'deluxe_burger'
  | 'salad'
  | 'dirty_plate';

export type StationType =
  | 'wall'
  | 'crate_bun'
  | 'crate_patty'
  | 'crate_potato'
  | 'crate_lettuce'
  | 'crate_tomato'
  | 'crate_milk'
  | 'grill'
  | 'fryer'
  | 'prep_board'
  | 'blender'
  | 'counter'
  | 'pass_counter'
  | 'sink'
  | 'trash'
  | 'table'
  | 'entrance';

export type DifficultyMode = 'cozy' | 'normal' | 'rush';

export type RoomPhase = 'lobby' | 'playing' | 'summary' | 'shop';

export type ChefColor = '#e85d4a' | '#2fa87b' | '#e8a838' | '#4a8fe8';

export type ChefHat = 'toque' | 'cap' | 'beret' | 'headband';

export interface TileCoord {
  tx: number;
  ty: number;
}

export interface PlayerPing {
  text: string;
  createdAt: number;
}

export interface PlayerState {
  id: string;
  name: string;
  color: ChefColor;
  hat: ChefHat;
  x: number; // Tile-space floating coordinates (center of player, e.g., 2.5)
  y: number;
  targetTx: number | null;
  targetTy: number | null;
  path: TileCoord[];
  pendingStationId: string | null;
  holding: ItemType | null;
  dirtyPlatesHeld: number;
  isHost: boolean;
  ping: PlayerPing | null;
  facing: 'up' | 'down' | 'left' | 'right';
}

export interface StationState {
  id: string;
  type: StationType;
  tx: number;
  ty: number;
  label?: string;
  item: ItemType | null;
  progress: number;
  maxProgress: number;
  burnProgress: number;
  maxBurnProgress: number;
  isLocked: boolean;
  unlockTier?: number; // For upgradeable tables
  tableNumber?: number;
  dirtyPlates: number;
}

export type CustomerStatus =
  | 'queuing'
  | 'seated_ordering'
  | 'waiting_food'
  | 'eating';

export interface CustomerGroup {
  id: string;
  status: CustomerStatus;
  seatStationId: string | null;
  queueIndex: number;
  order: ItemType[];
  delivered: boolean[];
  patience: number;
  maxPatience: number;
  emotion: number; // 0..100
  eatTimer: number;
  maxEatTimer: number;
  avatarVariant: number;
  partySize: number;
  isVip: boolean;
  dialogText?: string;
  dialogTimer?: number;
  hasScolded?: boolean;
}

export type UpgradeId =
  | 'turbo_grill'
  | 'non_stick'
  | 'extra_tables'
  | 'speed_shoes'
  | 'comfy_bench'
  | 'auto_sink'
  | 'tip_jar';

export type UpgradeLevels = Record<UpgradeId, number>;

export type StaffRole = 'dishwasher' | 'host' | 'waiter' | 'chef';

export interface StaffMember {
  id: string;
  role: StaffRole;
  name: string;
  level: number; // 1..3
  wage: number; // Pay per shift
  bonusActive: boolean;
  bonusCount: number;
  x: number;
  y: number;
  path: TileCoord[];
  pendingStationId: string | null;
  holding: ItemType | null;
  dirtyPlatesHeld: number;
  facing: 'up' | 'down' | 'left' | 'right';
  taskLabel: string;
  dialogText?: string;
  dialogTimer?: number;
}

export type StockItem = 'bun' | 'raw_patty' | 'potato' | 'lettuce' | 'tomato' | 'milk';

export type StockLevels = Record<StockItem, number>;

export interface GameEvent {
  id: string;
  kind: 'coin' | 'serve' | 'ding' | 'sizzle' | 'trash' | 'ping' | 'angry' | 'upgrade' | 'shift_end';
  tx?: number;
  ty?: number;
  text?: string;
  playerId?: string;
}

export interface RoomState {
  code: string;
  phase: RoomPhase;
  shopOpen: boolean;
  difficulty: DifficultyMode;
  shift: number;
  shiftTimeRemaining: number;
  shiftDuration: number;
  coins: number;
  shiftRevenue: number;
  shiftTips: number;
  shiftPayroll: number;
  shiftGoal: number;
  happyCustomers: number;
  missedCustomers: number;
  reputation: number; // 0..100
  bistroStandard: string;
  comboCount: number;
  dailySpecial: ItemType;
  cleanPlates: number;
  totalPlates: number;
  stars: number;
  upgrades: UpgradeLevels;
  stock: StockLevels;
  players: PlayerState[];
  staff: StaffMember[];
  stations: StationState[];
  customers: CustomerGroup[];
  activeMenu: ItemType[];
  events: GameEvent[];
}

export type ClientMessage =
  | {
      type: 'CREATE_ROOM';
      name: string;
      color: ChefColor;
      hat: ChefHat;
      difficulty?: DifficultyMode;
    }
  | {
      type: 'JOIN_ROOM';
      code: string;
      name: string;
      color: ChefColor;
      hat: ChefHat;
    }
  | {
      type: 'UPDATE_PROFILE';
      name: string;
      color: ChefColor;
      hat: ChefHat;
    }
  | {
      type: 'SET_DIFFICULTY';
      difficulty: DifficultyMode;
    }
  | {
      type: 'START_SHIFT';
    }
  | {
      type: 'OPEN_SHOP';
    }
  | {
      type: 'NEXT_SHIFT';
    }
  | {
      type: 'CLICK_TILE';
      tx: number;
      ty: number;
      customerId?: string;
    }
  | {
      type: 'PING';
      text: string;
    }
  | {
      type: 'BUY_UPGRADE';
      upgradeId: UpgradeId;
    }
  | {
      type: 'HIRE_STAFF';
      role: StaffRole;
    }
  | {
      type: 'UPGRADE_STAFF';
      staffId: string;
    }
  | {
      type: 'BONUS_STAFF';
      staffId: string;
    }
  | {
      type: 'FIRE_STAFF';
      staffId: string;
    }
  | {
      type: 'BUY_STOCK';
      item: StockItem | 'bundle';
    }
  | {
      type: 'HEARTBEAT';
    };

export type ServerMessage =
  | {
      type: 'WELCOME';
      playerId: string;
      room: RoomState;
    }
  | {
      type: 'STATE_SNAPSHOT';
      room: RoomState;
    }
  | {
      type: 'ERROR';
      message: string;
    };
