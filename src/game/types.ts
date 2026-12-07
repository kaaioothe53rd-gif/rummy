export const SUITS = ["♠", "♥", "♦", "♣"] as const;
export type Suit = (typeof SUITS)[number];
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;
export type Rank = (typeof RANKS)[number];

export type Card = {
  id: string;
  suit: Suit;
  rank: Rank;
};

export type PlayerStatus = {
  darkness: boolean;
  crowned: boolean;
  layOffEnd: boolean;
  greedyEnd: boolean;
  knock: boolean;
};

export type Player = {
  id: string;
  name: string;
  hand: Card[];
  /** Present in player-specific online snapshots when opponents' hands are hidden. */
  handCount?: number;
  status: PlayerStatus;
};

export type Meld = {
  id: string;
  ownerId: string;
  cards: Card[];
  /** Cards added to this meld by lay-off, keyed by card ID. */
  laidOffBy: Record<string, string>;
  kind: "set" | "run";
};

export type GamePhase = "phase1" | "phase2" | "discard" | "finished";

export type GameState = {
  players: Player[];
  deck: Card[];
  /** Ordered left to right. The last element is the rightmost card. */
  discardRow: Card[];
  /** Card currently carrying the crown marker, while it remains in the discard row. */
  crownCardId?: string;
  melds: Meld[];
  turnIndex: number;
  phase: GamePhase;
  status: "playing" | "finished";
  winnerId?: string;
  endReason?: "knock" | "deck-empty";
  message: string;
};

export type GameActionResult = {
  state: GameState;
  message: string;
};

export function emptyStatus(): PlayerStatus {
  return {
    darkness: true,
    crowned: false,
    layOffEnd: false,
    greedyEnd: false,
    knock: false,
  };
}