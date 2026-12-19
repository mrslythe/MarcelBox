// The pirate broadcast (server/pirate.ts): Evil Zam hijacks a round; its winner steals from the leader.

export interface PirateResult {
  victim: string; // the leader when the round started
  thieves: { id: string; amount: number }[];
  /** stolen = points moved; leader-won = the leader won the round anyway; nobody = nobody scored. */
  outcome: 'stolen' | 'leader-won' | 'nobody';
}

/** What the screens see, only while the hijacked round is on. */
export interface PirateView {
  round: number; // 0-based round of the current game
  leader: string;
  /** intro = he takes over the TV; round = the round is being played; result = the steal. */
  stage: 'intro' | 'round' | 'result';
  result: PirateResult | null;
}
