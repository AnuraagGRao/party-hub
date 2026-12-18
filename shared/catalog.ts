import type { GameCatalogMeta } from './protocol.ts';

export const DEFAULT_GAME_ID = "ludo";

export const GAME_CATALOG: GameCatalogMeta[] = [
  {
    "id": "ludo",
    "name": "Ludo Royale",
    "tagline": "Move your tokens around the board",
    "description": "Roll to move tokens onto the board, capture other tokens for extra rolls, and move all four of your tokens to the center to win.",
    "category": "board",
    "accentColor": "#22d3ee",
    "minPlayers": 2,
    "maxPlayers": 4,
    "defaultSettings": {
      "quickStart": false,
      "tripleSixForfeit": true
    },
    "settingsSchema": [
      {
        "key": "quickStart",
        "label": "Quick Start (1 token on board)",
        "type": "boolean"
      },
      {
        "key": "tripleSixForfeit",
        "label": "Three 6s forfeit turn",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "chameleon",
    "name": "Chameleon",
    "tagline": "Give clues and identify the Chameleon",
    "description": "Most players receive a secret word. The Chameleon does not and must infer it from the clues. Vote to identify the Chameleon.",
    "category": "social",
    "accentColor": "#a855f7",
    "minPlayers": 3,
    "maxPlayers": 10,
    "defaultSettings": {
      "roundsToWin": 5,
      "voteSeconds": 45
    },
    "settingsSchema": [
      {
        "key": "roundsToWin",
        "label": "Points to Win",
        "type": "select",
        "options": [
          {
            "label": "Quick (3 pts)",
            "value": 3
          },
          {
            "label": "Standard (5 pts)",
            "value": 5
          },
          {
            "label": "Party Marathon (8 pts)",
            "value": 8
          }
        ]
      },
      {
        "key": "voteSeconds",
        "label": "Vote Timer",
        "type": "select",
        "options": [
          {
            "label": "30 sec",
            "value": 30
          },
          {
            "label": "45 sec",
            "value": 45
          },
          {
            "label": "60 sec",
            "value": 60
          }
        ]
      }
    ]
  },
  {
    "id": "snakes-ladders",
    "name": "Snakes & Ladders",
    "tagline": "Move up ladders and down snakes",
    "description": "Roll to move from square 1 to 100. Ladders move you forward, and snakes send you back.",
    "category": "board",
    "accentColor": "#10b981",
    "minPlayers": 2,
    "maxPlayers": 8,
    "defaultSettings": {
      "exactFinish": true,
      "sixBonusRoll": true
    },
    "settingsSchema": [
      {
        "key": "exactFinish",
        "label": "Exact Finish (Bounce back on overshoot)",
        "type": "boolean"
      },
      {
        "key": "sixBonusRoll",
        "label": "Rolling 6 Grants Bonus Roll",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "connect4",
    "name": "Connect 4",
    "tagline": "Connect four discs in a row",
    "description": "Take turns dropping discs into a 7×6 grid. Connect four horizontally, vertically, or diagonally to win.",
    "category": "board",
    "accentColor": "#fbbf24",
    "minPlayers": 2,
    "maxPlayers": 2,
    "defaultSettings": {
      "bestOf": 3
    },
    "settingsSchema": [
      {
        "key": "bestOf",
        "label": "Series Length",
        "type": "select",
        "options": [
          {
            "label": "Single Game",
            "value": 1
          },
          {
            "label": "Best of 3",
            "value": 3
          },
          {
            "label": "Best of 5",
            "value": 5
          }
        ]
      }
    ]
  },
  {
    "id": "battleship",
    "name": "Neon Battleship",
    "tagline": "Find and sink the other fleet",
    "description": "Place five ships on your board, then take turns calling coordinates to find and sink your opponent’s fleet.",
    "category": "board",
    "accentColor": "#38bdf8",
    "minPlayers": 2,
    "maxPlayers": 2,
    "defaultSettings": {
      "salvoMode": false
    },
    "settingsSchema": [
      {
        "key": "salvoMode",
        "label": "Salvo Mode (Keep Turn on Hit)",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "uno",
    "name": "Neon Flip (Uno)",
    "tagline": "Match cards and call UNO",
    "description": "Match the color or number on the discard pile. Play action cards, and call UNO when you have one card left.",
    "category": "card",
    "accentColor": "#f43f5e",
    "minPlayers": 2,
    "maxPlayers": 8,
    "defaultSettings": {
      "stackDrawCards": true,
      "drawUntilPlayable": false
    },
    "settingsSchema": [
      {
        "key": "stackDrawCards",
        "label": "Stack +2 Draw Cards",
        "type": "boolean"
      },
      {
        "key": "drawUntilPlayable",
        "label": "Draw Until Playable",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "monopoly-deal",
    "name": "Deal Tycoon (Monopoly Deal)",
    "tagline": "Collect property sets and charge rent",
    "description": "Draw cards, play up to three cards per turn, collect property sets, charge rent, and use action cards.",
    "category": "card",
    "accentColor": "#34d399",
    "minPlayers": 2,
    "maxPlayers": 5,
    "defaultSettings": {
      "setsToWin": 3
    },
    "settingsSchema": [
      {
        "key": "setsToWin",
        "label": "Sets to Win",
        "type": "select",
        "options": [
          {
            "label": "Fast (2 Sets)",
            "value": 2
          },
          {
            "label": "Standard (3 Sets)",
            "value": 3
          }
        ]
      }
    ]
  },
  {
    "id": "exploding-babes",
    "name": "Exploding Babes",
    "tagline": "Avoid the bomb and stay in the game",
    "description": "Draw cards, play actions, and defuse a bomb if you draw one. Use Nope cards to cancel actions.",
    "category": "card",
    "accentColor": "#f472b6",
    "minPlayers": 2,
    "maxPlayers": 5,
    "defaultSettings": {
      "edition": "pg13",
      "artTheme": "futuristic",
      "chaosPack": true,
      "tvSafeCensor": true
    },
    "settingsSchema": [
      {
        "key": "artTheme",
        "label": "Card Art Theme",
        "type": "select",
        "options": [
          {
            "label": "Cyberpunk Arcade",
            "value": "futuristic"
          },
          {
            "label": "Arcane Fantasy",
            "value": "fantasy"
          },
          {
            "label": "Medieval Steel",
            "value": "medieval"
          }
        ]
      },
      {
        "key": "edition",
        "label": "Edition",
        "type": "select",
        "options": [
          {
            "label": "PG-13 Waifu Arcade",
            "value": "pg13"
          },
          {
            "label": "Spicy 18+ After-Hours",
            "value": "spicy18"
          }
        ]
      },
      {
        "key": "chaosPack",
        "label": "Chaos Expansion (Imploding, Bury, Alter Future, Feral)",
        "type": "boolean"
      },
      {
        "key": "tvSafeCensor",
        "label": "TV Safe Censor Bar",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "codenames",
    "name": "Codenames",
    "tagline": "Give clues to find your team’s words",
    "description": "Two teams take turns giving one-word clues and guessing words on the board. Avoid the other team’s words, bystanders, and the assassin.",
    "category": "social",
    "accentColor": "#fb7185",
    "minPlayers": 4,
    "maxPlayers": 10,
    "defaultSettings": {
      "clueSeconds": 0
    },
    "settingsSchema": [
      {
        "key": "clueSeconds",
        "label": "Clue Timer",
        "type": "select",
        "options": [
          {
            "label": "Unlimited",
            "value": 0
          },
          {
            "label": "60 seconds",
            "value": 60
          },
          {
            "label": "90 seconds",
            "value": 90
          }
        ]
      }
    ]
  },
  {
    "id": "fake-artist",
    "name": "Fake Artist",
    "tagline": "Draw together and find the impostor",
    "description": "Players add one stroke each to draw a hidden subject. The Fake Artist knows only the category and tries to blend in. Vote to identify them.",
    "category": "party",
    "accentColor": "#a3e635",
    "minPlayers": 3,
    "maxPlayers": 10,
    "defaultSettings": {
      "strokeRounds": 2,
      "roundsToWin": 3
    },
    "settingsSchema": [
      {
        "key": "strokeRounds",
        "label": "Drawing Passes",
        "type": "select",
        "options": [
          {
            "label": "1 Round",
            "value": 1
          },
          {
            "label": "2 Rounds",
            "value": 2
          }
        ]
      },
      {
        "key": "roundsToWin",
        "label": "Points to Win",
        "type": "select",
        "options": [
          {
            "label": "3 pts",
            "value": 3
          },
          {
            "label": "5 pts",
            "value": 5
          }
        ]
      }
    ]
  },
  {
    "id": "chess",
    "name": "Chess",
    "tagline": "Classic 8×8 or 4-Player 14×14 Cross",
    "description": "2 players launch classic 8×8 Chess; 3–4 players unlock the 14×14 Four-Player Cross board with FFA or 2v2 Teams, dead-grey checkmate blockers, and legal-move hints.",
    "category": "board",
    "accentColor": "#eab308",
    "minPlayers": 2,
    "maxPlayers": 4,
    "defaultSettings": {
      "highlightLegal": true,
      "fourPlayerMode": "ffa"
    },
    "settingsSchema": [
      {
        "key": "highlightLegal",
        "label": "Show Legal Moves on Phone",
        "type": "boolean"
      },
      {
        "key": "fourPlayerMode",
        "label": "4-Player Mode (3–4P)",
        "type": "select",
        "options": [
          {
            "label": "Free-For-All (Last King Standing)",
            "value": "ffa"
          },
          {
            "label": "2v2 Teams (Opposite Allies)",
            "value": "teams"
          }
        ]
      }
    ]
  },
  {
    "id": "checkers",
    "name": "Checkers",
    "tagline": "Jump, capture chains, and crown kings",
    "description": "Classic 8×8 Draughts with forced capture jumps, multi-jump combos, and king promotion on the far row.",
    "category": "board",
    "accentColor": "#f43f5e",
    "minPlayers": 2,
    "maxPlayers": 2,
    "defaultSettings": {
      "forcedCapture": true
    },
    "settingsSchema": [
      {
        "key": "forcedCapture",
        "label": "Forced Capture Rule",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "nine-mens-morris",
    "name": "Nine Men's Morris",
    "tagline": "Form mills of 3 to capture opponent pieces",
    "description": "Ancient 24-node strategy duel: place 9 pieces, slide along lines, fly at 3 pieces, and remove enemies whenever you complete a mill.",
    "category": "board",
    "accentColor": "#d97706",
    "minPlayers": 2,
    "maxPlayers": 2,
    "defaultSettings": {
      "allowFlying": true
    },
    "settingsSchema": [
      {
        "key": "allowFlying",
        "label": "Flying at 3 Pieces",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "peg-solitaire",
    "name": "Peg Solitaire (Brainvita)",
    "tagline": "Jump pegs to leave just 1 in the center",
    "description": "The classic 33-hole Brainvita cross board. Play solo or race friends side-by-side on the TV — fewest pegs left wins!",
    "category": "board",
    "accentColor": "#14b8a6",
    "minPlayers": 1,
    "maxPlayers": 4,
    "defaultSettings": {
      "mode": "classic"
    },
    "settingsSchema": []
  },
  {
    "id": "backgammon",
    "name": "Backgammon",
    "tagline": "Roll dice, hit blots, and bear off first",
    "description": "Classic 24-point Backgammon with doubles (4 moves), bar re-entry, blotting, and bearing off all 15 checkers.",
    "category": "board",
    "accentColor": "#a855f7",
    "minPlayers": 2,
    "maxPlayers": 2,
    "defaultSettings": {
      "doublesBonus": true
    },
    "settingsSchema": []
  },
  {
    "id": "travel-game",
    "name": "Travel Game",
    "tagline": "Race across landmarks with flights & detours",
    "description": "Roll across a 40-tile world map packed with flight shortcuts, passport landmarks, boost tickets, and customs detours.",
    "category": "board",
    "accentColor": "#0ea5e9",
    "minPlayers": 2,
    "maxPlayers": 6,
    "defaultSettings": {
      "exactFinish": false
    },
    "settingsSchema": [
      {
        "key": "exactFinish",
        "label": "Require Exact Roll to Finish",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "money-game",
    "name": "Money Game",
    "tagline": "Buy properties, collect rent, bankrupt rivals",
    "description": "Fast 24-tile board business tycoon: pass GO for cash, snag color monopolies, upgrade properties, collect Free Lot pots, and finish richest.",
    "category": "board",
    "accentColor": "#22c55e",
    "minPlayers": 2,
    "maxPlayers": 6,
    "defaultSettings": {
      "maxRounds": 16
    },
    "settingsSchema": [
      {
        "key": "maxRounds",
        "label": "Round Limit",
        "type": "select",
        "options": [
          {
            "label": "Quick (12 rounds)",
            "value": 12
          },
          {
            "label": "Classic (16 rounds)",
            "value": 16
          },
          {
            "label": "Long (24 rounds)",
            "value": 24
          }
        ]
      }
    ]
  },
  {
    "id": "drive-your-car",
    "name": "Drive Your Car",
    "tagline": "3-lane highway dice racer with turbo & hazards",
    "description": "Pick your lane, manage fuel cans for +2 Turbo boosts, dodge oil slicks and cones, bump rivals back, and cross the checkered flag first.",
    "category": "board",
    "accentColor": "#f97316",
    "minPlayers": 2,
    "maxPlayers": 4,
    "defaultSettings": {
      "hazardsEnabled": true
    },
    "settingsSchema": [
      {
        "key": "hazardsEnabled",
        "label": "Road Hazards (Cones & Oil)",
        "type": "boolean"
      }
    ]
  },
  {
    "id": "crossfire-protocol",
    "name": "Crossfire Protocol",
    "tagline": "2.5D tactical raycaster deathmatch",
    "description": "Pick a loadout, storm the courtyard, and win the firefight. First operative to the elimination limit takes the match.",
    "category": "party",
    "accentColor": "#ef4444",
    "minPlayers": 2,
    "maxPlayers": 6,
    "defaultSettings": {
      "scoreLimit": 10,
      "mapRotateKills": 10
    },
    "settingsSchema": [
      {
        "key": "scoreLimit",
        "label": "Kills to Win",
        "type": "number",
        "min": 3,
        "max": 30
      },
      {
        "key": "mapRotateKills",
        "label": "Map Rotate (Kills)",
        "type": "number",
        "min": 0,
        "max": 30
      }
    ]
  },
  {
    "id": "neon-drift-arena",
    "name": "Neon Drift Arena",
    "tagline": "Top-down bumper sumo showdown",
    "description": "Drift, boost-ram rivals and shove them past the pulsing plasma ring. The arena shrinks — be the last drifter standing.",
    "category": "party",
    "accentColor": "#06b6d4",
    "minPlayers": 2,
    "maxPlayers": 6,
    "defaultSettings": {
      "roundsToWin": 3
    },
    "settingsSchema": [
      {
        "key": "roundsToWin",
        "label": "Rounds to Win",
        "type": "number",
        "min": 1,
        "max": 7
      }
    ]
  },
  {
    "id": "bomb-tag",
    "name": "Bomb Tag",
    "tagline": "Fast hot-potato plasma core arena",
    "description": "Grab the ticking plasma core, dash around four bumper pillars, tag rivals before the fuse hits zero, and be the last survivor standing.",
    "category": "party",
    "accentColor": "#f97316",
    "minPlayers": 2,
    "maxPlayers": 8,
    "defaultSettings": {
      "fuseSteps": 14
    },
    "settingsSchema": [
      {
        "key": "fuseSteps",
        "label": "Fuse Steps",
        "type": "number",
        "min": 2,
        "max": 40
      }
    ]
  },
  {
    "id": "blade-clash",
    "name": "Blade Clash",
    "tagline": "High-speed reaction duel in a neon ring",
    "description": "Lock a stance in secret and watch the clash resolve: LIGHT interrupts HEAVY, HEAVY breaks PARRY, PARRY counters LIGHT, and DASH evades for stamina. First to 3 KOs wins while challengers queue up for winner-stays-on duels.",
    "category": "party",
    "accentColor": "#a855f7",
    "minPlayers": 2,
    "maxPlayers": 6,
    "defaultSettings": {
      "startHp": 100
    },
    "settingsSchema": [
      {
        "key": "startHp",
        "label": "Starting HP",
        "type": "number",
        "min": 50,
        "max": 150
      }
    ]
  },
  {
    "id": "zombie-siege",
    "name": "Zombie Siege",
    "tagline": "Brutalist co-op wave survival with roguelite drafts",
    "description": "Hold the barricade against escalating lanes of Shamblers, Skitters, Lopes, and Juggernauts. Shoot for headshots or cripple legs, reload, repair the wall, ascend your weapon at the Altar, roll the Mystery Box, and draft roguelite perks between waves.",
    "category": "party",
    "accentColor": "#84cc16",
    "minPlayers": 1,
    "maxPlayers": 6,
    "defaultSettings": {
      "startBarricade": 100
    },
    "settingsSchema": [
      {
        "key": "startBarricade",
        "label": "Starting Barricade",
        "type": "number",
        "min": 80,
        "max": 150
      }
    ]
  }
];

export const GAME_META_BY_ID: Record<string, GameCatalogMeta> = Object.fromEntries(
  GAME_CATALOG.map((g) => [g.id, g])
);
