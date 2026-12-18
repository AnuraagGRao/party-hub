# Party Hub (`party.anuraaggrao.com`) — Architecture & Vetting Brief

> **Purpose of this document:** Standalone technical architecture, state-machine, security, and game-catalog brief for **Party Hub**, prepared for external design/code vetting.

---

## 1. System Overview & Architectural Pivot
Party Hub is a Jackbox-style dual-screen living-room board and party game platform:
- **Host Screen (`16:9` TV / Desktop):** Displays shared game boards, animations, turn banners, QR/room code, and plays all procedural Web Audio SFX. Supports both HDMI desktop/laptop browsers and Android TV D-Pad remotes (`ArrowUp/Down/Left/Right`, `Enter`, `Back`).
- **Controller Screen (`Portrait` Mobile PWA):** Zero-login join via 4-character room code or QR scan (`/?code=XXXX`). Phones handle private hands, secret roles, dice rolls, drawing strokes, votes, and VIP lobby management, with Screen Wake Lock and `navigator.vibrate` haptics and zero audio echo.

### Why Cloudflare Worker + SQLite Durable Objects (`RoomDO`)
Instead of a client-authoritative Firebase RTDB + static GitHub Pages architecture, the system runs as a **single Cloudflare Worker** (`worker/src/index.ts`) serving the React/Vite SPA via `[assets]` (`dist/`) and routing WebSockets to a **SQLite-backed Durable Object (`RoomDO`)** per 4-character room code:
1. **True Hidden-State Isolation:** `RoomDO` computes `getPublicView(state)` for the Host TV + broadcast metadata and `getPrivateView(state, playerId)` strictly per WebSocket connection. Phones never receive opponents' cards, Battleship ship layouts, Codenames spymaster keys, or secret words over the wire.
2. **Host Refresh Survival:** A TV browser refresh or Wi-Fi hiccup does not kill the match—`RoomDO` persists room and game state in SQLite (`kv` table via `this.ctx.storage.sql`) and reattaches the Host using a `hostToken` stored in `localStorage`.
3. **Zero-Login Jackbox Flow:** Players join immediately with nickname, emoji avatar, and neon color. Identity/seat reconnect relies on ephemeral `playerId` + `playerToken` + `ph_active_room` in `localStorage` (or `sessionStorage` when `?devSeat=` is present for multi-tab local testing).
4. **Server-Side Timers & Concurrency:** Alarms (`this.ctx.storage.setAlarm`) drive phase timers (`VOTING` in Chameleon/Fake Artist, 4-second `NOPE_WINDOW` in Exploding Babes, 25-second `PENDING_ACTION` in Monopoly Deal, `AUTO_ADVANCE` in Ludo) and 6-hour idle room expiration.

---

## 2. Infrastructure, Routing & Networking Protocol

### Worker & Storage Config (`wrangler.jsonc`)
- **Entrypoint:** `worker/src/index.ts`
- **Assets:** `dist/` bound as `ASSETS` with `"not_found_handling": "single-page-application"`
- **Durable Object:** `ROOM_DO` -> `RoomDO` (`migrations`: `v1`, `new_sqlite_classes: ["RoomDO"]`)
- **Custom Domain:** `party.anuraaggrao.com` (`custom_domain: true`)

### HTTP & WebSocket Endpoints (`worker/src/index.ts`)
- `GET /health` — Service health JSON
- `POST /api/rooms` — Allocates a collision-checked 4-char uppercase code (excluding `0, O, 1, I, L` via `shared/roomCode.ts`), initializes `RoomDO`, returns `{ code, hostToken }`
- `GET /api/rooms/:code` — Checks active room status (`{ active: boolean }`) before joining
- `GET /ws/:code` — Upgrades WebSocket directly into `RoomDO` (`idFromName(code)`) via WebSocket Hibernation (`this.ctx.acceptWebSocket(server)`)

### Wire Protocol (`shared/protocol.ts`)
**Client -> Server (`ClientMessage`):**
- `JOIN_HOST { hostToken }`
- `JOIN_PLAYER { playerId, playerToken, name, avatar, color }`
- `UPDATE_PROFILE { name?, avatar?, color? }`
- `SELECT_GAME { gameId }` *(VIP or Host)*
- `UPDATE_SETTINGS { gameId, patch }` *(VIP or Host)*
- `START_GAME` *(VIP or Host)*
- `GAME_ACTION { payload }` *(Player)*
- `SKIP_TURN { targetPlayerId? }` *(VIP or Host)*
- `KICK_PLAYER { targetPlayerId }` *(VIP or Host)*
- `RETURN_TO_LOBBY` *(VIP or Host)*
- `PING { t }`

**Server -> Client (`ServerMessage`):**
- `ROOM_SYNC { meta, players, publicState, privateState, winners, you }`
- `SFX_EVENTS { cues }` *(sent exclusively to `HOST` sockets)*
- `ERROR { code, message }`
- `KICKED { reason }`
- `PONG { t }`

### Resilience & Failover (`worker/src/roomDo.ts`)
- **Player Reconnect:** Matching `playerId` + `playerToken` restores `connected = true`, exact `seatIndex`, and private game state.
- **VIP Auto-Migration:** When the current VIP disconnects or is kicked, `RoomDO` promotes the next connected player automatically.
- **Stalled Turn / Disconnect Safety:** Both Host and VIP can trigger `SKIP_TURN` (`onForceSkip`) or `KICK_PLAYER` (`onPlayerRemoved`). If connected players drop below `engine.minPlayers` mid-game, `RoomDO` cleanly resets the room to `LOBBY`.
- **Same-Account Multi-Tab Check:** `handleDisconnect` checks `this.ctx.getWebSockets()` before marking a player offline so rapid browser refreshes don't flicker disconnect state.

---

## 3. Shared Game Engine Contract (`shared/engine.ts`)

Every game lives in two isolated folders (`shared/games/<id>/` and `src/games/<id>/`) and implements `GameEngineModule<TState, TPublic, TPrivate, TAction, TSettings>`:

```ts
export interface GameEngineModule<TState, TPublic, TPrivate, TAction, TSettings> {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: 'board' | 'card' | 'social' | 'party';
  accentColor: string;
  minPlayers: number;
  maxPlayers: number;
  defaultSettings: TSettings;
  settingsSchema: SettingField[];
  createInitialState: (players: Player[], settings: TSettings, rng: () => number) => EngineOutput<TState>;
  reduce: (state: TState, action: { playerId: string; payload: TAction }, players: Player[], rng: () => number) => EngineOutput<TState>;
  onTimer?: (state: TState, players: Player[], rng: () => number) => EngineOutput<TState>;
  onPlayerRemoved?: (state: TState, removedPlayerId: string, players: Player[], rng: () => number) => EngineOutput<TState>;
  onForceSkip?: (state: TState, players: Player[], rng: () => number) => EngineOutput<TState>;
  getPublicView: (state: TState, players: Player[]) => TPublic;
  getPrivateView: (state: TState, playerId: string, players: Player[]) => TPrivate;
  getWinners?: (state: TState) => string[] | null;
}
```
- **Deterministic Testing:** `rng` is injected (`Math.random` in `RoomDO`, `createSeededRng` in Vitest), making every shuffle, dice roll, and card deal reproducible.
- **Typed Side Effects:** `EngineOutput` returns `{ state, sfx?, scheduleAlarmMs? }`, decoupling game rules from WebSockets, audio playback, and Durable Object timers.

---

## 4. TV & Mobile Client Architecture (`src/`)

- **Host Audio Engine (`src/lib/audio.ts`):** Procedural Web Audio API synthesizer generating 21 distinct SFX cues (`join`, `leave`, `start`, `dice`, `hop`, `capture`, `ladder`, `chute`, `card_play`, `card_draw`, `nope`, `bomb_tick`, `explosion`, `defuse`, `cash`, `turn`, `reveal`, `vote`, `tick`, `win`, `error`) with mute toggle and explicit **"Press OK / Click to Enable TV Sound"** autoplay unlock gate.
- **Android TV D-Pad Navigation (`src/lib/dpad.ts`):** Spatial focus navigation across `[data-tv-focus]` elements via directional geometry scoring.
- **Mobile PWA (`src/lib/pwa.ts`, `public/manifest.webmanifest`):** Screen Wake Lock acquisition + visibility re-acquisition, `navigator.vibrate` patterns (`tap`, `turn`, `alert`, `win`), `touch-action: manipulation`, and safe-area padding.
- **Reusable Game Kit (`src/components/kit/`):** `TurnBanner`, `DiceWidget`, `CountdownRing`, `ResultPodium`, `VoteGrid`, `DrawCanvas`, `CardHand`.

---

## 5. Shipped 10-Game Catalog

| # | ID | Name | Players | Category | Key Mechanics & Security Notes |
|---|---|---|---|---|---|
| 1 | `ludo` | Ludo Royale | 2–4 | `board` | Canonical 15×15 52-cell track, opposite-corner 2P placement, `6`-deploy + bonus roll, triple-6 forfeit, safe stars, captures, auto-advance alarm |
| 2 | `chameleon` | Chameleon | 3–10 | `social` | 12×16 word grids; `secretWord` hidden from public & Chameleon; 1-word verbal clue turn order, voting, blind word-steal on catch |
| 3 | `snakes-ladders` | Snakes & Ladders | 2–8 | `board` | 10×10 boustrophedon board, 7 ladders + 7 snakes (28 unique endpoints), exact-finish bounce-back toggle, 6-bonus-roll toggle |
| 4 | `connect4` | Connect 4 | 2 | `board` | 7×6 gravity drop grid, 4-in-a-row detection with `winningCells`, draw handling, Best-of-1/3/5 series |
| 5 | `battleship` | Neon Battleship | 2 | `board` | Private 10×10 fleet placement (`AUTO_PLACE` + manual), `getPublicView` reveals only hits/misses/sunk ships (zero unhit ship leakage), optional Salvo mode |
| 6 | `uno` | Neon Flip (Uno) | 2–8 | `card` | 108-card deck, +2 stacking, Wild/+4 color modal, 2P Reverse-as-Skip, `CALL_UNO` + `CATCH_UNO` (+2 penalty); private hands isolated |
| 7 | `monopoly-deal` | Deal Tycoon | 2–5 | `card` | 66-card deck across 6 color sets, 3 plays/turn, `DEBT_DUE` asset/cash payment, `PENDING_ACTION` 25s `Just Say No` counter window; private hands isolated |
| 8 | `exploding-babes` | Exploding Babes | 2–5 | `card` | Exploding Kittens ruleset, 4s stackable `NOPE_WINDOW` alarm, `See the Future` private peek, `Defuse` bomb depth insert, Babe pair steals, PG-13 vs Spicy 18+ (`tvSafeCensor` TV bar), 6 custom PNG card illustrations |
| 9 | `codenames` | Codenames | 4–10 | `social` | Team setup + Spymaster promotion, 5×5 25-word grid; `getPublicView` strips unrevealed card roles; Spymaster-only `keyMap` |
| 10 | `fake-artist` | Fake Artist | 3–10 | `party` | 54 drawable subjects, 1-stroke-per-turn live SVG `DrawCanvas`, voting, text steal guess with fuzzy/typo matching; secret word hidden from Fake Artist |

---

## 6. Verification Run So Far
- **TypeScript + Production Bundle (`npm run build`):**
  - `tsc -p tsconfig.json --noEmit` + `tsc -p tsconfig.worker.json --noEmit` + `vite build`: **0 errors**, `dist/` built cleanly.
- **Unit Test Suite (`npm test`):**
  - `vitest run`: **10/10 test files passed, 62/62 tests passed** across all 10 engines (including deterministic RNG runs, hidden-state isolation assertions, timer transitions, force-skips, and player removal).
- **Local Worker + Durable Object WebSocket E2E (`wrangler dev`):**
  - Verified `POST /api/rooms`, 1 Host + 3 Player WebSockets on `/ws/:code`, `SELECT_GAME` (`chameleon`), `START_GAME`, `SAFE_NULL` public secret check, per-socket `privateState` role isolation, and Host `SFX_EVENTS` delivery.

---

## 7. Specific Areas Requested for Gemini Neon Vetting
1. **Concurrency & State Consistency in `RoomDO` (`worker/src/roomDo.ts`):** Any edge cases around Durable Object WebSocket Hibernation (`serializeAttachment` / `ctx.getWebSockets()`), simultaneous `GAME_ACTION` messages, or `alarm()` races with `RETURN_TO_LOBBY` / `KICK_PLAYER`?
2. **Engine Pureness & Edge Cases (`shared/games/*`):** Are there subtle rules edge cases, infinite loops, or soft-lock paths in multi-phase games (`monopoly-deal`, `exploding-babes`, `codenames`, `uno`)?
3. **Host/Controller UX & Android TV Reality:** Any missing safeguards for D-Pad focus traps, `WebSocket` reconnect storms on spotty Wi-Fi, or bundle/asset loading on mobile (e.g., lazy-loading game views vs single 743KB JS chunk)?
4. **Deployment Readiness (`wrangler.jsonc`):** Any Cloudflare Free vs Paid plan gotchas with `new_sqlite_classes`, WebSocket Hibernation limits, or custom domain routing (`party.anuraaggrao.com`)?
