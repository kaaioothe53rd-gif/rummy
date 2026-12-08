export const SUITS = ["♠", "♥", "♦", "♣"] as const;
export type Suit = (typeof SUITS)[number];
export const RANKS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A"] as const;
export type Rank = (typeof RANKS)[number];
export type Card = { id: string; suit: Suit; rank: Rank };
export type PlayerStatus = {
  darkness: boolean; crowned: boolean; layOffEnd: boolean; greedyEnd: boolean; knock: boolean;
  darkKnock: boolean; flushKnock: boolean; darkFlushKnock: boolean;
  greedyLayOffAssist: boolean; layOffDiscard: boolean; fullDiscard: boolean; stupid: boolean;
  crownAssist: boolean; greedyAssist: boolean; crownAssistWarning: boolean; greedyAssistWarning: boolean;
};
export type PenaltyKey = "greedyLayOffAssist"|"layOffDiscard"|"fullDiscard"|"stupid"|"crownAssist"|"greedyAssist";
export type Player = { id: string; name: string; hand: Card[]; handCount?: number; status: PlayerStatus; penalties?: Partial<Record<PenaltyKey,number>> };
export type Meld = { id: string; ownerId: string; cards: Card[]; laidOffBy: Record<string,string>; kind: "set"|"run" };
export type GamePhase = "phase1"|"phase2"|"discard"|"finished";
export type AssistDiscard = { cardId:string; playerId:string; kind:"crown"|"greedy" };
export type GameState = {
  players:Player[]; deck:Card[]; discardRow:Card[]; crownCardId?:string; melds:Meld[];
  turnIndex:number; phase:GamePhase; status:"playing"|"finished"; winnerId?:string;
  endReason?:"knock"|"deck-empty"; message:string;
  assistDiscards?:AssistDiscard[];
  previousTurnAssist?:{playerId:string; nextPlayerId:string; meldIds:string[]; discardCardId?:string};
  currentTurnMeldIds?:string[];
  assistUsedThisTurn?:boolean;
};
export type GameActionResult = {state:GameState;message:string};
export function emptyStatus():PlayerStatus {
 return {darkness:true,crowned:false,layOffEnd:false,greedyEnd:false,knock:false,darkKnock:false,flushKnock:false,darkFlushKnock:false,greedyLayOffAssist:false,layOffDiscard:false,fullDiscard:false,stupid:false,crownAssist:false,greedyAssist:false,crownAssistWarning:false,greedyAssistWarning:false};
}