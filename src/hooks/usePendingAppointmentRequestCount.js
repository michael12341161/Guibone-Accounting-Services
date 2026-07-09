import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { AUTO_REFRESH_INTERVAL_MS } from "../components/auto/autoRefreshConfig";
import { api } from "../services/api";
import { ROLE_IDS } from "../utils/helpers";
import { countPendingAppointmentRequests } from "../utils/request_attention";
import { useAuth } from "./useAuth";

const APPOINTMENT_REQUEST_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY];
const APPOINTMENT_REQUEST_REFRESH_MS = AUTO_REFRESH_INTERVAL_MS;

function getAppointmentRows(response) {
  if (Array.isArray(response?.data?.appointments)) {
    return response.data.appointments;
  }

  if (Array.isArray(response?.data?.rows)) {
    return response.data.rows;
  }

  if (Array.isArray(response?.data)) {
    return response.data;
  }

  return [];
}

export function usePendingAppointmentRequestCount() {
  const location = useLocation();
  const { isAuthReady, role, user } = useAuth();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!isAuthReady || !APPOINTMENT_REQUEST_ROLES.includes(role)) {
      setCount(0);
      return undefined;
    }

    let active = true;
    let activeController = null;

    const loadCount = async () => {
      if (activeController) {
        activeController.abort();
      }

      const controller = new AbortController();
      activeController = controller;

      try {
        const response = await api.get("appointment_list.php", {
          monitoringChangeResources: ["appointments"],
          signal: controller.signal,
        });
        if (!active) return;

        setCount(countPendingAppointmentRequests(getAppointmentRows(response)));
      } catch (_) {
        if (!active || controller.signal.aborted) return;
        setCount(0);
      }
    };

    void loadCount();

    const handleWindowFocus = () => {
      void loadCount();
    };

    window.addEventListener("focus", handleWindowFocus);
    const intervalId = window.setInterval(() => {
      void loadCount();
    }, APPOINTMENT_REQUEST_REFRESH_MS);

    return () => {
      active = false;
      if (activeController) {
        activeController.abort();
      }
      window.removeEventListener("focus", handleWindowFocus);
      window.clearInterval(intervalId);
    };
  }, [isAuthReady, location.pathname, role, user?.id, user?.user_id, user?.User_ID]);

  return count;
}
