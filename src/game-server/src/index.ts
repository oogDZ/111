import http from "node:http";
import express, { type Request, type Response } from "express";
import { Server as SocketIOServer } from "socket.io";
import { GameState } from "./game/GameState";
import { TickLoop } from "./game/TickLoop";
import { connectionHandler } from "./handlers/connectionHandler";

const PORT = Number(process.env["PORT"] ?? 3000);

const app = express();

// ---------------------------------------------------------------------------
// Health endpoint
// ---------------------------------------------------------------------------

app.get("/health", (_req: Request, res: Response) => {
  res.status(200).json({ status: "ok" });
});

// ---------------------------------------------------------------------------
// HTTP + Socket.IO server
// ---------------------------------------------------------------------------

const httpServer = http.createServer(app);

const io = new SocketIOServer(httpServer, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"],
  },
});

// ---------------------------------------------------------------------------
// In-memory game state (single global match)
// ---------------------------------------------------------------------------

const gameState = new GameState();

// ---------------------------------------------------------------------------
// Socket.IO connection
// ---------------------------------------------------------------------------

io.on("connection", (socket) => {
  connectionHandler(socket, gameState, io);
});

// ---------------------------------------------------------------------------
// Tick loop — integrated with GameState + Socket.IO (TASK-20)
// ---------------------------------------------------------------------------

const tickLoop = new TickLoop();
tickLoop.start(gameState, io);

// ---------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------

httpServer.listen(PORT, () => {
  console.log(`game-server listening on port ${PORT}`);
});

// Graceful shutdown
process.on("SIGTERM", () => {
  tickLoop.stop();
  httpServer.close();
});

export { httpServer, io, tickLoop };
