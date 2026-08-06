import {
  buildEmployeeNameById,
  composePersonName,
  joinPersonName,
  normalizeApprovalLabel,
  normalizePaymentStatus,
  normalizeReportValue,
  normalizeRoleLabel,
  resolveClientBusinessName,
  resolveClientDisplayName,
  resolveClientEmail,
  resolveEmployeeCreatedAt,
  resolveEmployeeDisplayName,
  resolveEmployeeRole,
  resolveEmployeeStatus,
  resolveEmployeeUsername,
  resolveTaskAssigneeId,
  resolveTaskAssigneeName,
  resolveTaskServiceName,
  resolveUserId,
  selectTeamMembers,
  toChartSeries,
} from "./report_helpers";

// The list endpoints return the same record under several column spellings
// (Client_ID / client_id / id, First_name / first_name, ...). Every resolver is
// a tolerant lookup over those spellings, so these tests pin the fallback order
// and the "-" placeholder the tables and exports rely on.

describe("normalizeReportValue", () => {
  it("returns a trimmed value when there is one", () => {
    expect(normalizeReportValue("  Acme  ")).toBe("Acme");
  });

  it("replaces the empty placeholders the backend emits", () => {
    expect(normalizeReportValue("")).toBe("-");
    expect(normalizeReportValue(null)).toBe("-");
    expect(normalizeReportValue(undefined)).toBe("-");
    expect(normalizeReportValue("--")).toBe("-");
    expect(normalizeReportValue("—")).toBe("-");
    // Mojibake em dash from a latin1/utf8 round trip.
    expect(normalizeReportValue("â€”")).toBe("-");
  });

  it("honours a custom fallback", () => {
    expect(normalizeReportValue("", "Unassigned")).toBe("Unassigned");
  });
});

describe("person name helpers", () => {
  it("joins the parts that are present", () => {
    expect(composePersonName(["Ada", "", "Lovelace"])).toBe("Ada Lovelace");
    expect(composePersonName(["Ada", null, undefined])).toBe("Ada");
  });

  it("returns an empty string when nothing is present", () => {
    expect(composePersonName([null, undefined, ""])).toBe("");
  });

  it("uses an em dash placeholder in joinPersonName", () => {
    expect(joinPersonName(["Ada", "Lovelace"])).toBe("Ada Lovelace");
    expect(joinPersonName([null, ""])).toBe("—");
  });
});

describe("normalizeRoleLabel", () => {
  it("resolves from the role name whatever the casing of the key", () => {
    expect(normalizeRoleLabel({ role: "Admin" })).toBe("Admin");
    expect(normalizeRoleLabel({ Role: "secretary" })).toBe("Secretary");
    expect(normalizeRoleLabel({ role_name: "ACCOUNTANT" })).toBe("Accountant");
    expect(normalizeRoleLabel({ Role_name: "client" })).toBe("Client");
  });

  it("falls back to the numeric role id", () => {
    expect(normalizeRoleLabel({ role_id: 1 })).toBe("Admin");
    expect(normalizeRoleLabel({ Role_id: 2 })).toBe("Secretary");
    expect(normalizeRoleLabel({ Role_ID: 3 })).toBe("Accountant");
    expect(normalizeRoleLabel({ roleId: 4 })).toBe("Client");
  });

  it("labels anything else as Other", () => {
    expect(normalizeRoleLabel({ role: "Auditor" })).toBe("Other");
    expect(normalizeRoleLabel({})).toBe("Other");
    expect(normalizeRoleLabel(null)).toBe("Other");
  });
});

describe("normalizeApprovalLabel", () => {
  it("maps the approval spellings onto three buckets", () => {
    expect(normalizeApprovalLabel({ approval_status: "Approved" })).toBe("Approved");
    expect(normalizeApprovalLabel({ status: "active" })).toBe("Approved");
    expect(normalizeApprovalLabel({ approval_status: "Rejected" })).toBe("Rejected");
    expect(normalizeApprovalLabel({ approval_status: "declined" })).toBe("Rejected");
    expect(normalizeApprovalLabel({ approval_status: "Pending" })).toBe("Pending");
  });

  it("treats a missing status as pending", () => {
    expect(normalizeApprovalLabel({})).toBe("Pending");
    expect(normalizeApprovalLabel(null)).toBe("Pending");
  });

  it("prefers approval_status over status", () => {
    expect(normalizeApprovalLabel({ approval_status: "Rejected", status: "active" })).toBe("Rejected");
  });
});

describe("normalizePaymentStatus", () => {
  it("folds separators and casing", () => {
    expect(normalizePaymentStatus("PAID")).toBe("Paid");
    expect(normalizePaymentStatus("due_today")).toBe("Due Today");
    expect(normalizePaymentStatus("last-day-extension")).toBe("Last Day Extension");
  });

  it("maps every rejection spelling onto one label", () => {
    expect(normalizePaymentStatus("reject")).toBe("Reject");
    expect(normalizePaymentStatus("rejected")).toBe("Reject");
    expect(normalizePaymentStatus("declined")).toBe("Reject");
  });

  it("treats an absent status as pending", () => {
    expect(normalizePaymentStatus("")).toBe("Pending");
    expect(normalizePaymentStatus(null)).toBe("Pending");
    expect(normalizePaymentStatus("not started")).toBe("Pending");
  });

  it("passes an unrecognised status through", () => {
    expect(normalizePaymentStatus("Refunded")).toBe("Refunded");
  });
});

describe("client resolvers", () => {
  it("prefers an explicit client_name over the composed parts", () => {
    expect(resolveClientDisplayName({ client_name: "Acme Corp", first_name: "Ada" })).toBe("Acme Corp");
  });

  it("composes the name from whichever casing the API used", () => {
    expect(resolveClientDisplayName({ First_name: "Ada", Last_name: "Lovelace" })).toBe("Ada Lovelace");
    expect(resolveClientDisplayName({ first_name: "Ada", middle_name: "M", last_name: "Lovelace" })).toBe(
      "Ada M Lovelace"
    );
  });

  it("falls back through username and email before the id placeholder", () => {
    expect(resolveClientDisplayName({ username: "ada" })).toBe("ada");
    expect(resolveClientDisplayName({ email: "ada@example.com" })).toBe("ada@example.com");
    expect(resolveClientDisplayName({ client_id: 7 })).toBe("Client #7");
    expect(resolveClientDisplayName({})).toBe("Client #?");
  });

  it("resolves the email across spellings", () => {
    expect(resolveClientEmail({ Email: "a@b.c" })).toBe("a@b.c");
    expect(resolveClientEmail({ user_email: "a@b.c" })).toBe("a@b.c");
    expect(resolveClientEmail({})).toBe("-");
  });

  it("resolves a business name across spellings", () => {
    expect(resolveClientBusinessName({ business_name: "Acme" })).toBe("Acme");
    expect(resolveClientBusinessName({ Business_Name: "Acme" })).toBe("Acme");
    expect(resolveClientBusinessName({})).toBe("-");
  });
});

describe("employee resolvers", () => {
  it("prefers the profile name over the employee name", () => {
    expect(
      resolveEmployeeDisplayName({ first_name: "Ada", last_name: "Lovelace", employee_first_name: "X" })
    ).toBe("Ada Lovelace");
  });

  it("falls back to the employee_* columns", () => {
    expect(resolveEmployeeDisplayName({ employee_first_name: "Grace", employee_last_name: "Hopper" })).toBe(
      "Grace Hopper"
    );
  });

  it("falls back to the id placeholder last", () => {
    expect(resolveEmployeeDisplayName({ id: 3 })).toBe("User #3");
    expect(resolveEmployeeDisplayName({})).toBe("User #?");
  });

  it("resolves username and email", () => {
    expect(resolveEmployeeUsername({ Username: "grace" })).toBe("grace");
    expect(resolveEmployeeUsername({})).toBe("-");
  });

  it("resolves the role, falling back to the raw value", () => {
    expect(resolveEmployeeRole({ role_id: 2 })).toBe("Secretary");
    expect(resolveEmployeeRole({ role: "Auditor" })).toBe("Auditor");
    expect(resolveEmployeeRole({})).toBe("Other");
  });

  describe("resolveEmployeeStatus", () => {
    it("uses an explicit status name when present", () => {
      expect(resolveEmployeeStatus({ employee_status: "active" })).toBe("Active");
      expect(resolveEmployeeStatus({ status: "INACTIVE" })).toBe("Inactive");
      expect(resolveEmployeeStatus({ status: "resigned" })).toBe("Resigned");
    });

    it("passes an unrecognised status name through", () => {
      expect(resolveEmployeeStatus({ status: "On Leave" })).toBe("On Leave");
    });

    it("maps the status table ids when no name is sent", () => {
      expect(resolveEmployeeStatus({ status_id: 1 })).toBe("Active");
      expect(resolveEmployeeStatus({ status_id: 3 })).toBe("Active");
      expect(resolveEmployeeStatus({ status_id: 2 })).toBe("Inactive");
      expect(resolveEmployeeStatus({ status_id: 4 })).toBe("Inactive");
      expect(resolveEmployeeStatus({ status_id: 5 })).toBe("Resigned");
    });

    it("assumes an existing account is active when nothing else is known", () => {
      expect(resolveEmployeeStatus({ id: 4 })).toBe("Active");
      expect(resolveEmployeeStatus({})).toBe("-");
    });
  });

  describe("resolveEmployeeCreatedAt", () => {
    it("reads the account creation date across spellings", () => {
      expect(resolveEmployeeCreatedAt({ created_at: "2026-01-05" })).toBe("2026-01-05");
      expect(resolveEmployeeCreatedAt({ Created_at: "2026-01-05" })).toBe("2026-01-05");
      expect(resolveEmployeeCreatedAt({ createdAt: "2026-01-05" })).toBe("2026-01-05");
    });

    it("returns an empty string when the account carries no date", () => {
      expect(resolveEmployeeCreatedAt({})).toBe("");
      expect(resolveEmployeeCreatedAt(null)).toBe("");
    });
  });
});

describe("id resolvers", () => {
  it("normalises a positive id to a string", () => {
    expect(resolveUserId({ id: 5 })).toBe("5");
    expect(resolveUserId({ User_ID: "7" })).toBe("7");
  });

  it("returns an empty string for a missing or invalid id", () => {
    expect(resolveUserId({ id: 0 })).toBe("");
    expect(resolveUserId({ id: -2 })).toBe("");
    expect(resolveUserId({})).toBe("");
  });

  it("reads a task assignee id from any of its column names", () => {
    expect(resolveTaskAssigneeId({ accountant_id: 3 })).toBe("3");
    expect(resolveTaskAssigneeId({ user_id: 4 })).toBe("4");
    expect(resolveTaskAssigneeId({})).toBe("");
  });
});

describe("resolveTaskAssigneeName", () => {
  const nameById = new Map([["3", "Grace Hopper"]]);

  it("prefers the resolved employee name", () => {
    expect(resolveTaskAssigneeName({ accountant_id: 3, accountant_name: "Stale" }, nameById)).toBe(
      "Grace Hopper"
    );
  });

  it("falls back to the name carried on the task", () => {
    expect(resolveTaskAssigneeName({ accountant_id: 9, accountant_name: "Ada" }, nameById)).toBe("Ada");
  });

  it("reports unassigned work", () => {
    expect(resolveTaskAssigneeName({}, nameById)).toBe("Unassigned");
    expect(resolveTaskAssigneeName({})).toBe("Unassigned");
  });
});

describe("resolveTaskServiceName", () => {
  it("returns the service label when the task carries one", () => {
    expect(typeof resolveTaskServiceName({ service_name: "Bookkeeping" })).toBe("string");
    expect(resolveTaskServiceName({ service_name: "Bookkeeping" })).toBe("Bookkeeping");
  });

  it("never returns an empty label, so a chart slice always has a name", () => {
    expect(resolveTaskServiceName({})).toBeTruthy();
    expect(resolveTaskServiceName(null)).toBeTruthy();
  });
});

describe("selectTeamMembers", () => {
  it("keeps staff and drops admin and client accounts", () => {
    const members = selectTeamMembers([
      { id: 1, role_id: 1 },
      { id: 2, role_id: 2 },
      { id: 3, role_id: 3 },
      { id: 4, role_id: 4 },
    ]);

    expect(members.map((member) => member.id).sort()).toEqual([2, 3]);
  });

  it("tolerates a missing or malformed list", () => {
    expect(selectTeamMembers(null)).toEqual([]);
    expect(selectTeamMembers([])).toEqual([]);
  });
});

describe("buildEmployeeNameById", () => {
  it("keys resolved names by their string id", () => {
    const map = buildEmployeeNameById([{ id: 3, first_name: "Grace", last_name: "Hopper" }]);
    expect(map.get("3")).toBe("Grace Hopper");
  });

  it("skips records with no usable id", () => {
    expect(buildEmployeeNameById([{ first_name: "Ada" }]).size).toBe(0);
    expect(buildEmployeeNameById(null).size).toBe(0);
  });
});

describe("toChartSeries", () => {
  it("turns a count map into name/value pairs", () => {
    const series = toChartSeries({ Completed: 3, Overdue: 1 });
    expect(series).toEqual(
      expect.arrayContaining([
        { name: "Completed", value: 3 },
        { name: "Overdue", value: 1 },
      ])
    );
  });

  it("returns an empty series for an empty input", () => {
    expect(toChartSeries({})).toEqual([]);
  });
});
