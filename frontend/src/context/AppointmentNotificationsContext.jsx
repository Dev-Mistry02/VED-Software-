import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { getClinicSettings } from "../services/clinicSettingsService.js";
import { connectAppointmentNotifications } from "../services/socketService.js";

const AppointmentNotificationsContext = createContext(null);

function getNotificationAudio(audioRef) {
  if (!audioRef.current) {
    audioRef.current = new Audio(`${import.meta.env.BASE_URL}beep_beep.mp3`);
    audioRef.current.preload = "auto";
  }
  return audioRef.current;
}

function playNotificationSound(audioRef, audioUnlockTokenRef) {
  const audio = getNotificationAudio(audioRef);
  audioUnlockTokenRef.current += 1;
  audio.muted = false;
  audio.currentTime = 0;
  return audio.play();
}

export function AppointmentNotificationsProvider({ children }) {
  const [connected, setConnected] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const [soundError, setSoundError] = useState("");
  const soundEnabledRef = useRef(false);
  const soundPreferenceChangedRef = useRef(false);
  const notificationAudioRef = useRef(null);
  const audioUnlockTokenRef = useRef(0);
  const requestListenersRef = useRef(new Set());

  const subscribeToNewRequests = useCallback((listener) => {
    requestListenersRef.current.add(listener);
    return () => {
      requestListenersRef.current.delete(listener);
    };
  }, []);

  const setSoundPreference = useCallback((enabled) => {
    soundPreferenceChangedRef.current = true;
    soundEnabledRef.current = Boolean(enabled);
    setSoundEnabled(Boolean(enabled));
    setSoundError("");
  }, []);

  const testSound = useCallback(async () => {
    try {
      await playNotificationSound(notificationAudioRef, audioUnlockTokenRef);
      setSoundError("");
      return true;
    } catch (error) {
      setSoundError(error.message);
      return false;
    }
  }, []);

  useEffect(() => {
    let active = true;
    getClinicSettings()
      .then((settings) => {
        if (!active) return;
        if (!soundPreferenceChangedRef.current) {
          soundEnabledRef.current = Boolean(settings.soundAlertsEnabled);
          setSoundEnabled(Boolean(settings.soundAlertsEnabled));
        }
      })
      .catch((error) => {
        if (active) setSoundError(error.message);
      });
    return () => { active = false; };
  }, [setSoundPreference]);

  useEffect(() => {
    const socket = connectAppointmentNotifications();
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("connect_error", () => setConnected(false));
    socket.on("appointment-request:created", () => {
      requestListenersRef.current.forEach((listener) => listener());
      if (soundEnabledRef.current) {
        playNotificationSound(notificationAudioRef, audioUnlockTokenRef).catch((error) => setSoundError(error.message));
      }
    });
    return () => socket.disconnect();
  }, []);

  useEffect(() => {
    function unlockAudioAfterInteraction() {
      if (!soundEnabledRef.current) return;
      const audio = getNotificationAudio(notificationAudioRef);
      const unlockToken = ++audioUnlockTokenRef.current;
      audio.muted = true;
      audio.play()
        .then(() => {
          if (unlockToken !== audioUnlockTokenRef.current) return;
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        })
        .catch((error) => {
          if (unlockToken !== audioUnlockTokenRef.current) return;
          audio.muted = false;
          setSoundError(error.message);
        });
    }
    window.addEventListener("pointerdown", unlockAudioAfterInteraction);
    window.addEventListener("keydown", unlockAudioAfterInteraction);
    return () => {
      window.removeEventListener("pointerdown", unlockAudioAfterInteraction);
      window.removeEventListener("keydown", unlockAudioAfterInteraction);
    };
  }, []);

  useEffect(() => () => {
    audioUnlockTokenRef.current += 1;
    notificationAudioRef.current?.pause();
    notificationAudioRef.current = null;
  }, []);

  const value = useMemo(() => ({
    connected,
    soundEnabled,
    soundError,
    setSoundPreference,
    subscribeToNewRequests,
    testSound,
  }), [connected, soundEnabled, soundError, setSoundPreference, subscribeToNewRequests, testSound]);

  return <AppointmentNotificationsContext.Provider value={value}>{children}</AppointmentNotificationsContext.Provider>;
}

export function useAppointmentNotifications() {
  const context = useContext(AppointmentNotificationsContext);
  if (!context) throw new Error("useAppointmentNotifications must be used within AppointmentNotificationsProvider.");
  return context;
}
