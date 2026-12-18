export type ExplodingBabesEdition = 'pg13' | 'spicy18';
export type ExplodingBabesTheme = 'futuristic' | 'fantasy' | 'medieval';

export type CardType =
  | 'bomb'
  | 'imploding_babe'
  | 'defuse'
  | 'nope'
  | 'attack'
  | 'targeted_attack'
  | 'personal_attack'
  | 'skip'
  | 'super_skip'
  | 'reverse'
  | 'peek'
  | 'see_future_5'
  | 'alter_future_3'
  | 'shuffle'
  | 'favor'
  | 'draw_bottom'
  | 'swap_top_bottom'
  | 'bury'
  | 'catomic_bomb'
  | 'streaking_babe'
  | 'feral_babe'
  | 'babe_cyber'
  | 'babe_bunny'
  | 'babe_katana'
  | 'babe_neon';

export interface CardInstance {
  id: string;
  type: CardType;
  faceUp?: boolean;
}

export type DefuseDepth = 0 | 1 | 2 | 'random';

export type ExplodingBabesPhase =
  | 'TURN'
  | 'NOPE_WINDOW'
  | 'FAVOR_PICK'
  | 'DEFUSE_PENDING'
  | 'IMPLODING_PENDING'
  | 'BURY_PENDING'
  | 'ALTER_FUTURE_PENDING'
  | 'FINISHED';

export interface ExplodingBabesSettings {
  edition: ExplodingBabesEdition;
  artTheme: ExplodingBabesTheme;
  chaosPack: boolean;
  tvSafeCensor: boolean;
}

export type PendingActionType =
  | 'attack'
  | 'targeted_attack'
  | 'personal_attack'
  | 'skip'
  | 'super_skip'
  | 'reverse'
  | 'peek'
  | 'see_future_5'
  | 'alter_future_3'
  | 'shuffle'
  | 'favor'
  | 'draw_bottom'
  | 'swap_top_bottom'
  | 'bury'
  | 'catomic_bomb'
  | 'pair';

export interface PendingActionState {
  actorId: string;
  actionType: PendingActionType;
  displayCardType: CardType;
  consumedCardIds: string[];
  targetId?: string;
  noped: boolean;
  nopeCount: number;
}

export interface FavorState {
  requesterId: string;
  targetId: string;
}

export interface PeekState {
  playerId: string;
  cards: CardInstance[];
  version: number;
}

export interface GameEventBanner {
  id: number;
  text: string;
  tone: 'info' | 'danger' | 'success' | 'nope' | 'spicy';
}

export interface ExplodingBabesState {
  settings: ExplodingBabesSettings;
  phase: ExplodingBabesPhase;
  turnOrder: string[];
  direction: 1 | -1;
  eliminatedIds: string[];
  currentPlayerIndex: number;
  turnsRemaining: number;
  hands: Record<string, CardInstance[]>;
  drawPile: CardInstance[];
  discardPile: CardInstance[];
  pendingAction: PendingActionState | null;
  favorState: FavorState | null;
  defusePlayerId: string | null;
  activeBombCard: CardInstance | null;
  buryPlayerId: string | null;
  activeBuryCard: CardInstance | null;
  alterFuturePlayerId: string | null;
  alterFutureCards: CardInstance[] | null;
  peekState: PeekState | null;
  peekCounter: number;
  eventCounter: number;
  lastEvent: GameEventBanner;
  winners: string[] | null;
}

export interface PublicPendingAction {
  actorId: string;
  actionType: PendingActionType;
  displayCardType: CardType;
  targetId?: string;
  noped: boolean;
  nopeCount: number;
}

export interface ExplodingBabesPublicView {
  edition: ExplodingBabesEdition;
  artTheme: ExplodingBabesTheme;
  tvSafeCensor: boolean;
  phase: ExplodingBabesPhase;
  turnOrder: string[];
  direction: 1 | -1;
  eliminatedIds: string[];
  currentPlayerId: string;
  turnsRemaining: number;
  drawPileCount: number;
  bombsInDeckCount: number;
  topCardFaceUp: boolean;
  discardPileTop: CardInstance | null;
  discardCount: number;
  handCounts: Record<string, number>;
  pendingAction: PublicPendingAction | null;
  favorState: FavorState | null;
  defusePlayerId: string | null;
  buryPlayerId: string | null;
  alterFuturePlayerId: string | null;
  lastEvent: GameEventBanner;
  winners: string[] | null;
}

export interface ExplodingBabesPrivateView {
  myHand: CardInstance[];
  isAlive: boolean;
  isMyTurn: boolean;
  canDraw: boolean;
  canPlayCards: boolean;
  canPlayNope: boolean;
  mustDefuse: boolean;
  mustInsertImploding: boolean;
  mustBuryCard: CardInstance | null;
  mustAlterFutureCards: CardInstance[] | null;
  mustGiveFavor: boolean;
  peekTopThree: CardInstance[] | null;
  peekVersion: number;
}

export type ExplodingBabesAction =
  | { type: 'PLAY_CARD'; cardId: string; targetPlayerId?: string }
  | { type: 'PLAY_PAIR'; cardIds: [string, string]; targetPlayerId: string }
  | { type: 'PLAY_NOPE'; cardId: string }
  | { type: 'DRAW_CARD' }
  | { type: 'DEFUSE_BOMB'; cardId: string; depth: DefuseDepth }
  | { type: 'IMPLODING_INSERT'; depth: DefuseDepth }
  | { type: 'BURY_CARD'; depth: DefuseDepth }
  | { type: 'ALTER_FUTURE_REORDER'; orderedIds: string[] }
  | { type: 'GIVE_FAVOR_CARD'; cardId: string };

export type ArtTier = 'standard' | 'unclad';

export type ArtKey =
  | 'bomb'
  | 'imploding_babe'
  | 'catomic_bomb'
  | 'defuse'
  | 'nope'
  | 'attack'
  | 'targeted_attack'
  | 'personal_attack'
  | 'skip'
  | 'super_skip'
  | 'reverse'
  | 'peek'
  | 'see_future_5'
  | 'alter_future_3'
  | 'shuffle'
  | 'favor'
  | 'draw_bottom'
  | 'swap_top_bottom'
  | 'bury'
  | 'streaking_babe'
  | 'feral_babe'
  | 'babe_cyber'
  | 'babe_bunny'
  | 'babe_katana'
  | 'babe_neon'
  | 'spicy_babe';

export function getThemedArtUrl(
  artKey: ArtKey | undefined,
  theme: ExplodingBabesTheme,
  artTier: ArtTier = 'standard'
): string | undefined {
  if (!artKey) return undefined;
  if (artTier === 'unclad') {
    return `/cards/exploding-babes/${theme}/unclad/${artKey}.webp`;
  }
  return `/cards/exploding-babes/${theme}/${artKey}.webp`;
}

export interface CardDisplayMeta {
  type: CardType;
  badge: string;
  accentColor: string;
  artKey?: ArtKey;
  isBabe: boolean;
  isFeral?: boolean;
  pg13: {
    title: string;
    subtitle: string;
  };
  spicy18: {
    title: string;
    subtitle: string;
    censoredTitle: string;
    censorArtOnTv: boolean;
  };
}

export const CARD_METADATA: Record<CardType, CardDisplayMeta> = {
  bomb: {
    type: 'bomb',
    badge: 'DANGER',
    accentColor: '#fb7185',
    artKey: 'bomb',
    isBabe: false,
    pg13: {
      title: 'Exploding Heart',
      subtitle: 'Defuse immediately or get eliminated!'
    },
    spicy18: {
      title: 'Heartbreaker Bomb',
      subtitle: 'Defuse her fast or blow the whole night!',
      censoredTitle: 'Heartbreaker [REDACTED]',
      censorArtOnTv: false
    }
  },
  imploding_babe: {
    type: 'imploding_babe',
    badge: 'IMPLODE',
    accentColor: '#e11d48',
    artKey: 'imploding_babe',
    isBabe: false,
    pg13: {
      title: 'Imploding Babe',
      subtitle: '1st draw: put back face-up. 2nd draw: UNDEFUSABLE BOOM!'
    },
    spicy18: {
      title: 'Imploding Siren',
      subtitle: '1st draw: goes back face-up. 2nd draw: instant wipeout!',
      censoredTitle: 'Imploding [REDACTED]',
      censorArtOnTv: false
    }
  },
  defuse: {
    type: 'defuse',
    badge: 'DEFUSE',
    accentColor: '#34d399',
    artKey: 'defuse',
    isBabe: false,
    pg13: {
      title: 'Cool-Down Kit',
      subtitle: 'Neutralizes a Bomb & hides it back in the deck.'
    },
    spicy18: {
      title: 'Safe Word Kit',
      subtitle: 'Tames a Bomb & slides it back wherever you want.',
      censoredTitle: 'S*** Word Kit',
      censorArtOnTv: true
    }
  },
  nope: {
    type: 'nope',
    badge: 'INSTANT',
    accentColor: '#f43f5e',
    artKey: 'nope',
    isBabe: false,
    pg13: {
      title: 'NOPE!',
      subtitle: 'Cancel any action card within 4s (even another Nope!).'
    },
    spicy18: {
      title: 'HARD PASS!',
      subtitle: 'Block any action in 4s — even another Hard Pass!',
      censoredTitle: 'HARD [CENSORED]!',
      censorArtOnTv: true
    }
  },
  attack: {
    type: 'attack',
    badge: '2x TURN',
    accentColor: '#fb923c',
    artKey: 'attack',
    isBabe: false,
    pg13: {
      title: 'Attack 2x',
      subtitle: 'End turn without drawing; next player takes 2 turns!'
    },
    spicy18: {
      title: 'Dominate 2x',
      subtitle: 'Skip your draw & force the next player into 2 turns!',
      censoredTitle: 'D*******e 2x',
      censorArtOnTv: true
    }
  },
  targeted_attack: {
    type: 'targeted_attack',
    badge: 'TARGET 2x',
    accentColor: '#f97316',
    artKey: 'targeted_attack',
    isBabe: false,
    pg13: {
      title: 'Targeted Attack 2x',
      subtitle: 'Pick ANY opponent to take 2 turns in a row!'
    },
    spicy18: {
      title: 'Target Domination',
      subtitle: 'Choose ANY player to suffer 2 back-to-back turns!',
      censoredTitle: 'Target [REDACTED]',
      censorArtOnTv: true
    }
  },
  personal_attack: {
    type: 'personal_attack',
    badge: 'SELF 3x',
    accentColor: '#ea580c',
    artKey: 'personal_attack',
    isBabe: false,
    pg13: {
      title: 'Personal Attack 3x',
      subtitle: 'Take 3 turns in a row yourself!'
    },
    spicy18: {
      title: 'Self Torture 3x',
      subtitle: 'Brave move — take 3 straight turns yourself!',
      censoredTitle: 'Self [REDACTED] 3x',
      censorArtOnTv: false
    }
  },
  skip: {
    type: 'skip',
    badge: 'SKIP',
    accentColor: '#38bdf8',
    artKey: 'skip',
    isBabe: false,
    pg13: {
      title: 'Skip',
      subtitle: 'End your turn immediately without drawing a card.'
    },
    spicy18: {
      title: 'Ghosting Out',
      subtitle: 'Sneak out the back door without drawing a card.',
      censoredTitle: 'Ghosting Out',
      censorArtOnTv: false
    }
  },
  super_skip: {
    type: 'super_skip',
    badge: 'SUPER SKIP',
    accentColor: '#0ea5e9',
    artKey: 'super_skip',
    isBabe: false,
    pg13: {
      title: 'Super Skip',
      subtitle: 'End ALL stacked Attack turns immediately without drawing!'
    },
    spicy18: {
      title: 'Bail Completely',
      subtitle: 'Escape EVERY stacked turn right now without drawing!',
      censoredTitle: 'Bail Completely',
      censorArtOnTv: false
    }
  },
  reverse: {
    type: 'reverse',
    badge: 'REVERSE',
    accentColor: '#06b6d4',
    artKey: 'reverse',
    isBabe: false,
    pg13: {
      title: 'Reverse',
      subtitle: 'Flip turn direction and end your turn without drawing!'
    },
    spicy18: {
      title: 'Switch Roles',
      subtitle: 'Reverse the room order and skip your draw!',
      censoredTitle: 'Switch Roles',
      censorArtOnTv: false
    }
  },
  peek: {
    type: 'peek',
    badge: 'PEEK 3',
    accentColor: '#a78bfa',
    artKey: 'peek',
    isBabe: false,
    pg13: {
      title: 'See the Future 3x',
      subtitle: 'Privately inspect the top 3 cards of the draw pile.'
    },
    spicy18: {
      title: 'Peeping Tom 3x',
      subtitle: 'Steal a private peek at the top 3 cards in the deck.',
      censoredTitle: 'P****** Tom 3x',
      censorArtOnTv: true
    }
  },
  see_future_5: {
    type: 'see_future_5',
    badge: 'PEEK 5',
    accentColor: '#8b5cf6',
    artKey: 'see_future_5',
    isBabe: false,
    pg13: {
      title: 'See the Future 5x',
      subtitle: 'Privately inspect the top 5 cards of the draw pile!'
    },
    spicy18: {
      title: 'Voyeur Vision 5x',
      subtitle: 'Peek at the next 5 cards waiting in the deck!',
      censoredTitle: 'V***** Vision 5x',
      censorArtOnTv: true
    }
  },
  alter_future_3: {
    type: 'alter_future_3',
    badge: 'ALTER 3',
    accentColor: '#c084fc',
    artKey: 'alter_future_3',
    isBabe: false,
    pg13: {
      title: 'Alter the Future 3x',
      subtitle: 'Privately view AND rearrange the top 3 cards!'
    },
    spicy18: {
      title: 'Rig the Deck 3x',
      subtitle: 'Peek at the top 3 cards and stack them for your rival!',
      censoredTitle: 'Rig the Deck 3x',
      censorArtOnTv: false
    }
  },
  shuffle: {
    type: 'shuffle',
    badge: 'SHUFFLE',
    accentColor: '#22d3ee',
    artKey: 'shuffle',
    isBabe: false,
    pg13: {
      title: 'Shuffle',
      subtitle: 'Randomizes the entire draw pile right now.'
    },
    spicy18: {
      title: 'Spin the Bottle',
      subtitle: 'Shake up the whole draw pile and scramble the bombs.',
      censoredTitle: 'Spin the Bottle',
      censorArtOnTv: false
    }
  },
  favor: {
    type: 'favor',
    badge: 'STEAL 1',
    accentColor: '#fbbf24',
    artKey: 'favor',
    isBabe: false,
    pg13: {
      title: 'Favor',
      subtitle: 'Force a target player to hand over 1 card of their choice.'
    },
    spicy18: {
      title: 'Midnight Favor',
      subtitle: 'Make any player slip you 1 card from their hand.',
      censoredTitle: 'M******* Favor',
      censorArtOnTv: false
    }
  },
  draw_bottom: {
    type: 'draw_bottom',
    badge: 'BOTTOM',
    accentColor: '#14b8a6',
    artKey: 'draw_bottom',
    isBabe: false,
    pg13: {
      title: 'Draw From Bottom',
      subtitle: 'End your turn by drawing the very bottom card!'
    },
    spicy18: {
      title: 'Bottoms Up',
      subtitle: 'Dodging a top bomb? Draw from the bottom instead!',
      censoredTitle: 'Bottoms Up',
      censorArtOnTv: false
    }
  },
  swap_top_bottom: {
    type: 'swap_top_bottom',
    badge: 'SWAP',
    accentColor: '#2dd4bf',
    artKey: 'swap_top_bottom',
    isBabe: false,
    pg13: {
      title: 'Swap Top & Bottom',
      subtitle: 'Swap the top and bottom cards of the draw pile.'
    },
    spicy18: {
      title: 'Flip the Bed',
      subtitle: 'Swap the top and bottom cards without peeking!',
      censoredTitle: 'Flip the [CENSORED]',
      censorArtOnTv: false
    }
  },
  bury: {
    type: 'bury',
    badge: 'BURY',
    accentColor: '#818cf8',
    artKey: 'bury',
    isBabe: false,
    pg13: {
      title: 'Bury',
      subtitle: 'Draw the top card, peek at it, and bury it back in the deck!'
    },
    spicy18: {
      title: 'Deep Cover',
      subtitle: 'Draw the top card, check it out, and hide it anywhere!',
      censoredTitle: 'Deep Cover',
      censorArtOnTv: false
    }
  },
  catomic_bomb: {
    type: 'catomic_bomb',
    badge: 'NUKE TOP',
    accentColor: '#ef4444',
    artKey: 'catomic_bomb',
    isBabe: false,
    pg13: {
      title: 'Babe-omic Bomb',
      subtitle: 'Shuffle non-bombs, put ALL Bombs on TOP, and end turn!'
    },
    spicy18: {
      title: 'Nuclear Temptation',
      subtitle: 'Pull every Bomb to the VERY TOP of the deck & walk away!',
      censoredTitle: 'Nuclear [REDACTED]',
      censorArtOnTv: false
    }
  },
  streaking_babe: {
    type: 'streaking_babe',
    badge: 'PASSIVE',
    accentColor: '#f59e0b',
    artKey: 'streaking_babe',
    isBabe: false,
    pg13: {
      title: 'Streaking Babe',
      subtitle: 'Passive: Hold 1 Bomb safely in your hand without exploding!'
    },
    spicy18: {
      title: 'Streaking Siren',
      subtitle: 'Passive: Secretly hold 1 Bomb in hand without blowing up!',
      censoredTitle: 'S******* Siren',
      censorArtOnTv: true
    }
  },
  feral_babe: {
    type: 'feral_babe',
    badge: 'WILD PAIR',
    accentColor: '#d946ef',
    artKey: 'feral_babe',
    isBabe: true,
    isFeral: true,
    pg13: {
      title: 'Feral Babe',
      subtitle: 'Wildcard Babe! Pair with ANY Babe card to steal a card!'
    },
    spicy18: {
      title: 'Wild Siren',
      subtitle: 'Wildcard! Pair with ANY Babe in your hand to steal!',
      censoredTitle: 'Wild [CENSORED]',
      censorArtOnTv: true
    }
  },
  babe_cyber: {
    type: 'babe_cyber',
    badge: 'PAIR',
    accentColor: '#f472b6',
    artKey: 'babe_cyber',
    isBabe: true,
    pg13: {
      title: 'Cyber Idol',
      subtitle: 'Play 2 matching Cyber Idols (or +Feral) to steal!'
    },
    spicy18: {
      title: 'Cyber Siren',
      subtitle: 'Pair 2 Cyber Sirens to strip a random card from a rival!',
      censoredTitle: 'Cyber [CENSORED]',
      censorArtOnTv: true
    }
  },
  babe_bunny: {
    type: 'babe_bunny',
    badge: 'PAIR',
    accentColor: '#ec4899',
    artKey: 'babe_bunny',
    isBabe: true,
    pg13: {
      title: 'Arcade Bunny',
      subtitle: 'Play 2 matching Arcade Bunnies (or +Feral) to steal!'
    },
    spicy18: {
      title: 'Velvet Bunny',
      subtitle: 'Pair 2 Velvet Bunnies to swipe a random card from a rival!',
      censoredTitle: 'Velvet [CENSORED]',
      censorArtOnTv: true
    }
  },
  babe_katana: {
    type: 'babe_katana',
    badge: 'PAIR',
    accentColor: '#e879f9',
    artKey: 'babe_katana',
    isBabe: true,
    pg13: {
      title: 'Katana Valkyrie',
      subtitle: 'Play 2 matching Katana Valkyries (or +Feral) to steal!'
    },
    spicy18: {
      title: 'Leather Katana',
      subtitle: 'Pair 2 Leather Katanas to rob a random card from a rival!',
      censoredTitle: 'Leather [CENSORED]',
      censorArtOnTv: true
    }
  },
  babe_neon: {
    type: 'babe_neon',
    badge: 'PAIR',
    accentColor: '#c084fc',
    artKey: 'babe_neon',
    isBabe: true,
    pg13: {
      title: 'Neon DJ',
      subtitle: 'Play 2 matching Neon DJs (or +Feral) to steal!'
    },
    spicy18: {
      title: 'After-Hours Diva',
      subtitle: 'Pair 2 Divas to snatch a random card from a rival!',
      censoredTitle: 'After-Hours [CENSORED]',
      censorArtOnTv: true
    }
  }
};

export function getCardDisplay(
  type: CardType,
  edition: ExplodingBabesEdition,
  forTvCensored = false,
  artTheme: ExplodingBabesTheme = 'futuristic',
  artTier: ArtTier = 'standard'
): {
  title: string;
  subtitle: string;
  badge: string;
  accentColor: string;
  imageUrl?: string;
  fallbackImageUrl?: string;
  isBabe: boolean;
  isCensoredOnTv: boolean;
} {
  const meta = CARD_METADATA[type];
  const copy = edition === 'spicy18' ? meta.spicy18 : meta.pg13;
  const shouldCensor =
    edition === 'spicy18' && forTvCensored && meta.spicy18.censorArtOnTv;
  const standardUrl = getThemedArtUrl(meta.artKey, artTheme, 'standard');
  const activeUrl = getThemedArtUrl(meta.artKey, artTheme, artTier);
  return {
    title: shouldCensor ? meta.spicy18.censoredTitle : copy.title,
    subtitle: shouldCensor
      ? 'TV Safe Mode active — phones see uncensored!'
      : copy.subtitle,
    badge: meta.badge,
    accentColor: meta.accentColor,
    imageUrl: activeUrl,
    fallbackImageUrl: artTier === 'unclad' ? standardUrl : undefined,
    isBabe: meta.isBabe,
    isCensoredOnTv: shouldCensor
  };
}
