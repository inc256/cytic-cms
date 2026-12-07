import { useCallback, useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/auth/auth-context";
import {
  fetchCeoAttendance,
  fetchDesignerAttendance,
  fetchEmployeeAttendance,
  type AttendanceSnapshot,
} from "@/lib/attendance";

export function useAttendanceSnapshot() {
  const { state } = useAuth();
  const userId = state.status === "signed-in" ? state.user.id : null;
  const isCeo = state.status === "signed-in" && state.role === "CEO";
  const isDesigner = state.status === "signed-in" && state.role === "DESIGNER";
  const requestKey = `${userId ?? ""}:${isCeo ? "ceo" : isDesigner ? "designer" : "employee"}`;
  const [snapshot, setSnapshot] = useState<AttendanceSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const loadedRequest = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    if (loadedRequest.current !== requestKey) setLoading(true);
    setError(null);
    try {
      const attendance = isCeo
        ? await fetchCeoAttendance()
        : isDesigner
          ? await fetchDesignerAttendance(userId)
          : await fetchEmployeeAttendance(userId);
      setSnapshot(attendance);
      loadedRequest.current = requestKey;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load attendance.");
    } finally {
      loadedRequest.current = requestKey;
      setLoading(false);
    }
  }, [isCeo, isDesigner, requestKey, userId]);

  useEffect(() => {
    void refresh();
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, 30_000);
    return () => window.clearInterval(interval);
  }, [refresh]);

  return { snapshot, loading, error, refresh, isCeo };
}
