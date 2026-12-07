import { io } from "socket.io-client";
import assert from "node:assert/strict";

const url = process.env.TEST_SERVER_URL ?? "http://127.0.0.1:3001";
const timeout = (promise, label) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`Timed out waiting for ${label}`)), 7000)),
]);
const event = (socket, name) => timeout(new Promise((resolve) => socket.once(name, resolve)), name);
const connect = (socket) => socket.connected ? Promise.resolve() : event(socket, "connect");

const host = io(url, { transports: ["websocket"] });
const guest = io(url, { transports: ["websocket"] });

try {
  await Promise.all([connect(host), connect(guest)]);
  const hostIdentityEvent = event(host, "room:identity");
  const hostRoomEvent = event(host, "room:update");
  host.emit("room:create", { name: "Host" });
  const hostIdentity = await hostIdentityEvent;
  const hostRoom = await hostRoomEvent;
  assert.equal(hostRoom.players.length, 1);

  const guestIdentityEvent = event(guest, "room:identity");
  const hostRoomUpdated = event(host, "room:update");
  const guestRoomUpdated = event(guest, "room:update");
  guest.emit("room:join", { code: hostIdentity.code, name: "Guest" });
  const guestIdentity = await guestIdentityEvent;
  await Promise.all([hostRoomUpdated, guestRoomUpdated]);
  assert.equal(guestIdentity.code, hostIdentity.code);

  const hostInitialState = event(host, "game:state");
  const guestInitialState = event(guest, "game:state");
  host.emit("game:start");
  const [hostState, guestState] = await Promise.all([hostInitialState, guestInitialState]);
  assert.equal(hostState.players.length, 2);
  assert.equal(hostState.players.find((p) => p.id === hostIdentity.playerId).hand.length, 11);
  assert.equal(hostState.players.find((p) => p.id === guestIdentity.playerId).hand.length, 0);
  assert.equal(guestState.players.find((p) => p.id === guestIdentity.playerId).hand.length, 11);
  assert.equal(guestState.players.find((p) => p.id === hostIdentity.playerId).hand.length, 0);
  assert.equal(hostState.players.find((p) => p.id === guestIdentity.playerId).handCount, 11);
  assert.ok(hostState.deck.every((card) => card.id.startsWith("hidden-deck-")));

  const activeId = hostState.players[hostState.turnIndex].id;
  const activeSocket = activeId === hostIdentity.playerId ? host : guest;
  const waitingSocket = activeSocket === host ? guest : host;
  const wrongTurnError = event(waitingSocket, "room:error");
  waitingSocket.emit("game:action", { type: "draw" });
  assert.match(await wrongTurnError, /not your turn/i);

  const hostNextState = event(host, "game:state");
  const guestNextState = event(guest, "game:state");
  activeSocket.emit("game:action", { type: "draw" });
  const [hostAfterDraw, guestAfterDraw] = await Promise.all([hostNextState, guestNextState]);
  assert.equal(hostAfterDraw.phase, "phase2");
  assert.equal(guestAfterDraw.phase, "phase2");
  const activeHandInHostView = hostAfterDraw.players.find((p) => p.id === activeId);
  assert.equal(activeHandInHostView.handCount, 12);

  console.log("Multiplayer smoke test passed: rooms, joining, private hands, hidden deck, turn validation, and synchronized draw.");
} finally {
  host.disconnect();
  guest.disconnect();
}
