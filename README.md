# Kuju's Bistro

A browser-based, **no-joystick**, easy co-op multiplayer restaurant management game for 1–4 players.

## Features
- **No-Joystick Point-and-Click / Tap Controls**: Click or tap any waiting guest, table, ingredient crate, appliance, counter, or floor tile—your chef automatically pathfinds there and performs the smart context action.
- **Real-Time Room Co-op**: Create a 4-letter room code (or share `?room=CODE` invite links) to play with 1–4 players across browser tabs or devices, complete with one-tap Co-op Pings.
- **Left Table Orders & Click-for-Recipe Sidebar**: View active orders by table on the left and click any order or dish to inspect its step-by-step recipe instructions and highlight the table.
- **Staff Hiring, Pay, Upgrades & Bonuses**: Hire a **Dishwasher**, **Host**, **Waiter**, or **Line Chef** with per-shift payroll, upgrade their levels (`Lv.1–3`), and give bonuses for instant speed and tip boosts.
- **Ingredient Stock, Limited Plates & Closing Time**: Manage crate stock and buy restock bundles, wash scarce dirty plates (`4` starter plates) at the Sink (stacking up to `4` dirty plates at once), and finish remaining seated guests after the Entrance flips to `CLOSED` at `0:00`.
- **Customer Emotion, Bistro Standard, VIPs & Combos**: Keep guests happy to grow Bistro Reputation (`Struggling` → `5-Star Bistro`), serve `👑 VIP` guests and `🌟 Daily Specials`, build Combo Streaks, and beware fed-up customer scolds if you keep them waiting or serve wrong/burnt food!

## Getting Started

```bash
npm install
npm run build
npm start
```

Then open `http://localhost:3000` in your browser.

### Development & Testing

```bash
# Run server + Vite client with hot reload
npm run dev

# Typecheck & run automated tests
npm run typecheck
npm test
```
