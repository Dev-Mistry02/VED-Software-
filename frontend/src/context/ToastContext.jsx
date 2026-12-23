import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { CircleAlert, CircleCheck, X } from "lucide-react";

const ToastContext = createContext(null);
let nextToastId = 0;

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timeouts = useRef(new Map());

  const dismiss = useCallback((id) => {
    const timeout = timeouts.current.get(id);
    if (timeout) window.clearTimeout(timeout);
    timeouts.current.delete(id);
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);

  const notify = useCallback((message, type = "success") => {
    const text = String(message || "").trim();
    if (!text) return;
    const id = ++nextToastId;
    setToasts((current) => [...current, { id, message: text, type }].slice(-4));
    timeouts.current.set(id, window.setTimeout(() => dismiss(id), 4000));
  }, [dismiss]);

  const success = useCallback((message) => notify(message, "success"), [notify]);
  const error = useCallback((message) => notify(message, "error"), [notify]);
  const value = useMemo(() => ({ success, error }), [success, error]);

  useEffect(() => () => {
    timeouts.current.forEach((timeout) => window.clearTimeout(timeout));
    timeouts.current.clear();
  }, []);

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div className="toast-viewport" aria-label="Notifications">
        {toasts.map((toast) => {
          const Icon = toast.type === "error" ? CircleAlert : CircleCheck;
          return (
            <div
              className={`app-toast app-toast-${toast.type}`}
              key={toast.id}
              role={toast.type === "error" ? "alert" : "status"}
              aria-live={toast.type === "error" ? "assertive" : "polite"}
            >
              <Icon size={18} aria-hidden="true" />
              <span>{toast.message}</span>
              <button type="button" aria-label="Dismiss notification" onClick={() => dismiss(toast.id)}>
                <X size={15} />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used within ToastProvider.");
  return context;
}
