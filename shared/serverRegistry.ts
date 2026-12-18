import type { GameEngineModule } from './engine.ts';
import type { GameCatalogMeta } from './protocol.ts';
import { ludoEngine } from './games/ludo/engine.ts';
import { chameleonEngine } from './games/chameleon/engine.ts';
import { snakesLaddersEngine } from './games/snakes-ladders/engine.ts';
import { connect4Engine } from './games/connect4/engine.ts';
import { battleshipEngine } from './games/battleship/engine.ts';
import { unoEngine } from './games/uno/engine.ts';
import { monopolyDealEngine } from './games/monopoly-deal/engine.ts';
import { explodingBabesEngine } from './games/exploding-babes/engine.ts';
import { codenamesEngine } from './games/codenames/engine.ts';
import { fakeArtistEngine } from './games/fake-artist/engine.ts';
import { chessEngine } from './games/chess/engine.ts';
import { checkersEngine } from './games/checkers/engine.ts';
import { nineMensMorrisEngine } from './games/nine-mens-morris/engine.ts';
import { pegSolitaireEngine } from './games/peg-solitaire/engine.ts';
import { backgammonEngine } from './games/backgammon/engine.ts';
import { travelGameEngine } from './games/travel-game/engine.ts';
import { moneyGameEngine } from './games/money-game/engine.ts';
import { driveYourCarEngine } from './games/drive-your-car/engine.ts';
import { crossfireProtocolEngine } from './games/crossfire-protocol/engine.ts';
import { neonDriftArenaEngine } from './games/neon-drift-arena/engine.ts';
import { bombTagEngine } from './games/bomb-tag/engine.ts';
import { bladeClashEngine } from './games/blade-clash/engine.ts';
import { zombieSiegeEngine } from './games/zombie-siege/engine.ts';

export const DEFAULT_GAME_ID = 'ludo';

export const SERVER_ENGINES: Record<string, GameEngineModule> = {
  [ludoEngine.id]: ludoEngine,
  [chameleonEngine.id]: chameleonEngine,
  [snakesLaddersEngine.id]: snakesLaddersEngine,
  [connect4Engine.id]: connect4Engine,
  [battleshipEngine.id]: battleshipEngine,
  [unoEngine.id]: unoEngine,
  [monopolyDealEngine.id]: monopolyDealEngine,
  [explodingBabesEngine.id]: explodingBabesEngine,
  [codenamesEngine.id]: codenamesEngine,
  [fakeArtistEngine.id]: fakeArtistEngine,
  [chessEngine.id]: chessEngine,
  [checkersEngine.id]: checkersEngine,
  [nineMensMorrisEngine.id]: nineMensMorrisEngine,
  [pegSolitaireEngine.id]: pegSolitaireEngine,
  [backgammonEngine.id]: backgammonEngine,
  [travelGameEngine.id]: travelGameEngine,
  [moneyGameEngine.id]: moneyGameEngine,
  [driveYourCarEngine.id]: driveYourCarEngine,
  [crossfireProtocolEngine.id]: crossfireProtocolEngine,
  [neonDriftArenaEngine.id]: neonDriftArenaEngine,
  [bombTagEngine.id]: bombTagEngine,
  [bladeClashEngine.id]: bladeClashEngine,
  [zombieSiegeEngine.id]: zombieSiegeEngine
};

export function getEngine(gameId: string): GameEngineModule {
  return SERVER_ENGINES[gameId] ?? SERVER_ENGINES[DEFAULT_GAME_ID];
}

export const GAME_CATALOG: GameCatalogMeta[] = Object.values(SERVER_ENGINES).map((e) => ({
  id: e.id,
  name: e.name,
  tagline: e.tagline,
  description: e.description,
  category: e.category,
  accentColor: e.accentColor,
  minPlayers: e.minPlayers,
  maxPlayers: e.maxPlayers,
  defaultSettings: e.defaultSettings,
  settingsSchema: e.settingsSchema
}));
