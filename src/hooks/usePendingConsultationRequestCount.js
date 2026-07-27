import { api } from "../services/api";
import { getSchedulingRows } from "../utils/api_rows";
import { ROLE_IDS } from "../utils/helpers";
import { countPendingConsultationRequests } from "../utils/request_attention";
import { useAttentionPoll } from "./useAttentionPoll";

const CONSULTATION_REQUEST_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY];

export function usePendingConsultationRequestCount() {
  return useAttentionPoll({
    roles: CONSULTATION_REQUEST_ROLES,
    load: async ({ signal }) => {
      const response = await api.get("scheduling_list.php", {
        monitoringChangeResources: ["scheduling"],
        signal,
      });

      return countPendingConsultationRequests(getSchedulingRows(response));
    },
  });
}
