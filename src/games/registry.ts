import React, { lazy } from 'react';
import type { Player } from '../../shared/protocol.ts';
import { GAME_META_BY_ID, DEFAULT_GAME_ID } from '../../shared/catalog.ts';

export type ControllerLayoutMode = 'immersive' | 'wide';

export interface HostGameViewProps<TPublic = any> {
  state: TPublic;
  players: Player[];
  winners: string[] | null;
  alarmAt: number | null;
  strokePreview?: { playerId: string; color: string; points: { x: number; y: number }[] } | null;
  onExitToLobby: () => void;
}

export interface ControllerGameViewProps<
  TPublic = any,
  TPrivate = any,
  TAction = any
> {
  publicState: TPublic;
  privateState: TPrivate;
  me: Player;
  players: Player[];
  winners: string[] | null;
  isVip: boolean;
  alarmAt: number | null;
  dispatch: (action: TAction) => void;
  sendStrokePreview?: (points: { x: number; y: number }[]) => void;
  onSyncTvArt?: () => Promise<boolean>;
  onReturnToLobby: () => void;
}

export interface ClientGameEntry {
  id: string;
  name: string;
  accentColor: string;
  layoutMode: ControllerLayoutMode;
  HostView: React.LazyExoticComponent<React.FC<HostGameViewProps<any>>>;
  ControllerView: React.LazyExoticComponent<React.FC<ControllerGameViewProps<any, any, any>>>;
  preloadHost: () => Promise<unknown>;
  preloadController: () => Promise<unknown>;
}

function makeEntry(
  id: string,
  loadHost: () => Promise<{ default?: React.FC<any>; [key: string]: any }>,
  hostExportName: string,
  loadController: () => Promise<{ default?: React.FC<any>; [key: string]: any }>,
  controllerExportName: string,
  layoutMode: ControllerLayoutMode = 'wide'
): ClientGameEntry {
  const meta = GAME_META_BY_ID[id];
  return {
    id,
    name: meta.name,
    accentColor: meta.accentColor,
    layoutMode,
    HostView: lazy(async () => {
      const mod = await loadHost();
      return { default: mod.default ?? mod[hostExportName] };
    }),
    ControllerView: lazy(async () => {
      const mod = await loadController();
      return { default: mod.default ?? mod[controllerExportName] };
    }),
    preloadHost: loadHost,
    preloadController: loadController
  };
}

export const CLIENT_GAME_REGISTRY: Record<string, ClientGameEntry> = {
  ludo: makeEntry(
    'ludo',
    () => import('./ludo/HostView.tsx'),
    'LudoHostView',
    () => import('./ludo/ControllerView.tsx'),
    'LudoControllerView'
  ),
  chameleon: makeEntry(
    'chameleon',
    () => import('./chameleon/HostView.tsx'),
    'ChameleonHostView',
    () => import('./chameleon/ControllerView.tsx'),
    'ChameleonControllerView'
  ),
  'snakes-ladders': makeEntry(
    'snakes-ladders',
    () => import('./snakes-ladders/HostView.tsx'),
    'SnakesLaddersHostView',
    () => import('./snakes-ladders/ControllerView.tsx'),
    'SnakesLaddersControllerView'
  ),
  connect4: makeEntry(
    'connect4',
    () => import('./connect4/HostView.tsx'),
    'Connect4HostView',
    () => import('./connect4/ControllerView.tsx'),
    'Connect4ControllerView'
  ),
  battleship: makeEntry(
    'battleship',
    () => import('./battleship/HostView.tsx'),
    'BattleshipHostView',
    () => import('./battleship/ControllerView.tsx'),
    'BattleshipControllerView'
  ),
  uno: makeEntry(
    'uno',
    () => import('./uno/HostView.tsx'),
    'UnoHostView',
    () => import('./uno/ControllerView.tsx'),
    'UnoControllerView'
  ),
  'monopoly-deal': makeEntry(
    'monopoly-deal',
    () => import('./monopoly-deal/HostView.tsx'),
    'MonopolyDealHostView',
    () => import('./monopoly-deal/ControllerView.tsx'),
    'MonopolyDealControllerView'
  ),
  'exploding-babes': makeEntry(
    'exploding-babes',
    () => import('./exploding-babes/HostView.tsx'),
    'ExplodingBabesHostView',
    () => import('./exploding-babes/ControllerView.tsx'),
    'ExplodingBabesControllerView'
  ),
  codenames: makeEntry(
    'codenames',
    () => import('./codenames/HostView.tsx'),
    'CodenamesHostView',
    () => import('./codenames/ControllerView.tsx'),
    'CodenamesControllerView'
  ),
  'fake-artist': makeEntry(
    'fake-artist',
    () => import('./fake-artist/HostView.tsx'),
    'FakeArtistHostView',
    () => import('./fake-artist/ControllerView.tsx'),
    'FakeArtistControllerView'
  ),
  chess: makeEntry(
    'chess',
    () => import('./chess/HostView.tsx'),
    'ChessHostView',
    () => import('./chess/ControllerView.tsx'),
    'ChessControllerView'
  ),
  checkers: makeEntry(
    'checkers',
    () => import('./checkers/HostView.tsx'),
    'CheckersHostView',
    () => import('./checkers/ControllerView.tsx'),
    'CheckersControllerView'
  ),
  'nine-mens-morris': makeEntry(
    'nine-mens-morris',
    () => import('./nine-mens-morris/HostView.tsx'),
    'MorrisHostView',
    () => import('./nine-mens-morris/ControllerView.tsx'),
    'MorrisControllerView'
  ),
  'peg-solitaire': makeEntry(
    'peg-solitaire',
    () => import('./peg-solitaire/HostView.tsx'),
    'PegSolitaireHostView',
    () => import('./peg-solitaire/ControllerView.tsx'),
    'PegSolitaireControllerView'
  ),
  backgammon: makeEntry(
    'backgammon',
    () => import('./backgammon/HostView.tsx'),
    'BackgammonHostView',
    () => import('./backgammon/ControllerView.tsx'),
    'BackgammonControllerView'
  ),
  'travel-game': makeEntry(
    'travel-game',
    () => import('./travel-game/HostView.tsx'),
    'TravelGameHostView',
    () => import('./travel-game/ControllerView.tsx'),
    'TravelGameControllerView'
  ),
  'money-game': makeEntry(
    'money-game',
    () => import('./money-game/HostView.tsx'),
    'MoneyGameHostView',
    () => import('./money-game/ControllerView.tsx'),
    'MoneyGameControllerView'
  ),
  'drive-your-car': makeEntry(
    'drive-your-car',
    () => import('./drive-your-car/HostView.tsx'),
    'DriveYourCarHostView',
    () => import('./drive-your-car/ControllerView.tsx'),
    'DriveYourCarControllerView'
  ),
  'crossfire-protocol': makeEntry(
    'crossfire-protocol',
    () => import('./crossfire-protocol/HostView.tsx'),
    'CrossfireProtocolHostView',
    () => import('./crossfire-protocol/ControllerView.tsx'),
    'CrossfireProtocolControllerView',
    'immersive'
  ),
  'neon-drift-arena': makeEntry(
    'neon-drift-arena',
    () => import('./neon-drift-arena/HostView.tsx'),
    'NeonDriftArenaHostView',
    () => import('./neon-drift-arena/ControllerView.tsx'),
    'NeonDriftArenaControllerView',
    'immersive'
  ),
  'bomb-tag': makeEntry(
    'bomb-tag',
    () => import('./bomb-tag/HostView.tsx'),
    'BombTagHostView',
    () => import('./bomb-tag/ControllerView.tsx'),
    'BombTagControllerView',
    'immersive'
  ),
  'blade-clash': makeEntry(
    'blade-clash',
    () => import('./blade-clash/HostView.tsx'),
    'BladeClashHostView',
    () => import('./blade-clash/ControllerView.tsx'),
    'BladeClashControllerView',
    'immersive'
  ),
  'zombie-siege': makeEntry(
    'zombie-siege',
    () => import('./zombie-siege/HostView.tsx'),
    'ZombieSiegeHostView',
    () => import('./zombie-siege/ControllerView.tsx'),
    'ZombieSiegeControllerView',
    'immersive'
  )
};

export function getGameUI(gameId: string): ClientGameEntry {
  return CLIENT_GAME_REGISTRY[gameId] ?? CLIENT_GAME_REGISTRY[DEFAULT_GAME_ID];
}

export function preloadGameUI(gameId: string, role: 'host' | 'controller') {
  const entry = getGameUI(gameId);
  if (role === 'host') entry.preloadHost().catch(() => {});
  else entry.preloadController().catch(() => {});
}
