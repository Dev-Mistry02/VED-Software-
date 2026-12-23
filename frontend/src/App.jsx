import AppRouter from "./routes/AppRouter.jsx";
import { AppointmentNotificationsProvider } from "./context/AppointmentNotificationsContext.jsx";
import { ToastProvider } from "./context/ToastContext.jsx";

export default function App() {
  return (
    <ToastProvider>
      <AppointmentNotificationsProvider>
        <AppRouter />
      </AppointmentNotificationsProvider>
    </ToastProvider>
  );
}
