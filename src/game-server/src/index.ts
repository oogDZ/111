import http from "node:http";
import express, { type Request, type Response } from "express";
import { Server as SocketIOServer } from "socket.io";
import { TickLoop } from "./game/TickLoop";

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
// Socket.IO connection (full implementation: TASK-22)
// ---------------------------------------------------------------------------

io.on("connection", (socket) => {
  // TODO TASK-22: connectionHandler(socket, gameState)
  socket.disconnect();
});

// ---------------------------------------------------------------------------
// Tick loop
// ---------------------------------------------------------------------------

const tickLoop = new TickLoop();
tickLoop.start();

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
