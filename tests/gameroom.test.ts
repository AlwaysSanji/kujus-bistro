import { AddressInfo } from 'node:net';
import { afterEach, describe, expect, it } from 'vitest';
import WebSocket from 'ws';
import { GameRoom } from '../server/GameRoom.js';
import { createBistroServer } from '../server/index.js';
import { ServerMessage } from '../shared/types.js';

function tickFor(room: GameRoom, totalSeconds: number, step = 0.05): void {
  const steps = Math.round(totalSeconds / step);
  for (let i = 0; i < steps; i++) {
    room.tick(step);
  }
}

describe('GameRoom Co-op Simulation', () => {
  it('supports full co-op service loop: seat -> order -> cook -> pass -> serve -> wash -> shop upgrade', () => {
    const room = new GameRoom('TEST', 'normal', 60);
    const p1 = room.addPlayer('p1', 'FrontChef', '#e85d4a', 'toque');
    const p2 = room.addPlayer('p2', 'KitchenChef', '#2fa87b', 'cap');

    expect(p1.isHost).toBe(true);
    expect(p2.isHost).toBe(false);

    expect(room.startShift('p1')).toBe(true);
    expect(room.phase).toBe('playing');

    // Wait for first customer to spawn
    tickFor(room, 1.5);
    expect(room.customers.length).toBe(1);
    expect(room.customers[0].status).toBe('queuing');

    // Force deterministic single-burger order for test verification
    room.customers[0].order = ['burger'];
    room.customers[0].delivered = [false];

    // P1 clicks entrance (11,9) -> walks & seats customer at table_1
    room.clickTile('p1', 11, 9);
    tickFor(room, 2.5);
    expect(room.customers[0].status).toBe('seated_ordering');
    expect(room.customers[0].seatStationId).toBe('table_1');

    // P1 clicks table_1 (10,2) -> takes order & triggers small convo
    room.clickTile('p1', 10, 2);
    tickFor(room, 2.5);
    expect(room.customers[0].status).toBe('waiting_food');
    expect(room.customers[0].dialogText).toBeTruthy();
    expect(p1.ping?.text).toBeTruthy();

    // P2 grabs raw_patty (2,0) -> puts on grill_1 (0,1)
    room.clickTile('p2', 2, 0);
    tickFor(room, 2.5);
    expect(p2.holding).toBe('raw_patty');

    room.clickTile('p2', 0, 1);
    tickFor(room, 2.0);
    expect(p2.holding).toBeNull();

    // Grill finishes in 4.0s
    tickFor(room, 4.2);
    const grill = room.stations.find((s) => s.id === 'grill_1')!;
    expect(grill.item).toBe('cooked_patty');

    // P2 picks up cooked_patty and puts on pass_1 (7,3)
    room.clickTile('p2', 0, 1);
    tickFor(room, 0.5);
    expect(p2.holding).toBe('cooked_patty');

    room.clickTile('p2', 7, 3);
    tickFor(room, 3.0);
    const pass1 = room.stations.find((s) => s.id === 'pass_1')!;
    expect(pass1.item).toBe('cooked_patty');

    // P2 grabs bun (1,0) and combines on pass_1 -> burger!
    room.clickTile('p2', 1, 0);
    tickFor(room, 3.0);
    expect(p2.holding).toBe('bun');

    room.clickTile('p2', 7, 3);
    tickFor(room, 3.0);
    expect(pass1.item).toBe('burger');

    // P1 picks up burger from pass_1 and serves table_1
    room.clickTile('p1', 7, 3);
    tickFor(room, 2.0);
    expect(p1.holding).toBe('burger');

    room.clickTile('p1', 10, 2);
    tickFor(room, 2.0);
    expect(p1.holding).toBeNull();
    expect(room.coins).toBeGreaterThan(0);
    expect(room.happyCustomers).toBe(1);
    expect(room.customers[0].status).toBe('eating');

    // Customer finishes eating -> leaves dirty plate
    tickFor(room, 5.5);
    const table1 = room.stations.find((s) => s.id === 'table_1')!;
    expect(table1.dirtyPlates).toBe(1);

    // P1 picks up dirty plate and washes at sink_1 (0,8)
    room.clickTile('p1', 10, 2);
    tickFor(room, 1.0);
    expect(p1.holding).toBe('dirty_plate');

    const coinsBeforeWash = room.coins;
    room.clickTile('p1', 0, 8);
    tickFor(room, 4.5);
    expect(p1.holding).toBeNull();
    tickFor(room, 2.0);
    expect(room.coins).toBeGreaterThan(coinsBeforeWash);

    // Finish shift (closing time -> wait for all remaining customers to finish/leave) -> summary -> shop
    room.coins = 50;
    tickFor(room, 100);
    expect(room.shopOpen).toBe(false);
    expect(room.phase).toBe('summary');
    expect(room.openShop('p1')).toBe(true);
    expect(room.phase).toBe('shop');

    const table5Before = room.stations.find((s) => s.id === 'table_5')!;
    expect(table5Before.isLocked).toBe(true);

    expect(room.buyUpgrade('p2', 'extra_tables')).toBe(true);
    const table5After = room.stations.find((s) => s.id === 'table_5')!;
    expect(table5After.isLocked).toBe(false);
    expect(room.startShift('p1')).toBe(true);
    expect(room.shift).toBe(2);
    expect(room.phase).toBe('playing');
  });

  it('supports hiring, upgrading, bonusing, autonomous AI staff work, and shift payroll', () => {
    const room = new GameRoom('STFF', 'cozy', 50);
    room.addPlayer('p1', 'Owner', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);

    room.coins = 300;
    const host = room.hireStaff('p1', 'host')!;
    const waiter = room.hireStaff('p1', 'waiter')!;
    const chef = room.hireStaff('p1', 'chef')!;
    const dish = room.hireStaff('p1', 'dishwasher')!;
    expect(host && waiter && chef && dish).toBeTruthy();
    expect(room.staff).toHaveLength(4);

    // Upgrade waiter to Lv.2 (wage increases) & give bonus
    const wageBefore = waiter.wage;
    expect(room.upgradeStaff('p1', waiter.id)).toBe(true);
    expect(waiter.level).toBe(2);
    expect(waiter.wage).toBeGreaterThan(wageBefore);

    expect(room.bonusStaff('p1', waiter.id)).toBe(true);
    expect(waiter.bonusActive).toBe(true);
    expect(waiter.bonusCount).toBe(1);

    // Let AI staff operate autonomously with zero player clicks
    tickFor(room, 38);
    expect(room.happyCustomers).toBeGreaterThanOrEqual(1);

    // Finish shift (doors close, wait for any seated guests to finish) and verify payroll deduction & bonus reset
    const expectedPayroll = room.staff.reduce((sum, s) => sum + s.wage, 0);
    tickFor(room, 80);
    expect(room.phase).toBe('summary');
    expect(room.shiftPayroll).toBe(expectedPayroll);
    expect(waiter.bonusActive).toBe(false);
  });

  it('closes entrance at shift end until all seated customers leave, and enforces ingredient stock', () => {
    const room = new GameRoom('CLSE', 'normal', 20);
    const p1 = room.addPlayer('p1', 'Owner', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);

    // Test stock depletion & buying stock
    room.stock.raw_patty = 1;
    room.clickTile('p1', 2, 0); // raw_patty crate
    tickFor(room, 2.5);
    expect(p1.holding).toBe('raw_patty');
    expect(room.stock.raw_patty).toBe(0);

    // Trash patty at trash_1 (6,9) and try grabbing again while stock is 0
    room.clickTile('p1', 6, 9);
    tickFor(room, 3.5);
    expect(p1.holding).toBeNull();
    room.clickTile('p1', 2, 0);
    tickFor(room, 3.5);
    expect(p1.holding).toBeNull();

    // Buy stock bundle & verify restock
    room.coins = 50;
    expect(room.buyStock('p1', 'raw_patty')).toBe(true);
    expect(room.stock.raw_patty).toBe(10);
    expect(room.buyStock('p1', 'bundle')).toBe(true);
    expect(room.stock.raw_patty).toBe(16);

    // Seat a customer before closing time
    expect(room.customers.length).toBeGreaterThanOrEqual(1);
    room.clickTile('p1', 11, 9);
    tickFor(room, 3.5);
    const seated = room.customers.find((c) => c.seatStationId === 'table_1');
    expect(seated).toBeTruthy();

    // Advance past shiftDuration (20s) -> shop closes, but phase stays playing while seated customer remains
    tickFor(room, 12);
    expect(room.shopOpen).toBe(false);
    expect(room.phase).toBe('playing');
    expect(room.customers.some((c) => c.status === 'queuing')).toBe(false);

    // Once seated customer finishes/leaves, shift completes into summary
    tickFor(room, 60);
    expect(room.customers).toHaveLength(0);
    expect(room.phase).toBe('summary');
  });

  it('allows the main character to stack multiple dirty plates and wash them as a batch', () => {
    const room = new GameRoom('PLAT', 'cozy', 120);
    const p1 = room.addPlayer('p1', 'Cleaner', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);

    const t1 = room.stations.find((s) => s.id === 'table_1')!;
    const t2 = room.stations.find((s) => s.id === 'table_2')!;
    const t3 = room.stations.find((s) => s.id === 'table_3')!;
    t1.dirtyPlates = 1;
    t2.dirtyPlates = 1;
    t3.dirtyPlates = 1;

    // Pick up dirty plates from all 3 tables without visiting sink in between
    room.clickTile('p1', t1.tx, t1.ty);
    tickFor(room, 2.5);
    expect(p1.holding).toBe('dirty_plate');
    expect(p1.dirtyPlatesHeld).toBe(1);

    room.clickTile('p1', t2.tx, t2.ty);
    tickFor(room, 1.5);
    expect(p1.dirtyPlatesHeld).toBe(2);

    room.clickTile('p1', t3.tx, t3.ty);
    tickFor(room, 2.0);
    expect(p1.dirtyPlatesHeld).toBe(3);
    expect(t1.dirtyPlates + t2.dirtyPlates + t3.dirtyPlates).toBe(0);

    // Drop entire 3-plate stack in sink (0,8) and receive 3x cleanup bonus ($9)
    const coinsBefore = room.coins;
    room.clickTile('p1', 0, 8);
    tickFor(room, 4.0);
    expect(p1.holding).toBeNull();
    expect(p1.dirtyPlatesHeld).toBe(0);

    tickFor(room, 3.5);
    expect(room.coins).toBe(coinsBefore + 9);
  });

  it('updates customer emotion and bistro reputation/standard on delighted service vs missed guests', () => {
    const room = new GameRoom('EMOT', 'rush', 120);
    const p1 = room.addPlayer('p1', 'Owner', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);
    expect(room.reputation).toBe(50);

    // Wait for first customer
    tickFor(room, 1.5);
    const cust = room.customers[0];
    expect(cust.emotion).toBeGreaterThan(70);
    cust.order = ['milkshake'];
    cust.delivered = [false];

    // Seat quickly and take order -> emotion stays high
    room.clickTile('p1', 11, 9);
    tickFor(room, 2.5);
    room.clickTile('p1', 10, 2);
    tickFor(room, 2.0);
    const emotionAfterOrder = cust.emotion;
    expect(emotionAfterOrder).toBeGreaterThan(70);

    // Give milkshake to p1 directly to test delighted delivery -> +Rep
    p1.holding = 'milkshake';
    room.clickTile('p1', 10, 2);
    tickFor(room, 1.0);
    expect(room.reputation).toBeGreaterThan(50);
    const repAfterHappy = room.reputation;

    // Wait for an unserved guest to lose patience and scold before/when leaving -> -Rep
    tickFor(room, 50);
    expect(room.missedCustomers).toBeGreaterThan(0);
    expect(room.reputation).toBeLessThan(repAfterHappy);
    const snap = room.drainState();
    expect(snap.events.some((e) => e.kind === 'angry' && e.text?.includes('Rep'))).toBe(true);
  });

  it('tracks combo streaks, VIP 2x rewards, and Daily Special +50% payouts', () => {
    const room = new GameRoom('VIPC', 'cozy', 120);
    const p1 = room.addPlayer('p1', 'Owner', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);
    room.dailySpecial = 'burger';

    tickFor(room, 1.5);
    const vip = room.customers[0];
    vip.isVip = true;
    vip.order = ['burger'];
    vip.delivered = [false];

    // Seat and take order at table_1
    room.clickTile('p1', 11, 9);
    tickFor(room, 2.5);
    room.clickTile('p1', 10, 2);
    tickFor(room, 2.0);

    const coinsBefore = room.coins;
    p1.holding = 'burger';
    room.clickTile('p1', 10, 2);
    tickFor(room, 0.5);

    // Burger ($16) * 1.5 special * 2.0 VIP = $48 base + tips!
    expect(room.coins - coinsBefore).toBeGreaterThanOrEqual(48);
    expect(room.comboCount).toBe(1);
    expect(room.reputation).toBe(60); // +10 Rep for delighted VIP!
  });

  it('limits total plates to 4, blocks serving at 0 clean plates, and restores plates via Sink', () => {
    const room = new GameRoom('LIMT', 'cozy', 120);
    const p1 = room.addPlayer('p1', 'Server', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);
    expect(room.totalPlates).toBe(4);
    expect(room.cleanPlates).toBe(4);

    // Simulate 4 dirty plates sitting on tables (cleanPlates === 0)
    room.cleanPlates = 0;
    const t1 = room.stations.find((s) => s.id === 'table_1')!;
    const t2 = room.stations.find((s) => s.id === 'table_2')!;
    t1.dirtyPlates = 2;
    t2.dirtyPlates = 2;

    // Customer waiting at table_3 cannot be served while cleanPlates === 0
    tickFor(room, 1.5);
    const cust = room.customers[0];
    cust.order = ['burger'];
    cust.delivered = [false];
    cust.status = 'waiting_food';
    cust.seatStationId = 'table_3';
    const t3 = room.stations.find((s) => s.id === 'table_3')!;

    p1.holding = 'burger';
    room.clickTile('p1', t3.tx, t3.ty);
    tickFor(room, 2.5);
    expect(p1.holding).toBe('burger'); // Still holding because 0 clean plates!
    expect(cust.delivered[0]).toBe(false);

    // Clear hands, pick up all 4 dirty plates, confirm trash does not destroy them, wash in sink
    room.clickTile('p1', 6, 9);
    tickFor(room, 3.5);
    expect(p1.holding).toBeNull();

    room.clickTile('p1', t1.tx, t1.ty);
    tickFor(room, 3.0);
    room.clickTile('p1', t2.tx, t2.ty);
    tickFor(room, 1.5);
    expect(p1.holding).toBe('dirty_plate');
    expect(p1.dirtyPlatesHeld).toBe(4);

    // Trash bin refuses to delete dirty plates
    room.clickTile('p1', 6, 9);
    tickFor(room, 3.5);
    expect(p1.holding).toBe('dirty_plate');
    expect(p1.dirtyPlatesHeld).toBe(4);

    // Wash all 4 in sink -> restores cleanPlates to 4!
    room.clickTile('p1', 0, 8);
    tickFor(room, 3.0);
    expect(p1.holding).toBeNull();
    tickFor(room, 4.0);
    expect(room.cleanPlates).toBe(4);

    // Now serving table_3 succeeds!
    p1.holding = 'burger';
    room.clickTile('p1', t3.tx, t3.ty);
    tickFor(room, 4.0);
    expect(p1.holding).toBeNull();
    expect(cust.delivered[0]).toBe(true);
    expect(room.cleanPlates).toBe(3);
  });

  it('preserves dirty plate stacks on counter swaps and lets Chef AI cook multiple identical orders', () => {
    const room = new GameRoom('BUGF', 'cozy', 120);
    const p1 = room.addPlayer('p1', 'Owner', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);

    // 1. Multi-plate swap safety on counter
    const pass1 = room.stations.find((s) => s.id === 'pass_1')!;
    pass1.item = 'bun';
    p1.holding = 'dirty_plate';
    p1.dirtyPlatesHeld = 2;

    room.clickTile('p1', pass1.tx, pass1.ty);
    tickFor(room, 2.5);
    expect(p1.holding).toBe('dirty_plate');
    expect(p1.dirtyPlatesHeld).toBe(2);
    expect(pass1.item).toBe('bun');

    // Swapping 1 bun onto a counter holding 1 dirty_plate sets dirtyPlatesHeld = 1
    pass1.item = 'dirty_plate';
    p1.holding = 'bun';
    p1.dirtyPlatesHeld = 0;
    room.clickTile('p1', pass1.tx, pass1.ty);
    tickFor(room, 1.0);
    expect(p1.holding).toBe('dirty_plate');
    expect(p1.dirtyPlatesHeld).toBe(1);

    // 2. Chef AI cooks a 2nd burger when 1 burger is already sitting on pass_2
    p1.holding = null;
    p1.dirtyPlatesHeld = 0;
    pass1.item = null;
    const pass2 = room.stations.find((s) => s.id === 'pass_2')!;
    pass2.item = 'burger';

    room.coins = 100;
    const chef = room.hireStaff('p1', 'chef')!;
    expect(chef).toBeTruthy();

    room.customers = [
      {
        id: 'c1',
        status: 'waiting_food',
        seatStationId: 'table_1',
        queueIndex: -1,
        order: ['burger'],
        delivered: [false],
        patience: 60,
        maxPatience: 60,
        emotion: 85,
        eatTimer: 0,
        maxEatTimer: 5,
        avatarVariant: 0,
        partySize: 1,
        isVip: false
      },
      {
        id: 'c2',
        status: 'waiting_food',
        seatStationId: 'table_2',
        queueIndex: -1,
        order: ['burger'],
        delivered: [false],
        patience: 60,
        maxPatience: 60,
        emotion: 85,
        eatTimer: 0,
        maxEatTimer: 5,
        avatarVariant: 1,
        partySize: 1,
        isVip: false
      }
    ];

    tickFor(room, 18);
    const readyBurgers = room.stations.filter((s) => s.item === 'burger').length;
    expect(readyBurgers).toBe(2);
  });

  it('allows delivering wrong or burnt dishes and angers the customer with reputation & emotion drops', () => {
    const room = new GameRoom('BADF', 'cozy', 120);
    const p1 = room.addPlayer('p1', 'Kuju', '#e85d4a', 'toque');
    expect(room.startShift('p1')).toBe(true);
    room.comboCount = 3;

    const t1 = room.stations.find((s) => s.id === 'table_1')!;
    room.customers = [
      {
        id: 'c1',
        status: 'waiting_food',
        seatStationId: 'table_1',
        queueIndex: -1,
        order: ['burger'],
        delivered: [false],
        patience: 60,
        maxPatience: 60,
        emotion: 90,
        eatTimer: 0,
        maxEatTimer: 5,
        avatarVariant: 0,
        partySize: 1,
        isVip: false
      }
    ];

    // 1. Deliver wrong dish (fries instead of burger)
    p1.holding = 'fries';
    room.clickTile('p1', t1.tx, t1.ty);
    tickFor(room, 3.0);

    expect(p1.holding).toBeNull();
    expect(room.cleanPlates).toBe(3);
    expect(t1.dirtyPlates).toBe(1);
    expect(room.comboCount).toBe(0);
    expect(room.reputation).toBe(47); // -3 Rep
    expect(room.customers[0].emotion).toBeLessThan(70);
    expect(room.customers[0].delivered[0]).toBe(false);
    expect(room.customers[0].dialogText).toContain('Kuju');

    // 2. Deliver burnt patty -> huge emotion & -5 Rep drop
    p1.holding = 'burnt_patty';
    room.clickTile('p1', t1.tx, t1.ty);
    tickFor(room, 0.5);

    expect(p1.holding).toBeNull();
    expect(room.cleanPlates).toBe(2);
    expect(t1.dirtyPlates).toBe(2);
    expect(room.reputation).toBe(42); // -5 Rep
    expect(room.customers[0].emotion).toBeLessThan(25);
  });
});

describe('WebSocket Multiplayer Server', () => {
  let closeServer: (() => Promise<void>) | null = null;

  afterEach(async () => {
    if (closeServer) {
      await closeServer();
      closeServer = null;
    }
  });

  it('connects two clients to the same room code and syncs start + pings', async () => {
    const srv = createBistroServer({ serveStatic: false, shiftDuration: 60 });
    closeServer = srv.close;

    await new Promise<void>((resolve) => srv.server.listen(0, '127.0.0.1', resolve));
    const port = (srv.server.address() as AddressInfo).port;
    const url = `ws://127.0.0.1:${port}/ws`;

    const ws1 = new WebSocket(url);
    const ws2 = new WebSocket(url);

    const nextMsg = (ws: WebSocket, predicate: (m: ServerMessage) => boolean) =>
      new Promise<ServerMessage>((resolve) => {
        const handler = (raw: WebSocket.RawData) => {
          const parsed = JSON.parse(raw.toString()) as ServerMessage;
          if (predicate(parsed)) {
            ws.off('message', handler);
            resolve(parsed);
          }
        };
        ws.on('message', handler);
      });

    await Promise.all([
      new Promise<void>((r) => ws1.once('open', r)),
      new Promise<void>((r) => ws2.once('open', r))
    ]);

    const welcome1Promise = nextMsg(ws1, (m) => m.type === 'WELCOME');
    ws1.send(JSON.stringify({ type: 'CREATE_ROOM', name: 'Alice', color: '#e85d4a', hat: 'toque' }));
    const welcome1 = await welcome1Promise;
    if (welcome1.type !== 'WELCOME') throw new Error('Expected WELCOME');

    const code = welcome1.room.code;
    expect(code).toHaveLength(4);

    const welcome2Promise = nextMsg(ws2, (m) => m.type === 'WELCOME');
    const snap1Promise = nextMsg(ws1, (m) => m.type === 'STATE_SNAPSHOT' && m.room.players.length === 2);
    ws2.send(JSON.stringify({ type: 'JOIN_ROOM', code, name: 'Bob', color: '#2fa87b', hat: 'cap' }));

    const [welcome2, snap1] = await Promise.all([welcome2Promise, snap1Promise]);
    expect(welcome2.type).toBe('WELCOME');
    expect(snap1.type).toBe('STATE_SNAPSHOT');

    const playingPromise = nextMsg(ws2, (m) => m.type === 'STATE_SNAPSHOT' && m.room.phase === 'playing');
    ws1.send(JSON.stringify({ type: 'START_SHIFT' }));
    const playingSnap = await playingPromise;
    expect(playingSnap.type).toBe('STATE_SNAPSHOT');

    ws1.close();
    ws2.close();
  });
});
