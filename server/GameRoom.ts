import {
  buildBlockedSet,
  createInitialStations,
  getStationAt,
  GRID_COLS,
  GRID_ROWS,
  isAdjacentOrSame,
  SPAWN_POINTS
} from '../shared/map.js';
import { findPathToTargetOrAdjacent } from '../shared/pathfinding.js';
import {
  combineItems,
  createStarterStock,
  findProcessRule,
  getActiveMenuForShift,
  getAngryScold,
  getBadFoodScold,
  getBistroStandard,
  getCrateItem,
  getOrderConvo,
  getStaffRoleDef,
  getStaffUpgradeCost,
  getStaffWage,
  getUpgradeCost,
  isStockItem,
  ITEM_META,
  STOCK_CATALOG,
  UPGRADE_CATALOG
} from '../shared/recipes.js';
import {
  ChefColor,
  ChefHat,
  CustomerGroup,
  DifficultyMode,
  GameEvent,
  ItemType,
  PlayerState,
  RoomPhase,
  RoomState,
  StaffMember,
  StaffRole,
  StationState,
  StockItem,
  StockLevels,
  TileCoord,
  UpgradeId,
  UpgradeLevels
} from '../shared/types.js';

const BASE_MOVE_SPEED = 4.6; // tiles per second
const DEFAULT_SHIFT_DURATION = 120; // seconds
export const MAX_DIRTY_PLATES_HELD = 4;
export const BASE_TOTAL_PLATES = 4;

const STAFF_HOME: Record<StaffRole, TileCoord> = {
  dishwasher: { tx: 1, ty: 8 },
  host: { tx: 11, ty: 8 },
  waiter: { tx: 8, ty: 4 },
  chef: { tx: 4, ty: 4 }
};

interface MovableActor {
  x: number;
  y: number;
  path: TileCoord[];
  pendingStationId: string | null;
  holding: ItemType | null;
  dirtyPlatesHeld: number;
  facing: 'up' | 'down' | 'left' | 'right';
}

export class GameRoom {
  public readonly code: string;
  public phase: RoomPhase = 'lobby';
  public shopOpen = true;
  public difficulty: DifficultyMode = 'normal';
  public shift = 1;
  public shiftDuration = DEFAULT_SHIFT_DURATION;
  public shiftTimeRemaining = DEFAULT_SHIFT_DURATION;
  public coins = 40;
  public shiftRevenue = 0;
  public shiftTips = 0;
  public shiftPayroll = 0;
  public shiftGoal = 60;
  public happyCustomers = 0;
  public missedCustomers = 0;
  public reputation = 50; // 0..100
  public comboCount = 0;
  public dailySpecial: ItemType = 'burger';
  public cleanPlates = BASE_TOTAL_PLATES;
  public totalPlates = BASE_TOTAL_PLATES;
  public stars = 0;

  public upgrades: UpgradeLevels = {
    turbo_grill: 0,
    non_stick: 0,
    extra_tables: 0,
    speed_shoes: 0,
    comfy_bench: 0,
    auto_sink: 0,
    tip_jar: 0
  };

  public stock: StockLevels = createStarterStock();
  public players: PlayerState[] = [];
  public staff: StaffMember[] = [];
  public stations: StationState[] = createInitialStations();
  public customers: CustomerGroup[] = [];
  public events: GameEvent[] = [];

  private blocked: Set<string> = buildBlockedSet(this.stations);
  private spawnTimer = 1.5;
  private nextCustomerSeq = 1;
  private nextEventSeq = 1;
  private nextStaffSeq = 1;
  private lastTickTime = Date.now();

  constructor(code: string, difficulty: DifficultyMode = 'normal', shiftDuration = DEFAULT_SHIFT_DURATION) {
    this.code = code;
    this.difficulty = difficulty;
    this.shiftDuration = shiftDuration;
    this.shiftTimeRemaining = shiftDuration;
  }

  public addPlayer(id: string, name: string, color: ChefColor, hat: ChefHat): PlayerState {
    const idx = this.players.length % SPAWN_POINTS.length;
    const spawn = SPAWN_POINTS[idx];
    const cleanName = name.trim().slice(0, 16) || `Chef ${this.players.length + 1}`;
    const player: PlayerState = {
      id,
      name: cleanName,
      color,
      hat,
      x: spawn.tx + 0.5,
      y: spawn.ty + 0.5,
      targetTx: null,
      targetTy: null,
      path: [],
      pendingStationId: null,
      holding: null,
      dirtyPlatesHeld: 0,
      isHost: this.players.length === 0,
      ping: null,
      facing: 'down'
    };
    this.players.push(player);
    return player;
  }

  public removePlayer(id: string): void {
    const wasHost = this.players.find((p) => p.id === id)?.isHost ?? false;
    this.players = this.players.filter((p) => p.id !== id);
    if (wasHost && this.players.length > 0) {
      this.players[0].isHost = true;
    }
  }

  public updateProfile(id: string, name: string, color: ChefColor, hat: ChefHat): void {
    const p = this.players.find((pl) => pl.id === id);
    if (!p) return;
    p.name = name.trim().slice(0, 16) || p.name;
    p.color = color;
    p.hat = hat;
  }

  public setDifficulty(playerId: string, difficulty: DifficultyMode): void {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p || !p.isHost || this.phase !== 'lobby') return;
    this.difficulty = difficulty;
  }

  public startShift(playerId: string): boolean {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p || !p.isHost) return false;
    if (this.phase !== 'lobby' && this.phase !== 'summary' && this.phase !== 'shop') return false;

    if (this.phase === 'summary' || this.phase === 'shop') {
      this.shift += 1;
    }

    this.beginShift();
    return true;
  }

  public openShop(playerId: string): boolean {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p || !p.isHost || this.phase !== 'summary') return false;
    this.phase = 'shop';
    return true;
  }

  public buyUpgrade(playerId: string, upgradeId: UpgradeId): boolean {
    if (this.phase !== 'shop' && this.phase !== 'summary') return false;
    const def = UPGRADE_CATALOG.find((u) => u.id === upgradeId);
    if (!def) return false;

    const currentTier = this.upgrades[upgradeId];
    const cost = getUpgradeCost(upgradeId, currentTier);
    if (cost === null || this.coins < cost) return false;

    this.coins -= cost;
    this.upgrades[upgradeId] = currentTier + 1;

    if (upgradeId === 'extra_tables') {
      this.applyTableUnlocks();
      this.totalPlates = BASE_TOTAL_PLATES + this.upgrades.extra_tables;
      this.cleanPlates = this.totalPlates;
    }

    const buyer = this.players.find((p) => p.id === playerId);
    this.pushEvent({
      kind: 'upgrade',
      text: `${buyer?.name ?? 'Team'} upgraded ${def.name}!`,
      playerId
    });
    return true;
  }

  public hireStaff(playerId: string, role: StaffRole): StaffMember | null {
    if (this.phase === 'lobby') return null;
    if (this.staff.some((s) => s.role === role)) return null;

    const def = getStaffRoleDef(role);
    if (this.coins < def.hireCost) return null;

    this.coins -= def.hireCost;
    const home = STAFF_HOME[role];
    const member: StaffMember = {
      id: `staff_${this.nextStaffSeq++}`,
      role,
      name: def.defaultName,
      level: 1,
      wage: getStaffWage(role, 1),
      bonusActive: false,
      bonusCount: 0,
      x: home.tx + 0.5,
      y: home.ty + 0.5,
      path: [],
      pendingStationId: null,
      holding: null,
      dirtyPlatesHeld: 0,
      facing: 'down',
      taskLabel: 'Ready'
    };
    this.staff.push(member);

    const hirer = this.players.find((p) => p.id === playerId);
    this.pushEvent({
      kind: 'upgrade',
      tx: home.tx,
      ty: home.ty,
      text: `${hirer?.name ?? 'Team'} hired ${member.name} (${def.title})!`
    });
    return member;
  }

  public upgradeStaff(playerId: string, staffId: string): boolean {
    if (this.phase === 'lobby') return false;
    const member = this.staff.find((s) => s.id === staffId);
    if (!member) return false;

    const cost = getStaffUpgradeCost(member.role, member.level);
    if (cost === null || this.coins < cost) return false;

    this.coins -= cost;
    member.level += 1;
    member.wage = getStaffWage(member.role, member.level);

    const def = getStaffRoleDef(member.role);
    const buyer = this.players.find((p) => p.id === playerId);
    this.pushEvent({
      kind: 'upgrade',
      tx: Math.floor(member.x),
      ty: Math.floor(member.y),
      text: `${buyer?.name ?? 'Team'} promoted ${member.name} to Lv.${member.level}! (${def.title})`
    });
    return true;
  }

  public bonusStaff(playerId: string, staffId: string): boolean {
    if (this.phase === 'lobby') return false;
    const member = this.staff.find((s) => s.id === staffId);
    if (!member || member.bonusActive) return false;

    const def = getStaffRoleDef(member.role);
    if (this.coins < def.bonusCost) return false;

    this.coins -= def.bonusCost;
    member.bonusActive = true;
    member.bonusCount += 1;

    this.pushEvent({
      kind: 'coin',
      tx: Math.floor(member.x),
      ty: Math.floor(member.y),
      text: `🌟 Bonus! ${member.name} boosted!`,
      playerId
    });
    return true;
  }

  public fireStaff(_playerId: string, staffId: string): boolean {
    if (this.phase !== 'shop' && this.phase !== 'summary') return false;
    const idx = this.staff.findIndex((s) => s.id === staffId);
    if (idx === -1) return false;
    this.staff.splice(idx, 1);
    return true;
  }

  public buyStock(playerId: string, item: StockItem | 'bundle'): boolean {
    if (this.phase === 'lobby') return false;
    const pack = STOCK_CATALOG.find((s) => s.id === item);
    if (!pack || this.coins < pack.cost) return false;

    this.coins -= pack.cost;
    if (pack.id === 'bundle') {
      const keys: StockItem[] = ['bun', 'raw_patty', 'potato', 'lettuce', 'tomato', 'milk'];
      for (const k of keys) {
        this.stock[k] += pack.amount;
      }
    } else {
      this.stock[pack.id] += pack.amount;
    }

    const buyer = this.players.find((p) => p.id === playerId);
    this.pushEvent({
      kind: 'upgrade',
      text: `${buyer?.name ?? 'Team'} bought ${pack.name}!`,
      playerId
    });
    return true;
  }

  private applyTableUnlocks(): void {
    const tier = this.upgrades.extra_tables;
    for (const st of this.stations) {
      if (st.type === 'table' && st.unlockTier !== undefined) {
        st.isLocked = tier < st.unlockTier;
      }
    }
  }

  private beginShift(): void {
    this.phase = 'playing';
    this.shopOpen = true;
    this.shiftTimeRemaining = this.shiftDuration;
    this.shiftRevenue = 0;
    this.shiftTips = 0;
    this.shiftPayroll = 0;
    this.happyCustomers = 0;
    this.missedCustomers = 0;
    this.comboCount = 0;
    this.totalPlates = BASE_TOTAL_PLATES + this.upgrades.extra_tables;
    this.cleanPlates = this.totalPlates;
    const menu = getActiveMenuForShift(this.shift);
    this.dailySpecial = menu[Math.floor(Math.random() * menu.length)];
    this.stars = 0;
    this.customers = [];
    this.spawnTimer = 1.2;

    const baseGoal = 55 + (this.shift - 1) * 30;
    const playerFactor = 1 + Math.max(0, this.players.length - 1) * 0.35;
    const diffFactor = this.difficulty === 'cozy' ? 0.75 : this.difficulty === 'rush' ? 1.2 : 1.0;
    this.shiftGoal = Math.round((baseGoal * playerFactor * diffFactor) / 5) * 5;

    // Reset stations cleanly while keeping unlocked tables
    this.stations = createInitialStations();
    this.applyTableUnlocks();
    this.blocked = buildBlockedSet(this.stations);

    // Reposition players to spawn points with empty hands
    this.players.forEach((p, idx) => {
      const sp = SPAWN_POINTS[idx % SPAWN_POINTS.length];
      p.x = sp.tx + 0.5;
      p.y = sp.ty + 0.5;
      p.path = [];
      p.targetTx = null;
      p.targetTy = null;
      p.pendingStationId = null;
      p.holding = null;
      p.dirtyPlatesHeld = 0;
    });

    // Reposition hired staff to their role stations
    for (const member of this.staff) {
      const home = STAFF_HOME[member.role];
      member.x = home.tx + 0.5;
      member.y = home.ty + 0.5;
      member.path = [];
      member.pendingStationId = null;
      member.holding = null;
      member.dirtyPlatesHeld = 0;
      member.taskLabel = 'Ready';
    }
  }

  public handlePing(playerId: string, text: string): void {
    const p = this.players.find((pl) => pl.id === playerId);
    if (!p) return;
    const clean = text.trim().slice(0, 28);
    if (!clean) return;
    p.ping = { text: clean, createdAt: Date.now() };
    this.pushEvent({
      kind: 'ping',
      tx: Math.floor(p.x),
      ty: Math.floor(p.y),
      text: clean,
      playerId
    });
  }

  public clickTile(playerId: string, tx: number, ty: number, customerId?: string): void {
    if (this.phase !== 'playing') return;
    if (tx < 0 || ty < 0 || tx >= GRID_COLS || ty >= GRID_ROWS) return;

    const player = this.players.find((p) => p.id === playerId);
    if (!player) return;

    let targetTx = tx;
    let targetTy = ty;

    // If client clicked a queuing customer near entrance, snap target to entrance station
    if (customerId) {
      const cust = this.customers.find((c) => c.id === customerId);
      if (cust?.status === 'queuing') {
        const entrance = this.stations.find((s) => s.type === 'entrance');
        if (entrance) {
          targetTx = entrance.tx;
          targetTy = entrance.ty;
        }
      } else if (cust?.seatStationId) {
        const seat = this.stations.find((s) => s.id === cust.seatStationId);
        if (seat) {
          targetTx = seat.tx;
          targetTy = seat.ty;
        }
      }
    }

    const station = getStationAt(this.stations, targetTx, targetTy);
    const curTile: TileCoord = {
      tx: Math.max(0, Math.min(GRID_COLS - 1, Math.floor(player.x))),
      ty: Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(player.y)))
    };

    // Immediate interaction if already standing adjacent to the clicked station
    if (station && !station.isLocked && station.type !== 'wall' && isAdjacentOrSame(curTile, { tx: station.tx, ty: station.ty })) {
      player.path = [];
      player.targetTx = null;
      player.targetTy = null;
      player.pendingStationId = null;
      this.faceTowards(player, station.tx, station.ty);
      this.interactWithStation(player, station);
      return;
    }

    const { goal, path } = findPathToTargetOrAdjacent(curTile, { tx: targetTx, ty: targetTy }, this.blocked);
    if (!goal) return;

    player.path = path;
    player.targetTx = goal.tx;
    player.targetTy = goal.ty;
    player.pendingStationId = station && !station.isLocked && station.type !== 'wall' ? station.id : null;
  }

  private faceTowards(actor: { x: number; y: number; facing: MovableActor['facing'] }, tx: number, ty: number): void {
    const dx = tx + 0.5 - actor.x;
    const dy = ty + 0.5 - actor.y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      actor.facing = dx >= 0 ? 'right' : 'left';
    } else {
      actor.facing = dy >= 0 ? 'down' : 'up';
    }
  }

  public tick(dtSeconds?: number): void {
    const now = Date.now();
    const dt = dtSeconds !== undefined ? dtSeconds : Math.min(0.2, (now - this.lastTickTime) / 1000);
    this.lastTickTime = now;

    // Expire old pings & dialogs
    for (const p of this.players) {
      if (p.ping && now - p.ping.createdAt > 3000) {
        p.ping = null;
      }
    }
    for (const s of this.staff) {
      if (s.dialogTimer && s.dialogTimer > 0) {
        s.dialogTimer -= dt;
        if (s.dialogTimer <= 0) {
          s.dialogTimer = 0;
          s.dialogText = undefined;
        }
      }
    }
    for (const c of this.customers) {
      if (c.dialogTimer && c.dialogTimer > 0) {
        c.dialogTimer -= dt;
        if (c.dialogTimer <= 0) {
          c.dialogTimer = 0;
          c.dialogText = undefined;
        }
      }
    }

    if (this.phase !== 'playing') return;

    if (this.shiftTimeRemaining > 0) {
      this.shiftTimeRemaining = Math.max(0, this.shiftTimeRemaining - dt);
    }

    if (this.shiftTimeRemaining <= 0 && this.shopOpen) {
      this.shopOpen = false;
      // Turn away unseated waiting guests politely when closing doors
      const hadQueue = this.customers.some((c) => c.status === 'queuing');
      if (hadQueue) {
        this.customers = this.customers.filter((c) => c.status !== 'queuing');
      }
      this.pushEvent({
        kind: 'shift_end',
        tx: 11,
        ty: 9,
        text: '🚪 CLOSED! Finish seated guests'
      });
    }

    this.updatePlayers(dt);
    this.updateStaff(dt);
    this.updateStations(dt);
    this.updateCustomers(dt);

    if (!this.shopOpen && this.customers.length === 0) {
      this.endShift();
    }
  }

  private advanceActorAlongPath(actor: MovableActor, speed: number, dt: number): boolean {
    if (actor.path.length === 0) {
      return true;
    }

    let remainingDist = speed * dt;
    while (remainingDist > 0 && actor.path.length > 0) {
      const nextTile = actor.path[0];
      const destX = nextTile.tx + 0.5;
      const destY = nextTile.ty + 0.5;
      const dx = destX - actor.x;
      const dy = destY - actor.y;
      const dist = Math.hypot(dx, dy);

      if (dist > 0.001) {
        if (Math.abs(dx) >= Math.abs(dy)) {
          actor.facing = dx >= 0 ? 'right' : 'left';
        } else {
          actor.facing = dy >= 0 ? 'down' : 'up';
        }
      }

      if (dist <= remainingDist) {
        actor.x = destX;
        actor.y = destY;
        remainingDist -= dist;
        actor.path.shift();
      } else {
        actor.x += (dx / dist) * remainingDist;
        actor.y += (dy / dist) * remainingDist;
        remainingDist = 0;
      }
    }

    return actor.path.length === 0;
  }

  private updatePlayers(dt: number): void {
    const speedMult = 1 + this.upgrades.speed_shoes * 0.25;
    const speed = BASE_MOVE_SPEED * speedMult;

    for (const player of this.players) {
      const arrived = this.advanceActorAlongPath(player, speed, dt);
      if (arrived) {
        player.targetTx = null;
        player.targetTy = null;
        if (player.pendingStationId) {
          const st = this.stations.find((s) => s.id === player.pendingStationId);
          player.pendingStationId = null;
          if (st) {
            this.faceTowards(player, st.tx, st.ty);
            this.interactWithStation(player, st);
          }
        }
      }
    }
  }

  private updateStaff(dt: number): void {
    for (const member of this.staff) {
      const levelSpeed = 3.0 + (member.level - 1) * 0.9;
      const bonusMult = member.bonusActive ? 1.45 : 1.0;
      const speed = levelSpeed * bonusMult;

      const arrived = this.advanceActorAlongPath(member, speed, dt);
      if (arrived) {
        if (member.pendingStationId) {
          const st = this.stations.find((s) => s.id === member.pendingStationId);
          member.pendingStationId = null;
          if (st) {
            this.faceTowards(member, st.tx, st.ty);
            const workBoost = 1 + (member.level - 1) * 0.25 + (member.bonusActive ? 0.35 : 0);
            const tipBonus = (member.level - 1) * 0.08 + (member.bonusActive ? 0.25 : 0);
            this.interactWithStation(member, st, workBoost, tipBonus);
          }
        }

        if (member.path.length === 0 && !member.pendingStationId) {
          this.planStaffTask(member);
        }
      }
    }
  }

  private moveStaffToStation(member: StaffMember, station: StationState, label: string): boolean {
    const curTile: TileCoord = {
      tx: Math.max(0, Math.min(GRID_COLS - 1, Math.floor(member.x))),
      ty: Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(member.y)))
    };

    member.taskLabel = label;

    if (isAdjacentOrSame(curTile, { tx: station.tx, ty: station.ty })) {
      member.path = [];
      member.pendingStationId = station.id;
      return true;
    }

    const { goal, path } = findPathToTargetOrAdjacent(curTile, { tx: station.tx, ty: station.ty }, this.blocked);
    if (!goal || path.length === 0) return false;
    member.path = path;
    member.pendingStationId = station.id;
    return true;
  }

  private moveStaffHome(member: StaffMember): void {
    const home = STAFF_HOME[member.role];
    const curTile: TileCoord = {
      tx: Math.floor(member.x),
      ty: Math.floor(member.y)
    };
    member.taskLabel = 'Ready';
    if (curTile.tx === home.tx && curTile.ty === home.ty) return;
    const { path } = findPathToTargetOrAdjacent(curTile, home, this.blocked);
    if (path.length > 0) {
      member.path = path;
      member.pendingStationId = null;
    }
  }

  private planStaffTask(member: StaffMember): void {
    if (member.role === 'host') {
      const ordering = this.customers.find((c) => c.status === 'seated_ordering');
      if (ordering?.seatStationId) {
        const table = this.stations.find((s) => s.id === ordering.seatStationId);
        if (table && this.moveStaffToStation(member, table, `Taking T${table.tableNumber} order`)) return;
      }
      const queuing = this.shopOpen ? this.getFirstQueuingCustomer() : undefined;
      const freeTable = this.stations.find(
        (t) =>
          t.type === 'table' &&
          !t.isLocked &&
          t.dirtyPlates === 0 &&
          !this.customers.some((c) => c.seatStationId === t.id)
      );
      if (queuing && freeTable) {
        const entrance = this.stations.find((s) => s.type === 'entrance');
        if (entrance && this.moveStaffToStation(member, entrance, 'Seating guest')) return;
      }
      this.moveStaffHome(member);
      return;
    }

    if (member.role === 'dishwasher') {
      const maxCarry = Math.min(MAX_DIRTY_PLATES_HELD, member.level + 1);
      if (member.holding === 'dirty_plate' && member.dirtyPlatesHeld < maxCarry) {
        const moreDirty = this.stations.find((s) => s.type === 'table' && s.dirtyPlates > 0);
        if (moreDirty && this.moveStaffToStation(member, moreDirty, `Clearing T${moreDirty.tableNumber}`)) return;
      }
      if (member.holding === 'dirty_plate') {
        const sink = this.stations.find((s) => s.type === 'sink' && (!s.item || s.item === 'dirty_plate'));
        if (sink && this.moveStaffToStation(member, sink, 'Washing plates')) return;
        return;
      }
      if (member.holding) {
        const trash = this.stations.find((s) => s.type === 'trash');
        if (trash && this.moveStaffToStation(member, trash, 'Clearing')) return;
        return;
      }
      const dirtyTable = this.stations.find((s) => s.type === 'table' && s.dirtyPlates > 0);
      if (dirtyTable && this.moveStaffToStation(member, dirtyTable, `Clearing T${dirtyTable.tableNumber}`)) return;
      const dirtyCounter = this.stations.find(
        (s) => (s.type === 'counter' || s.type === 'pass_counter') && s.item === 'dirty_plate'
      );
      if (dirtyCounter && this.moveStaffToStation(member, dirtyCounter, 'Picking up plate')) return;
      this.moveStaffHome(member);
      return;
    }

    if (member.role === 'waiter') {
      if (member.holding === 'dirty_plate') {
        const sink = this.stations.find((s) => s.type === 'sink' && (!s.item || s.item === 'dirty_plate'));
        if (sink && this.moveStaffToStation(member, sink, 'Washing plates')) return;
        return;
      }
      if (member.holding) {
        if (ITEM_META[member.holding].isFinalDish && this.cleanPlates > 0) {
          const targetCust = this.customers.find(
            (c) =>
              c.status === 'waiting_food' &&
              c.order.some((item, idx) => !c.delivered[idx] && item === member.holding)
          );
          if (targetCust?.seatStationId) {
            const table = this.stations.find((s) => s.id === targetCust.seatStationId);
            if (table && this.moveStaffToStation(member, table, `Serving T${table.tableNumber}`)) return;
          }
        }
        // Return unneeded item (or when out of clean plates) to an empty pass/counter
        const emptySpot = this.stations.find((s) => (s.type === 'pass_counter' || s.type === 'counter') && !s.item);
        if (emptySpot && this.moveStaffToStation(member, emptySpot, 'Setting down')) return;
        const trash = this.stations.find((s) => s.type === 'trash');
        if (trash && this.moveStaffToStation(member, trash, 'Discarding')) return;
        return;
      }

      if (this.cleanPlates > 0) {
        // Look for any ready dish needed by waiting customers
        const neededDishes = this.getNeededDishes();
        for (const dish of neededDishes) {
          const readyStation = this.stations.find(
            (s) =>
              s.item === dish &&
              (s.type === 'pass_counter' ||
                s.type === 'counter' ||
                ((s.type === 'fryer' || s.type === 'blender') && (s.maxProgress === 0 || s.progress >= s.maxProgress)))
          );
          if (readyStation && this.moveStaffToStation(member, readyStation, `Fetching ${ITEM_META[dish].shortLabel}`)) {
            return;
          }
        }
      } else if (!this.staff.some((s) => s.role === 'dishwasher')) {
        // Help wash dirty plates when clean plates hit 0 and no Dishwasher is hired
        const dirtyTable = this.stations.find((s) => s.type === 'table' && s.dirtyPlates > 0);
        if (dirtyTable && this.moveStaffToStation(member, dirtyTable, `Clearing T${dirtyTable.tableNumber}`)) return;
      }

      // Lv 2+ waiter helps take orders if no host is present
      if (member.level >= 2 && !this.staff.some((s) => s.role === 'host')) {
        const ordering = this.customers.find((c) => c.status === 'seated_ordering');
        if (ordering?.seatStationId) {
          const table = this.stations.find((s) => s.id === ordering.seatStationId);
          if (table && this.moveStaffToStation(member, table, `Taking T${table.tableNumber} order`)) return;
        }
      }

      this.moveStaffHome(member);
      return;
    }

    if (member.role === 'chef') {
      this.planChefTask(member);
    }
  }

  private getNeededDishes(): ItemType[] {
    const needed: ItemType[] = [];
    for (const c of this.customers) {
      if (c.status !== 'waiting_food') continue;
      c.order.forEach((item, idx) => {
        if (!c.delivered[idx]) needed.push(item);
      });
    }
    return needed;
  }

  private planChefTask(member: StaffMember): void {
    // 1. Handle currently held item
    if (member.holding) {
      if (member.holding === 'dirty_plate') {
        const sink = this.stations.find((s) => s.type === 'sink' && (!s.item || s.item === 'dirty_plate'));
        if (sink && this.moveStaffToStation(member, sink, 'Washing plates')) return;
        const emptySpot = this.stations.find((s) => (s.type === 'counter' || s.type === 'pass_counter') && !s.item);
        if (emptySpot && this.moveStaffToStation(member, emptySpot, 'Setting plate')) return;
        return;
      }
      if (member.holding === 'burnt_patty') {
        const trash = this.stations.find((s) => s.type === 'trash');
        if (trash && this.moveStaffToStation(member, trash, 'Trashing')) return;
        return;
      }

      if (ITEM_META[member.holding].isFinalDish) {
        const pass = this.stations.find((s) => s.type === 'pass_counter' && !s.item);
        const fallback = this.stations.find((s) => s.type === 'counter' && !s.item);
        const dest = pass ?? fallback;
        if (dest && this.moveStaffToStation(member, dest, `Plating ${ITEM_META[member.holding].shortLabel}`)) return;
        return;
      }

      // Check if held item fits an empty appliance
      const appliances: StationState['type'][] = ['grill', 'prep_board', 'fryer', 'blender'];
      for (const appType of appliances) {
        if (findProcessRule(appType, member.holding)) {
          const st = this.stations.find((s) => s.type === appType && !s.item);
          if (st && this.moveStaffToStation(member, st, `Cooking ${ITEM_META[member.holding].shortLabel}`)) return;
        }
      }

      // Check if held item combines with something already on a counter or pass_counter
      const comboSpot = this.stations.find(
        (s) =>
          (s.type === 'counter' || s.type === 'pass_counter') &&
          s.item !== null &&
          combineItems(s.item, member.holding!) !== null
      );
      if (comboSpot && this.moveStaffToStation(member, comboSpot, 'Assembling')) return;

      // Otherwise place ingredient on an empty kitchen counter
      const emptyCounter = this.stations.find((s) => s.type === 'counter' && !s.item);
      if (emptyCounter && this.moveStaffToStation(member, emptyCounter, 'Setting prep')) return;
      return;
    }

    // 2. Rescue / pick up finished items on appliances
    const finishedApp = this.stations.find(
      (s) =>
        (s.type === 'grill' || s.type === 'prep_board' || s.type === 'fryer' || s.type === 'blender') &&
        s.item !== null &&
        (s.maxProgress === 0 || s.progress >= s.maxProgress)
    );
    if (finishedApp && this.moveStaffToStation(member, finishedApp, `Grabbing ${ITEM_META[finishedApp.item!].shortLabel}`)) {
      return;
    }

    // 3. Combine two compatible ingredients already sitting on counters
    const counterItems = this.stations.filter(
      (s) => (s.type === 'counter' || s.type === 'pass_counter') && s.item !== null
    );
    for (let i = 0; i < counterItems.length; i++) {
      for (let j = i + 1; j < counterItems.length; j++) {
        if (combineItems(counterItems[i].item!, counterItems[j].item!)) {
          if (this.moveStaffToStation(member, counterItems[i], 'Combining')) return;
        }
      }
    }

    // 4. Figure out next raw ingredient needed for active orders (consumable pool per dish)
    const needed = this.getNeededDishes();
    if (needed.length === 0) {
      this.moveStaffHome(member);
      return;
    }

    const pool = new Map<ItemType, number>();
    const addPool = (item: ItemType, qty = 1) => {
      pool.set(item, (pool.get(item) ?? 0) + qty);
    };
    for (const s of this.stations) {
      if (!s.item) continue;
      const out = findProcessRule(s.type, s.item)?.output;
      addPool(out ?? s.item, 1);
    }
    for (const p of this.players) if (p.holding) addPool(p.holding, 1);
    for (const st of this.staff) if (st.holding) addPool(st.holding, 1);

    const consumeOne = (...candidates: ItemType[]): boolean => {
      for (const item of candidates) {
        const count = pool.get(item) ?? 0;
        if (count > 0) {
          pool.set(item, count - 1);
          return true;
        }
      }
      return false;
    };

    for (const dish of needed) {
      // Skip if an already-finished dish is reserved for this order
      if (consumeOne(dish)) continue;

      let crateType: StationState['type'] | null = null;
      if (dish === 'fries') {
        if (!consumeOne('cut_potato', 'potato')) {
          crateType = 'crate_potato';
        }
      } else if (dish === 'milkshake') {
        if (!consumeOne('milk')) crateType = 'crate_milk';
      } else if (dish === 'burger') {
        if (!consumeOne('cooked_patty', 'raw_patty')) {
          crateType = 'crate_patty';
        } else if (!consumeOne('bun')) {
          crateType = 'crate_bun';
        }
      } else if (dish === 'deluxe_burger') {
        if (!consumeOne('burger')) {
          if (!consumeOne('cooked_patty', 'raw_patty')) {
            crateType = 'crate_patty';
          } else if (!consumeOne('bun', 'bun_lettuce')) {
            crateType = 'crate_bun';
          }
        }
        if (!crateType && !consumeOne('chopped_lettuce', 'lettuce', 'bun_lettuce', 'patty_lettuce')) {
          crateType = 'crate_lettuce';
        }
      } else if (dish === 'salad') {
        if (!consumeOne('chopped_lettuce', 'lettuce')) {
          crateType = 'crate_lettuce';
        } else if (!consumeOne('chopped_tomato', 'tomato')) {
          crateType = 'crate_tomato';
        }
      }

      if (crateType) {
        const crate = this.stations.find((s) => s.type === crateType);
        const crateItem = crate ? getCrateItem(crate.type) : null;
        const hasStock = crateItem && isStockItem(crateItem) ? this.stock[crateItem] > 0 : true;
        if (crate && hasStock && this.moveStaffToStation(member, crate, `Getting ${crate.label}`)) return;
      }
    }

    this.moveStaffHome(member);
  }

  private updateStations(dt: number): void {
    for (const st of this.stations) {
      if (!st.item || st.maxProgress <= 0) continue;

      if (st.progress < st.maxProgress) {
        st.progress = Math.min(st.maxProgress, st.progress + dt);
        if (st.progress >= st.maxProgress) {
          if (st.type === 'sink') {
            // Sink auto-finishes dirty plate batch, restores clean plates, and awards cleanup bonus
            const platesWashed = Math.max(1, st.dirtyPlates);
            this.cleanPlates = Math.min(this.totalPlates, this.cleanPlates + platesWashed);
            const cleanupBonus = (3 + this.upgrades.auto_sink * 2) * platesWashed;
            this.coins += cleanupBonus;
            this.shiftRevenue += cleanupBonus;
            st.item = null;
            st.dirtyPlates = 0;
            st.progress = 0;
            st.maxProgress = 0;
            this.pushEvent({
              kind: 'coin',
              tx: st.tx,
              ty: st.ty,
              text: `+$${cleanupBonus} (+${platesWashed} 🍽️)`
            });
          } else {
            const rule = findProcessRule(st.type, st.item);
            if (rule) {
              st.item = rule.output;
              this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty });
              if (rule.burnsInto && rule.burnGrace && this.upgrades.non_stick < 2) {
                const graceMult = this.upgrades.non_stick === 1 ? 2.0 : 1.0;
                st.burnProgress = 0;
                st.maxBurnProgress = rule.burnGrace * graceMult;
              } else {
                st.burnProgress = 0;
                st.maxBurnProgress = 0;
              }
            }
          }
        }
      } else if (st.maxBurnProgress > 0 && this.upgrades.non_stick < 2) {
        st.burnProgress += dt;
        if (st.burnProgress >= st.maxBurnProgress) {
          const rule = findProcessRule(st.type, st.item);
          // Match by output to find burn target
          const burnRule = rule ?? this.findRuleByOutput(st.type, st.item);
          if (burnRule?.burnsInto) {
            st.item = burnRule.burnsInto;
            st.burnProgress = 0;
            st.maxBurnProgress = 0;
            this.pushEvent({ kind: 'angry', tx: st.tx, ty: st.ty, text: 'Burnt!' });
          }
        }
      }
    }
  }

  private findRuleByOutput(stationType: StationState['type'], output: ItemType) {
    // Only grill & fryer have burn rules
    if (stationType === 'grill' && output === 'cooked_patty') {
      return findProcessRule('grill', 'raw_patty');
    }
    if (stationType === 'fryer' && output === 'fries') {
      return findProcessRule('fryer', 'cut_potato');
    }
    return undefined;
  }

  private updateCustomers(dt: number): void {
    // Spawn logic (only while shop is open)
    if (this.shopOpen) {
      this.spawnTimer -= dt;
      if (this.spawnTimer <= 0) {
        const queuingCount = this.customers.filter((c) => c.status === 'queuing').length;
        if (queuingCount < 4 && this.shiftTimeRemaining > 6) {
          this.spawnCustomerGroup(queuingCount);
        }
        this.spawnTimer = this.computeNextSpawnInterval();
      }
    }

    const patienceDecayMult = 1 / (1 + this.upgrades.comfy_bench * 0.25);

    const toRemove: string[] = [];
    for (const c of this.customers) {
      if (c.status === 'eating') {
        c.eatTimer -= dt;
        if (c.eatTimer <= 0) {
          if (c.seatStationId) {
            const table = this.stations.find((s) => s.id === c.seatStationId);
            if (table) {
              table.dirtyPlates += Math.max(1, c.delivered.filter(Boolean).length);
            }
          }
          toRemove.push(c.id);
        }
      } else {
        c.patience -= dt * patienceDecayMult;
        const emotionDecayRate =
          (100 / c.maxPatience) * patienceDecayMult * (c.patience < c.maxPatience * 0.65 ? 1.15 : 0.45);
        c.emotion = Math.max(0, c.emotion - emotionDecayRate * dt);

        if (c.emotion <= 28 && !c.hasScolded && c.patience > 0) {
          c.hasScolded = true;
          const playerNames = this.players.map((p) => p.name);
          const warningScold = getAngryScold(playerNames, false);
          c.dialogText = warningScold;
          c.dialogTimer = 4.0;
          const table = c.seatStationId ? this.stations.find((s) => s.id === c.seatStationId) : undefined;
          this.pushEvent({
            kind: 'angry',
            tx: table?.tx ?? 11,
            ty: table?.ty ?? 9
          });
        }

        if (c.patience <= 0) {
          c.emotion = 0;
          this.missedCustomers += 1;
          this.comboCount = 0;
          const table = c.seatStationId ? this.stations.find((s) => s.id === c.seatStationId) : undefined;
          const partialPlates = c.delivered.filter(Boolean).length;
          if (table && partialPlates > 0) {
            table.dirtyPlates += partialPlates;
          }
          const ex = table?.tx ?? 11;
          const ey = table?.ty ?? 9;
          const repPenalty = c.isVip ? -12 : -7;
          this.adjustReputation(repPenalty, ex, ey);
          const scold = getAngryScold(
            this.players.map((p) => p.name),
            true
          );
          this.pushEvent({
            kind: 'angry',
            tx: ex,
            ty: ey,
            text: `🤬 ${c.isVip ? 'VIP: ' : ''}${scold}`
          });
          toRemove.push(c.id);
        }
      }
    }

    if (toRemove.length > 0) {
      this.customers = this.customers.filter((c) => !toRemove.includes(c.id));
      this.reindexQueue();
    }
  }

  private computeNextSpawnInterval(): number {
    const base =
      this.difficulty === 'cozy' ? 13.5 : this.difficulty === 'rush' ? 7.2 : 10.0;
    const playerSpeedup = 1 + Math.max(0, this.players.length - 1) * 0.22;
    const shiftSpeedup = 1 + Math.min(0.45, (this.shift - 1) * 0.12);
    const repSpeedup = getBistroStandard(this.reputation).spawnMultiplier;
    return Math.max(4.0, base / (playerSpeedup * shiftSpeedup * repSpeedup));
  }

  private spawnCustomerGroup(queueIndex: number): void {
    const menu = getActiveMenuForShift(this.shift);
    const twoItemChance = this.shift <= 1 ? 0 : this.shift === 2 ? 0.25 : 0.45;
    const itemCount = Math.random() < twoItemChance ? 2 : 1;
    const order: ItemType[] = [];
    for (let i = 0; i < itemCount; i++) {
      if (Math.random() < 0.35) {
        order.push(this.dailySpecial);
      } else {
        order.push(menu[Math.floor(Math.random() * menu.length)]);
      }
    }

    const vipChance = this.reputation >= 70 ? 0.28 : 0.18;
    const isVip = this.nextCustomerSeq > 2 && Math.random() < vipChance;

    const basePatience =
      this.difficulty === 'cozy' ? 68 : this.difficulty === 'rush' ? 40 : 52;

    const group: CustomerGroup = {
      id: `cust_${this.nextCustomerSeq++}`,
      status: 'queuing',
      seatStationId: null,
      queueIndex,
      order,
      delivered: order.map(() => false),
      patience: basePatience,
      maxPatience: basePatience,
      emotion: 85,
      eatTimer: 0,
      maxEatTimer: 5.0,
      avatarVariant: Math.floor(Math.random() * 5),
      partySize: itemCount,
      isVip
    };
    this.customers.push(group);
  }

  private reindexQueue(): void {
    let idx = 0;
    for (const c of this.customers) {
      if (c.status === 'queuing') {
        c.queueIndex = idx++;
      }
    }
  }

  private interactWithStation(
    player: MovableActor,
    st: StationState,
    workBoost = 1,
    tipBonus = 0
  ): void {
    // 1. Ingredient Crates (consumes Stock)
    const crateItem = getCrateItem(st.type);
    if (crateItem) {
      if (!player.holding) {
        if (isStockItem(crateItem)) {
          if (this.stock[crateItem] <= 0) {
            this.pushEvent({ kind: 'angry', tx: st.tx, ty: st.ty, text: 'Out of Stock!' });
            return;
          }
          this.stock[crateItem] -= 1;
        }
        player.holding = crateItem;
        this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty });
      }
      return;
    }

    // 2. Trash Bin (dirty plates must be washed at Sink, never discarded!)
    if (st.type === 'trash') {
      if (player.holding === 'dirty_plate') {
        this.pushEvent({ kind: 'angry', tx: st.tx, ty: st.ty, text: 'Wash plates at Sink!' });
        return;
      }
      if (player.holding) {
        player.holding = null;
        player.dirtyPlatesHeld = 0;
        this.pushEvent({ kind: 'trash', tx: st.tx, ty: st.ty });
      }
      return;
    }

    // 3. Sink (auto-wash dirty plate batch)
    if (st.type === 'sink') {
      if (player.holding === 'dirty_plate' && player.dirtyPlatesHeld > 0) {
        const count = player.dirtyPlatesHeld;
        const sinkSpeed = (1 + this.upgrades.auto_sink * 0.65) * workBoost;
        if (!st.item) {
          st.item = 'dirty_plate';
          st.dirtyPlates = count;
          st.progress = 0;
          st.maxProgress = (1.3 + count * 0.5) / sinkSpeed;
          player.holding = null;
          player.dirtyPlatesHeld = 0;
          this.pushEvent({
            kind: 'sizzle',
            tx: st.tx,
            ty: st.ty,
            text: count > 1 ? `Washing ×${count}` : undefined
          });
        } else if (st.item === 'dirty_plate') {
          st.dirtyPlates += count;
          st.maxProgress += (count * 0.5) / sinkSpeed;
          player.holding = null;
          player.dirtyPlatesHeld = 0;
          this.pushEvent({ kind: 'sizzle', tx: st.tx, ty: st.ty, text: `+${count} to Sink` });
        }
      }
      return;
    }

    // 4. Counters & Pass-Through Counters (place, pickup, stack dirty plates, combine, or swap)
    if (st.type === 'counter' || st.type === 'pass_counter') {
      if (st.item === 'dirty_plate' && player.holding === 'dirty_plate' && player.dirtyPlatesHeld < MAX_DIRTY_PLATES_HELD) {
        st.item = null;
        player.dirtyPlatesHeld += 1;
        this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty, text: `🍽️ ×${player.dirtyPlatesHeld}` });
        return;
      }
      if (!st.item && player.holding) {
        st.item = player.holding;
        if (player.holding === 'dirty_plate' && player.dirtyPlatesHeld > 1) {
          player.dirtyPlatesHeld -= 1;
        } else {
          player.holding = null;
          player.dirtyPlatesHeld = 0;
        }
        this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty });
        return;
      }
      if (st.item && !player.holding) {
        player.holding = st.item;
        player.dirtyPlatesHeld = st.item === 'dirty_plate' ? 1 : 0;
        st.item = null;
        this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty });
        return;
      }
      if (st.item && player.holding) {
        const combined = combineItems(st.item, player.holding);
        if (combined) {
          st.item = combined;
          player.holding = null;
          this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty, text: ITEM_META[combined].shortLabel });
        } else {
          // Safe swap (preserve multi-plate stacks!)
          if (player.holding === 'dirty_plate' && player.dirtyPlatesHeld > 1) {
            this.pushEvent({ kind: 'angry', tx: st.tx, ty: st.ty, text: 'Wash stack at Sink!' });
            return;
          }
          const tmp = st.item;
          st.item = player.holding;
          player.holding = tmp;
          player.dirtyPlatesHeld = tmp === 'dirty_plate' ? 1 : 0;
        }
      }
      return;
    }

    // 5. Cooking & Prep Appliances (grill, fryer, prep_board, blender)
    if (st.type === 'grill' || st.type === 'fryer' || st.type === 'prep_board' || st.type === 'blender') {
      if (!st.item && player.holding) {
        const rule = findProcessRule(st.type, player.holding);
        if (rule) {
          const speedMult = (1 + this.upgrades.turbo_grill * 0.3) * workBoost;
          st.item = player.holding;
          player.holding = null;
          st.progress = 0;
          st.maxProgress = rule.duration / speedMult;
          st.burnProgress = 0;
          st.maxBurnProgress = 0;
          this.pushEvent({ kind: 'sizzle', tx: st.tx, ty: st.ty });
        }
        return;
      }

      if (st.item) {
        const isDone = st.maxProgress === 0 || st.progress >= st.maxProgress;
        if (!isDone) return; // Don't interrupt active cooking/chopping

        if (!player.holding) {
          player.holding = st.item;
          st.item = null;
          st.progress = 0;
          st.maxProgress = 0;
          st.burnProgress = 0;
          st.maxBurnProgress = 0;
          this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty });
          return;
        }

        // Allow combining directly with a finished item on appliance (e.g., bun onto cooked patty)
        const combined = combineItems(st.item, player.holding);
        if (combined) {
          st.item = combined;
          st.progress = 0;
          st.maxProgress = 0;
          st.burnProgress = 0;
          st.maxBurnProgress = 0;
          player.holding = null;
          this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty });
        }
      }
      return;
    }

    // 6. Entrance (seat next queuing guest at first available clean table)
    if (st.type === 'entrance') {
      if (!this.shopOpen) {
        this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty, text: 'Closed!' });
        return;
      }
      const nextGuest = this.getFirstQueuingCustomer();
      if (!nextGuest) return;
      const freeTable = this.stations.find(
        (t) =>
          t.type === 'table' &&
          !t.isLocked &&
          t.dirtyPlates === 0 &&
          !this.customers.some((c) => c.seatStationId === t.id)
      );
      if (freeTable) {
        this.seatCustomerAtTable(nextGuest, freeTable);
      }
      return;
    }

    // 7. Dining Tables
    if (st.type === 'table') {
      const seated = this.customers.find((c) => c.seatStationId === st.id);

      if (!seated) {
        // Clear & stack dirty plates (up to MAX_DIRTY_PLATES_HELD)
        if (st.dirtyPlates > 0) {
          const canTakeDirty =
            !player.holding ||
            (player.holding === 'dirty_plate' && player.dirtyPlatesHeld < MAX_DIRTY_PLATES_HELD);
          if (canTakeDirty) {
            const currentHeld = player.holding === 'dirty_plate' ? player.dirtyPlatesHeld : 0;
            const take = Math.min(MAX_DIRTY_PLATES_HELD - currentHeld, st.dirtyPlates);
            st.dirtyPlates -= take;
            player.holding = 'dirty_plate';
            player.dirtyPlatesHeld = currentHeld + take;
            this.pushEvent({
              kind: 'ding',
              tx: st.tx,
              ty: st.ty,
              text: player.dirtyPlatesHeld > 1 ? `🍽️ ×${player.dirtyPlatesHeld}` : undefined
            });
          }
          return;
        }
        // Clean empty table: seat next queuing guest here!
        if (this.shopOpen) {
          const nextGuest = this.getFirstQueuingCustomer();
          if (nextGuest) {
            this.seatCustomerAtTable(nextGuest, st);
          }
        }
        return;
      }

      if (seated.status === 'seated_ordering') {
        if (seated.patience / seated.maxPatience > 0.5) {
          seated.emotion = Math.min(100, seated.emotion + 5);
        }
        seated.status = 'waiting_food';
        seated.patience = seated.maxPatience;
        const convo = getOrderConvo(seated.order);
        seated.dialogText = convo.customerLine;
        seated.dialogTimer = 3.8;
        if ('isHost' in player) {
          (player as PlayerState).ping = { text: convo.serverLine, createdAt: Date.now() };
        } else if ('role' in player) {
          const stMember = player as StaffMember;
          stMember.dialogText = convo.serverLine;
          stMember.dialogTimer = 3.2;
        }
        this.pushEvent({ kind: 'ding', tx: st.tx, ty: st.ty });
        return;
      }

      if (seated.status === 'waiting_food' && player.holding) {
        const matchIdx = seated.order.findIndex(
          (item, idx) => !seated.delivered[idx] && item === player.holding
        );
        if (matchIdx !== -1) {
          if (this.cleanPlates <= 0) {
            this.pushEvent({
              kind: 'angry',
              tx: st.tx,
              ty: st.ty,
              text: '🍽️ No Clean Plates! Wash at Sink!'
            });
            return;
          }

          this.cleanPlates -= 1;
          const servedItem = player.holding;
          seated.delivered[matchIdx] = true;
          player.holding = null;

          const std = getBistroStandard(this.reputation);
          const specialMult = servedItem === this.dailySpecial ? 1.5 : 1.0;
          const vipMult = seated.isVip ? 2.0 : 1.0;
          const basePrice = Math.round(ITEM_META[servedItem].price * specialMult * vipMult);
          const tipMult = (1 + this.upgrades.tip_jar * 0.25 + tipBonus) * std.tipMultiplier;
          const patienceRatio = seated.patience / seated.maxPatience;
          seated.emotion = Math.min(100, seated.emotion + (patienceRatio > 0.45 ? 14 : 5));
          const speedTip = patienceRatio > 0.5 ? Math.round(basePrice * 0.25) : 1;
          let totalTip = Math.round(speedTip * tipMult);

          const allDelivered = seated.delivered.every(Boolean);
          if (allDelivered) {
            this.comboCount += 1;
            const comboBonus = this.comboCount >= 3 ? Math.min(10, (this.comboCount - 2) * 2) : 0;
            totalTip += comboBonus;
          }

          const earned = Math.round(basePrice * (1 + this.upgrades.tip_jar * 0.25)) + totalTip;

          this.coins += earned;
          this.shiftRevenue += earned;
          this.shiftTips += totalTip;

          if (allDelivered) {
            seated.status = 'eating';
            seated.eatTimer = seated.maxEatTimer;
            this.happyCustomers += 1;
            const baseRep = seated.emotion >= 80 ? 5 : seated.emotion >= 55 ? 3 : 1;
            const repGain = seated.isVip ? baseRep * 2 : baseRep;
            this.adjustReputation(repGain, st.tx, st.ty);
            const comboTag = this.comboCount >= 3 ? ` 🔥${this.comboCount}×` : '';
            this.pushEvent({
              kind: 'serve',
              tx: st.tx,
              ty: st.ty,
              text: `+$${earned}! (+${repGain} Rep)${comboTag}`
            });
          } else {
            this.pushEvent({
              kind: 'coin',
              tx: st.tx,
              ty: st.ty,
              text: `+$${earned}`
            });
          }
        } else if (player.holding !== 'dirty_plate') {
          // Deliver wrong or burnt food -> customer gets angry, scolds player, & leaves dirty plate
          if (this.cleanPlates <= 0) {
            this.pushEvent({
              kind: 'angry',
              tx: st.tx,
              ty: st.ty,
              text: '🍽️ No Clean Plates! Wash at Sink!'
            });
            return;
          }

          const isBurnt = player.holding === 'burnt_patty';
          this.cleanPlates -= 1;
          st.dirtyPlates += 1;
          player.holding = null;
          player.dirtyPlatesHeld = 0;
          this.comboCount = 0;

          const emotionDrop = isBurnt ? 48 : 26;
          const patienceDrop = isBurnt ? 18 : 10;
          const repDrop = isBurnt ? -5 : -3;

          seated.emotion = Math.max(0, seated.emotion - emotionDrop);
          seated.patience = Math.max(3, seated.patience - patienceDrop);
          this.adjustReputation(repDrop, st.tx, st.ty);

          const scold = getBadFoodScold(
            this.players.map((p) => p.name),
            isBurnt
          );
          seated.dialogText = scold;
          seated.dialogTimer = 4.0;
          seated.hasScolded = true;

          this.pushEvent({
            kind: 'angry',
            tx: st.tx,
            ty: st.ty,
            text: `${repDrop} Rep! (${isBurnt ? 'Burnt!' : 'Wrong Dish'})`
          });
        }
      }
    }
  }

  private getFirstQueuingCustomer(): CustomerGroup | undefined {
    return this.customers
      .filter((c) => c.status === 'queuing')
      .sort((a, b) => a.queueIndex - b.queueIndex)[0];
  }

  private seatCustomerAtTable(customer: CustomerGroup, table: StationState): void {
    if (customer.patience / customer.maxPatience > 0.5) {
      customer.emotion = Math.min(100, customer.emotion + 8);
    }
    customer.status = 'seated_ordering';
    customer.seatStationId = table.id;
    customer.queueIndex = -1;
    customer.patience = customer.maxPatience;
    this.reindexQueue();
    this.pushEvent({ kind: 'ding', tx: table.tx, ty: table.ty, text: 'Seated!' });
  }

  private adjustReputation(delta: number, tx?: number, ty?: number): void {
    const prevStd = getBistroStandard(this.reputation).tier;
    this.reputation = Math.max(0, Math.min(100, this.reputation + delta));
    const nextStd = getBistroStandard(this.reputation);
    if (nextStd.tier !== prevStd) {
      this.pushEvent({
        kind: delta > 0 ? 'upgrade' : 'angry',
        tx,
        ty,
        text: `${nextStd.emoji} Bistro is now ${nextStd.tier}!`
      });
    }
  }

  private endShift(): void {
    this.phase = 'summary';

    const rawPayroll = this.staff.reduce((sum, s) => sum + s.wage, 0);
    this.shiftPayroll = Math.min(this.coins, rawPayroll);
    this.coins = Math.max(0, this.coins - rawPayroll);
    for (const s of this.staff) {
      s.bonusActive = false;
    }

    if (this.shiftRevenue >= this.shiftGoal * 1.35) {
      this.stars = 3;
    } else if (this.shiftRevenue >= this.shiftGoal) {
      this.stars = 2;
    } else if (this.happyCustomers > 0) {
      this.stars = 1;
    } else {
      this.stars = 0;
    }
    this.pushEvent({ kind: 'shift_end', text: `Shift ${this.shift} Complete!` });
  }

  private pushEvent(ev: Omit<GameEvent, 'id'>): void {
    this.events.push({
      id: `ev_${this.nextEventSeq++}`,
      ...ev
    });
    if (this.events.length > 24) {
      this.events.shift();
    }
  }

  public drainState(): RoomState {
    const state: RoomState = {
      code: this.code,
      phase: this.phase,
      shopOpen: this.shopOpen,
      difficulty: this.difficulty,
      shift: this.shift,
      shiftTimeRemaining: Math.ceil(this.shiftTimeRemaining),
      shiftDuration: this.shiftDuration,
      coins: this.coins,
      shiftRevenue: this.shiftRevenue,
      shiftTips: this.shiftTips,
      shiftPayroll: this.shiftPayroll,
      shiftGoal: this.shiftGoal,
      happyCustomers: this.happyCustomers,
      missedCustomers: this.missedCustomers,
      reputation: Math.round(this.reputation),
      bistroStandard: `${getBistroStandard(this.reputation).emoji} ${getBistroStandard(this.reputation).tier}`,
      comboCount: this.comboCount,
      dailySpecial: this.dailySpecial,
      cleanPlates: this.cleanPlates,
      totalPlates: this.totalPlates,
      stars: this.stars,
      upgrades: { ...this.upgrades },
      stock: { ...this.stock },
      players: this.players.map((p) => ({ ...p, path: [...p.path] })),
      staff: this.staff.map((s) => ({ ...s, path: [...s.path] })),
      stations: this.stations.map((s) => ({ ...s })),
      customers: this.customers.map((c) => ({
        ...c,
        order: [...c.order],
        delivered: [...c.delivered]
      })),
      activeMenu: getActiveMenuForShift(this.shift),
      events: [...this.events]
    };
    this.events = [];
    return state;
  }
}
