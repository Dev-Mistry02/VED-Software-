import { Server } from "socket.io";
import { isFrontendOrigin } from "./config/env.js";

let socketServer;

export function initializeSocket(server) {
  socketServer = new Server(server, {
    cors: {
      origin: (origin, callback) => callback(null, isFrontendOrigin(origin)),
      methods: ["GET", "POST"],
    },
  });
  return socketServer;
}

export function emitNewAppointmentRequest() {
  if (!socketServer) throw new Error("Socket.IO has not been initialized.");
  socketServer.emit("appointment-request:created");
}
