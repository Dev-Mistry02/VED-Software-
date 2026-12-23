import { io } from "socket.io-client";

export function connectAppointmentNotifications() {
  const socketUrl = new URL(
    import.meta.env.VITE_API_URL
      || import.meta.env.VITE_API_BASE_URL
      || window.location.origin,
    window.location.origin,
  ).origin;
  return io(socketUrl, { path: "/socket.io" });
}
