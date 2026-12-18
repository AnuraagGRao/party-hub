import React, { useEffect, useRef } from 'react';
import { BookOpen, Trophy, Users, X } from 'lucide-react';
import { GAME_CATALOG } from '../../../shared/catalog.ts';
import { getGameCoverUrl } from '../../../shared/comingSoon.ts';

interface HowToPlayGuide {
  goal: string;
  steps: string[];
  tips?: string;
}

const GAME_GUIDES: Record<string, HowToPlayGuide> = {
  ludo: {
    goal: 'Race all 4 of your pawns around the board and into the center crown triangle before anyone else.',
    steps: [
      'Roll a 6 to bring a pawn out of your home yard onto your colored start square.',
      'Each roll moves one pawn clockwise; rolling a 6 earns a bonus roll (3 sixes in a row forfeits the turn).',
      'Land on an opponent outside a star safe square to send them back to their yard.',
      'Exact roll is required to step onto the center crown home slot.'
    ]
  },
  'snakes-ladders': {
    goal: 'Be the first player to reach tile 100.',
    steps: [
      'Tap Roll on your phone when it is your turn to climb up the numbered board.',
      'Land on the bottom of a ladder to zip straight up to the top.',
      'Land on a snake head to slide all the way down to its tail.'
    ]
  },
  connect4: {
    goal: 'Connect 4 of your discs horizontally, vertically, or diagonally before your opponent.',
    steps: [
      'Pick a column (1–7) on your phone to drop your disc to the lowest open slot.',
      'Block your opponent’s three-in-a-row threats while building double-threat setups.',
      'First to 4 in a row wins the round.'
    ]
  },
  battleship: {
    goal: 'Sink all 5 of your opponent’s hidden ships before they sink yours.',
    steps: [
      'Place or randomize your 5 ships on your phone’s private 10×10 fleet grid and tap Ready.',
      'On your turn, tap a square on the enemy radar to fire a salvo.',
      'Red hits mark damaged hull tiles; sunk ships reveal their hull silhouette on the TV.'
    ]
  },
  uno: {
    goal: 'Empty your hand first by matching color, number, or symbol.',
    steps: [
      'Play a card matching the top discard color, value, or play a Wild.',
      'Use Skip, Reverse, Draw +2, and Wild +4 to trip up the next player.',
      'Draw a card if you have no playable match. First player with 0 cards wins.'
    ]
  },
  'monopoly-deal': {
    goal: 'Collect 3 complete property color sets before any rival.',
    steps: [
      'Each turn draw 2 cards and play up to 3 cards into your bank, property area, or as actions.',
      'Charge rent, demand birthdays, steal properties with Sly Deal / Deal Breaker, or cancel with Just Say No.',
      'End your turn with 7 cards or fewer in hand.'
    ]
  },
  'exploding-babes': {
    goal: 'Be the last player still standing without exploding.',
    steps: [
      'Play as many action cards (or matching Babe pairs to steal) as you want, then draw 1 card to end your turn.',
      'Draw a Bomb? Play a Defuse card to survive and secretly tuck the Bomb back anywhere in the deck.',
      'Anyone can slam NOPE within 4 seconds to cancel an action card — or counter-NOPE a NOPE!'
    ],
    tips: 'Tap any card in your hand or on the TV discard pile to inspect the full artwork.'
  },
  codenames: {
    goal: 'Lead your team to uncover all of your secret agents before the rivals — without touching the Assassin.',
    steps: [
      'Spymasters see the secret keycard on their phone and give a 1-word clue + number.',
      'Operatives tap matching codename cards on the TV grid to reveal them.',
      'Hitting your color lets you keep guessing; hitting neutral/enemy ends the turn; hitting the Assassin loses instantly.'
    ]
  },
  chameleon: {
    goal: 'Citizens catch the Chameleon; the Chameleon blends in or guesses the secret word.',
    steps: [
      'Everyone gets the secret word on their phone except the hidden Chameleon.',
      'Take turns saying a single subtle clue word related to the topic.',
      'Vote on who is faking it. If caught, the Chameleon gets one final shot to guess the secret word.'
    ]
  },
  'fake-artist': {
    goal: 'Draw the secret prompt together on the TV canvas and unmask the Fake Artist.',
    steps: [
      'All real artists see the secret prompt; the Fake Artist only sees the category.',
      'Each player draws 1 continuous stroke per round (2 rounds total) from their phone.',
      'Vote for the Fake Artist — if caught, they can steal victory by guessing the exact prompt.'
    ]
  },
  chess: {
    goal: '2P: Checkmate the enemy king on 8×8. 3–4P: Last king standing (FFA) or eliminate both enemies (2v2 Teams) on 14×14.',
    steps: [
      'Tap a piece on your phone to reveal legal moves (highlighted in green).',
      'Supports castling, pawn promotion (rank 8), and en passant (2P).',
      'In 4-Player Chess (3–4P, auto-bot fills Seat 4 on 3P), checkmated players freeze in dead grey and become capturable obstacles.'
    ],
    tips: 'On phones in 4-Player Chess, your army rotates to the bottom and you can tap Zoom to pan cleanly.'
  },
  checkers: {
    goal: 'Capture every opponent piece or leave them with no legal moves.',
    steps: [
      'Move diagonally forward one dark square at a time.',
      'Captures are mandatory — chain multi-jumps in one turn whenever another capture opens up.',
      'Reach the far back row to crown a King, which moves and jumps backward too.'
    ]
  },
  'nine-mens-morris': {
    goal: 'Reduce your opponent to 2 stones or block all of their legal moves.',
    steps: [
      'PLACE phase: alternate placing 9 stones onto any empty intersection.',
      'Form 3 in a row (a mill) to remove any unprotected opponent stone.',
      'MOVE phase: slide along lines to adjacent nodes. Down to 3 stones? You can FLY to any empty spot!'
    ]
  },
  'peg-solitaire': {
    goal: 'Finish with the fewest pegs left on your 33-hole Brainvita cross board (ideally 1 in the center!).',
    steps: [
      'Tap a peg and jump orthogonally over an adjacent peg into an empty hole.',
      'The jumped peg is removed immediately.',
      'Play solo or race up to 4 players side-by-side — click Finish Run when ready or out of moves.'
    ]
  },
  backgammon: {
    goal: 'Move all 15 of your checkers into your home board and bear them off before your opponent.',
    steps: [
      'Roll two dice each turn (doubles grant 4 moves!).',
      'Land on a lone enemy blot to send them to the center Bar — hit players must re-enter before moving anything else.',
      'Once all 15 checkers are in your home quadrant, bear them off past the edge to win.'
    ]
  },
  'travel-game': {
    goal: 'Race around the 40-stop world map and reach World Summit first.',
    steps: [
      'Roll the die to travel across landmarks, collecting Passport Stamps along the way.',
      'Land on Air Gates to take dashed Flight Shortcuts straight ahead.',
      'Save +2 Boost Tickets to push further or clear Customs Detours without skipping a turn.'
    ]
  },
  'money-game': {
    goal: 'Bankrupt your rivals or hold the highest Net Worth when the final round ends.',
    steps: [
      'Roll two dice around the 24-tile loop and earn +$200 every time you pass START.',
      'Buy unowned deeds, collect double rent on full color sets, and upgrade owned tiles up to Lv.3.',
      'Taxes and audit fees feed the Free Lot pot — land on it to scoop the entire jackpot!'
    ]
  },
  'drive-your-car': {
    goal: 'Pilot your car down the 3-lane highway and cross the checkered flag first.',
    steps: [
      'Check the 6-tile road radar on your phone and pick TOP, MID, or BOT lane.',
      'Toggle Turbo (+2 spaces, costs 1 Fuel) before hitting FLOOR IT! to surge ahead.',
      'Grab Fuel (+2), Pit Stops (+3 Fuel), and Boost Pads (+3), dodge Hazards (-2), and bump rivals back 1 space!'
    ]
  },
  'crossfire-protocol': {
    goal: 'Eliminate rival operatives until you reach the kill limit first.',
    steps: [
      'Pick a loadout — Assault Rifle, Shotgun, Rapid SMG, or Long-Range Sniper — on your phone.',
      'Move with the joystick and aim/fire at enemies on the TV raycaster arena.',
      'Reload when your magazine runs dry, use cover, and tap Respawn after being eliminated.'
    ],
    tips: 'Shotgun dominates close corners, Sniper owns long lanes, and SMG shreds at mid-range.'
  },
  'neon-drift-arena': {
    goal: 'Shove rivals past the pulsing plasma ring and be the last drifter standing.',
    steps: [
      'Steer your drifter around the shrinking arena using the on-screen joystick.',
      'Ram rivals to knock them outward — collisions bounce both drifters away.',
      'Tap Boost to surge forward, and keep away from the glowing edge as the ring closes in.'
    ],
    tips: 'Boost recharges over time — save it for a knockout shove near the edge.'
  },
  'bomb-tag': {
    goal: 'Be the last survivor standing when the plasma core fuse hits zero.',
    steps: [
      'If you hold the ticking core, chase and tag the nearest rival to pass it on.',
      'If a rival holds the core, sprint away — stay clear of their tag range.',
      'Dash around the four bumper pillars to escape or close the gap; dash has a short cooldown.'
    ],
    tips: 'Tagging passes the core and starts a short tag cooldown — don’t let them corner you near a pillar.'
  },
  'blade-clash': {
    goal: 'Win duels and score 3 KOs to claim the ring while challengers queue up.',
    steps: [
      'Active duelists secretly lock a stance: LIGHT, HEAVY, PARRY, or DASH.',
      'LIGHT interrupts HEAVY, HEAVY breaks PARRY, PARRY counters LIGHT, and DASH slips LIGHT/HEAVY while recovering stamina.',
      'Winner stays on while the loser rotates to the back of the queue — first to 3 KOs wins.'
    ],
    tips: 'Watch your stamina: LIGHT costs 15 and HEAVY costs 30, while PARRY and DASH restore stamina.'
  },
  'zombie-siege': {
    goal: 'Hold the barricade through endless escalating zombie waves and rack up the highest squad score.',
    steps: [
      'During a wave, tap a zombie card or lane button to aim, pick HEAD (1.45× damage) or LEGS (0.9× damage, cripples and halves zombie speed), then hit FIRE.',
      'Kill zombies for points: spend 25 pts to repair +18 barricade HP (broke survivors get a free +12 patch), 100 pts on the Mystery Box for a stronger weapon, or 120 × level at the Ascension Altar (max Lv.4, +35% damage and bigger mags).',
      'Clear the wave to open the 3-card roguelite perk draft — each survivor drafts one perk before the next wave spawns. Watch for Juggernauts from Wave 3!'
    ],
    tips: 'Lope zombies switch lanes, Skitters sprint, and crippling a zombie with LEGS shots buys your squad precious barricade time.'
  }
};

interface HowToPlayModalProps {
  gameId: string;
  open: boolean;
  onClose: () => void;
}

export const HowToPlayModal: React.FC<HowToPlayModalProps> = ({ gameId, open, onClose }) => {
  const closeRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key.toLowerCase() === 'h') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const meta = GAME_CATALOG.find((g) => g.id === gameId);
  if (!meta) return null;
  const guide = GAME_GUIDES[gameId];

  return (
    <div
      data-tv-focus-scope="active"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 p-4 sm:p-8 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-2xl overflow-hidden rounded-[2rem] border border-slate-700 bg-slate-900 shadow-[0_30px_80px_rgba(0,0,0,0.85)]"
      >
        {/* Cover Hero Banner */}
        <div className="relative h-44 w-full overflow-hidden bg-slate-950 sm:h-52">
          <img
            src={getGameCoverUrl(meta.id)}
            alt={meta.name}
            className="h-full w-full object-cover opacity-80"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-900 via-slate-900/45 to-transparent" />
          <button
            ref={closeRef}
            type="button"
            data-tv-focus
            onClick={onClose}
            aria-label="Close How to Play"
            className="tactile-btn absolute right-4 top-4 rounded-full border border-slate-600/80 bg-slate-950/85 p-2 text-slate-200 hover:border-cyan-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <div className="absolute bottom-4 left-6 right-6 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span
                className="inline-block rounded-md px-2.5 py-0.5 font-mono text-[10px] font-black uppercase tracking-widest text-slate-950"
                style={{ backgroundColor: meta.accentColor }}
              >
                {meta.category}
              </span>
              <h2 className="mt-1.5 font-display text-3xl font-extrabold text-white drop-shadow">
                {meta.name}
              </h2>
            </div>
            <div className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 bg-slate-950/85 px-3 py-1.5 font-mono text-xs font-bold text-slate-200">
              <Users className="h-3.5 w-3.5 text-cyan-400" />
              {meta.minPlayers === meta.maxPlayers
                ? `${meta.minPlayers} Players`
                : `${meta.minPlayers}–${meta.maxPlayers} Players`}
            </div>
          </div>
        </div>

        {/* Body */}
        <div className="space-y-4 p-6">
          <p className="text-sm leading-relaxed text-slate-300">{meta.description}</p>

          {guide && (
            <>
              <div className="flex items-start gap-2.5 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-3.5">
                <Trophy className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
                <div>
                  <div className="font-mono text-[10px] font-bold uppercase tracking-wider text-amber-300">
                    Goal
                  </div>
                  <div className="text-sm font-semibold text-white">{guide.goal}</div>
                </div>
              </div>

              <div>
                <div className="mb-2 flex items-center gap-1.5 font-mono text-xs font-bold uppercase tracking-wider text-cyan-300">
                  <BookOpen className="h-4 w-4" />
                  How to Play
                </div>
                <ul className="space-y-2 text-sm text-slate-200">
                  {guide.steps.map((step, i) => (
                    <li key={i} className="flex items-start gap-2.5">
                      <span
                        className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full font-mono text-[11px] font-black text-slate-950"
                        style={{ backgroundColor: meta.accentColor }}
                      >
                        {i + 1}
                      </span>
                      <span className="leading-snug">{step}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {guide.tips && (
                <div className="rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2.5 text-xs text-slate-400">
                  <strong className="text-cyan-300">Tip:</strong> {guide.tips}
                </div>
              )}
            </>
          )}

          <div className="flex items-center justify-between pt-2">
            <span className="font-mono text-[11px] text-slate-500">
              Press <kbd className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-300">H</kbd> or{' '}
              <kbd className="rounded border border-slate-700 px-1.5 py-0.5 text-slate-300">Esc</kbd> anytime
            </span>
            <button
              type="button"
              data-tv-focus
              onClick={onClose}
              className="tactile-btn rounded-2xl bg-cyan-400 px-6 py-2.5 font-display text-sm font-black text-slate-950 hover:bg-cyan-300"
            >
              Got It
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
