import { createServer } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";
import express from "express";
import { randomBytes, randomUUID } from "node:crypto";
import { Server } from "socket.io";
import { startGame, drawFromDeck, pickUpDiscardMeld, meldFromHand, layOff, discardFromHand, resolveDarkKnock } from "../src/game/rules";
import type { GameState } from "../src/game/types";

type Member = { playerId: string; name: string; socketId: string | null; connected: boolean; disconnectTimer?: ReturnType<typeof setTimeout> };
type Room = { code: string; hostPlayerId: string; members: Member[]; game: GameState | null };
type GameAction =
  | { type: "draw" }
  | { type: "pickup"; handCardIds: string[]; discardCardIds: string[] }
  | { type: "meld"; cardIds: string[] }
  | { type: "layoff"; meldId: string; cardIds: string[] }
  | { type: "discard"; cardId: string }\n  | { type: "dark-knock"; actions: ({ type: "meld"; cardIds: string[] } | { type: "layoff"; meldId: string; cardIds: string[] })[]; discardCardId: string };

const PORT = Number(process.env.PORT ?? 3001);
const allowedOrigin = process.env.CLIENT_ORIGIN?.split(",").map((v) => v.trim()).filter(Boolean);
const app = express();
const distPath = path.resolve(process.cwd(), "dist");
app.get("/healthz", (_request, response) => response.json({ ok: true, rooms: rooms.size }));
if (existsSync(distPath)) {
  app.use(express.static(distPath));
  app.get("*", (_request, response) => response.sendFile(path.join(distPath, "index.html")));
}
const httpServer = createServer(app);
const io = new Server(httpServer, { cors: { origin: allowedOrigin?.length ? allowedOrigin : true } });
const rooms = new Map<string, Room>();
const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function makeRoomCode(): string {
  let code = "";
  do { code = Array.from(randomBytes(5), (byte) => alphabet[byte % alphabet.length]).join(""); }
  while (rooms.has(code));
  return code;
}
function cleanName(value: unknown): string {
  return typeof value === "string" ? value.trim().slice(0, 18) || "Player" : "Player";
}
function roomFor(socket: import("socket.io").Socket): { room: Room; member: Member } | null {
  const code = socket.data.roomCode as string | undefined;
  const playerId = socket.data.playerId as string | undefined;
  const room = code ? rooms.get(code) : undefined;
  const member = room?.members.find((item) => item.playerId === playerId);
  return room && member ? { room, member } : null;
}
function publicRoom(room: Room) {
  return {
    code: room.code,
    hostPlayerId: room.hostPlayerId,
    started: !!room.game,
    players: room.members.map(({ playerId, name, connected }) => ({ playerId, name, connected })),
  };
}
function playerView(state: GameState, playerId: string): GameState {
  const finished = state.status === "finished";
  return {
    ...structuredClone(state),
    deck: state.deck.map((_, index) => ({ id: `hidden-deck-${index}`, rank: "2" as const, suit: "♠" as const })),
    players: state.players.map((player) => ({
      ...player,
      hand: finished || player.id === playerId ? player.hand : [],
      handCount: player.hand.length,
    })),
  };
}
function broadcastRoom(room: Room) {
  for (const member of room.members) {
    if (!member.socketId || !member.connected) continue;
    const target = io.sockets.sockets.get(member.socketId);
    if (!target) continue;
    target.emit("room:update", publicRoom(room));
    if (room.game) target.emit("game:state", playerView(room.game, member.playerId));
  }
}
function sendError(socket: import("socket.io").Socket, error: unknown) {
  socket.emit("room:error", error instanceof Error ? error.message : "Something went wrong.");
}

io.on("connection", (socket) => {
  socket.on("room:create", (payload: { name?: unknown } = {}) => {
    try {
      if (roomFor(socket)) throw new Error("You are already in a room.");
      const playerId = randomUUID();
      const room: Room = {
        code: makeRoomCode(), hostPlayerId: playerId,
        members: [{ playerId, name: cleanName(payload.name), socketId: socket.id, connected: true }],
        game: null,
      };
      rooms.set(room.code, room);
      socket.data.roomCode = room.code;
      socket.data.playerId = playerId;
      socket.join(room.code);
      socket.emit("room:identity", { code: room.code, playerId });
      broadcastRoom(room);
    } catch (error) { sendError(socket, error); }
  });

  socket.on("room:join", (payload: { code?: unknown; name?: unknown } = {}) => {
    try {
      if (roomFor(socket)) throw new Error("You are already in a room.");
      const code = typeof payload.code === "string" ? payload.code.trim().toUpperCase() : "";
      const room = rooms.get(code);
      if (!room) throw new Error("Room not found. Check the code and try again.");
      if (room.game) throw new Error("That game has already started.");
      if (room.members.length >= 4) throw new Error("That room is full.");
      const playerId = randomUUID();
      room.members.push({ playerId, name: cleanName(payload.name), socketId: socket.id, connected: true });
      socket.data.roomCode = code;
      socket.data.playerId = playerId;
      socket.join(code);
      socket.emit("room:identity", { code, playerId });
      broadcastRoom(room);
    } catch (error) { sendError(socket, error); }
  });

  socket.on("room:rejoin", (payload: { code?: unknown; playerId?: unknown } = {}) => {
    try {
      const code = typeof payload.code === "string" ? payload.code.toUpperCase() : "";
      const playerId = typeof payload.playerId === "string" ? payload.playerId : "";
      const room = rooms.get(code);
      const member = room?.members.find((item) => item.playerId === playerId);
      if (!room || !member) throw new Error("That room is no longer available.");
      if (member.connected && member.socketId !== socket.id) {
        io.sockets.sockets.get(member.socketId ?? "")?.disconnect(true);
      }
      if (member.disconnectTimer) clearTimeout(member.disconnectTimer);
      member.disconnectTimer = undefined;
      member.socketId = socket.id;
      member.connected = true;
      socket.data.roomCode = code;
      socket.data.playerId = playerId;
      socket.join(code);
      socket.emit("room:identity", { code, playerId });
      broadcastRoom(room);
    } catch (error) { sendError(socket, error); }
  });

  socket.on("game:start", () => {
    try {
      const context = roomFor(socket);
      if (!context) throw new Error("Join a room first.");
      const { room, member } = context;
      if (member.playerId !== room.hostPlayerId) throw new Error("Only the room host can start the game.");
      if (room.game) throw new Error("The game has already started.");
      if (room.members.length < 2) throw new Error("At least two players are needed.");
      if (room.members.some((player) => !player.connected)) throw new Error("Wait for all players to reconnect.");
      const game = startGame(room.members.map((player) => player.name));
      game.players.forEach((player, index) => { player.id = room.members[index].playerId; });
      room.game = game;
      broadcastRoom(room);
    } catch (error) { sendError(socket, error); }
  });

  socket.on("game:action", (action: GameAction) => {
    try {
      const context = roomFor(socket);
      if (!context?.room.game) throw new Error("There is no active game in this room.");
      const { room, member } = context;
      const game = room.game;
      if (!game) throw new Error("There is no active game in this room.");
      if (game.status !== "playing") throw new Error("The game has already ended.");
      if (game.players[game.turnIndex]?.id !== member.playerId) throw new Error("It is not your turn.");
      switch (action?.type) {
        case "draw": room.game = drawFromDeck(game); break;
        case "pickup": room.game = pickUpDiscardMeld(game, action.handCardIds, action.discardCardIds); break;
        case "meld": room.game = meldFromHand(game, action.cardIds); break;
        case "layoff": room.game = layOff(game, action.meldId, action.cardIds); break;
        case "discard": room.game = discardFromHand(game, action.cardId); break;\n        case "dark-knock": room.game = resolveDarkKnock(game, action.actions, action.discardCardId); break;
        default: throw new Error("Unknown game action.");
      }
      broadcastRoom(room);
    } catch (error) { sendError(socket, error); }
  });

  socket.on("room:leave", () => {
    const context = roomFor(socket);
    if (!context) return;
    if (context.room.game?.status === "playing") {
      sendError(socket, new Error("You cannot leave an active game. Finish the game first."));
      return;
    }
    const { room, member } = context;
    room.members = room.members.filter((item) => item.playerId !== member.playerId);
    socket.leave(room.code);
    socket.data.roomCode = undefined;
    socket.data.playerId = undefined;
    if (room.members.length === 0) rooms.delete(room.code);
    else {
      if (room.hostPlayerId === member.playerId) room.hostPlayerId = room.members[0].playerId;
      broadcastRoom(room);
    }
  });

  socket.on("disconnect", () => {
    const context = roomFor(socket);
    if (!context) return;
    const { room, member } = context;
    if (member.socketId !== socket.id) return;
    member.connected = false;
    member.socketId = null;
    if (!room.game || room.game.status === "finished") {
      member.disconnectTimer = setTimeout(() => {
        const stillOffline = room.members.find((item) => item.playerId === member.playerId && !item.connected);
        if (stillOffline && (!room.game || room.game.status === "finished")) {
          room.members = room.members.filter((item) => item.playerId !== member.playerId);
          if (room.hostPlayerId === member.playerId && room.members[0]) room.hostPlayerId = room.members[0].playerId;
          if (room.members.length === 0) rooms.delete(room.code);
          else broadcastRoom(room);
        }
      }, 30_000);
    }
    if (room.members.length === 0) rooms.delete(room.code);
    else broadcastRoom(room);
  });
});

httpServer.listen(PORT, () => console.log(`Dummy multiplayer server listening on port ${PORT}`));
