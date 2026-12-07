# Dummy Club

A browser-based implementation of **Dummy**, a rummy variant. The repository is named `rummy`, but the game is called Dummy.

## Run locally

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```

## Multiplayer prototype

- Create a private room and invite 1–3 other players with a five-character room code.
- Real-time synchronized turns using Socket.IO.
- The server owns and validates all game state and actions.
- Each client receives only its own hand; opponents' hand counts remain visible. All hands are revealed at game end.
- Room membership can recover after a temporary disconnect or page refresh while the server process remains running.
- Rooms are currently held in server memory and are lost when the server restarts.

Run both the Vite client and multiplayer server locally:

```bash
npm install
npm run dev:online
```

The client runs on the Vite development URL and the Socket.IO server listens on port 3001. For a single production deployment, run `npm run build` and then `npm start`; the Node server serves the built frontend and the WebSocket connection from the same origin. If the frontend is hosted separately, set `VITE_SERVER_URL` to the multiplayer server URL and set `CLIENT_ORIGIN` on the server to the frontend origin(s), comma-separated.

Suggested single-service deployment settings:
- Build command: `npm install && npm run build`
- Start command: `npm start`
- Health check path: `/healthz`


## Local prototype

- 2–4 local pass-and-play players.
- Standard 52-card deck, shuffled at game start.
- Deal 11 cards for 2 players, 9 for 3 players, or 7 for 4 players.
- Random starting player.
- Face-up discard row, ordered left to right.
- One crowned opening discard card. The crown travels with the card.
- Phase 1 draw or discard-row pickup meld.
- Phase 2 melds, lay-offs, then one discard to end the turn.
- Darkness, Crowned, Lay-Off End, Greedy End, and Knock statuses.
- End-game scoring.

## Rules implemented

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
- A player with Darkness cannot meld or lay off.

Finish the turn by discarding exactly one card. Discarding ends the turn.

### End of game

- The game ends when a player discards their final card; that player receives Knock.
- If the draw deck is empty when the next turn would begin, the game ends.

### Card values

- 2–9: 5 points
- 10–K: 10 points
- Ace: 15 points
- Queen of Spades and 2 of Clubs: 50 points each (Greedy cards)

Cards remaining in hand score negatively. Cards in a player's melds score positively for the player who originally melded them. Cards laid off score positively for the player who laid them off.

### Status effects

- **Darkness:** Starts on every player. Doubles that player's final score and prevents Phase 2 actions other than discarding. Removed the first time that player picks up from the discard row.
- **Crowned:** +50 final score after collecting the crowned card.
- **Lay-Off End:** +50 final score when the player ends the game by discarding a card that could legally be laid off at that moment.
- **Greedy End:** +50 final score when the player ends the game by discarding a Greedy card.
- **Knock:** +50 final score for the player who goes out.

Status bonuses are included before the Darkness multiplier is applied.

## Architecture

- `src/game/types.ts`: game state and domain types.
- `src/game/rules.ts`: pure game-rule operations and score calculation.
- `src/App.tsx`: local pass-and-play interface.
- `src/styles.css`: table, cards, and responsive styling
- `server/index.ts`: authoritative Socket.IO room server
- `src/online/useOnlineRoom.ts`: browser connection, room state, and reconnection.

The game engine is kept separate from the interface so it can later be moved behind a server-authoritative multiplayer API.
