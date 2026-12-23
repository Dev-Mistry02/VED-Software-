import { useCallback, useEffect, useRef, useState } from "react";
import { getOwnerDashboard } from "../services/dashboardService.js";

export function useOwnerDashboard(filters) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(null);
  const requestId = useRef(0);

  const refresh = useCallback(async () => {
    const currentRequestId = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const result = await getOwnerDashboard(filters);
      if (currentRequestId !== requestId.current) return null;
      setData(result);
      setUpdatedAt(new Date());
      return true;
    } catch (requestError) {
      if (currentRequestId !== requestId.current) return null;
      setError(requestError.message);
      return false;
    } finally {
      if (currentRequestId === requestId.current) setLoading(false);
    }
  }, [filters.from, filters.to, filters.branchId, filters.expandSchedule, filters.expandPatients]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      if (!document.hidden) refresh();
    }, 60_000);
    const refreshOnFocus = () => refresh();
    window.addEventListener("focus", refreshOnFocus);
    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", refreshOnFocus);
    };
  }, [refresh]);

  return { data, loading, error, refresh, updatedAt };
}
