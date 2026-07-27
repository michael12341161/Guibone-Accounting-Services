import { api } from "../services/api";
import { getAppointmentRows } from "../utils/api_rows";
import { ROLE_IDS } from "../utils/helpers";
import { countPendingAppointmentRequests } from "../utils/request_attention";
import { useAttentionPoll } from "./useAttentionPoll";

const APPOINTMENT_REQUEST_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY];

export function usePendingAppointmentRequestCount() {
  return useAttentionPoll({
    roles: APPOINTMENT_REQUEST_ROLES,
    load: async ({ signal }) => {
      const response = await api.get("appointment_list.php", {
        monitoringChangeResources: ["appointments"],
        signal,
      });

      return countPendingAppointmentRequests(getAppointmentRows(response));
    },
  });
}
