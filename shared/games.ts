// The WHAMJAM game catalog shown in the lobby picker and on the overview screen.

export interface GameInfo {
  id: GameId;
  name: string;
  tagline: string;
  /** Each game is its own TV show with its own look (see client/themes.css). */
  show: string;
  /** Card colors: main fill and highlighter accent. */
  color: string;
  accent: string;
  minPlayers: number;
  maxPlayers: number;
  minutes: string;
  /** Mr. Zam explains the rules in three short lines. */
  rules: [string, string, string];
  audience: string;
  /** Mr. Zam's intro line on the overview screen. */
  zamSays: string;
  /** What Mr. Zam says when the host highlights this game in the picker. */
  zamPick: string[];
}

export type GameId = 'smarty-pants' | 'mind-meld' | 'odd-one-out' | 'fake-facts';

export const GAMES: GameInfo[] = [
  {
    id: 'smarty-pants',
    name: 'Smarty Pants',
    show: 'The Nerd Quiz Show',
    tagline: 'The more obscure, the more points.',
    color: '#2f6b45',
    accent: '#ffd23f',
    minPlayers: 3,
    maxPlayers: 8,
    minutes: '10–15',
    rules: [
      'I show a category with a secret list of answers.',
      'Type one answer. Obscure but correct = big points.',
      'Wrong answers get nothing. Same answer? You split it.',
    ],
    audience: 'Bet on who scores the most.',
    zamSays: 'Hello, neighbor. Let us find out who is secretly a nerd.',
    zamPick: [
      'Ooh, Smarty Pants. Time to show off your useless trivia.',
      'A game for know-it-alls. So, all of you.',
    ],
  },
  {
    id: 'mind-meld',
    name: 'Mind Meld',
    show: 'The Psychic Hotline',
    tagline: 'Think alike. Land together.',
    color: '#8b2cff',
    accent: '#5ff2c8',
    minPlayers: 3,
    maxPlayers: 8,
    minutes: '10',
    rules: [
      'I show a scale, like Mild ↔ A Crime, and a clue.',
      'Slide to where you think the group will land.',
      'Closest to the crowd scores. Everyone close? MIND MELD!',
    ],
    audience: 'Slide along and nudge the group average.',
    zamSays: 'Today we share one brain. Please do not drop it.',
    zamPick: [
      'Mind Meld! Let us all become one big weird brain.',
      'Think like your friends. Scary, I know.',
    ],
  },
  {
    id: 'odd-one-out',
    name: 'Odd One Out',
    show: 'The Interrogation Room',
    tagline: 'One of you is faking it.',
    color: '#2a2a2a',
    accent: '#ffd400',
    minPlayers: 4,
    maxPlayers: 8,
    minutes: '10–15',
    rules: [
      'Everyone gets the same secret word. Except one faker.',
      'Give a one-word clue. Not too obvious!',
      'Vote out the faker. A caught faker can still steal by guessing the word.',
    ],
    audience: 'Vote for who you think is lying.',
    zamSays: 'Someone in this room is a liar. How exciting.',
    zamPick: [
      'Odd One Out. Someone here is a liar, and I love it.',
      'Trust no one. Especially the quiet one.',
    ],
  },
  {
    id: 'fake-facts',
    name: 'Fake Facts',
    show: 'The Trashy Tabloid',
    tagline: 'Lie convincingly. Spot the truth.',
    color: '#e10600',
    accent: '#fff1c9',
    minPlayers: 3,
    maxPlayers: 8,
    minutes: '15',
    rules: [
      'I show a weird true fact with a blank in it.',
      'Write a fake answer good enough to fool everyone.',
      'Score for finding the truth and for every friend you fool.',
    ],
    audience: 'Your votes count as half a fooled player.',
    zamSays: 'Facts are wonderful. Fake ones are even better.',
    zamPick: [
      'Fake Facts! Lying, but make it educational.',
      'Time to find out who lies best. My money is on you.',
    ],
  },
];

export function gameById(id: string | null | undefined): GameInfo | undefined {
  return GAMES.find(g => g.id === id);
}
