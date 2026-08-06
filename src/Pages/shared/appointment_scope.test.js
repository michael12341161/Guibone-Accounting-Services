import {
  APPOINTMENT_SCOPES,
  getAppointmentDecisionStatusSortRank,
  getAppointmentRequestSortRank,
  isConsultationAppointment,
  normalizePaymentStatusKey,
  resolveAppointmentScope,
} from "./appointment_helpers";

/**
 * The admin and secretary appointment screens were 1,412 and 1,407 lines and
 * differed on 29 of them. Two of those differences were real behaviour, and
 * they are the whole risk of merging the pages:
 *
 *   1. the admin list promotes payment-blocked requests to the top
 *   2. the secretary list hides consultations
 *
 * Both are now single functions with a scope table, so these tests pin exactly
 * what each role gets. If the merge had changed either, one of these fails.
 */

describe("getAppointmentRequestSortRank — the admin ordering", () => {
  // Baseline: pending sorts first (0), approved last (2), everything else 1.
  it("matches the plain decision rank when payment is settled", () => {
    expect(getAppointmentRequestSortRank("pending", "paid")).toBe(0);
    expect(getAppointmentRequestSortRank("approved", "paid")).toBe(2);
    expect(getAppointmentRequestSortRank("declined", "paid")).toBe(1);
    expect(getAppointmentRequestSortRank("reschedule", "paid")).toBe(1);
  });

  it.each([
    ["pending", "no payment recorded yet"],
    ["due_today", "due today"],
    ["last_day_extension", "on its final extension"],
    ["penalty", "already incurring a penalty"],
  ])("promotes a pending request whose payment is %s", (paymentKey) => {
    expect(getAppointmentRequestSortRank("pending", paymentKey)).toBe(-1);
  });

  it("accepts the payment status in any of the forms the API sends", () => {
    // normalizePaymentStatusKey does the flattening; these are the spellings
    // that reach it from the database and the query string.
    expect(getAppointmentRequestSortRank("pending", "Due Today")).toBe(-1);
    expect(getAppointmentRequestSortRank("pending", "due-today")).toBe(-1);
    expect(getAppointmentRequestSortRank("pending", "DueToday")).toBe(-1);
    expect(getAppointmentRequestSortRank("pending", "Last Day Extension")).toBe(-1);
  });

  it("only promotes requests that are still awaiting a decision", () => {
    // An approved or declined request is not actionable, so an unsettled
    // payment must not lift it above the pending queue.
    expect(getAppointmentRequestSortRank("approved", "penalty")).toBe(2);
    expect(getAppointmentRequestSortRank("declined", "due_today")).toBe(1);
    expect(getAppointmentRequestSortRank("reschedule", "penalty")).toBe(1);
  });

  it("does not promote a paid or processing request", () => {
    expect(getAppointmentRequestSortRank("pending", "paid")).toBe(0);
    expect(getAppointmentRequestSortRank("pending", "processing")).toBe(0);
  });

  it("promotes when the payment status is missing entirely", () => {
    // An absent status normalises to "pending", which is in the promote list -
    // an appointment with no payment row yet still needs attention.
    expect(getAppointmentRequestSortRank("pending", "")).toBe(-1);
    expect(getAppointmentRequestSortRank("pending", null)).toBe(-1);
    expect(getAppointmentRequestSortRank("pending", undefined)).toBe(-1);
  });

  it("treats a rejected payment as settled rather than actionable", () => {
    // "reject" is deliberately absent from the promote list.
    expect(normalizePaymentStatusKey("declined")).toBe("reject");
    expect(getAppointmentRequestSortRank("pending", "rejected")).toBe(0);
    expect(getAppointmentRequestSortRank("pending", "declined")).toBe(0);
  });

  it("orders a realistic queue the way the admin screen expects", () => {
    const rows = [
      { id: "approved", status: "approved", payment: "paid" },
      { id: "pending-paid", status: "pending", payment: "paid" },
      { id: "declined", status: "declined", payment: "paid" },
      { id: "pending-unpaid", status: "pending", payment: "due_today" },
    ];

    const ordered = [...rows]
      .map((row, index) => ({ row, index }))
      .sort((a, b) => {
        const diff =
          getAppointmentRequestSortRank(a.row.status, a.row.payment) -
          getAppointmentRequestSortRank(b.row.status, b.row.payment);
        return diff !== 0 ? diff : a.index - b.index;
      })
      .map(({ row }) => row.id);

    expect(ordered).toEqual(["pending-unpaid", "pending-paid", "declined", "approved"]);
  });
});

describe("the secretary ordering ignores payment", () => {
  it("is the plain decision rank whatever the payment status", () => {
    // The secretary screen calls getAppointmentDecisionStatusSortRank directly.
    // This is the difference the merge has to preserve.
    for (const payment of ["paid", "due_today", "penalty", "", "last_day_extension"]) {
      expect(getAppointmentDecisionStatusSortRank("pending")).toBe(0);
      expect(getAppointmentRequestSortRank("pending", payment)).toBeLessThanOrEqual(0);
    }
  });

  it("differs from the admin ordering exactly on unsettled pending requests", () => {
    const cases = [
      ["pending", "due_today"],
      ["pending", "penalty"],
      ["pending", ""],
      ["pending", "paid"],
      ["approved", "penalty"],
      ["declined", "due_today"],
    ];

    const divergent = cases.filter(
      ([status, payment]) =>
        getAppointmentRequestSortRank(status, payment) !==
        getAppointmentDecisionStatusSortRank(status)
    );

    expect(divergent).toEqual([
      ["pending", "due_today"],
      ["pending", "penalty"],
      ["pending", ""],
    ]);
  });
});

describe("isConsultationAppointment — the secretary filter", () => {
  it("matches on the service name", () => {
    expect(isConsultationAppointment("Consultation", "")).toBe(true);
    expect(isConsultationAppointment("consultation", "")).toBe(true);
    expect(isConsultationAppointment("CONSULTATION", "")).toBe(true);
  });

  it("matches on a [Type] Consultation meta line in the description", () => {
    expect(isConsultationAppointment("Tax Filing", "[Type] Consultation")).toBe(true);
    expect(isConsultationAppointment("Tax Filing", "  [Type]  Consultation  ")).toBe(true);
    expect(isConsultationAppointment("Tax Filing", "[type] consultation")).toBe(true);
  });

  it("finds the meta line anywhere in a multi-line description", () => {
    const description = "Client notes here\n[Type] Consultation\n[Attachment] file.pdf";
    expect(isConsultationAppointment("Tax Filing", description)).toBe(true);
  });

  it("does not match an ordinary appointment", () => {
    expect(isConsultationAppointment("Tax Filing", "Regular filing work")).toBe(false);
    expect(isConsultationAppointment("", "")).toBe(false);
    expect(isConsultationAppointment(null, null)).toBe(false);
  });

  it("does not match a service name that merely contains the word", () => {
    // The name check is an exact match; only the meta line is a pattern.
    expect(isConsultationAppointment("Consultation Follow-up", "")).toBe(false);
    expect(isConsultationAppointment("Pre-Consultation", "")).toBe(false);
  });

  it("does not match the word inside prose", () => {
    expect(isConsultationAppointment("Tax Filing", "Booked after a consultation")).toBe(false);
    expect(isConsultationAppointment("Tax Filing", "[Notes] Consultation")).toBe(false);
  });
});

describe("APPOINTMENT_SCOPES", () => {
  it("gives admin every appointment and the payment-aware ordering", () => {
    expect(APPOINTMENT_SCOPES.admin).toEqual({
      formId: "admin-appointment-edit-form",
      includeConsultations: true,
      prioritizeUnpaidRequests: true,
    });
  });

  it("hides consultations from the secretary and sorts by decision only", () => {
    expect(APPOINTMENT_SCOPES.secretary).toEqual({
      formId: "secretary-appointment-edit-form",
      includeConsultations: false,
      prioritizeUnpaidRequests: false,
    });
  });

  it("keeps the two form ids distinct", () => {
    // Both screens can be mounted in the same app; a shared id would make the
    // submit button of one drive the form of the other.
    expect(APPOINTMENT_SCOPES.admin.formId).not.toBe(APPOINTMENT_SCOPES.secretary.formId);
  });

  it("resolves a known scope", () => {
    expect(resolveAppointmentScope("admin")).toBe(APPOINTMENT_SCOPES.admin);
    expect(resolveAppointmentScope("secretary")).toBe(APPOINTMENT_SCOPES.secretary);
  });

  it("falls back to admin for an unknown or missing scope", () => {
    // Failing open to the fuller view is the safer default: the admin scope
    // hides nothing, so a typo cannot silently drop rows from a list.
    expect(resolveAppointmentScope("accountant")).toBe(APPOINTMENT_SCOPES.admin);
    expect(resolveAppointmentScope("")).toBe(APPOINTMENT_SCOPES.admin);
    expect(resolveAppointmentScope(undefined)).toBe(APPOINTMENT_SCOPES.admin);
  });

  it("differs on exactly three keys, all of them intentional", () => {
    const differing = Object.keys(APPOINTMENT_SCOPES.admin).filter(
      (key) => APPOINTMENT_SCOPES.admin[key] !== APPOINTMENT_SCOPES.secretary[key]
    );
    expect(differing.sort()).toEqual([
      "formId",
      "includeConsultations",
      "prioritizeUnpaidRequests",
    ]);
  });
});

describe("the payment pill divergence was dead code", () => {
  it("never sees a key the two old implementations disagreed on", () => {
    // The admin copy of paymentStatusPillClass also tested for "rejected" and
    // "declined"; the secretary copy tested only "reject". Both branches paint
    // rose, and normalizePaymentStatusKey collapses all three to "reject"
    // before the pill class is chosen - so the copies could never disagree.
    // This is the evidence for keeping one of them rather than reconciling.
    for (const spelling of ["reject", "rejected", "declined", "Declined", "REJECTED"]) {
      expect(normalizePaymentStatusKey(spelling)).toBe("reject");
    }
  });
});
