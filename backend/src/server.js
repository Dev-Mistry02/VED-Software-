import { createServer } from "node:http";
import app from "./app.js";
import { connectDatabase } from "./config/database.js";
import { env } from "./config/env.js";
import { initializeSocket } from "./socket.js";

await connectDatabase();
const server = createServer(app);
const io = initializeSocket(server);
server.listen(env.port, () => {
  console.info(`AppointFlow API listening on port ${env.port}.`);
});

async function shutdown(signal) {
  console.info(`${signal} received; shutting down.`);
  io.close(() => process.exit(0));
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));