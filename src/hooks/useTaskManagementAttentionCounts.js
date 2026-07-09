import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { AUTO_REFRESH_INTERVAL_MS } from "../components/auto/autoRefreshConfig";
import { useModulePermissions } from "../context/ModulePermissionsContext";
import { api } from "../services/api";
import { ROLE_IDS } from "../utils/helpers";
import { hasFeatureActionAccess } from "../utils/module_permissions";
import {
  countApprovedAppointmentsReadyForTasks,
  countMyTaskAttentionSteps,
  countOpenTasks,
} from "../utils/task_attention";
import { useAuth } from "./useAuth";

const TASK_MENU_ATTENTION_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY, ROLE_IDS.ACCOUNTANT];
const TASK_MENU_ATTENTION_REFRESH_MS = AUTO_REFRESH_INTERVAL_MS;
const TASK_MENU_LIST_PARAMS = Object.freeze({ skip_deadline_monitor: 1 });
const EMPTY_COUNTS = Object.freeze({
  taskPendingCount: 0,
  clientAppointmentPendingCount: 0,
  myTaskPendingCount: 0,
});

function getTaskRows(response) {
  if (Array.isArray(response?.data?.tasks)) {
    return response.data.tasks;
  }

  if (Array.isArray(response?.data)) {
    return response.data;
  }

  return [];
}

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

export function useTaskManagementAttentionCounts() {
  const location = useLocation();
  const { isAuthReady, role, user } = useAuth();
  const { permissions } = useModulePermissions();
  const [counts, setCounts] = useState(EMPTY_COUNTS);

  useEffect(() => {
    if (!isAuthReady || !TASK_MENU_ATTENTION_ROLES.includes(role)) {
      setCounts(EMPTY_COUNTS);
      return undefined;
    }

    const canOpenClientAppointments = hasFeatureActionAccess(user, "tasks", "client-appointments", permissions);
    const canCheckSteps = hasFeatureActionAccess(user, "work-update", "check-steps", permissions);
    const canApproveSteps = hasFeatureActionAccess(user, "work-update", "approve", permissions);

    let active = true;
    let activeController = null;

    const loadCounts = async () => {
      if (activeController) {
        activeController.abort();
      }

      const controller = new AbortController();
      activeController = controller;

      try {
        const taskRequest = api.get("task_list.php", {
          monitoringChangeResources: ["tasks"],
          params: TASK_MENU_LIST_PARAMS,
          signal: controller.signal,
        });
        const appointmentRequest = canOpenClientAppointments
          ? api.get("appointment_list.php", {
              monitoringChangeResources: ["appointments"],
              signal: controller.signal,
            })
          : Promise.resolve(null);
        const clientRequest = canOpenClientAppointments
          ? api.get("client_list.php", {
              monitoringChangeResources: ["clients"],
              signal: controller.signal,
            })
          : Promise.resolve(null);

        const [taskResponse, appointmentResponse, clientResponse] = await Promise.all([
          taskRequest,
          appointmentRequest,
          clientRequest,
        ]);
        if (!active) return;

        const tasks = getTaskRows(taskResponse);
        const appointments = getAppointmentRows(appointmentResponse);
        const clients = getClientRows(clientResponse);

        setCounts({
          taskPendingCount: countOpenTasks(tasks),
          clientAppointmentPendingCount: canOpenClientAppointments
            ? countApprovedAppointmentsReadyForTasks({ appointments, tasks, clients })
            : 0,
          myTaskPendingCount: countMyTaskAttentionSteps(tasks, {
            canCheckSteps,
            canApproveSteps,
            user,
          }),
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
    }, TASK_MENU_ATTENTION_REFRESH_MS);

    return () => {
      active = false;
      if (activeController) {
        activeController.abort();
      }
      window.removeEventListener("focus", handleWindowFocus);
      window.clearInterval(intervalId);
    };
  }, [isAuthReady, location.pathname, permissions, role, user]);

  return counts;
}