// Messages between the server, the TV and the phones.
import type { AboutPrompt } from './about.ts';
import type { Marks } from './marks.ts';
import type { FeedbackView } from './feedback.ts';
import type { Recap } from './callbacks.ts';
import type { WhammysView } from './whammys.ts';
import type { PirateView } from './pirate.ts';
import type { FakeMove, FakeView } from './fake.ts';
import type { MeldMove, MeldView } from './meld.ts';
import type { OddMove, OddView } from './odd.ts';
import type { SmartyMove, SmartyView } from './smarty.ts';

export type Phase = 'lobby' | 'overview' | 'playing' | 'awards';

export interface PublicPlayer {
  id: string;
  name: string;
  color: string;
  face: number;
  connected: boolean;
  audience: boolean;
  /** What their face has picked up tonight (added by the view). */
  marks?: Marks;
}

/** What a screen can see. Never contains reconnect tokens; a phone's copy may hold its own secret (odd.me, fake.me). */
export interface RoomView {
  code: string;
  phase: Phase;
  cursor: number;
  selectedGame: string | null;
  hostId: string | null;
  players: PublicPlayer[];
  /** The host muted the TV from their phone. */
  muted: boolean;
  /** This phone's next "about you" question (null on the TV, or when done). */
  about: AboutPrompt | null;
  /** Mr. Zam quotes something typed earlier tonight (round intros only, sometimes). */
  callback: string | null;
  /** "Previously on WHAMJAM...": the last game's best moments (lobby only). */
  recap: Recap | null;
  /** The WHAMMYs, while the awards are on. */
  whammys: WhammysView | null;
  /** The host lets Evil Zam hijack rounds (on by default). */
  pirateOn: boolean;
  /** Evil Zam's hijacked round, while it is on. */
  pirate: PirateView | null;
  /** The host paused the game or the awards: countdowns stand still. */
  paused: boolean;
  /** End-of-night feedback, while the movie poster is up. */
  feedback: FeedbackView | null;
  smarty: SmartyView | null;
  meld: MeldView | null;
  odd: OddView | null;
  fake: FakeView | null;
}

/** Actions a phone can send. The server checks who is allowed to do what. */
export type PlayerAction =
  | { type: 'move'; delta: -1 | 1 }
  | { type: 'pick'; index: number }
  | { type: 'select' }
  | { type: 'back' }
  | { type: 'start' }
  | { type: 'mute'; muted: boolean }
  | { type: 'about'; id: string; text: string | null }
  | { type: 'endNight' }
  | { type: 'pirate'; on: boolean }
  | { type: 'awardNext' }
  | { type: 'pause'; on: boolean }
  | { type: 'remove'; target: string }
  | { type: 'feedback'; ratings: Record<string, number>; best: string; change: string }
  | { type: 'game'; move: SmartyMove | MeldMove | OddMove | FakeMove };

export interface JoinRequest {
  code: string;
  name: string;
  token?: string;
}

export type JoinReply =
  | { ok: true; playerId: string; token: string; code: string }
  | { ok: false; error: string };

export type ActionReply = { ok: true } | { ok: false; error: string };

export interface TvRoomInfo {
  code: string;
  joinUrl: string;
  qrSvg: string;
}

export const MAX_PLAYERS = 8;
export const NAME_MAX = 12;
