// "Previously on WHAMJAM...": the last game's best moments, shown on the TV back in the lobby.

export interface Moment {
  title: string; // "The big lie"
  line: string; // "TONY convinced 3 people that ..."
  players: string[]; // player ids, for faces
}

export interface Recap {
  gameNo: number; // which game of the night (the TV plays each recap once)
  game: string;
  moments: Moment[];
}
