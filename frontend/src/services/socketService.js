import { io } from "socket.io-client";

export function connectAppointmentNotifications() {
  const isLocalHost =
    window.location.hostname === "localhost"
    || window.location.hostname === "127.0.0.1";

  const apiBaseUrl = isLocalHost
    ? ""
    : (
        import.meta.env.VITE_API_URL
        ?? import.meta.env.VITE_API_BASE_URL
        ?? ""
      );

  const socketUrl = new URL(
    apiBaseUrl || window.location.origin,
    window.location.origin,
  ).origin;
  return io(socketUrl, { path: "/socket.io" });
}
