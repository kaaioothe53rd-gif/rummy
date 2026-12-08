# Dummy Club

A browser-based implementation of **Dummy**, a rummy variant. The repository is named `rummy`, but the game is called Dummy.

## Run locally

```bash
npm install
npm run dev:online
```

For a production build:

```bash
npm run build
npm start
```

## Multiplayer prototype

- Create a private room and invite 1–3 other players with a five-character room code.
- Real-time synchronized turns using Socket.IO.
- The server owns and validates all real game state and actions.
- Each client receives only its own hand; opponents' hand counts remain visible. All hands are revealed at game end.
- Hand sorting is a client-side preference and survives server snapshots.
- Room membership can recover after a temporary disconnect or page refresh while the server process remains running.
- Rooms are held in server memory and are lost when the server restarts.

The client runs on the Vite development URL and the Socket.IO server listens on port 3001. For a single production deployment, run `npm run build` and then `npm start`; the Node server serves the built frontend and WebSocket connection from the same origin.

Suggested Render deployment settings:
- Build command: `npm install && npm run build`
- Start command: `npm start`
- Health check path: `/healthz`

## Game rules

### Melds

- **Set:** 3 or 4 cards of the same rank, each with a different suit.
- **Run:** 3 or more consecutive cards of the same suit. 2 is low and Ace is high. Runs cannot wrap from King to Ace to 2.

### Turn structure

**Phase 1:** Choose exactly one:
- Draw one card from the deck; or
- Create one valid meld using at least one card from your hand and at least one card from the discard row. You collect the row from the leftmost discard card used in that meld through the current rightmost card. The meld cards are placed automatically; other cards collected from that section go into your hand.

Picking up from the discard row removes Darkness. If the collected section contains the crowned card, the player receives Crowned.

**Phase 2:**
- Meld 3 or more cards from your hand.
- Lay off 1 or more cards onto any player's existing meld, provided the resulting meld remains valid.
- Meld and lay-off actions can be repeated, but neither may leave you with zero cards.
- Finish the turn by discarding exactly one card.

### Darkness and Dark Mode

- **Darkness:** Every player starts with Darkness. It doubles that player's final score and ordinarily prevents Phase 2 meld and lay-off actions. It is removed the first time that player picks up from the discard row.
- **Dark Mode:** A player who still has Darkness may enter a local-only simulation during Phase 2. Simulated melds and lay-offs are visible only to that player and are styled with translucent cyan outlines. If the player can discard their final card and Knock, the server replays and validates the entire simulated action sequence, commits it, and awards Dark Knock. If they cannot Knock, they must cancel the simulation; simulated actions are discarded.
- **Dark Knock:** Doubles the score in addition to the normal Darkness multiplier.
- **Flush Knock:** Doubles the score if every card in the player's own melds and lay-offs is the same suit when they Knock. The final discarded card is excluded.
- **Dark Flush Knock:** Replaces Dark Knock and Flush Knock when both conditions are met; it multiplies the score by four. If Darkness is still active, its separate multiplier also applies.

### Card values and ordinary bonuses

- 2–9: 5 points
- 10–K: 10 points
- Ace: 15 points
- Queen of Spades and 2 of Clubs: 50 points each (Greedy cards)

Cards remaining in hand score negatively. Cards in a player's melds score positively for the original meld owner. Cards laid off score positively for the player who laid them off.

Positive bonuses:
- **Crowned:** +50 for collecting the crowned card.
- **Lay-Off End:** +50 for Knocking with a card that could legally be laid off.
- **Greedy End:** +50 for Knocking by discarding a Greedy card.
- **Knock:** +50 for going out.

### Penalties and warnings

Each confirmed penalty is worth **−50 points**:
- **Greedy Lay-Off Assist:** A Greedy card is laid off onto your meld.
- **Lay-Off Discard:** You discard a card that could legally be laid off at that moment.
- **Full Discard:** Your discarded card can form a valid meld with two cards already in the discard row.
- **Stupid:** You help the next player by creating a meld they lay off onto, or by discarding a card they use in a pickup meld, and that player Knocks during that immediately following turn.

Warnings do not score unless fulfilled:
- **WARNING · Crown Assist:** Your discard can pair with the crowned card toward a possible meld. If another player picks up and uses both your discard and the crowned card in the same meld, you receive Crown Assist (−50).
- **WARNING · Greedy Assist:** Your discard can pair with a Greedy card in the discard row toward a possible meld. If another player picks up and uses both cards in the same meld, you receive Greedy Assist (−50).
- A warning disappears when your next turn begins.

The **Animation Gallery** at `/animations` previews all Knock and assist animations.

## Architecture

- `src/game/types.ts`: game state and domain types.
- `src/game/rules.ts`: pure game-rule operations and score calculation.
- `src/App.tsx`: local and online game interface.
- `src/styles.css`: table, cards, themes, and animations.
- `server/index.ts`: authoritative Socket.IO room server.
- `src/online/useOnlineRoom.ts`: browser connection, room state, and reconnection.
