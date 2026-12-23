import { io } from "socket.io-client";

export function connectAppointmentNotifications() {
  const apiBaseUrl =
    import.meta.env.VITE_API_URL
    ?? import.meta.env.VITE_API_BASE_URL
    ?? (import.meta.env.PROD ? "https://ved-software-backend.onrender.com" : "");

  const socketUrl = new URL(
    apiBaseUrl || window.location.origin,
    window.location.origin,
  ).origin;
  return io(socketUrl, { path: "/socket.io" });
}
