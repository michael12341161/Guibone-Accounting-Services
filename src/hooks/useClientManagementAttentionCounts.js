import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { AUTO_REFRESH_INTERVAL_MS } from "../components/auto/autoRefreshConfig";
import { api } from "../services/api";
import { ROLE_IDS } from "../utils/helpers";
import {
  countPendingClientProfiles,
  countPendingNewClientRegistrations,
} from "../utils/client_attention";
import { useAuth } from "./useAuth";

const CLIENT_ATTENTION_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY];
const CLIENT_ATTENTION_REFRESH_MS = AUTO_REFRESH_INTERVAL_MS;
const EMPTY_COUNTS = Object.freeze({
  clientPendingCount: 0,
  newClientPendingCount: 0,
});

function getClientRows(response) {
  if (Array.isArray(response?.data?.clients)) {
    return response.data.clients;
  }

  if (Array.isArray(response?.data?.rows)) {
    return response.data.rows;
  }

  if (Array.isArray(response?.data)) {
    return response.data;
  }

  return [];
}

export function useClientManagementAttentionCounts() {
  const location = useLocation();
  const { isAuthReady, role, user } = useAuth();
  const [counts, setCounts] = useState(EMPTY_COUNTS);

  useEffect(() => {
    if (!isAuthReady || !CLIENT_ATTENTION_ROLES.includes(role)) {
      setCounts(EMPTY_COUNTS);
      return undefined;
    }

    let active = true;
    let activeController = null;

    const loadCounts = async () => {
      if (activeController) {
        activeController.abort();
      }

      const controller = new AbortController();
      activeController = controller;

      try {
        const [clientsResponse, newClientsResponse] = await Promise.all([
          api.get("client_list.php", {
            monitoringChangeResources: ["clients"],
            params: { exclude_unapproved_self_signup: 1 },
            signal: controller.signal,
          }),
          api.get("client_list.php", {
            monitoringChangeResources: ["clients"],
            params: { registration_source: "self_signup" },
            signal: controller.signal,
          }),
        ]);
        if (!active) return;

        setCounts({
          clientPendingCount: countPendingClientProfiles(getClientRows(clientsResponse)),
          newClientPendingCount: countPendingNewClientRegistrations(getClientRows(newClientsResponse)),
        });
      } catch (_) {
        if (!active || controller.signal.aborted) return;
        setCounts(EMPTY_COUNTS);
      }
    };

    void loadCounts();

    const handleWindowFocus = () => {
      void loadCounts();
    };

    window.addEventListener("focus", handleWindowFocus);
    const intervalId = window.setInterval(() => {
      void loadCounts();
    }, CLIENT_ATTENTION_REFRESH_MS);

    return () => {
      active = false;
      if (activeController) {
        activeController.abort();
      }
      window.removeEventListener("focus", handleWindowFocus);
      window.clearInterval(intervalId);
    };
  }, [isAuthReady, location.pathname, role, user?.id, user?.user_id, user?.User_ID]);

  return counts;
}
