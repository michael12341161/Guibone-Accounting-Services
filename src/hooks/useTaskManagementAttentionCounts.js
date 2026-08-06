import { useModulePermissions } from "../context/ModulePermissionsContext";
import { api } from "../services/api";
import { getAppointmentRows, getClientRows, getTaskRows } from "../utils/api_rows";
import { ROLE_IDS } from "../utils/helpers";
import { hasFeatureActionAccess } from "../utils/module_permissions";
import {
  countApprovedAppointmentsReadyForTasks,
  countMyTaskAttentionSteps,
  countOpenTasks,
} from "../utils/task_attention";
import { useAttentionPoll } from "./useAttentionPoll";

const TASK_MENU_ATTENTION_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY, ROLE_IDS.ACCOUNTANT];
const TASK_MENU_LIST_PARAMS = Object.freeze({ skip_deadline_monitor: 1 });
const EMPTY_COUNTS = Object.freeze({
  taskPendingCount: 0,
  clientAppointmentPendingCount: 0,
  myTaskPendingCount: 0,
});

export function useTaskManagementAttentionCounts() {
  const { permissions } = useModulePermissions();

  return useAttentionPoll({
    roles: TASK_MENU_ATTENTION_ROLES,
    emptyValue: EMPTY_COUNTS,
    deps: [permissions],
    load: async ({ signal, user }) => {
      const canOpenClientAppointments = hasFeatureActionAccess(user, "tasks", "client-appointments", permissions);
      const canCheckSteps = hasFeatureActionAccess(user, "work-update", "check-steps", permissions);
      const canApproveSteps = hasFeatureActionAccess(user, "work-update", "approve", permissions);

      const [taskResponse, appointmentResponse, clientResponse] = await Promise.all([
        api.get("task_list.php", {
          monitoringChangeResources: ["tasks"],
          params: TASK_MENU_LIST_PARAMS,
          signal,
        }),
        canOpenClientAppointments
          ? api.get("appointment_list.php", {
              monitoringChangeResources: ["appointments"],
              signal,
            })
          : null,
        canOpenClientAppointments
          ? api.get("client_list.php", {
              monitoringChangeResources: ["clients"],
              signal,
            })
          : null,
      ]);

      const tasks = getTaskRows(taskResponse);
      const appointments = getAppointmentRows(appointmentResponse);
      const clients = getClientRows(clientResponse);

      return {
        taskPendingCount: countOpenTasks(tasks),
        clientAppointmentPendingCount: canOpenClientAppointments
          ? countApprovedAppointmentsReadyForTasks({ appointments, tasks, clients })
          : 0,
        myTaskPendingCount: countMyTaskAttentionSteps(tasks, {
          canCheckSteps,
          canApproveSteps,
          user,
        }),
      };
    },
  });
}
