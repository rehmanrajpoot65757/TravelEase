import { io } from "socket.io-client";
import { socketOrigin } from "./api";

export function connectRealtime(token) {
  return io(socketOrigin(), {
    auth: { token },
    reconnection: true,
    reconnectionAttempts: 8,
    timeout: 10000
  });
}
