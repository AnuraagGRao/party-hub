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

export const COMING_SOON_GAMES: ComingSoonGameMeta[] = [
  {
    id: 'trivia-blitz',
    name: 'Trivia Blitz',
    tagline: 'Fast buzzer rounds across pop culture, tech, and chaos',
    description: 'Head-to-head speed trivia with streak multipliers, steal buzzers, and live TV leaderboard swings.',
    category: 'party',
    accentColor: '#facc15',
    minPlayers: 2,
    maxPlayers: 12,
    coverUrl: '/covers/trivia-blitz.webp'
  },
  {
    id: 'mafia',
    name: 'Mafia / Werewolf',
    tagline: 'Hidden roles, night actions, and daylight accusations',
    description: 'Classic social deduction guided automatically by the TV host with secret phone night phases.',
    category: 'social',
    accentColor: '#f43f5e',
    minPlayers: 5,
    maxPlayers: 12,
    coverUrl: '/covers/mafia.webp'
  },
  {
    id: 'wavelength',
    name: 'Wavelength',
    tagline: 'Dial in the exact spot on your psychic spectrum',
    description: 'One clue-giver drops a hint between two extremes while the room spins the dial to hit the bullseye.',
    category: 'social',
    accentColor: '#38bdf8',
    minPlayers: 2,
    maxPlayers: 10,
    coverUrl: '/covers/wavelength.webp'
  },
  {
    id: 'sketch-clash',
    name: 'Sketch Clash',
    tagline: 'Draw fast on your phone, fool the room, guess first',
    description: 'Multi-round speed drawing battles on the TV canvas with secret prompts, sabotage twists, and live guesses.',
    category: 'party',
    accentColor: '#c084fc',
    minPlayers: 3,
    maxPlayers: 10,
    coverUrl: '/covers/sketch-clash.webp'
  }
];

export function getGameCoverUrl(gameId: string): string {
  return `/covers/${gameId}.webp`;
}
