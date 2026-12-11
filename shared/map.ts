import { StationState, StationType, TileCoord } from './types.js';

export const GRID_COLS = 14;
export const GRID_ROWS = 10;
export const TILE_SIZE = 64;

interface StationDef {
  id: string;
  type: StationType;
  tx: number;
  ty: number;
  label?: string;
  isLocked?: boolean;
  unlockTier?: number;
  tableNumber?: number;
}

const STATION_DEFS: StationDef[] = [
  // Top Kitchen Wall: Ingredient Crates
  { id: 'wall_0_0', type: 'wall', tx: 0, ty: 0 },
  { id: 'crate_bun', type: 'crate_bun', tx: 1, ty: 0, label: 'Buns' },
  { id: 'crate_patty', type: 'crate_patty', tx: 2, ty: 0, label: 'Patties' },
  { id: 'crate_potato', type: 'crate_potato', tx: 3, ty: 0, label: 'Potatoes' },
  { id: 'crate_lettuce', type: 'crate_lettuce', tx: 4, ty: 0, label: 'Lettuce' },
  { id: 'crate_tomato', type: 'crate_tomato', tx: 5, ty: 0, label: 'Tomatoes' },
  { id: 'crate_milk', type: 'crate_milk', tx: 6, ty: 0, label: 'Milk' },

  // Left Kitchen Wall: Cooking, Prep, Sink, Trash
  { id: 'grill_1', type: 'grill', tx: 0, ty: 1, label: 'Grill' },
  { id: 'grill_2', type: 'grill', tx: 0, ty: 2, label: 'Grill' },
  { id: 'fryer_1', type: 'fryer', tx: 0, ty: 3, label: 'Fryer' },
  { id: 'blender_1', type: 'blender', tx: 0, ty: 4, label: 'Blender' },
  { id: 'counter_left', type: 'counter', tx: 0, ty: 5, label: 'Counter' },
  { id: 'prep_1', type: 'prep_board', tx: 0, ty: 6, label: 'Prep' },
  { id: 'prep_2', type: 'prep_board', tx: 0, ty: 7, label: 'Prep' },
  { id: 'sink_1', type: 'sink', tx: 0, ty: 8, label: 'Sink' },
  { id: 'wall_0_9', type: 'wall', tx: 0, ty: 9 },

  // Kitchen Central Island Counters
  { id: 'counter_island_1', type: 'counter', tx: 3, ty: 4, label: 'Assembly' },
  { id: 'counter_island_2', type: 'counter', tx: 3, ty: 5, label: 'Assembly' },

  // Kitchen Bottom Wall Counters & Trash
  { id: 'counter_bot_1', type: 'counter', tx: 1, ty: 9, label: 'Counter' },
  { id: 'counter_bot_2', type: 'counter', tx: 2, ty: 9, label: 'Counter' },
  { id: 'counter_bot_3', type: 'counter', tx: 3, ty: 9, label: 'Counter' },
  { id: 'counter_bot_4', type: 'counter', tx: 4, ty: 9, label: 'Counter' },
  { id: 'counter_bot_5', type: 'counter', tx: 5, ty: 9, label: 'Counter' },
  { id: 'trash_1', type: 'trash', tx: 6, ty: 9, label: 'Trash' },

  // Pass-Through Service Divider (tx = 7, doorways at ty=1,2 and ty=7,8)
  { id: 'wall_7_0', type: 'wall', tx: 7, ty: 0 },
  { id: 'pass_1', type: 'pass_counter', tx: 7, ty: 3, label: 'Pass' },
  { id: 'pass_2', type: 'pass_counter', tx: 7, ty: 4, label: 'Pass' },
  { id: 'pass_3', type: 'pass_counter', tx: 7, ty: 5, label: 'Pass' },
  { id: 'pass_4', type: 'pass_counter', tx: 7, ty: 6, label: 'Pass' },
  { id: 'wall_7_9', type: 'wall', tx: 7, ty: 9 },

  // Dining Room Perimeter Walls
  { id: 'wall_8_0', type: 'wall', tx: 8, ty: 0 },
  { id: 'wall_9_0', type: 'wall', tx: 9, ty: 0 },
  { id: 'wall_10_0', type: 'wall', tx: 10, ty: 0 },
  { id: 'wall_11_0', type: 'wall', tx: 11, ty: 0 },
  { id: 'wall_12_0', type: 'wall', tx: 12, ty: 0 },
  { id: 'wall_13_0', type: 'wall', tx: 13, ty: 0 },
  { id: 'wall_8_9', type: 'wall', tx: 8, ty: 9 },
  { id: 'wall_9_9', type: 'wall', tx: 9, ty: 9 },
  { id: 'wall_10_9', type: 'wall', tx: 10, ty: 9 },
  { id: 'wall_12_9', type: 'wall', tx: 12, ty: 9 },
  { id: 'wall_13_9', type: 'wall', tx: 13, ty: 9 },

  // Dining Tables (4 starter + 2 unlockable)
  { id: 'table_1', type: 'table', tx: 10, ty: 2, label: 'Table 1', tableNumber: 1 },
  { id: 'table_2', type: 'table', tx: 12, ty: 2, label: 'Table 2', tableNumber: 2 },
  { id: 'table_3', type: 'table', tx: 10, ty: 5, label: 'Table 3', tableNumber: 3 },
  { id: 'table_4', type: 'table', tx: 12, ty: 5, label: 'Table 4', tableNumber: 4 },
  {
    id: 'table_5',
    type: 'table',
    tx: 10,
    ty: 7,
    label: 'Table 5',
    tableNumber: 5,
    isLocked: true,
    unlockTier: 1
  },
  {
    id: 'table_6',
    type: 'table',
    tx: 12,
    ty: 7,
    label: 'Table 6',
    tableNumber: 6,
    isLocked: true,
    unlockTier: 2
  },

  // Host Stand / Entrance
  { id: 'entrance', type: 'entrance', tx: 11, ty: 9, label: 'Entrance' }
];

export function createInitialStations(): StationState[] {
  return STATION_DEFS.map((def) => ({
    id: def.id,
    type: def.type,
    tx: def.tx,
    ty: def.ty,
    label: def.label,
    item: null,
    progress: 0,
    maxProgress: 0,
    burnProgress: 0,
    maxBurnProgress: 0,
    isLocked: Boolean(def.isLocked),
    unlockTier: def.unlockTier,
    tableNumber: def.tableNumber,
    dirtyPlates: 0
  }));
}

export function isKitchenTile(tx: number, ty: number): boolean {
  return tx <= 7 && ty >= 0 && ty < GRID_ROWS;
}

export function buildBlockedSet(stations: StationState[]): Set<string> {
  const blocked = new Set<string>();
  for (const st of stations) {
    // Players can step onto entrance mat? Keeping stations solid except entrance mat makes pathing clean;
    // actually keeping entrance solid and interacting from adjacent tile (11,8) avoids overlapping waiting guests.
    blocked.add(`${st.tx},${st.ty}`);
  }
  return blocked;
}

export function isWalkable(tx: number, ty: number, blocked: Set<string>): boolean {
  if (tx < 0 || ty < 0 || tx >= GRID_COLS || ty >= GRID_ROWS) {
    return false;
  }
  return !blocked.has(`${tx},${ty}`);
}

export function getStationAt(stations: StationState[], tx: number, ty: number): StationState | undefined {
  return stations.find((s) => s.tx === tx && s.ty === ty);
}

export function isAdjacentOrSame(a: TileCoord, b: TileCoord): boolean {
  const dx = Math.abs(a.tx - b.tx);
  const dy = Math.abs(a.ty - b.ty);
  return dx + dy <= 1;
}

export const SPAWN_POINTS: TileCoord[] = [
  { tx: 5, ty: 4 },
  { tx: 8, ty: 4 },
  { tx: 5, ty: 5 },
  { tx: 8, ty: 5 }
];
