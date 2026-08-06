import { useCallback, useEffect, useMemo, useState } from "react";
import { AUTO_REFRESH_INTERVAL_MS, startAutoRefresh } from "../../components/auto/autoRefreshConfig";
import { api } from "../../services/api";
import { getAppointmentRows, getClientRows, getSchedulingRows, getTaskRows } from "../../utils/api_rows";
import { useErrorToastState } from "../../utils/feedback";
import { isTaskClosed, matchesRange } from "../../utils/reports";
import {
  buildEmployeeNameById,
  resolveEmployeeCreatedAt,
  resolvePaymentDate,
  selectTeamMembers,
} from "./report_helpers";

const EMPTY = Object.freeze([]);

// Single loader behind every report page. Each report declares only the
// datasets it needs, so a secretary opening the Appointments report never
// requests the user or client directories the admin-only reports rely on.
export function useReportDataset({
  range,
  withTasks = false,
  withAppointments = false,
  withConsultations = false,
  withUsers = false,
  withClients = false,
} = {}) {
  const [tasks, setTasks] = useState(EMPTY);
  const [appointments, setAppointments] = useState(EMPTY);
  const [consultations, setConsultations] = useState(EMPTY);
  const [users, setUsers] = useState(EMPTY);
  const [clients, setClients] = useState(EMPTY);
  const [loading, setLoading] = useState(true);
  const [, setError] = useErrorToastState("");

  const loadReports = useCallback(
    async ({ silent } = { silent: false }) => {
      try {
        setError("");

        const [tasksRes, appointmentsRes, schedulingRes, usersRes, clientsRes] = await Promise.all([
          withTasks ? api.get("task_list.php") : null,
          withAppointments ? api.get("appointment_list.php") : null,
          withConsultations ? api.get("scheduling_list.php").catch(() => null) : null,
          withUsers ? api.get("user_list.php") : null,
          withClients
            ? api
                .get("client_list.php", { params: { exclude_unapproved_self_signup: 1 } })
                .catch(() => null)
            : null,
        ]);

        if (withTasks) setTasks(getTaskRows(tasksRes));
        if (withAppointments) setAppointments(getAppointmentRows(appointmentsRes));
        if (withConsultations) setConsultations(getSchedulingRows(schedulingRes));
        if (withUsers) setUsers(Array.isArray(usersRes?.data?.users) ? usersRes.data.users : []);
        if (withClients) setClients(getClientRows(clientsRes));
      } catch (requestError) {
        setError(
          requestError?.response?.data?.message || requestError?.message || "Unable to load reports."
        );
        if (!silent) {
          setTasks(EMPTY);
          setAppointments(EMPTY);
          setConsultations(EMPTY);
          setUsers(EMPTY);
          setClients(EMPTY);
        }
      } finally {
        setLoading(false);
      }
    },
    [setError, withAppointments, withClients, withConsultations, withTasks, withUsers]
  );

  useEffect(() => {
    void loadReports({ silent: false });

    // Skip a tick while the previous refresh is still running: two
    // overlapping polls can resolve out of order and overwrite fresh
    // data with stale.
    let refreshInFlight = false;
    const intervalId = startAutoRefresh(() => {
      if (refreshInFlight) return;
      refreshInFlight = true;
      void (async () => {
        try {
          await loadReports({ silent: true });
        } finally {
          refreshInFlight = false;
        }
      })();
    }, AUTO_REFRESH_INTERVAL_MS);

    return () => {
      window.clearInterval(intervalId);
    };
  }, [loadReports]);

  // Range filters, matching the field each report window was keyed on before.
  const filteredTasks = useMemo(
    () =>
      tasks.filter((task) =>
        matchesRange(task?.due_date || task?.deadline || task?.created_at || task?.createdAt, range)
      ),
    [range, tasks]
  );

  const filteredAppointments = useMemo(
    () => appointments.filter((appointment) => matchesRange(appointment?.date || appointment?.Date, range)),
    [appointments, range]
  );

  const filteredPaymentAppointments = useMemo(
    () => appointments.filter((appointment) => matchesRange(resolvePaymentDate(appointment), range)),
    [appointments, range]
  );

  const filteredConsultations = useMemo(
    () =>
      consultations.filter((row) => {
        const dateRaw = row?.Date ?? row?.date ?? "";
        const dateStr = dateRaw ? String(dateRaw).slice(0, 10) : "";
        return matchesRange(dateStr, range);
      }),
    [consultations, range]
  );

  const clientsRegisteredInRange = useMemo(
    () =>
      clients.filter((client) =>
        matchesRange(
          client?.registered_at || client?.registeredAt || client?.created_at || client?.createdAt,
          range
        )
      ),
    [clients, range]
  );

  const openTasks = useMemo(() => filteredTasks.filter((task) => !isTaskClosed(task)), [filteredTasks]);
  const teamMembers = useMemo(() => selectTeamMembers(users), [users]);
  const employeeNameById = useMemo(() => buildEmployeeNameById(teamMembers), [teamMembers]);

  const teamMembersInRange = useMemo(
    () => teamMembers.filter((user) => matchesRange(resolveEmployeeCreatedAt(user), range)),
    [range, teamMembers]
  );

  return {
    loading,
    tasks,
    appointments,
    consultations,
    users,
    clients,
    filteredTasks,
    filteredAppointments,
    filteredPaymentAppointments,
    filteredConsultations,
    clientsRegisteredInRange,
    openTasks,
    teamMembers,
    teamMembersInRange,
    employeeNameById,
  };
}
