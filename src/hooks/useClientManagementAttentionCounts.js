import { api } from "../services/api";
import { getClientRows } from "../utils/api_rows";
import {
  countPendingClientProfiles,
  countPendingNewClientRegistrations,
} from "../utils/client_attention";
import { ROLE_IDS } from "../utils/helpers";
import { useAttentionPoll } from "./useAttentionPoll";

const CLIENT_ATTENTION_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY];
const EMPTY_COUNTS = Object.freeze({
  clientPendingCount: 0,
  newClientPendingCount: 0,
});

export function useClientManagementAttentionCounts() {
  return useAttentionPoll({
    roles: CLIENT_ATTENTION_ROLES,
    emptyValue: EMPTY_COUNTS,
    load: async ({ signal }) => {
      const [clientsResponse, newClientsResponse] = await Promise.all([
        api.get("client_list.php", {
          monitoringChangeResources: ["clients"],
          params: { exclude_unapproved_self_signup: 1 },
          signal,
        }),
        api.get("client_list.php", {
          monitoringChangeResources: ["clients"],
          params: { registration_source: "self_signup" },
          signal,
        }),
      ]);

      return {
        clientPendingCount: countPendingClientProfiles(getClientRows(clientsResponse)),
        newClientPendingCount: countPendingNewClientRegistrations(getClientRows(newClientsResponse)),
      };
    },
  });
}
