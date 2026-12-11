import { getStationAt } from '../shared/map.js';
import {
  combineItems,
  findProcessRule,
  getBistroStandard,
  getCrateItem,
  getCustomerMood,
  getStaffUpgradeCost,
  getUpgradeCost,
  isStockItem,
  ITEM_META,
  STAFF_CATALOG,
  STOCK_CATALOG,
  UPGRADE_CATALOG
} from '../shared/recipes.js';
import { ChefColor, ChefHat, DifficultyMode, ItemType, RoomState } from '../shared/types.js';
import { SoundEngine } from './audio.js';
import { NetworkClient } from './network.js';
import { BistroRenderer } from './renderer.js';

const sound = new SoundEngine();

// DOM references
const lobbyScreen = document.getElementById('lobby-screen')!;
const gameScreen = document.getElementById('game-screen')!;
const lobbyJoinForm = document.getElementById('lobby-join-form')!;
const lobbyRoomView = document.getElementById('lobby-room-view')!;
const lobbyError = document.getElementById('lobby-error')!;

const inputName = document.getElementById('input-name') as HTMLInputElement;
const inputRoomCode = document.getElementById('input-room-code') as HTMLInputElement;
const btnCreateRoom = document.getElementById('btn-create-room') as HTMLButtonElement;
const btnJoinRoom = document.getElementById('btn-join-room') as HTMLButtonElement;
const btnCopyLink = document.getElementById('btn-copy-link') as HTMLButtonElement;
const btnStartShift = document.getElementById('btn-start-shift') as HTMLButtonElement;
const hostWaitMsg = document.getElementById('host-wait-msg')!;
const roomCodeDisplay = document.getElementById('room-code-display')!;
const playerCountEl = document.getElementById('player-count')!;
const lobbyPlayerList = document.getElementById('lobby-player-list')!;

const hudRoomCode = document.getElementById('hud-room-code')!;
const hudShift = document.getElementById('hud-shift')!;
const hudTimer = document.getElementById('hud-timer')!;
const hudReputation = document.getElementById('hud-reputation')!;
const hudPlates = document.getElementById('hud-plates')!;
const hudSpecial = document.getElementById('hud-special')!;
const hudCombo = document.getElementById('hud-combo')!;
const hudCoins = document.getElementById('hud-coins')!;
const hudRevenue = document.getElementById('hud-revenue')!;
const hudGoal = document.getElementById('hud-goal')!;
const hudGoalBar = document.getElementById('hud-goal-bar')!;
const hudHolding = document.getElementById('hud-holding')!;
const ordersList = document.getElementById('orders-list')!;
const selectedRecipePanel = document.getElementById('selected-recipe-panel')!;
const hoverHint = document.getElementById('hover-hint')!;

const btnStock = document.getElementById('btn-stock')!;
const btnCloseStock = document.getElementById('btn-close-stock')!;
const stockModal = document.getElementById('stock-modal')!;
const stockModalCoins = document.getElementById('stock-modal-coins')!;
const stockModalGrid = document.getElementById('stock-modal-grid')!;
const btnStaff = document.getElementById('btn-staff')!;
const btnCloseStaff = document.getElementById('btn-close-staff')!;
const staffModal = document.getElementById('staff-modal')!;
const staffModalCoins = document.getElementById('staff-modal-coins')!;
const staffModalGrid = document.getElementById('staff-modal-grid')!;
const btnRecipes = document.getElementById('btn-recipes')!;
const btnCloseRecipes = document.getElementById('btn-close-recipes')!;
const recipeModal = document.getElementById('recipe-modal')!;
const recipeList = document.getElementById('recipe-list')!;
const btnMute = document.getElementById('btn-mute')!;

const shiftModal = document.getElementById('shift-modal')!;
const summaryView = document.getElementById('summary-view')!;
const shopView = document.getElementById('shop-view')!;
const summaryStars = document.getElementById('summary-stars')!;
const summaryTitle = document.getElementById('summary-title')!;
const statRevenue = document.getElementById('stat-revenue')!;
const statTips = document.getElementById('stat-tips')!;
const statPayroll = document.getElementById('stat-payroll')!;
const statHappy = document.getElementById('stat-happy')!;
const statMissed = document.getElementById('stat-missed')!;
const statStandard = document.getElementById('stat-standard')!;
const summaryCoins = document.getElementById('summary-coins')!;
const btnOpenShop = document.getElementById('btn-open-shop') as HTMLButtonElement;
const summaryWaitMsg = document.getElementById('summary-wait-msg')!;
const shopCoins = document.getElementById('shop-coins')!;
const tabUpgrades = document.getElementById('tab-upgrades')!;
const tabStaff = document.getElementById('tab-staff')!;
const tabStock = document.getElementById('tab-stock')!;
const shopGrid = document.getElementById('shop-grid')!;
const shopStaffGrid = document.getElementById('shop-staff-grid')!;
const shopStockGrid = document.getElementById('shop-stock-grid')!;
const btnNextShift = document.getElementById('btn-next-shift') as HTMLButtonElement;
const shopWaitMsg = document.getElementById('shop-wait-msg')!;

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const renderer = new BistroRenderer(canvas);

let selectedColor: ChefColor = '#e85d4a';
let selectedHat: ChefHat = 'toque';
let localPlayerId: string | null = null;
let currentRoom: RoomState | null = null;
let lastPhase: RoomState['phase'] | null = null;
let selectedOrderCustomerId: string | null = null;
let selectedDishType: ItemType | null = null;
let lastOrdersSignature = '';
let lastRecipeSignature = '';
let lastStaffModalSignature = '';
let lastStockModalSignature = '';
let activeShopTab: 'upgrades' | 'staff' | 'stock' = 'upgrades';

const net = new NetworkClient(
  (msg) => {
    if (msg.type === 'ERROR') {
      lobbyError.textContent = msg.message;
      lobbyError.classList.remove('hidden');
      return;
    }
    if (msg.type === 'WELCOME') {
      localPlayerId = msg.playerId;
      lobbyError.classList.add('hidden');
      handleRoomState(msg.room);
      return;
    }
    if (msg.type === 'STATE_SNAPSHOT') {
      handleRoomState(msg.room);
    }
  },
  (connected) => {
    if (!connected && currentRoom) {
      lobbyError.textContent = 'Connection lost — refresh to reconnect.';
      lobbyError.classList.remove('hidden');
    }
  }
);

// Auto-fill ?room=XXXX invite param if present
const params = new URLSearchParams(window.location.search);
const inviteRoom = params.get('room');
if (inviteRoom) {
  inputRoomCode.value = inviteRoom.toUpperCase().slice(0, 4);
}

// Color & Hat pickers
document.querySelectorAll<HTMLButtonElement>('#color-picker .color-swatch').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#color-picker .color-swatch').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedColor = btn.dataset.color as ChefColor;
  });
});

document.querySelectorAll<HTMLButtonElement>('#hat-picker .hat-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#hat-picker .hat-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    selectedHat = btn.dataset.hat as ChefHat;
  });
});

document.querySelectorAll<HTMLButtonElement>('#difficulty-picker .diff-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const diff = btn.dataset.diff as DifficultyMode;
    net.send({ type: 'SET_DIFFICULTY', difficulty: diff });
  });
});

btnCreateRoom.addEventListener('click', async () => {
  sound.unlock();
  try {
    await net.connect();
    net.send({
      type: 'CREATE_ROOM',
      name: inputName.value || 'Chef Kuju',
      color: selectedColor,
      hat: selectedHat
    });
  } catch {
    lobbyError.textContent = 'Unable to connect to server. Please try again.';
    lobbyError.classList.remove('hidden');
  }
});

btnJoinRoom.addEventListener('click', async () => {
  sound.unlock();
  const code = inputRoomCode.value.trim().toUpperCase();
  if (code.length !== 4) {
    lobbyError.textContent = 'Please enter a 4-letter room code.';
    lobbyError.classList.remove('hidden');
    return;
  }
  try {
    await net.connect();
    net.send({
      type: 'JOIN_ROOM',
      code,
      name: inputName.value || 'Chef',
      color: selectedColor,
      hat: selectedHat
    });
  } catch {
    lobbyError.textContent = 'Unable to connect to server. Please try again.';
    lobbyError.classList.remove('hidden');
  }
});

btnCopyLink.addEventListener('click', async () => {
  if (!currentRoom) return;
  const url = `${window.location.origin}?room=${currentRoom.code}`;
  try {
    await navigator.clipboard.writeText(url);
    btnCopyLink.textContent = '✅ Link Copied!';
    setTimeout(() => {
      btnCopyLink.textContent = '🔗 Copy Invite Link';
    }, 1800);
  } catch {
    prompt('Share this link with friends:', url);
  }
});

btnStartShift.addEventListener('click', () => {
  sound.unlock();
  net.send({ type: 'START_SHIFT' });
});

btnOpenShop.addEventListener('click', () => {
  net.send({ type: 'OPEN_SHOP' });
});

btnNextShift.addEventListener('click', () => {
  net.send({ type: 'NEXT_SHIFT' });
});

btnStock.addEventListener('click', () => {
  lastStockModalSignature = '';
  if (currentRoom) renderStockModal(currentRoom);
  stockModal.classList.remove('hidden');
});

btnCloseStock.addEventListener('click', () => {
  stockModal.classList.add('hidden');
});

btnStaff.addEventListener('click', () => {
  lastStaffModalSignature = '';
  if (currentRoom) renderStaffModal(currentRoom);
  staffModal.classList.remove('hidden');
});

btnCloseStaff.addEventListener('click', () => {
  staffModal.classList.add('hidden');
});

function setActiveShopTab(tab: 'upgrades' | 'staff' | 'stock'): void {
  activeShopTab = tab;
  tabUpgrades.classList.toggle('active', tab === 'upgrades');
  tabStaff.classList.toggle('active', tab === 'staff');
  tabStock.classList.toggle('active', tab === 'stock');
  shopGrid.classList.toggle('hidden', tab !== 'upgrades');
  shopStaffGrid.classList.toggle('hidden', tab !== 'staff');
  shopStockGrid.classList.toggle('hidden', tab !== 'stock');
}

tabUpgrades.addEventListener('click', () => setActiveShopTab('upgrades'));
tabStaff.addEventListener('click', () => setActiveShopTab('staff'));
tabStock.addEventListener('click', () => setActiveShopTab('stock'));

btnRecipes.addEventListener('click', () => {
  renderRecipeBook();
  recipeModal.classList.remove('hidden');
});

btnCloseRecipes.addEventListener('click', () => {
  recipeModal.classList.add('hidden');
});

btnMute.addEventListener('click', () => {
  sound.muted = !sound.muted;
  btnMute.textContent = sound.muted ? '🔇' : '🔊';
});

document.querySelectorAll<HTMLButtonElement>('.ping-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    const text = btn.dataset.ping;
    if (text) net.send({ type: 'PING', text });
  });
});

// Canvas Pointer / Touch Click-to-Walk & Act (NO JOYSTICK!)
canvas.addEventListener('pointerdown', (ev) => {
  if (!currentRoom || currentRoom.phase !== 'playing') return;
  sound.unlock();
  const hit = renderer.screenToTile(ev.clientX, ev.clientY, currentRoom);
  if (!hit) return;
  renderer.addRipple(hit.tx, hit.ty);
  net.send({
    type: 'CLICK_TILE',
    tx: hit.tx,
    ty: hit.ty,
    customerId: hit.customerId
  });
});

canvas.addEventListener('pointermove', (ev) => {
  if (!currentRoom || currentRoom.phase !== 'playing') return;
  const hit = renderer.screenToTile(ev.clientX, ev.clientY, currentRoom);
  renderer.hoverTile = hit ? { tx: hit.tx, ty: hit.ty } : null;
  updateHoverHint(hit);
});

canvas.addEventListener('pointerleave', () => {
  renderer.hoverTile = null;
  hoverHint.classList.add('hidden');
});

window.addEventListener('resize', () => renderer.resize());

function updateHoverHint(hit: { tx: number; ty: number; customerId?: string } | null): void {
  if (!hit || !currentRoom) {
    hoverHint.classList.add('hidden');
    return;
  }

  const me = currentRoom.players.find((p) => p.id === localPlayerId);
  const holding = me?.holding ?? null;
  let hint = '';

  if (hit.customerId) {
    hint = 'Click to seat waiting guest at an open table';
  } else {
    const st = getStationAt(currentRoom.stations, hit.tx, hit.ty);
    if (!st || st.type === 'wall') {
      hint = '';
    } else if (st.isLocked) {
      hint = 'Locked Table — unlock in the Upgrade Shop!';
    } else if (st.type === 'entrance') {
      hint = currentRoom.shopOpen
        ? 'Click to seat the next waiting guest'
        : '🚪 Shop is CLOSED — finish remaining seated guests!';
    } else if (st.type === 'table') {
      const seated = currentRoom.customers.find((c) => c.seatStationId === st.id);
      if (!seated) {
        if (st.dirtyPlates > 0) {
          const heldCount = holding === 'dirty_plate' ? me?.dirtyPlatesHeld ?? 0 : 0;
          hint =
            !holding || (holding === 'dirty_plate' && heldCount < 4)
              ? `Click to pick up Dirty Plate${heldCount > 0 ? ` (stack ${heldCount}/4)` : ''}`
              : 'Stack full (4/4) — bring Dirty Plates to Sink!';
        } else {
          hint = 'Click to seat next waiting guest here';
        }
      } else if (seated.status === 'seated_ordering') {
        hint = 'Click to take customer order';
      } else if (seated.status === 'waiting_food') {
        const wants = seated.order.map((o) => ITEM_META[o].shortLabel).join(' + ');
        if (holding && seated.order.includes(holding)) {
          hint =
            currentRoom.cleanPlates <= 0
              ? '🍽️ No clean plates! Wash dirty plates at the Sink first!'
              : `Click to serve ${ITEM_META[holding].label}!`;
        } else if (holding === 'burnt_patty') {
          hint = '⚠️ Burnt food! Serving this will make the guest furious!';
        } else if (holding && holding !== 'dirty_plate') {
          hint = `⚠️ Wrong dish (${ITEM_META[holding].shortLabel})! Table ${st.tableNumber} wants: ${wants}`;
        } else {
          hint = `Table ${st.tableNumber} wants: ${wants}`;
        }
      }
    } else if (st.type.startsWith('crate_')) {
      const item = getCrateItem(st.type);
      const qty = item && isStockItem(item) ? currentRoom.stock[item] : 0;
      if (item && qty <= 0) {
        hint = `Out of ${ITEM_META[item].label}! Click 📦 Stock in top bar to buy more`;
      } else {
        hint = item ? (holding ? 'Hands full — place or trash item first' : `Click to grab ${ITEM_META[item].label} (${qty} left)`) : '';
      }
    } else if (st.type === 'trash') {
      hint =
        holding === 'dirty_plate'
          ? 'Wash dirty plates at the Sink (cannot trash plates!)'
          : holding
            ? `Click to discard ${ITEM_META[holding].label}`
            : 'Trash Bin';
    } else if (st.type === 'sink') {
      const heldCount = holding === 'dirty_plate' ? me?.dirtyPlatesHeld ?? 1 : 0;
      hint =
        holding === 'dirty_plate'
          ? `Click to wash ${heldCount} Dirty Plate${heldCount > 1 ? 's' : ''} (+bonus coins!)`
          : 'Sink — bring up to 4 Dirty Plates here';
    } else if (st.type === 'counter' || st.type === 'pass_counter') {
      if (st.item && holding) {
        const combo = combineItems(st.item, holding);
        hint = combo ? `Click to combine into ${ITEM_META[combo].label}!` : 'Click to swap items';
      } else if (st.item) {
        hint = `Click to pick up ${ITEM_META[st.item].label}`;
      } else if (holding) {
        hint = `Click to place ${ITEM_META[holding].label}`;
      }
    } else {
      // Appliances
      if (st.item) {
        const done = st.maxProgress === 0 || st.progress >= st.maxProgress;
        hint = done ? `Click to take ${ITEM_META[st.item].label}` : `Cooking ${ITEM_META[st.item].label}...`;
      } else if (holding) {
        const rule = findProcessRule(st.type, holding);
        hint = rule ? `Click to process ${ITEM_META[holding].label}` : `${st.label ?? 'Station'} cannot use ${ITEM_META[holding].label}`;
      } else {
        hint = st.label ?? '';
      }
    }
  }

  if (hint) {
    hoverHint.textContent = hint;
    hoverHint.classList.remove('hidden');
  } else {
    hoverHint.classList.add('hidden');
  }
}

function handleRoomState(room: RoomState): void {
  currentRoom = room;

  if (room.events.length > 0) {
    renderer.pushEvents(room.events);
    for (const ev of room.events) {
      sound.playEvent(ev.kind);
    }
  }

  const me = room.players.find((p) => p.id === localPlayerId);
  const isHost = me?.isHost ?? false;

  if (room.phase === 'lobby') {
    lobbyScreen.classList.add('active');
    gameScreen.classList.remove('active');
    shiftModal.classList.add('hidden');

    lobbyJoinForm.classList.add('hidden');
    lobbyRoomView.classList.remove('hidden');
    roomCodeDisplay.textContent = room.code;
    playerCountEl.textContent = String(room.players.length);

    lobbyPlayerList.innerHTML = '';
    for (const p of room.players) {
      const li = document.createElement('li');
      li.className = 'player-item';
      li.innerHTML = `
        <span class="player-dot" style="background:${p.color}"></span>
        <span>${escapeHtml(p.name)}</span>
        ${p.isHost ? '<span class="host-tag">HOST</span>' : ''}
      `;
      lobbyPlayerList.appendChild(li);
    }

    document.querySelectorAll<HTMLButtonElement>('#difficulty-picker .diff-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.diff === room.difficulty);
      btn.disabled = !isHost;
    });

    btnStartShift.textContent = `🚪 Open Bistro (Start Shift ${room.shift})`;
    btnStartShift.classList.toggle('hidden', !isHost);
    hostWaitMsg.classList.toggle('hidden', isHost);
  } else {
    lobbyScreen.classList.remove('active');
    gameScreen.classList.add('active');

    if (lastPhase === 'lobby') {
      renderer.resize();
    }

    updateHud(room, me ?? null);

    if (room.phase === 'playing') {
      shiftModal.classList.add('hidden');
    } else if (room.phase === 'summary') {
      shiftModal.classList.remove('hidden');
      summaryView.classList.remove('hidden');
      shopView.classList.add('hidden');
      renderSummary(room, isHost);
    } else if (room.phase === 'shop') {
      shiftModal.classList.remove('hidden');
      summaryView.classList.add('hidden');
      shopView.classList.remove('hidden');
      renderShop(room, isHost);
    }
  }

  lastPhase = room.phase;
}

function updateHud(room: RoomState, me: RoomState['players'][number] | null): void {
  hudRoomCode.textContent = room.code;
  hudShift.textContent = String(room.shift);

  if (!room.shopOpen) {
    hudTimer.textContent = `CLOSED (${room.customers.length} left)`;
    hudTimer.parentElement?.classList.add('urgent');
  } else {
    const mins = Math.floor(room.shiftTimeRemaining / 60);
    const secs = room.shiftTimeRemaining % 60;
    hudTimer.textContent = `${mins}:${secs.toString().padStart(2, '0')}`;
    hudTimer.parentElement?.classList.toggle('urgent', room.shiftTimeRemaining <= 15);
  }

  hudCoins.textContent = `$${room.coins}`;
  const std = getBistroStandard(room.reputation);
  hudReputation.textContent = `${std.emoji} ${std.tier} (${room.reputation})`;
  hudReputation.title = `Bistro Reputation: ${room.reputation}/100 · Tips ${Math.round(std.tipMultiplier * 100)}%`;
  hudPlates.textContent =
    room.cleanPlates <= 0
      ? `🍽️ WASH PLATES! (0/${room.totalPlates})`
      : `🍽️ Plates: ${room.cleanPlates}/${room.totalPlates}`;
  hudPlates.classList.toggle('empty', room.cleanPlates <= 0);
  hudPlates.classList.toggle('low', room.cleanPlates > 0 && room.cleanPlates <= 1);
  const specMeta = ITEM_META[room.dailySpecial];
  hudSpecial.textContent = `🌟 Special: ${specMeta.shortLabel} (+50%)`;
  hudCombo.classList.toggle('hidden', room.comboCount < 2);
  if (room.comboCount >= 2) {
    hudCombo.textContent = `🔥 ${room.comboCount}× Combo`;
  }
  btnStaff.textContent = room.staff.length > 0 ? `👥 Staff (${room.staff.length})` : '👥 Staff';
  if (!staffModal.classList.contains('hidden')) {
    renderStaffModal(room);
  }
  if (!stockModal.classList.contains('hidden')) {
    renderStockModal(room);
  }
  hudRevenue.textContent = `$${room.shiftRevenue}`;
  hudGoal.textContent = `$${room.shiftGoal}`;
  const pct = Math.min(100, Math.round((room.shiftRevenue / Math.max(1, room.shiftGoal)) * 100));
  hudGoalBar.style.width = `${pct}%`;

  if (me?.holding) {
    const meta = ITEM_META[me.holding];
    const stackText =
      me.holding === 'dirty_plate' && me.dirtyPlatesHeld > 1
        ? ` ×${me.dirtyPlatesHeld}/4`
        : '';
    hudHolding.textContent = `${meta.emoji} ${meta.label}${stackText}`;
  } else {
    hudHolding.textContent = '🙌 Empty Hands';
  }

  // Left sidebar: active orders by table + click-for-recipe
  const seatedOrdering = room.customers.filter((c) => c.status === 'seated_ordering');
  const waitingOrders = room.customers.filter((c) => c.status === 'waiting_food');

  // Auto-clear selection if that order was completed or left
  if (
    selectedOrderCustomerId &&
    !waitingOrders.some((c) => c.id === selectedOrderCustomerId)
  ) {
    selectedOrderCustomerId = null;
    selectedDishType = null;
    renderer.selectedTableId = null;
  }

  const signature = JSON.stringify({
    ordering: seatedOrdering.map((c) => c.id),
    waiting: waitingOrders.map((c) => ({
      id: c.id,
      seat: c.seatStationId,
      delivered: c.delivered,
      order: c.order
    })),
    queuing: room.customers.filter((c) => c.status === 'queuing').length,
    selectedOrderCustomerId,
    selectedDishType
  });

  if (signature !== lastOrdersSignature) {
    lastOrdersSignature = signature;
    renderOrdersSidebar(room, seatedOrdering, waitingOrders);
  } else {
    // Update timers & emotion meters in place without replacing DOM elements
    for (const c of waitingOrders) {
      const card = ordersList.querySelector<HTMLElement>(`[data-cust-id="${c.id}"]`);
      if (!card) continue;
      const mood = getCustomerMood(c.emotion);
      const emoPct = Math.max(0, Math.min(100, c.emotion));
      const timerEl = card.querySelector('.order-timer');
      if (timerEl) timerEl.textContent = `${mood.emoji} ${Math.ceil(c.patience)}s`;
      const fillEl = card.querySelector<HTMLElement>('.ticket-bar-fill');
      if (fillEl) {
        fillEl.style.width = `${emoPct}%`;
        fillEl.style.background = mood.color;
      }
    }
  }

  renderSelectedRecipePanel(room, waitingOrders);
}

function renderOrdersSidebar(
  room: RoomState,
  seatedOrdering: RoomState['customers'],
  waitingOrders: RoomState['customers']
): void {
  ordersList.innerHTML = '';

  if (waitingOrders.length === 0 && seatedOrdering.length === 0) {
    const queuingCount = room.customers.filter((c) => c.status === 'queuing').length;
    const msg =
      queuingCount > 0
        ? `🚪 ${queuingCount} guest(s) waiting at Entrance — click Entrance or an empty Table!`
        : 'Kitchen ready — guests arriving soon!';
    ordersList.innerHTML = `<div class="orders-empty">${msg}</div>`;
    return;
  }

  for (const c of seatedOrdering) {
    const table = room.stations.find((s) => s.id === c.seatStationId);
    const card = document.createElement('div');
    card.className = 'order-ticket ordering-alert';
    card.innerHTML = `
      <div class="order-ticket-head">
        <span class="table-pill">Table ${table?.tableNumber ?? '?'}</span>
        <span>✋ Ready to Order</span>
      </div>
      <div class="muted" style="font-size:0.78rem">Click Table ${table?.tableNumber ?? '?'} on the floor to take their order!</div>
    `;
    ordersList.appendChild(card);
  }

  for (const c of waitingOrders) {
    const table = room.stations.find((s) => s.id === c.seatStationId);
    const mood = getCustomerMood(c.emotion);
    const emoPct = Math.max(0, Math.min(100, c.emotion));
    const isSelected = selectedOrderCustomerId === c.id;

    const card = document.createElement('div');
    card.className = `order-ticket${c.isVip ? ' vip' : ''}${isSelected ? ' selected' : ''}`;
    card.dataset.custId = c.id;

    const head = document.createElement('div');
    head.className = 'order-ticket-head';
    head.innerHTML = `
      <span class="table-pill">Table ${table?.tableNumber ?? '?'}${c.isVip ? ' 👑' : ''}</span>
      ${c.isVip ? '<span class="vip-pill">VIP 2×</span>' : ''}
      <span class="order-timer">${mood.emoji} ${Math.ceil(c.patience)}s</span>
    `;

    const itemsWrap = document.createElement('div');
    itemsWrap.className = 'order-ticket-items';

    c.order.forEach((item, idx) => {
      const meta = ITEM_META[item];
      const pill = document.createElement('span');
      const isActiveDish = isSelected && selectedDishType === item;
      pill.className = `ticket-item${c.delivered[idx] ? ' done' : ''}${isActiveDish ? ' active-dish' : ''}`;
      pill.textContent = `${meta.emoji} ${meta.shortLabel}`;
      pill.title = `Click for ${meta.label} recipe`;
      pill.addEventListener('click', (ev) => {
        ev.stopPropagation();
        selectedOrderCustomerId = c.id;
        selectedDishType = item;
        renderer.selectedTableId = c.seatStationId;
        lastOrdersSignature = '';
        renderOrdersSidebar(
          room,
          room.customers.filter((x) => x.status === 'seated_ordering'),
          room.customers.filter((x) => x.status === 'waiting_food')
        );
        renderSelectedRecipePanel(
          room,
          room.customers.filter((x) => x.status === 'waiting_food')
        );
      });
      itemsWrap.appendChild(pill);
    });

    const bar = document.createElement('div');
    bar.className = 'ticket-bar';
    bar.innerHTML = `<div class="ticket-bar-fill" style="width:${emoPct}%;background:${mood.color}"></div>`;

    card.appendChild(head);
    card.appendChild(itemsWrap);
    card.appendChild(bar);

    card.addEventListener('click', () => {
      if (selectedOrderCustomerId === c.id && selectedDishType === null) {
        selectedOrderCustomerId = null;
        renderer.selectedTableId = null;
      } else {
        selectedOrderCustomerId = c.id;
        selectedDishType = null;
        renderer.selectedTableId = c.seatStationId;
      }
      lastOrdersSignature = '';
      renderOrdersSidebar(
        room,
        room.customers.filter((x) => x.status === 'seated_ordering'),
        room.customers.filter((x) => x.status === 'waiting_food')
      );
      renderSelectedRecipePanel(
        room,
        room.customers.filter((x) => x.status === 'waiting_food')
      );
    });

    ordersList.appendChild(card);
  }
}

function renderSelectedRecipePanel(
  room: RoomState,
  waitingOrders: RoomState['customers']
): void {
  const recipeSig = `${selectedOrderCustomerId ?? 'none'}|${selectedDishType ?? 'all'}`;
  if (recipeSig === lastRecipeSignature) return;
  lastRecipeSignature = recipeSig;

  const selected = waitingOrders.find((c) => c.id === selectedOrderCustomerId);
  if (!selected) {
    selectedRecipePanel.innerHTML =
      '<div class="recipe-placeholder">👆 Click any order above to see step-by-step recipe instructions.</div>';
    return;
  }

  const table = room.stations.find((s) => s.id === selected.seatStationId);
  const dishesToShow = selectedDishType
    ? [selectedDishType]
    : Array.from(new Set(selected.order));

  selectedRecipePanel.innerHTML = '';

  const head = document.createElement('div');
  head.className = 'selected-recipe-head';
  head.innerHTML = `<span class="selected-recipe-title">📖 Table ${table?.tableNumber ?? '?'} Recipe</span>`;

  const closeBtn = document.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'btn btn-sm btn-outline';
  closeBtn.textContent = '✕';
  closeBtn.addEventListener('click', () => {
    selectedOrderCustomerId = null;
    selectedDishType = null;
    renderer.selectedTableId = null;
    lastOrdersSignature = '';
    lastRecipeSignature = '';
    if (currentRoom) {
      updateHud(
        currentRoom,
        currentRoom.players.find((p) => p.id === localPlayerId) ?? null
      );
    }
  });
  head.appendChild(closeBtn);
  selectedRecipePanel.appendChild(head);

  for (const dish of dishesToShow) {
    const meta = ITEM_META[dish];
    const card = document.createElement('div');
    card.className = 'recipe-detail-card';
    const stepsHtml = (meta.recipeSteps ?? [meta.recipeHint ?? ''])
      .map((s) => `<li>${escapeHtml(s)}</li>`)
      .join('');
    card.innerHTML = `
      <div class="recipe-detail-name">
        <span>${meta.emoji} ${meta.label}</span>
        <span>$${meta.price}</span>
      </div>
      <ul class="recipe-steps-list">${stepsHtml}</ul>
    `;
    selectedRecipePanel.appendChild(card);
  }
}

function renderSummary(room: RoomState, isHost: boolean): void {
  staffModal.classList.add('hidden');
  stockModal.classList.add('hidden');
  recipeModal.classList.add('hidden');
  summaryStars.textContent = '⭐'.repeat(room.stars) + '☆'.repeat(3 - room.stars);
  summaryTitle.textContent = `Shift ${room.shift} Complete!`;
  statRevenue.textContent = `$${room.shiftRevenue}`;
  statTips.textContent = `$${room.shiftTips}`;
  statPayroll.textContent = `-$${room.shiftPayroll}`;
  statHappy.textContent = String(room.happyCustomers);
  statMissed.textContent = String(room.missedCustomers);
  statStandard.textContent = `${room.bistroStandard} (${room.reputation}/100)`;
  summaryCoins.textContent = `$${room.coins}`;
  btnOpenShop.classList.toggle('hidden', !isHost);
  summaryWaitMsg.classList.toggle('hidden', isHost);
}

function renderShop(room: RoomState, isHost: boolean): void {
  shopCoins.textContent = `$${room.coins}`;
  shopGrid.innerHTML = '';

  for (const up of UPGRADE_CATALOG) {
    const tier = room.upgrades[up.id];
    const cost = getUpgradeCost(up.id, tier);
    const card = document.createElement('div');
    card.className = 'shop-item';

    const canBuy = cost !== null && room.coins >= cost;
    card.innerHTML = `
      <div>
        <div class="shop-item-top">
          <span>${up.emoji} ${up.name}</span>
          <span class="shop-tier">Tier ${tier}/${up.maxTier}</span>
        </div>
        <p class="muted" style="margin-top:6px">${up.description}</p>
      </div>
      <button class="btn ${canBuy ? 'btn-secondary' : 'btn-outline'}" ${canBuy ? '' : 'disabled'}>
        ${cost === null ? '✅ Maxed Out' : `Buy Upgrade ($${cost})`}
      </button>
    `;

    const buyBtn = card.querySelector('button')!;
    if (cost !== null) {
      buyBtn.addEventListener('click', () => {
        net.send({ type: 'BUY_UPGRADE', upgradeId: up.id });
      });
    }
    shopGrid.appendChild(card);
  }

  renderStaffCards(shopStaffGrid, room, true);
  renderStockCards(shopStockGrid, room);

  setActiveShopTab(activeShopTab);

  btnNextShift.textContent = `🚀 Start Shift ${room.shift + 1}`;
  btnNextShift.classList.toggle('hidden', !isHost);
  shopWaitMsg.classList.toggle('hidden', isHost);
}

function renderStaffModal(room: RoomState): void {
  staffModalCoins.textContent = `$${room.coins}`;
  const sig = JSON.stringify({
    coins: room.coins,
    phase: room.phase,
    staff: room.staff.map((s) => ({
      id: s.id,
      level: s.level,
      wage: s.wage,
      bonus: s.bonusActive,
      task: s.taskLabel
    }))
  });
  if (sig === lastStaffModalSignature) return;
  lastStaffModalSignature = sig;
  renderStaffCards(staffModalGrid, room, false);
}

function renderStockModal(room: RoomState): void {
  stockModalCoins.textContent = `$${room.coins}`;
  const sig = JSON.stringify({ coins: room.coins, stock: room.stock });
  if (sig === lastStockModalSignature) return;
  lastStockModalSignature = sig;
  renderStockCards(stockModalGrid, room);
}

function renderStockCards(container: HTMLElement, room: RoomState): void {
  container.innerHTML = '';

  for (const pack of STOCK_CATALOG) {
    const card = document.createElement('div');
    card.className = 'shop-item';
    const currentQty = pack.id === 'bundle' ? null : room.stock[pack.id];
    const canBuy = room.coins >= pack.cost;

    card.innerHTML = `
      <div>
        <div class="shop-item-top">
          <span>${pack.emoji} ${pack.name}</span>
          <span class="shop-tier">${currentQty === null ? 'All Crates' : `In Stock: ${currentQty}`}</span>
        </div>
        <p class="muted" style="margin-top:6px">${pack.description}</p>
      </div>
      <button class="btn ${canBuy ? 'btn-secondary' : 'btn-outline'}" ${canBuy ? '' : 'disabled'}>
        Buy +${pack.amount} ($${pack.cost})
      </button>
    `;

    const buyBtn = card.querySelector('button')!;
    buyBtn.addEventListener('click', () => {
      net.send({ type: 'BUY_STOCK', item: pack.id });
    });

    container.appendChild(card);
  }
}

function renderStaffCards(container: HTMLElement, room: RoomState, allowFire: boolean): void {
  container.innerHTML = '';

  for (const def of STAFF_CATALOG) {
    const hired = room.staff.find((s) => s.role === def.role);
    const card = document.createElement('div');
    card.className = `staff-card${hired ? ' hired' : ''}${hired?.bonusActive ? ' bonused' : ''}`;

    if (!hired) {
      const canHire = room.coins >= def.hireCost;
      card.innerHTML = `
        <div>
          <div class="shop-item-top">
            <span>${def.emoji} ${def.title} (${def.defaultName})</span>
            <span class="shop-tier">Pay: $${def.baseWage}/shift</span>
          </div>
          <p class="muted" style="margin-top:6px">${def.description}</p>
        </div>
        <button class="btn ${canHire ? 'btn-secondary' : 'btn-outline'}" ${canHire ? '' : 'disabled'}>
          Hire ${def.title} ($${def.hireCost})
        </button>
      `;
      const hireBtn = card.querySelector('button')!;
      hireBtn.addEventListener('click', () => {
        net.send({ type: 'HIRE_STAFF', role: def.role });
      });
    } else {
      const upgradeCost = getStaffUpgradeCost(hired.role, hired.level);
      const canUpgrade = upgradeCost !== null && room.coins >= upgradeCost;
      const canBonus = !hired.bonusActive && room.coins >= def.bonusCost;

      card.innerHTML = `
        <div>
          <div class="shop-item-top">
            <span>${def.emoji} ${hired.name} — ${def.title}</span>
            <span class="shop-tier">Lv.${hired.level}/${def.maxLevel}</span>
          </div>
          <div class="staff-meta" style="margin-top:6px">
            <span class="staff-pill">💵 Pay: $${hired.wage}/shift</span>
            <span class="staff-pill ${hired.bonusActive ? 'bonus-on' : ''}">
              ${hired.bonusActive ? '🌟 Bonus Active (+45% speed & +tips)' : '😊 Standard Morale'}
            </span>
          </div>
          <p class="muted" style="margin-top:6px">${def.description}</p>
        </div>
        <div class="staff-actions"></div>
      `;

      const actions = card.querySelector('.staff-actions')!;

      const upBtn = document.createElement('button');
      upBtn.type = 'button';
      upBtn.className = `btn ${canUpgrade ? 'btn-secondary' : 'btn-outline'}`;
      upBtn.disabled = !canUpgrade;
      upBtn.textContent =
        upgradeCost === null ? '✅ Max Level' : `⬆️ Level Up ($${upgradeCost})`;
      if (upgradeCost !== null) {
        upBtn.addEventListener('click', () => {
          net.send({ type: 'UPGRADE_STAFF', staffId: hired.id });
        });
      }
      actions.appendChild(upBtn);

      const bonusBtn = document.createElement('button');
      bonusBtn.type = 'button';
      bonusBtn.className = `btn ${canBonus ? 'btn-primary' : 'btn-outline'}`;
      bonusBtn.disabled = !canBonus;
      bonusBtn.textContent = hired.bonusActive
        ? '🌟 Bonused!'
        : `🎁 Bonus ($${def.bonusCost})`;
      if (!hired.bonusActive) {
        bonusBtn.addEventListener('click', () => {
          net.send({ type: 'BONUS_STAFF', staffId: hired.id });
        });
      }
      actions.appendChild(bonusBtn);

      if (allowFire) {
        const fireBtn = document.createElement('button');
        fireBtn.type = 'button';
        fireBtn.className = 'btn btn-outline';
        fireBtn.textContent = 'Dismiss';
        fireBtn.addEventListener('click', () => {
          net.send({ type: 'FIRE_STAFF', staffId: hired.id });
        });
        actions.appendChild(fireBtn);
      }
    }

    container.appendChild(card);
  }
}

function renderRecipeBook(): void {
  const menu = currentRoom?.activeMenu ?? ['burger', 'fries', 'milkshake', 'deluxe_burger', 'salad'];
  recipeList.innerHTML = '';
  for (const id of Object.keys(ITEM_META) as Array<keyof typeof ITEM_META>) {
    const meta = ITEM_META[id];
    if (!meta.isFinalDish) continue;
    const unlocked = menu.includes(id);
    const card = document.createElement('div');
    card.className = 'recipe-card';
    card.style.opacity = unlocked ? '1' : '0.55';
    card.innerHTML = `
      <div class="recipe-card-head">
        <span>${meta.emoji} ${meta.label}</span>
        <span>$${meta.price}</span>
      </div>
      <p class="muted">${meta.recipeHint ?? ''}${unlocked ? '' : ' (Unlocks in later shift)'}</p>
    `;
    recipeList.appendChild(card);
  }
}

function escapeHtml(str: string): string {
  return str.replace(/[&<>"']/g, (ch) => {
    switch (ch) {
      case '&':
        return '&amp;';
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '"':
        return '&quot;';
      default:
        return '&#39;';
    }
  });
}

// 60fps animation loop
let lastFrame = performance.now();
function loop(now: number): void {
  const dt = Math.min(0.1, (now - lastFrame) / 1000);
  lastFrame = now;
  renderer.render(currentRoom, localPlayerId, dt);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
