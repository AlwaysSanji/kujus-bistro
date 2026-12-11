import { describe, expect, it } from 'vitest';
import { buildBlockedSet, createInitialStations } from '../shared/map.js';
import { findPath, findPathToTargetOrAdjacent } from '../shared/pathfinding.js';
import {
  combineItems,
  findProcessRule,
  getAngryScold,
  getBadFoodScold,
  getBistroStandard,
  getCustomerMood,
  ITEM_META
} from '../shared/recipes.js';

describe('Shared Map & Pathfinding', () => {
  it('finds shortest path from kitchen spawn to dining room through doorways', () => {
    const stations = createInitialStations();
    const blocked = buildBlockedSet(stations);
    const path = findPath({ tx: 5, ty: 4 }, { tx: 9, ty: 2 }, blocked);
    expect(path.length).toBeGreaterThan(0);
    expect(path[path.length - 1]).toEqual({ tx: 9, ty: 2 });
    // Ensure no step lands on a blocked station tile
    for (const step of path) {
      expect(blocked.has(`${step.tx},${step.ty}`)).toBe(false);
    }
  });

  it('finds adjacent walkable tile when clicking a solid station', () => {
    const stations = createInitialStations();
    const blocked = buildBlockedSet(stations);
    // grill_1 is at (0,1); adjacent walkable is (1,1)
    const result = findPathToTargetOrAdjacent({ tx: 5, ty: 4 }, { tx: 0, ty: 1 }, blocked);
    expect(result.goal).toEqual({ tx: 1, ty: 1 });
    expect(result.path.length).toBeGreaterThan(0);
  });

  it('ensures every interactive station is reachable from kitchen/dining spawn', () => {
    const stations = createInitialStations();
    const blocked = buildBlockedSet(stations);
    for (const st of stations) {
      if (st.type === 'wall') continue;
      const result = findPathToTargetOrAdjacent({ tx: 5, ty: 4 }, { tx: st.tx, ty: st.ty }, blocked);
      expect(result.goal, `Station ${st.id} at (${st.tx},${st.ty}) should be reachable`).not.toBeNull();
    }
  });
});

describe('Shared Recipes & Assembly', () => {
  it('processes ingredients through appliances correctly', () => {
    expect(findProcessRule('grill', 'raw_patty')?.output).toBe('cooked_patty');
    expect(findProcessRule('prep_board', 'potato')?.output).toBe('cut_potato');
    expect(findProcessRule('fryer', 'cut_potato')?.output).toBe('fries');
    expect(findProcessRule('blender', 'milk')?.output).toBe('milkshake');
  });

  it('combines ingredients order-independently', () => {
    expect(combineItems('bun', 'cooked_patty')).toBe('burger');
    expect(combineItems('cooked_patty', 'bun')).toBe('burger');
    expect(combineItems('burger', 'chopped_lettuce')).toBe('deluxe_burger');
    expect(combineItems('bun', 'chopped_lettuce')).toBe('bun_lettuce');
    expect(combineItems('bun_lettuce', 'cooked_patty')).toBe('deluxe_burger');
    expect(combineItems('chopped_lettuce', 'chopped_tomato')).toBe('salad');
    expect(combineItems('bun', 'milk')).toBeNull();
  });

  it('maps customer emotion and bistro reputation to mood and standard tiers', () => {
    expect(getCustomerMood(90).label).toBe('Delighted');
    expect(getCustomerMood(65).label).toBe('Happy');
    expect(getCustomerMood(40).label).toBe('Impatient');
    expect(getCustomerMood(15).label).toBe('Angry');

    expect(getBistroStandard(95).tier).toBe('5-Star Bistro');
    expect(getBistroStandard(55).tier).toBe('Popular');
    expect(getBistroStandard(10).tier).toBe('Struggling');

    // Verify scolding includes player names across samples
    const lines = Array.from({ length: 25 }, () => getAngryScold(['Kuju'], true));
    expect(lines.some((l) => l.includes('Kuju'))).toBe(true);
    expect(lines.every((l) => l.includes('(-7 Rep)'))).toBe(true);

    // Verify cut_potato is no longer knife emoji and bad-food scolds include player name
    expect(ITEM_META.cut_potato.emoji).not.toBe('🔪');
    expect(ITEM_META.cut_potato.label).toBe('Cut Potatoes');
    expect(getBadFoodScold(['Kuju'], true)).toContain('Kuju');
    expect(getBadFoodScold(['Kuju'], false)).toContain('Kuju');
  });
});
