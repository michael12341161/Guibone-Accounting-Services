import { api } from "../services/api";
import { getAppointmentRows } from "../utils/api_rows";
import { ROLE_IDS } from "../utils/helpers";
import { countProcessingPaymentSubmissions } from "../utils/payment_attention";
import { useAttentionPoll } from "./useAttentionPoll";

const PAYMENT_PROCESSING_ROLES = [ROLE_IDS.ADMIN];

export function usePendingPaymentProcessingCount() {
  return useAttentionPoll({
    roles: PAYMENT_PROCESSING_ROLES,
    load: async ({ signal }) => {
      const response = await api.get("appointment_list.php", {
        monitoringChangeResources: ["appointments", "payments"],
        signal,
      });

      return countProcessingPaymentSubmissions(getAppointmentRows(response));
    },
  });
}
