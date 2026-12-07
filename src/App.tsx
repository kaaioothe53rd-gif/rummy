import { useMemo, useState } from "react";

type Suit = "♠" | "♥" | "♦" | "♣";
type PlayingCard = { id: string; rank: string; suit: Suit };

const suits: Suit[] = ["♠", "♥", "♦", "♣"];
const ranks = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

function makeDeck(): PlayingCard[] {
  return suits.flatMap((suit) =>
    ranks.map((rank) => ({ id: `${suit}-${rank}`, rank, suit })),
  );
}

function shuffle<T,>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

function PlayingCardView({
  card,
  selected,
  onClick,
}: {
  card: PlayingCard;
  selected?: boolean;
  onClick?: () => void;
}) {
  const red = card.suit === "♥" || card.suit === "♦";
  return (
    <button
      className={`playing-card ${red ? "red" : "black"} ${selected ? "selected" : ""}`}
      onClick={onClick}
      aria-label={`${card.rank} of ${card.suit}`}
      type="button"
    >
      <span className="card-corner">
        <strong>{card.rank}</strong>
        <span>{card.suit}</span>
      </span>
      <span className="card-center">{card.suit}</span>
      <span className="card-corner inverted">
        <strong>{card.rank}</strong>
        <span>{card.suit}</span>
      </span>
    </button>
  );
}

function CardBack() {
  return (
    <div className="card-back" aria-label="Face-down card">
      <div className="card-back-inner">
        <span className="back-mark">R</span>
      </div>
    </div>
  );
}

export default function App() {
  const [deck, setDeck] = useState(() => shuffle(makeDeck()));
  const [hand, setHand] = useState<PlayingCard[]>([]);
  const [discard, setDiscard] = useState<PlayingCard[]>([]);
  const [selected, setSelected] = useState<string[]>([]);
  const [hasStarted, setHasStarted] = useState(false);

  const topDiscard = discard.at(-1);
  const remaining = deck.length;
  const selectedCount = selected.length;

  const handLabel = useMemo(
    () => hand.length === 1 ? "1 card" : `${hand.length} cards`,
    [hand.length],
  );

  function dealHand() {
    const freshDeck = shuffle(makeDeck());
    setHand(freshDeck.slice(0, 10));
    setDeck(freshDeck.slice(10));
    setDiscard([]);
    setSelected([]);
    setHasStarted(true);
  }

  function drawCard() {
    if (deck.length === 0) return;
    setHand((current) => [...current, deck[0]]);
    setDeck((current) => current.slice(1));
    setSelected([]);
    setHasStarted(true);
  }

  function drawDiscard() {
    if (!topDiscard) return;
    setHand((current) => [...current, topDiscard]);
    setDiscard((current) => current.slice(0, -1));
    setSelected([]);
  }

  function discardSelected() {
    if (selected.length === 0) return;
    const moving = hand.filter((card) => selected.includes(card.id));
    setHand((current) => current.filter((card) => !selected.includes(card.id)));
    setDiscard((current) => [...current, ...moving]);
    setSelected([]);
  }

  function toggleCard(id: string) {
    setSelected((current) =>
      current.includes(id) ? current.filter((item) => item !== id) : [...current, id],
    );
  }

  function sortHand() {
    const suitOrder: Record<Suit, number> = { "♠": 0, "♥": 1, "♦": 2, "♣": 3 };
    const rankOrder = new Map(ranks.map((rank, index) => [rank, index]));
    setHand((current) =>
      [...current].sort((a, b) =>
        suitOrder[a.suit] - suitOrder[b.suit] ||
        (rankOrder.get(a.rank) ?? 0) - (rankOrder.get(b.rank) ?? 0),
      ),
    );
  }

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="/" aria-label="Rummy Club home">
          <span className="brand-mark">R</span>
          <span>rummy<span className="brand-light">club</span></span>
        </a>
        <div className="topbar-right">
          <span className="table-status"><i /> TABLE OPEN</span>
          <button className="icon-button" type="button" aria-label="Settings">⚙</button>
          <div className="avatar">K</div>
        </div>
      </header>

      <section className="page-heading">
        <div>
          <p className="eyebrow">THE PRIVATE TABLE</p>
          <h1>A seat at the table.</h1>
          <p className="subtitle">Take your time. The cards aren't going anywhere.</p>
        </div>
        <div className="round-chip"><span className="round-dot" /> PRACTICE TABLE <b>01</b></div>
      </section>

      <section className="game-layout" aria-label="Card game table">
        <div className="table-area">
          <div className="felt-table">
            <div className="table-grain" />
            <div className="opponent opponent-top">
              <div className="opponent-avatar">?</div>
              <div><strong>Waiting for players</strong><span>Opponent seat</span></div>
              <span className="seat-count">0 / 3</span>
            </div>

            <div className="table-center">
              <div className="pile-group">
                <span className="pile-label">DRAW PILE</span>
                <button className="deck-button" type="button" onClick={drawCard} disabled={remaining === 0} aria-label="Draw a card">
                  <CardBack />
                  <span className="deck-count">{remaining}</span>
                </button>
              </div>
              <div className="table-divider"><span>✳</span></div>
              <div className="pile-group">
                <span className="pile-label">DISCARD</span>
                <button className="discard-slot" type="button" onClick={drawDiscard} disabled={!topDiscard} aria-label="Take the top discard">
                  {topDiscard ? <PlayingCardView card={topDiscard} /> : <span className="empty-pile">＋</span>}
                </button>
              </div>
            </div>

            <div className="table-caption">A GOOD GAME BEGINS WITH ONE CARD</div>
          </div>

          <div className="hand-panel">
            <div className="hand-heading">
              <div>
                <p className="eyebrow">YOUR HAND</p>
                <h2>{handLabel}<span className="hand-count">{hand.length}</span></h2>
              </div>
              <div className="hand-actions">
                <button className="text-button" type="button" onClick={sortHand} disabled={hand.length < 2}>↕ <span>Sort</span></button>
                <button className="text-button" type="button" onClick={() => setSelected([])} disabled={selectedCount === 0}>Clear</button>
              </div>
            </div>

            <div className="hand-cards" aria-label="Your cards">
              {hand.length > 0 ? hand.map((card, index) => (
                <div className="hand-card-wrap" key={card.id} style={{ "--deal-index": index } as React.CSSProperties}>
                  <PlayingCardView card={card} selected={selected.includes(card.id)} onClick={() => toggleCard(card.id)} />
                </div>
              )) : (
                <div className="empty-hand">
                  <span className="empty-hand-icon">♧</span>
                  <span>Your hand is waiting.</span>
                  <small>Deal yourself in to get started.</small>
                </div>
              )}
            </div>

            <div className="hand-footer">
              <span>{selectedCount > 0 ? `${selectedCount} selected` : "Select cards to build a set"}</span>
              <button className="discard-button" type="button" onClick={discardSelected} disabled={selectedCount === 0}>
                Discard selected <span>↗</span>
              </button>
            </div>
          </div>
        </div>

        <aside className="side-panel">
          <div className="side-card welcome-card">
            <span className="side-icon">✦</span>
            <p className="eyebrow">WELCOME IN</p>
            <h3>Make yourself<br />at home.</h3>
            <p>This is your little corner of the club. Deal a hand and get comfortable.</p>
            <button className="primary-button" type="button" onClick={dealHand}>
              {hasStarted ? "New hand" : "Deal a hand"} <span>→</span>
            </button>
          </div>
          <div className="side-card table-info">
            <p className="eyebrow">TABLE NOTES</p>
            <div className="info-row"><span>Game</span><strong>Rummy · Practice</strong></div>
            <div className="info-row"><span>Players</span><strong>1 / 4</strong></div>
            <div className="info-row"><span>Cards left</span><strong>{remaining}</strong></div>
            <div className="info-row"><span>Hand size</span><strong>{hand.length}</strong></div>
          </div>
          <div className="quiet-note"><span>♧</span><p>Good games are better<br />when shared.</p></div>
        </aside>
      </section>

      <footer className="footer">
        <span>RUMMY CLUB <span className="footer-separator">·</span> A WORK IN PROGRESS</span>
        <span>MADE FOR THE LOVE OF THE GAME</span>
      </footer>
    </main>
  );
}