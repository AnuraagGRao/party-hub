export interface ComingSoonGameMeta {
  id: string;
  name: string;
  tagline: string;
  description: string;
  category: 'party' | 'social' | 'board' | 'card';
  accentColor: string;
  minPlayers: number;
  maxPlayers: number;
  coverUrl: string;
}

export const COMING_SOON_GAMES: ComingSoonGameMeta[] = [];

export function getGameCoverUrl(gameId: string): string {
  return `/covers/${gameId}.webp`;
}
