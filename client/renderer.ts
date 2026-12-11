import { GRID_COLS, GRID_ROWS, TILE_SIZE } from '../shared/map.js';
import { getCrateItem, getCustomerMood, getStaffRoleDef, isStockItem, ITEM_META } from '../shared/recipes.js';
import { CustomerGroup, GameEvent, PlayerState, RoomState, StaffMember, StationState, TileCoord } from '../shared/types.js';

interface FloatingText {
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

interface ClickRipple {
  tx: number;
  ty: number;
  age: number;
  duration: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  age: number;
  duration: number;
  kind: 'circle' | 'sparkle' | 'ring';
}

const LOGICAL_W = GRID_COLS * TILE_SIZE; // 896
const LOGICAL_H = GRID_ROWS * TILE_SIZE; // 640

const GUEST_COLORS = ['#6c5ce7', '#00b894', '#e17055', '#0984e3', '#d63031'];

export class BistroRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private interpPositions = new Map<string, { x: number; y: number }>();
  private floatingTexts: FloatingText[] = [];
  private ripples: ClickRipple[] = [];
  private particles: Particle[] = [];
  public hoverTile: TileCoord | null = null;
  public selectedTableId: string | null = null;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('2D canvas context unavailable');
    this.ctx = ctx;
    this.resize();
  }

  public resize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = LOGICAL_W * dpr;
    this.canvas.height = LOGICAL_H * dpr;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public addRipple(tx: number, ty: number): void {
    this.ripples.push({ tx, ty, age: 0, duration: 0.45 });
  }

  public pushEvents(events: GameEvent[]): void {
    for (const ev of events) {
      if (ev.tx !== undefined && ev.ty !== undefined) {
        if (ev.kind === 'serve' || ev.kind === 'coin' || ev.kind === 'upgrade') {
          this.spawnBurst((ev.tx + 0.5) * TILE_SIZE, (ev.ty + 0.5) * TILE_SIZE, ['#fcc419', '#40c057', '#ff922b', '#4dabf7'], 10);
        } else if (ev.kind === 'angry') {
          this.spawnBurst((ev.tx + 0.5) * TILE_SIZE, (ev.ty + 0.4) * TILE_SIZE, ['#fa5252', '#ff6b6b'], 6);
        } else if (ev.kind === 'sizzle') {
          this.spawnBurst((ev.tx + 0.5) * TILE_SIZE, (ev.ty + 0.4) * TILE_SIZE, ['#ffd8a8', '#ffffff'], 4);
        }
      }

      if (ev.tx !== undefined && ev.ty !== undefined && ev.text) {
        const color =
          ev.kind === 'coin' || ev.kind === 'serve'
            ? '#1b7a43'
            : ev.kind === 'angry'
              ? '#c92a2a'
              : '#2b211b';
        const isLongScold = ev.kind === 'angry' && ev.text.length > 14;
        this.floatingTexts.push({
          x: (ev.tx + 0.5) * TILE_SIZE,
          y: Math.max(48, (ev.ty + 0.15) * TILE_SIZE),
          text: ev.text,
          color,
          age: 0,
          duration: isLongScold ? 3.2 : 1.25
        });
      }
    }
  }

  private spawnBurst(x: number, y: number, colors: string[], count: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.5;
      const speed = 28 + Math.random() * 55;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 18,
        size: 3 + Math.random() * 3,
        color: colors[i % colors.length],
        age: 0,
        duration: 0.55 + Math.random() * 0.35,
        kind: i % 2 === 0 ? 'sparkle' : 'circle'
      });
    }
  }

  public screenToTile(clientX: number, clientY: number, room: RoomState | null): {
    tx: number;
    ty: number;
    customerId?: string;
  } | null {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const lx = ((clientX - rect.left) / rect.width) * LOGICAL_W;
    const ly = ((clientY - rect.top) / rect.height) * LOGICAL_H;

    // Check if user clicked directly on a queuing customer avatar near waiting bench
    if (room) {
      const queuing = room.customers.filter((c) => c.status === 'queuing');
      for (const c of queuing) {
        const pos = this.getQueueGuestPos(c.queueIndex);
        if (Math.hypot(lx - pos.x, ly - pos.y) <= 26) {
          return { tx: 11, ty: 9, customerId: c.id };
        }
      }
    }

    const tx = Math.floor(lx / TILE_SIZE);
    const ty = Math.floor(ly / TILE_SIZE);
    if (tx < 0 || ty < 0 || tx >= GRID_COLS || ty >= GRID_ROWS) return null;
    return { tx, ty };
  }

  private getQueueGuestPos(queueIndex: number): { x: number; y: number } {
    return {
      x: (10.2 - queueIndex * 0.85) * TILE_SIZE,
      y: 9.48 * TILE_SIZE
    };
  }

  public render(room: RoomState | null, localPlayerId: string | null, dt: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    this.drawFloor(ctx);
    if (!room) return;

    // Update particles
    this.ripples = this.ripples.filter((r) => {
      r.age += dt;
      return r.age < r.duration;
    });
    this.floatingTexts = this.floatingTexts.filter((f) => {
      f.age += dt;
      f.y -= 28 * dt;
      return f.age < f.duration;
    });
    this.emitAmbientParticles(room, dt);
    this.particles = this.particles.filter((p) => {
      p.age += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 12 * dt; // soft drift
      return p.age < p.duration;
    });

    // Draw stations
    for (const st of room.stations) {
      this.drawStation(ctx, st, room);
    }

    // Draw waiting bench over bottom lounge tiles
    this.drawWaitingBench(ctx);

    // Draw local player path preview
    const me = room.players.find((p) => p.id === localPlayerId);
    if (me && me.path.length > 0) {
      this.drawPathPreview(ctx, me);
    }

    // Draw click ripples
    for (const r of this.ripples) {
      const t = r.age / r.duration;
      ctx.save();
      ctx.strokeStyle = `rgba(232, 93, 74, ${1 - t})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(
        (r.tx + 0.5) * TILE_SIZE,
        (r.ty + 0.5) * TILE_SIZE,
        10 + t * 24,
        0,
        Math.PI * 2
      );
      ctx.stroke();
      ctx.restore();
    }

    // Hover highlight
    if (this.hoverTile) {
      ctx.save();
      ctx.strokeStyle = 'rgba(232, 93, 74, 0.75)';
      ctx.lineWidth = 3;
      ctx.strokeRect(
        this.hoverTile.tx * TILE_SIZE + 3,
        this.hoverTile.ty * TILE_SIZE + 3,
        TILE_SIZE - 6,
        TILE_SIZE - 6
      );
      ctx.restore();
    }

    // Draw customers (queuing + seated)
    for (const cust of room.customers) {
      this.drawCustomer(ctx, cust, room);
    }

    // Draw players & staff sorted by Y for natural depth
    const actors: Array<{ y: number; kind: 'player'; p: PlayerState } | { y: number; kind: 'staff'; s: StaffMember }> = [
      ...room.players.map((p) => ({ y: p.y, kind: 'player' as const, p })),
      ...room.staff.map((s) => ({ y: s.y, kind: 'staff' as const, s }))
    ].sort((a, b) => a.y - b.y);

    for (const actor of actors) {
      if (actor.kind === 'player') {
        this.drawPlayer(ctx, actor.p, actor.p.id === localPlayerId, dt);
      } else {
        this.drawStaffMember(ctx, actor.s, dt);
      }
    }

    // Draw ambient & burst particles
    for (const pt of this.particles) {
      const alpha = Math.max(0, 1 - pt.age / pt.duration);
      ctx.save();
      ctx.globalAlpha = alpha;
      if (pt.kind === 'ring') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size + pt.age * 6, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'sparkle') {
        ctx.fillStyle = pt.color;
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.age * 5);
        const r = pt.size;
        ctx.fillRect(-r, -1.2, r * 2, 2.4);
        ctx.fillRect(-1.2, -r, 2.4, r * 2);
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Draw floating texts on top
    for (const f of this.floatingTexts) {
      const alpha = Math.max(0, 1 - Math.pow(f.age / f.duration, 2));
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 15px Segoe UI, Segoe UI Emoji, sans-serif';
      const halfW = ctx.measureText(f.text).width / 2 + 10;
      const drawX = Math.max(halfW, Math.min(LOGICAL_W - halfW, f.x));
      const drawY = Math.max(24, f.y);
      ctx.textAlign = 'center';
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeText(f.text, drawX, drawY);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, drawX, drawY);
      ctx.restore();
    }
  }

  private drawFloor(ctx: CanvasRenderingContext2D): void {
    for (let ty = 0; ty < GRID_ROWS; ty++) {
      for (let tx = 0; tx < GRID_COLS; tx++) {
        const px = tx * TILE_SIZE;
        const py = ty * TILE_SIZE;
        if (tx <= 6) {
          // Kitchen checkered tiles
          const alt = (tx + ty) % 2 === 0;
          ctx.fillStyle = alt ? '#f8efe2' : '#efe1ce';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        } else if (tx === 7) {
          // Service divider floor
          ctx.fillStyle = '#e7d7c1';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
        } else {
          // Dining room warm oak planks
          const alt = ty % 2 === 0;
          ctx.fillStyle = alt ? '#e9c89b' : '#e2be8f';
          ctx.fillRect(px, py, TILE_SIZE, TILE_SIZE);
          ctx.strokeStyle = 'rgba(130, 86, 44, 0.14)';
          ctx.lineWidth = 1;
          ctx.strokeRect(px, py, TILE_SIZE, TILE_SIZE);
        }
      }
    }

    // Subtle zone watermarks
    ctx.save();
    ctx.fillStyle = 'rgba(120, 85, 55, 0.18)';
    ctx.font = '800 13px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('KITCHEN', 3.5 * TILE_SIZE, 1.35 * TILE_SIZE);
    ctx.fillText('DINING ROOM', 11 * TILE_SIZE, 1.35 * TILE_SIZE);
    ctx.restore();
  }

  private drawWaitingBench(ctx: CanvasRenderingContext2D): void {
    const bx = 8 * TILE_SIZE + 6;
    const by = 9 * TILE_SIZE + 14;
    const bw = 3 * TILE_SIZE - 12;
    const bh = TILE_SIZE - 20;
    ctx.save();
    ctx.fillStyle = '#b97b49';
    this.roundRect(ctx, bx, by, bw, bh, 10);
    ctx.fill();
    ctx.fillStyle = '#d99b66';
    this.roundRect(ctx, bx + 4, by + 4, bw - 8, bh - 12, 7);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '700 10px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('WAITING BENCH', bx + bw / 2, by + bh - 3);
    ctx.restore();
  }

  private drawStation(ctx: CanvasRenderingContext2D, st: StationState, room: RoomState): void {
    const x = st.tx * TILE_SIZE;
    const y = st.ty * TILE_SIZE;
    const pad = 3;
    const w = TILE_SIZE - pad * 2;
    const h = TILE_SIZE - pad * 2;

    ctx.save();

    if (st.type === 'wall') {
      ctx.fillStyle = '#7c6552';
      ctx.fillRect(x, y, TILE_SIZE, TILE_SIZE);
      ctx.fillStyle = '#927963';
      ctx.fillRect(x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 8);
      ctx.restore();
      return;
    }

    if (st.type === 'entrance') {
      // Welcome mat + Open/Closed sign
      ctx.fillStyle = room.shopOpen ? '#c94635' : '#495057';
      this.roundRect(ctx, x + 4, y + 4, TILE_SIZE - 8, TILE_SIZE - 8, 10);
      ctx.fill();
      ctx.strokeStyle = room.shopOpen ? '#ffd8a8' : '#ffa94d';
      ctx.lineWidth = 2;
      ctx.stroke();

      const queuingCount = room.customers.filter((c) => c.status === 'queuing').length;
      ctx.fillStyle = '#fff';
      ctx.font = '800 11px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      if (!room.shopOpen) {
        ctx.fillStyle = '#ffd43b';
        ctx.fillText('🚪 CLOSED', x + TILE_SIZE / 2, y + 26);
        ctx.fillStyle = '#ffffff';
        ctx.font = '700 10px Segoe UI, sans-serif';
        ctx.fillText('Finish Guests', x + TILE_SIZE / 2, y + 44);
      } else {
        ctx.fillText('ENTRANCE', x + TILE_SIZE / 2, y + 26);
        ctx.font = '700 11px Segoe UI, sans-serif';
        ctx.fillText(queuingCount > 0 ? `🔔 ${queuingCount} Waiting` : 'Welcome', x + TILE_SIZE / 2, y + 44);
      }
      ctx.restore();
      return;
    }

    if (st.type === 'table') {
      if (st.isLocked) {
        ctx.fillStyle = 'rgba(130, 105, 82, 0.25)';
        this.roundRect(ctx, x + 8, y + 8, TILE_SIZE - 16, TILE_SIZE - 16, 12);
        ctx.fill();
        ctx.fillStyle = '#766559';
        ctx.font = '700 10px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('🔒 Shop', x + TILE_SIZE / 2, y + 36);
        ctx.restore();
        return;
      }

      // Cozy chairs around table + table top
      ctx.fillStyle = '#a06a3e';
      this.roundRect(ctx, x - 3, y + 20, 8, 24, 4);
      ctx.fill();
      this.roundRect(ctx, x + TILE_SIZE - 5, y + 20, 8, 24, 4);
      ctx.fill();

      if (this.selectedTableId === st.id) {
        ctx.strokeStyle = '#e85d4a';
        ctx.lineWidth = 4;
        this.roundRect(ctx, x + 2, y + 2, TILE_SIZE - 4, TILE_SIZE - 4, 16);
        ctx.stroke();
      }

      ctx.fillStyle = '#8b5a34';
      this.roundRect(ctx, x + 6, y + 6, TILE_SIZE - 12, TILE_SIZE - 12, 14);
      ctx.fill();
      ctx.fillStyle = '#fff9f2';
      this.roundRect(ctx, x + 10, y + 10, TILE_SIZE - 20, TILE_SIZE - 20, 10);
      ctx.fill();
      // Subtle warm table runner
      ctx.fillStyle = 'rgba(232, 93, 74, 0.12)';
      ctx.fillRect(x + 11, y + TILE_SIZE / 2 - 5, TILE_SIZE - 22, 10);

      ctx.fillStyle = '#8b5a34';
      ctx.font = '800 12px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`T${st.tableNumber ?? ''}`, x + TILE_SIZE / 2, y + 36);

      if (st.dirtyPlates > 0) {
        ctx.font = '20px Segoe UI Emoji, sans-serif';
        ctx.fillText('🍽️', x + TILE_SIZE / 2, y + 42);
        ctx.fillStyle = '#c92a2a';
        ctx.font = '800 10px Segoe UI, sans-serif';
        ctx.fillText('Dirty!', x + TILE_SIZE / 2, y + 55);
      }
      ctx.restore();
      return;
    }

    // Kitchen & Pass Stations
    let bg = '#d6c2aa';
    let inner = '#f3e7d7';
    let icon = '';

    if (st.type.startsWith('crate_')) {
      bg = '#b9854c';
      inner = '#d9a76a';
      const crateItem = getCrateItem(st.type);
      icon = crateItem ? ITEM_META[crateItem].emoji : '📦';
    } else if (st.type === 'grill') {
      bg = '#3e3a38';
      inner = '#524d4a';
      icon = '🔥';
    } else if (st.type === 'fryer') {
      bg = '#595f66';
      inner = '#e3b341';
      icon = '🍟';
    } else if (st.type === 'blender') {
      bg = '#4a6b82';
      inner = '#cbe4f7';
      icon = '🥤';
    } else if (st.type === 'prep_board') {
      bg = '#9c6b3b';
      inner = '#e5bd89';
      icon = '🔪';
    } else if (st.type === 'sink') {
      bg = '#7498ad';
      inner = '#d4eefc';
      icon = '🫧';
    } else if (st.type === 'trash') {
      bg = '#3b6e52';
      inner = '#2d5740';
      icon = '🗑️';
    } else if (st.type === 'pass_counter') {
      bg = '#b88642';
      inner = '#f7e5c6';
    }

    ctx.fillStyle = bg;
    this.roundRect(ctx, x + pad, y + pad, w, h, 10);
    ctx.fill();
    ctx.fillStyle = inner;
    this.roundRect(ctx, x + pad + 4, y + pad + 4, w - 8, h - 8, 7);
    ctx.fill();

    // Grill grate lines with pulsing ember glow
    if (st.type === 'grill') {
      const cooking = st.item && st.progress < st.maxProgress;
      const pulse = cooking ? 0.65 + 0.35 * Math.sin(Date.now() * 0.012) : 0;
      if (cooking) {
        ctx.fillStyle = `rgba(255, 107, 43, ${0.28 * pulse})`;
        this.roundRect(ctx, x + pad + 4, y + pad + 4, w - 8, h - 8, 7);
        ctx.fill();
      }
      ctx.strokeStyle = cooking ? '#ff8b4a' : '#2d2927';
      ctx.lineWidth = 2;
      for (let gy = 14; gy <= 46; gy += 8) {
        ctx.beginPath();
        ctx.moveTo(x + 12, y + gy);
        ctx.lineTo(x + TILE_SIZE - 12, y + gy);
        ctx.stroke();
      }
    }

    // Station icon when empty
    if (!st.item && icon) {
      ctx.font = '22px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(icon, x + TILE_SIZE / 2, y + TILE_SIZE / 2 - 4);
    }

    // Label at bottom
    if (st.label) {
      ctx.fillStyle = st.type === 'grill' || st.type === 'trash' ? '#ffffff' : '#4a382b';
      ctx.font = '700 10px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(st.label, x + TILE_SIZE / 2, y + TILE_SIZE - 7);
    }

    // Stock badge on Ingredient Crates & Clean Plates badge on Sink
    if (st.type === 'sink') {
      const platesText = `${room.cleanPlates}/${room.totalPlates}`;
      ctx.fillStyle = room.cleanPlates <= 0 ? '#c92a2a' : room.cleanPlates <= 1 ? '#e67700' : '#1864ab';
      this.roundRect(ctx, x + TILE_SIZE - 31, y + 5, 26, 14, 5);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(platesText, x + TILE_SIZE - 18, y + 12.5);
    }

    if (st.type.startsWith('crate_')) {
      const crateItem = getCrateItem(st.type);
      if (crateItem && isStockItem(crateItem)) {
        const count = room.stock[crateItem];
        const badgeText = count <= 0 ? 'OUT' : `×${count}`;
        ctx.fillStyle = count <= 0 ? '#c92a2a' : count <= 3 ? '#e67700' : '#4a382b';
        this.roundRect(ctx, x + TILE_SIZE - 28, y + 5, 23, 14, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 9px Segoe UI, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, x + TILE_SIZE - 16.5, y + 12.5);
      }
    }

    // Item sitting on station (with live cook/blend/chop animation)
    if (st.item) {
      const meta = ITEM_META[st.item];
      const activeWork = st.maxProgress > 0 && st.progress < st.maxProgress;
      let itemOx = 0;
      let itemOy = 0;
      if (activeWork) {
        const now = Date.now();
        if (st.type === 'blender') {
          itemOx = Math.sin(now * 0.05) * 2.5;
        } else if (st.type === 'prep_board') {
          itemOy = -Math.abs(Math.sin(now * 0.02)) * 4;
        } else if (st.type === 'grill' || st.type === 'fryer') {
          itemOy = Math.sin(now * 0.025) * 1.4;
        }
      }
      if (st.item === 'cut_potato') {
        this.drawCutPotatoes(ctx, x + TILE_SIZE / 2 + itemOx, y + TILE_SIZE / 2 - 4 + itemOy, 1);
      } else {
        ctx.font = '25px Segoe UI Emoji, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(meta.emoji, x + TILE_SIZE / 2 + itemOx, y + TILE_SIZE / 2 - 4 + itemOy);
      }

      if (st.type === 'sink' && st.dirtyPlates > 1) {
        ctx.fillStyle = '#1c7ed6';
        this.roundRect(ctx, x + TILE_SIZE - 26, y + TILE_SIZE - 20, 22, 14, 5);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = '800 9px Segoe UI, sans-serif';
        ctx.fillText(`×${st.dirtyPlates}`, x + TILE_SIZE - 15, y + TILE_SIZE - 13);
      }

      // Progress bar
      if (st.maxProgress > 0 && st.progress < st.maxProgress) {
        const pct = Math.min(1, st.progress / st.maxProgress);
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.fillRect(x + 10, y + 8, TILE_SIZE - 20, 6);
        ctx.fillStyle = '#40c057';
        ctx.fillRect(x + 10, y + 8, (TILE_SIZE - 20) * pct, 6);
      } else if (st.maxProgress > 0 && st.progress >= st.maxProgress) {
        // Done / Burn warning
        if (st.maxBurnProgress > 0 && st.burnProgress > 0) {
          const warnPct = Math.min(1, st.burnProgress / st.maxBurnProgress);
          ctx.fillStyle = 'rgba(0,0,0,0.45)';
          ctx.fillRect(x + 10, y + 8, TILE_SIZE - 20, 6);
          ctx.fillStyle = warnPct > 0.55 ? '#fa5252' : '#fab005';
          ctx.fillRect(x + 10, y + 8, (TILE_SIZE - 20) * warnPct, 6);
        } else {
          ctx.fillStyle = '#2b8a3e';
          ctx.font = '800 10px Segoe UI, sans-serif';
          ctx.fillText('READY!', x + TILE_SIZE / 2, y + 13);
        }
      }
    }

    ctx.restore();
  }

  private drawCustomer(ctx: CanvasRenderingContext2D, c: CustomerGroup, room: RoomState): void {
    let cx = 0;
    let cy = 0;
    if (c.status === 'queuing') {
      const pos = this.getQueueGuestPos(c.queueIndex);
      cx = pos.x;
      cy = pos.y;
    } else if (c.seatStationId) {
      const table = room.stations.find((s) => s.id === c.seatStationId);
      if (!table) return;
      cx = (table.tx - 0.35) * TILE_SIZE;
      cy = (table.ty + 0.5) * TILE_SIZE;
    }

    ctx.save();
    const now = Date.now();
    const shakeX = c.emotion <= 28 && c.status !== 'eating' ? Math.sin(now * 0.055) * 1.8 : 0;
    const eatBob = c.status === 'eating' ? -Math.abs(Math.sin(now * 0.014)) * 3.5 : Math.sin(now * 0.005 + c.avatarVariant) * 0.8;
    cx += shakeX;
    cy += eatBob;

    const bodyColor = GUEST_COLORS[c.avatarVariant % GUEST_COLORS.length];

    // VIP golden aura ring
    if (c.isVip) {
      const pulse = 0.55 + 0.35 * Math.sin(now * 0.008);
      ctx.strokeStyle = `rgba(245, 159, 0, ${pulse})`;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14, 17, 7, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 14, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Body
    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.arc(cx, cy + 2, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = c.isVip ? '#ffd43b' : '#ffffff';
    ctx.lineWidth = c.isVip ? 2.5 : 2;
    ctx.stroke();

    // Head
    ctx.fillStyle = '#ffe0bd';
    ctx.beginPath();
    ctx.arc(cx, cy - 10, 10, 0, Math.PI * 2);
    ctx.fill();

    // VIP Crown
    if (c.isVip) {
      ctx.font = '13px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('👑', cx, cy - 21);
    }

    // Customer Emotion Meter + Mood Emoji above guest
    const mood = getCustomerMood(c.emotion);
    const emoPct = Math.max(0, Math.min(1, c.emotion / 100));
    const barW = 30;
    ctx.fillStyle = 'rgba(0,0,0,0.5)';
    ctx.fillRect(cx - barW / 2, cy - 27, barW, 5);
    ctx.fillStyle = mood.color;
    ctx.fillRect(cx - barW / 2, cy - 27, barW * emoPct, 5);
    ctx.font = '12px Segoe UI Emoji, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(mood.emoji, cx - barW / 2 - 9, cy - 25);

    // Speech bubble above seated guest
    if (c.status === 'seated_ordering') {
      this.drawSpeechBubble(ctx, cx + 18, cy - 38, '✋ Order!');
    } else if (c.status === 'waiting_food') {
      const text = c.order
        .map((item, idx) => (c.delivered[idx] ? '✅' : ITEM_META[item].emoji))
        .join(' ');
      this.drawSpeechBubble(ctx, cx + 18, cy - 38, text);
    } else if (c.status === 'eating') {
      this.drawSpeechBubble(ctx, cx + 18, cy - 38, '😋 Yum!');
    } else if (c.status === 'queuing' && c.queueIndex === 0) {
      this.drawSpeechBubble(ctx, cx, cy - 42, 'Seat me!');
    }

    // Order-taking or angry scold conversation bubble
    if (c.dialogText) {
      const prefix = c.emotion <= 28 ? '🤬' : '💬';
      this.drawSpeechBubble(ctx, cx + 18, cy - 66, `${prefix} ${c.dialogText}`);
    }

    ctx.restore();
  }

  private drawSpeechBubble(ctx: CanvasRenderingContext2D, x: number, y: number, text: string): void {
    ctx.save();
    ctx.font = '700 12px Segoe UI, Segoe UI Emoji, sans-serif';
    const w = Math.max(44, ctx.measureText(text).width + 14);
    const clampedX = Math.max(w / 2 + 6, Math.min(LOGICAL_W - w / 2 - 6, x));
    const h = 24;
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#d9c3a7';
    ctx.lineWidth = 2;
    this.roundRect(ctx, clampedX - w / 2, y - h / 2, w, h, 8);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#2b211b';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, clampedX, y + 1);
    ctx.restore();
  }

  private drawPathPreview(ctx: CanvasRenderingContext2D, me: PlayerState): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 93, 74, 0.55)';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 6]);
    ctx.beginPath();
    ctx.moveTo(me.x * TILE_SIZE, me.y * TILE_SIZE);
    for (const node of me.path) {
      ctx.lineTo((node.tx + 0.5) * TILE_SIZE, (node.ty + 0.5) * TILE_SIZE);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, p: PlayerState, isMe: boolean, dt: number): void {
    let pos = this.interpPositions.get(p.id);
    if (!pos) {
      pos = { x: p.x, y: p.y };
      this.interpPositions.set(p.id, pos);
    } else {
      const alpha = Math.min(1, dt * 18);
      pos.x += (p.x - pos.x) * alpha;
      pos.y += (p.y - pos.y) * alpha;
    }

    const px = pos.x * TILE_SIZE;
    const now = Date.now();
    const isMoving = p.path.length > 0;
    const bob = isMoving ? Math.abs(Math.sin(now * 0.018)) * 4.5 : Math.sin(now * 0.005) * 1.0;
    const py = pos.y * TILE_SIZE - bob;
    const tilt = isMoving ? Math.sin(now * 0.018) * 0.08 : 0;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tilt);
    ctx.translate(-px, -py);

    // Local player ring
    if (isMe) {
      ctx.strokeStyle = 'rgba(232, 93, 74, 0.7)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(px, pos.y * TILE_SIZE + 14, 18, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.ellipse(px, pos.y * TILE_SIZE + 14, 14, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Chef apron body
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px, py + 2, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2.5;
    ctx.stroke();

    // Head
    ctx.fillStyle = '#ffe5c8';
    ctx.beginPath();
    ctx.arc(px, py - 11, 11, 0, Math.PI * 2);
    ctx.fill();

    // Hat
    if (p.hat === 'toque') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py - 24, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(px - 8, py - 22, 16, 6);
    } else if (p.hat === 'cap') {
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(px, py - 17, 10, Math.PI, 0);
      ctx.fill();
      ctx.fillRect(px - 2, py - 18, 14, 4);
    } else if (p.hat === 'beret') {
      ctx.fillStyle = '#2b211b';
      ctx.beginPath();
      ctx.ellipse(px - 1, py - 20, 12, 6, -0.15, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.fillStyle = '#fa5252';
      ctx.fillRect(px - 10, py - 17, 20, 4);
    }

    // Held item pill above chef
    if (p.holding) {
      this.drawHeldItemBadge(ctx, px + 16, py - 8, p.holding, p.dirtyPlatesHeld);
    }

    // Name label
    ctx.fillStyle = '#2b211b';
    ctx.font = '700 11px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.name, px, pos.y * TILE_SIZE + 28);

    // Ping speech bubble
    if (p.ping) {
      this.drawSpeechBubble(ctx, px, py - 42, p.ping.text);
    }

    ctx.restore();
  }

  private drawStaffMember(ctx: CanvasRenderingContext2D, s: StaffMember, dt: number): void {
    let pos = this.interpPositions.get(s.id);
    if (!pos) {
      pos = { x: s.x, y: s.y };
      this.interpPositions.set(s.id, pos);
    } else {
      const alpha = Math.min(1, dt * 18);
      pos.x += (s.x - pos.x) * alpha;
      pos.y += (s.y - pos.y) * alpha;
    }

    const def = getStaffRoleDef(s.role);
    const px = pos.x * TILE_SIZE;
    const bob = s.path.length > 0 ? Math.abs(Math.sin(Date.now() * 0.016)) * 3.5 : 0;
    const py = pos.y * TILE_SIZE - bob;

    ctx.save();

    if (s.bonusActive) {
      ctx.strokeStyle = 'rgba(245, 159, 0, 0.85)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(px, pos.y * TILE_SIZE + 14, 18, 8, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    ctx.beginPath();
    ctx.ellipse(px, pos.y * TILE_SIZE + 14, 13, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Staff uniform
    ctx.fillStyle = def.color;
    ctx.beginPath();
    ctx.arc(px, py + 2, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Head
    ctx.fillStyle = '#ffe5c8';
    ctx.beginPath();
    ctx.arc(px, py - 10, 10, 0, Math.PI * 2);
    ctx.fill();

    // Role emoji badge above head
    ctx.font = '14px Segoe UI Emoji, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(s.bonusActive ? `🌟${def.emoji}` : def.emoji, px, py - 24);

    // Held item pill
    if (s.holding) {
      this.drawHeldItemBadge(ctx, px + 15, py - 7, s.holding, s.dirtyPlatesHeld);
    }

    // Name + level label
    ctx.fillStyle = '#2b211b';
    ctx.font = '700 10px Segoe UI, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(`${s.name} Lv.${s.level}`, px, pos.y * TILE_SIZE + 26);

    if (s.dialogText) {
      this.drawSpeechBubble(ctx, px, py - 44, `💬 ${s.dialogText}`);
    }

    ctx.restore();
  }

  private drawHeldItemBadge(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    item: PlayerState['holding'],
    dirtyPlatesHeld: number
  ): void {
    if (!item) return;
    const meta = ITEM_META[item];
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#2b211b';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(x, y, 12, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    if (item === 'cut_potato') {
      this.drawCutPotatoes(ctx, x, y, 0.58);
    } else {
      ctx.font = '15px Segoe UI Emoji, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(meta.emoji, x, y + 1);
    }

    if (item === 'dirty_plate' && dirtyPlatesHeld > 1) {
      ctx.fillStyle = '#e85d4a';
      ctx.beginPath();
      ctx.arc(x + 9, y - 9, 8, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.font = '800 9px Segoe UI, sans-serif';
      ctx.fillText(`×${dirtyPlatesHeld}`, x + 9, y - 8.5);
    }
  }

  private drawCutPotatoes(ctx: CanvasRenderingContext2D, cx: number, cy: number, scale: number): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(scale, scale);

    // Draw 4 freshly sliced raw potato strips/wedges
    const strips = [
      { x: -9, y: -3, rot: -0.25 },
      { x: -3, y: -5, rot: -0.05 },
      { x: 3, y: -4, rot: 0.12 },
      { x: 9, y: -1, rot: 0.32 }
    ];
    for (const s of strips) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.fillStyle = '#b9854c';
      ctx.fillRect(-3.5, -8.5, 7, 19);
      ctx.fillStyle = '#f5d98e';
      ctx.fillRect(-2.8, -8, 5.6, 17.5);
      ctx.fillStyle = '#fff3c4';
      ctx.fillRect(-1.5, -7, 2.2, 15);
      ctx.restore();
    }

    ctx.restore();
  }

  private emitAmbientParticles(room: RoomState, dt: number): void {
    const spawnChance = Math.min(1, dt * 16);
    for (const st of room.stations) {
      if (!st.item || st.maxProgress <= 0) continue;
      const cx = (st.tx + 0.5) * TILE_SIZE + (Math.random() - 0.5) * 18;
      const cy = (st.ty + 0.35) * TILE_SIZE;

      if (st.progress < st.maxProgress && Math.random() < spawnChance * 0.55) {
        if (st.type === 'grill') {
          this.particles.push({
            x: cx,
            y: cy,
            vx: (Math.random() - 0.5) * 12,
            vy: -26 - Math.random() * 14,
            size: 3 + Math.random() * 3,
            color: Math.random() < 0.35 ? '#ffa94d' : 'rgba(255,255,255,0.85)',
            age: 0,
            duration: 0.75,
            kind: 'circle'
          });
        } else if (st.type === 'fryer') {
          this.particles.push({
            x: cx,
            y: cy + 6,
            vx: (Math.random() - 0.5) * 8,
            vy: -22 - Math.random() * 10,
            size: 2.5 + Math.random() * 2,
            color: '#ffe066',
            age: 0,
            duration: 0.45,
            kind: 'ring'
          });
        } else if (st.type === 'sink') {
          this.particles.push({
            x: cx,
            y: cy + 4,
            vx: (Math.random() - 0.5) * 14,
            vy: -20 - Math.random() * 14,
            size: 3 + Math.random() * 2.5,
            color: '#74c0fc',
            age: 0,
            duration: 0.7,
            kind: 'ring'
          });
        }
      } else if (st.maxBurnProgress > 0 && st.burnProgress > st.maxBurnProgress * 0.4 && Math.random() < spawnChance * 0.6) {
        this.particles.push({
          x: cx,
          y: cy,
          vx: (Math.random() - 0.5) * 14,
          vy: -30,
          size: 4 + Math.random() * 3,
          color: st.burnProgress > st.maxBurnProgress * 0.7 ? '#495057' : '#868e96',
          age: 0,
          duration: 0.85,
          kind: 'circle'
        });
      }
    }

    for (const c of room.customers) {
      if (c.status === 'eating' && c.seatStationId && Math.random() < spawnChance * 0.25) {
        const table = room.stations.find((s) => s.id === c.seatStationId);
        if (table) {
          this.particles.push({
            x: (table.tx - 0.35) * TILE_SIZE + (Math.random() - 0.5) * 14,
            y: (table.ty + 0.2) * TILE_SIZE,
            vx: (Math.random() - 0.5) * 10,
            vy: -20,
            size: 3,
            color: '#ff8787',
            age: 0,
            duration: 0.65,
            kind: 'sparkle'
          });
        }
      }
    }
  }

  private roundRect(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    r: number
  ): void {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
}
