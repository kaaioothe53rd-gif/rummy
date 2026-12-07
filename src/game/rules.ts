import { SUITS, RANKS, emptyStatus } from "./types";
import type { Card, GameState, Meld, Player, Rank, Suit } from "./types";

const rankValue: Record<Rank, number> = {
  "2": 2, "3": 3, "4": 4, "5": 5, "6": 6, "7": 7,
  "8": 8, "9": 9, "10": 10, J: 11, Q: 12, K: 13, A: 14,
};

export function cardScore(card: Card): number {
  if ((card.rank === "Q" && card.suit === "♠") || (card.rank === "2" && card.suit === "♣")) return 50;
  if (card.rank === "A") return 15;
  if (rankValue[card.rank] >= 10) return 10;
  return 5;
}

export function isGreedyCard(card: Card): boolean {
  return (card.rank === "Q" && card.suit === "♠") || (card.rank === "2" && card.suit === "♣");
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

export function createDeck(): Card[] {
  return SUITS.flatMap((suit) =>
    RANKS.map((rank) => ({ id: `${suit}-${rank}`, suit, rank })),
  );
}

export function isValidMeld(cards: Card[]): boolean {
  if (cards.length < 3 || new Set(cards.map((card) => card.id)).size !== cards.length) return false;

  const sameRank = cards.every((card) => card.rank === cards[0].rank);
  if (sameRank) return new Set(cards.map((card) => card.suit)).size === cards.length;

  const sameSuit = cards.every((card) => card.suit === cards[0].suit);
  if (!sameSuit) return false;

  const values = cards.map((card) => rankValue[card.rank]).sort((a, b) => a - b);
  return values.every((value, index) => index === 0 || value === values[index - 1] + 1);
}

export function canAddToMeld(meld: Meld, cards: Card[]): boolean {
  if (cards.length === 0) return false;
  const combined = [...meld.cards, ...cards];
  if (new Set(combined.map((card) => card.id)).size !== combined.length) return false;
  return isValidMeld(combined);
}

function sortMeldCards(cards: Card[]): Card[] {
  return [...cards].sort((a, b) => rankValue[a.rank] - rankValue[b.rank] || SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit));
}

function playerHandSize(playerCount: number): number {
  return playerCount === 2 ? 11 : playerCount === 3 ? 9 : 7;
}

export function startGame(
  names: string[],
  random: () => number = Math.random,
): GameState {
  if (names.length < 2 || names.length > 4) throw new Error("Dummy requires 2 to 4 players.");
  const deck = shuffle(createDeck(), random);
  const handSize = playerHandSize(names.length);
  const players: Player[] = names.map((name, index) => ({
    id: `player-${index + 1}`,
    name: name.trim() || `Player ${index + 1}`,
    hand: [],
    status: emptyStatus(),
  }));

  for (let round = 0; round < handSize; round += 1) {
    for (const player of players) player.hand.push(deck.pop()!);
  }

  const crownCard = { ...deck.pop()!, hasCrown: true };
  const firstPlayer = Math.floor(random() * players.length);

  return {
    players,
    deck,
    discardRow: [crownCard],
    melds: [],
    turnIndex: firstPlayer,
    phase: "phase1",
    status: "playing",
    message: `${players[firstPlayer].name} goes first.`,
  };
}

function currentPlayer(state: GameState): Player {
  return state.players[state.turnIndex];
}

function requirePlaying(state: GameState): void {
  if (state.status !== "playing") throw new Error("The game has already ended.");
}

function requirePhase(state: GameState, phase: GameState["phase"]): void {
  requirePlaying(state);
  if (state.phase !== phase) throw new Error(`This action is only available during ${phase}.`);
}

function removeCards(hand: Card[], ids: string[]): Card[] {
  const idSet = new Set(ids);
  return hand.filter((card) => !idSet.has(card.id));
}

function getCardsOrThrow(hand: Card[], ids: string[]): Card[] {
  if (ids.length === 0 || new Set(ids).size !== ids.length) throw new Error("Select one or more different cards.");
  const cards = ids.map((id) => hand.find((card) => card.id === id));
  if (cards.some((card) => !card)) throw new Error("One or more selected cards are not in your hand.");
  return cards as Card[];
}

function finishGame(state: GameState, reason: GameState["endReason"]): void {
  state.status = "finished";
  state.phase = "finished";
  state.endReason = reason;
  state.message = reason === "knock" ? "A player has gone out. The game is over." : "The draw deck is empty. The game is over.";
}

export function drawFromDeck(state: GameState): GameState {
  requirePhase(state, "phase1");
  if (state.deck.length === 0) throw new Error("The draw deck is empty.");
  const next = structuredClone(state);
  const player = currentPlayer(next);
  player.hand.push(next.deck.pop()!);
  next.phase = "phase2";
  next.message = `${player.name} drew from the deck.`;
  return next;
}

/**
 * The selected discard cards must form one valid meld with at least one card
 * from the player's hand. The pickup collects the row from the leftmost
 * selected discard through the current rightmost card. Non-meld cards in that
 * collected tail are added to the player's hand.
 */
export function pickUpDiscardMeld(
  state: GameState,
  handCardIds: string[],
  discardCardIds: string[],
): GameState {
  requirePhase(state, "phase1");
  if (discardCardIds.length === 0) throw new Error("A discard pickup must use at least one card from the discard row.");
  const player = currentPlayer(state);
  const handCards = getCardsOrThrow(player.hand, handCardIds);
  const discardCards = getCardsOrThrow(state.discardRow, discardCardIds);
  const meldCards = [...handCards, ...discardCards];
  if (!isValidMeld(meldCards)) throw new Error("Those cards do not form a valid set or run.");
  if (handCards.length === 0) throw new Error("You must use at least one card from your hand.");

  const next = structuredClone(state);
  const nextPlayer = currentPlayer(next);
  const leftmostIndex = Math.min(...discardCards.map((card) => next.discardRow.findIndex((item) => item.id === card.id)));
  const collected = next.discardRow.slice(leftmostIndex);
  const meldIds = new Set(meldCards.map((card) => card.id));
  const collectedMeldCards = collected.filter((card) => meldIds.has(card.id));
  const extraCards = collected.filter((card) => !meldIds.has(card.id));
  if (nextPlayer.hand.length - handCards.length + extraCards.length < 1) {
    throw new Error("You must keep at least one card in your hand after picking up.");
  }

  nextPlayer.hand = removeCards(nextPlayer.hand, handCardIds);
  nextPlayer.hand.push(...extraCards.map(card => card.hasCrown ? ({ ...card, hasCrown: false }) : card));
  next.discardRow = next.discardRow.slice(0, leftmostIndex);
  next.melds.push({
    id: `meld-${next.melds.length + 1}`,
    ownerId: nextPlayer.id,
    cards: sortMeldCards([...handCards, ...collectedMeldCards]).map(card => card.hasCrown ? ({ ...card, hasCrown: false }) : card),
    laidOffBy: {},
    kind: meldCards.every((card) => card.rank === meldCards[0].rank) ? "set" : "run",
  });

  if (collected.some((card) => card.hasCrown)) nextPlayer.status.crowned = true;
  nextPlayer.status.darkness = false;
  next.phase = "phase2";
  next.message = `${nextPlayer.name} picked up the discard row and made a meld.`;
  return next;
}

export function meldFromHand(state: GameState, cardIds: string[]): GameState {
  requirePhase(state, "phase2");
  const player = currentPlayer(state);
  if (player.status.darkness) throw new Error("Darkness prevents melding.");
  const cards = getCardsOrThrow(player.hand, cardIds);
  if (!isValidMeld(cards)) throw new Error("A meld must be a valid set or run of at least three cards.");
  if (player.hand.length - cards.length < 1) throw new Error("You cannot meld your entire hand. Keep at least one card.");
  const next = structuredClone(state);
  const nextPlayer = currentPlayer(next);
  nextPlayer.hand = removeCards(nextPlayer.hand, cardIds);
  next.melds.push({
    id: `meld-${next.melds.length + 1}`,
    ownerId: nextPlayer.id,
    cards: sortMeldCards(cards),
    laidOffBy: {},
    kind: cards.every((card) => card.rank === cards[0].rank) ? "set" : "run",
  });
  next.message = `${nextPlayer.name} melded a ${next.melds[next.melds.length - 1].kind}.`;
  return next;
}

export function layOff(state: GameState, meldId: string, cardIds: string[]): GameState {
  requirePhase(state, "phase2");
  const player = currentPlayer(state);
  if (player.status.darkness) throw new Error("Darkness prevents laying off.");
  const cards = getCardsOrThrow(player.hand, cardIds);
  const meld = state.melds.find((item) => item.id === meldId);
  if (!meld) throw new Error("That meld no longer exists.");
  if (!canAddToMeld(meld, cards)) throw new Error("Those cards cannot extend that meld.");
  if (player.hand.length - cards.length < 1) throw new Error("You cannot lay off your entire hand. Keep at least one card.");

  const next = structuredClone(state);
  const nextPlayer = currentPlayer(next);
  const nextMeld = next.melds.find((item) => item.id === meldId)!;
  nextPlayer.hand = removeCards(nextPlayer.hand, cardIds);
  nextMeld.cards = sortMeldCards([...nextMeld.cards, ...cards]);
  for (const card of cards) nextMeld.laidOffBy[card.id] = nextPlayer.id;
  next.message = `${nextPlayer.name} laid off ${cards.length} card${cards.length === 1 ? "" : "s"}.`;
  return next;
}

export function canLayOffCard(card: Card, melds: Meld[]): boolean {
  return melds.some((meld) => canAddToMeld(meld, [card]));
}

export function discardFromHand(state: GameState, cardId: string): GameState {
  requirePhase(state, "phase2");
  const player = currentPlayer(state);
  const card = player.hand.find((item) => item.id === cardId);
  if (!card) throw new Error("That card is not in your hand.");

  const next = structuredClone(state);
  const nextPlayer = currentPlayer(next);
  const couldLayOff = canLayOffCard(card, next.melds);
  const isGreedy = isGreedyCard(card);
  nextPlayer.hand = nextPlayer.hand.filter((item) => item.id !== cardId);
  next.discardRow.push(card);

  if (nextPlayer.hand.length === 0) {
    if (couldLayOff) nextPlayer.status.layOffEnd = true;
    if (isGreedy) nextPlayer.status.greedyEnd = true;
    nextPlayer.status.knock = true;
    finishGame(next, "knock");
    next.message = `${nextPlayer.name} knocked and ended the game.`;
    return next;
  }

  next.turnIndex = (next.turnIndex + 1) % next.players.length;
  if (next.deck.length === 0) {
    finishGame(next, "deck-empty");
    return next;
  }

  next.phase = "phase1";
  next.message = `It is now ${currentPlayer(next).name}'s turn.`;
  return next;
}

export function calculateScores(state: GameState): Record<string, number> {
  const scores: Record<string, number> = {};
  for (const player of state.players) {
    let score = -player.hand.reduce((sum, card) => sum + cardScore(card), 0);

    for (const meld of state.melds) {
      for (const card of meld.cards) {
        const layOffOwner = meld.laidOffBy[card.id];
        if (layOffOwner) {
          if (layOffOwner === player.id) score += cardScore(card);
        } else if (meld.ownerId === player.id) {
          score += cardScore(card);
        }
      }
    }

    if (player.status.crowned) score += 50;
    if (player.status.layOffEnd) score += 50;
    if (player.status.greedyEnd) score += 50;
    if (player.status.knock) score += 50;

    scores[player.id] = score * (player.status.darkness ? 2 : 1);
  }
  return scores;
}

export function getPlayerHandSize(state: GameState, playerId: string): number {
  return state.players.find((player) => player.id === playerId)?.hand.length ?? 0;
}

export function cardRankValue(rank: Rank): number {
  return rankValue[rank];
}

export function isSuit(value: string): value is Suit {
  return SUITS.includes(value as Suit);
}

export function isRank(value: string): value is Rank {
  return RANKS.includes(value as Rank);
}