import { api } from "../services/api";
import { getTaskRows } from "../utils/api_rows";
import { ROLE_IDS } from "../utils/helpers";
import { countOpenTasks } from "../utils/task_attention";
import { useAttentionPoll } from "./useAttentionPoll";

const TASK_ATTENTION_ROLES = [ROLE_IDS.ADMIN, ROLE_IDS.SECRETARY, ROLE_IDS.ACCOUNTANT];
const TASK_ATTENTION_LIST_PARAMS = Object.freeze({
  skip_deadline_monitor: 1,
  view: "dashboard",
});

export function usePendingTaskAttentionCount() {
  return useAttentionPoll({
    roles: TASK_ATTENTION_ROLES,
    load: async ({ signal }) => {
      const response = await api.get("task_list.php", {
        monitoringChangeResources: ["tasks"],
        params: TASK_ATTENTION_LIST_PARAMS,
        signal,
      });

      return countOpenTasks(getTaskRows(response));
    },
  });
}
