import { useEffect, useState } from "react";
import { io, type Socket } from "socket.io-client";
import type { GameState } from "../game/types";

export type OnlineRoom = {
  code: string;
  hostPlayerId: string;
  started: boolean;
  players: { playerId: string; name: string; connected: boolean }[];
};
export type RoomIdentity = { code: string; playerId: string };
export type OnlineAction =
  | { type: "draw" }
  | { type: "pickup"; handCardIds: string[]; discardCardIds: string[] }
  | { type: "meld"; cardIds: string[] }
  | { type: "layoff"; meldId: string; cardIds: string[] }
  | { type: "discard"; cardId: string }\n  | { type: "dark-knock"; actions: ({ type: "meld"; cardIds: string[] } | { type: "layoff"; meldId: string; cardIds: string[] })[]; discardCardId: string };

const STORAGE_KEY = "dummy-online-room";

export function useOnlineRoom(enabled: boolean) {
  const [socket, setSocket] = useState<Socket | null>(null);
  const [connected, setConnected] = useState(false);
  const [room, setRoom] = useState<OnlineRoom | null>(null);
  const [identity, setIdentity] = useState<RoomIdentity | null>(null);
  const [game, setGame] = useState<GameState | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) return;
    const connection = io(import.meta.env.VITE_SERVER_URL || undefined, {
      reconnection: true,
      reconnectionAttempts: Infinity,
    });
    setSocket(connection);
    const onConnect = () => {
      setConnected(true);
      const saved = sessionStorage.getItem(STORAGE_KEY);
      if (saved) {
        try { connection.emit("room:rejoin", JSON.parse(saved)); }
        catch { sessionStorage.removeItem(STORAGE_KEY); }
      }
    };
    const onDisconnect = () => setConnected(false);
    const onIdentity = (value: RoomIdentity) => {
      setIdentity(value);
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(value));
    };
    const onRoom = (value: OnlineRoom) => setRoom(value);
    const onGame = (value: GameState) => setGame(value);
    const onError = (message: string) => setError(message);
    connection.on("connect", onConnect);
    connection.on("disconnect", onDisconnect);
    connection.on("connect_error", () => setConnected(false));
    connection.on("room:identity", onIdentity);
    connection.on("room:update", onRoom);
    connection.on("game:state", onGame);
    connection.on("room:error", onError);
    return () => {
      connection.off("connect", onConnect);
      connection.off("disconnect", onDisconnect);
      connection.off("room:identity", onIdentity);
      connection.off("room:update", onRoom);
      connection.off("game:state", onGame);
      connection.off("room:error", onError);
      connection.disconnect();
      setSocket(null);
    };
  }, [enabled]);

  function createRoom(name: string) { setError(""); socket?.emit("room:create", { name }); }
  function joinRoom(code: string, name: string) { setError(""); socket?.emit("room:join", { code, name }); }
  function startGame() { setError(""); socket?.emit("game:start"); }
  function sendAction(action: OnlineAction) { setError(""); socket?.emit("game:action", action); }
  function leaveRoom() {
    socket?.emit("room:leave");
    sessionStorage.removeItem(STORAGE_KEY);
    setRoom(null);
    setIdentity(null);
    setGame(null);
    setError("");
  }

  return { connected, room, identity, game, error, setError, createRoom, joinRoom, startGame, sendAction, leaveRoom };
}
