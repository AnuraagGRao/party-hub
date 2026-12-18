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
  },
  {
    id: 'travel-game',
    name: 'Travel Game',
    tagline: 'Race across landmarks with bonus turns and detours',
    description: 'Roll-and-move globe-trotting adventure with shortcut flights, ticket cards, and surprise roadblocks.',
    category: 'board',
    accentColor: '#0ea5e9',
    minPlayers: 2,
    maxPlayers: 6,
    coverUrl: '/covers/travel-game.webp'
  },
  {
    id: 'money-game',
    name: 'Money Game',
    tagline: 'Buy properties, collect rent, bankrupt rivals',
    description: 'Classic board-based business tycoon game with dice laps, property deeds, rent, tax, and chance tiles.',
    category: 'board',
    accentColor: '#22c55e',
    minPlayers: 2,
    maxPlayers: 6,
    coverUrl: '/covers/money-game.webp'
  },
  {
    id: 'drive-your-car',
    name: 'Drive Your Car',
    tagline: 'Highway dice racer with overtakes and pit stops',
    description: 'Pick your lane, manage fuel and speed cards, dodge road hazards, and cross the finish line first.',
    category: 'board',
    accentColor: '#f97316',
    minPlayers: 2,
    maxPlayers: 4,
    coverUrl: '/covers/drive-your-car.webp'
  }
];

export function getGameCoverUrl(gameId: string): string {
  return `/covers/${gameId}.webp`;
}
