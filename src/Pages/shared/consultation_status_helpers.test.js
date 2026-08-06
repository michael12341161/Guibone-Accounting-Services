import {
  REJECTED_CONSULTATION_STATUSES,
  normalizeConsultationStatus,
  canRescheduleConsultation,
} from "./consultation_status_helpers";

/**
 * Characterization tests for the consultation status rules, written against the
 * two implementations this module replaced.
 *
 * The client page and the admin page each had their own copy. The interesting
 * part is that they were *not* identical - the admin copy mapped four spellings
 * the client copy passed through untouched - so "just delete one" was not
 * automatically safe. What made it safe is that the divergence is unreachable
 * from stored data, and that is asserted below rather than left as a claim.
 */

/** The client page's `normalizeAppointmentStatus`, exactly as it was. */
const legacyClientNormalize = (value) => {
  const status = String(value || "").trim();
  if (!status) return "Pending";
  const lower = status.toLowerCase();
  if (lower === "active") return "Approved";
  if (REJECTED_CONSULTATION_STATUSES.has(lower)) return "Rejected";
  if (lower === "rescheduled") return "Reschedule";
  return status;
};

/** The admin page's `normalizeStatus`, exactly as it was. */
const legacyAdminNormalize = (status) => {
  const value = String(status ?? "").trim();
  if (!value) return "Pending";
  const lower = value.toLowerCase();
  if (lower === "active") return "Approved";
  if (lower === "pending") return "Pending";
  if (lower === "approved") return "Approved";
  if (
    lower === "reject" ||
    lower === "rejected" ||
    lower === "declined" ||
    lower === "cancelled" ||
    lower === "canceled"
  ) {
    return "Rejected";
  }
  if (lower === "reschedule" || lower === "rescheduled") return "Reschedule";
  if (lower === "completed") return "Completed";
  return value;
};

/**
 * Every value the `status` table can hold for the APPOINTMENT and CONSULTATION
 * groups. Read off the live schema, not invented.
 */
const STORED_STATUSES = ["Approved", "Pending", "Reject", "Reschedule"];

describe("the values the schema can actually produce", () => {
  it.each(STORED_STATUSES)("normalizes %s identically to both originals", (stored) => {
    // The whole basis for consolidating: on real data the two copies never
    // disagreed, so replacing them cannot change what anyone sees.
    expect(normalizeConsultationStatus(stored)).toBe(legacyClientNormalize(stored));
    expect(normalizeConsultationStatus(stored)).toBe(legacyAdminNormalize(stored));
  });

  it.each(STORED_STATUSES)("answers canReschedule identically for %s", (stored) => {
    const legacyClient = () => {
      const value = legacyClientNormalize(stored).toLowerCase();
      return !REJECTED_CONSULTATION_STATUSES.has(value) && value !== "completed";
    };
    const legacyAdmin = () => {
      const value = legacyAdminNormalize(stored).toLowerCase();
      return !REJECTED_CONSULTATION_STATUSES.has(value) && value !== "completed";
    };
    expect(canRescheduleConsultation(stored)).toBe(legacyClient());
    expect(canRescheduleConsultation(stored)).toBe(legacyAdmin());
  });
});

describe("where the two originals disagreed", () => {
  // Kept explicit so the consolidation is reviewable: these are the inputs that
  // changed behaviour on the client page, and every one is a spelling the
  // status table does not store.
  const divergent = [
    ["pending", "pending", "Pending"],
    ["approved", "approved", "Approved"],
    ["completed", "completed", "Completed"],
    ["reschedule", "reschedule", "Reschedule"],
  ];

  it.each(divergent)("%s: client passed it through, admin canonicalised it", (input, client, admin) => {
    expect(legacyClientNormalize(input)).toBe(client);
    expect(legacyAdminNormalize(input)).toBe(admin);
    expect(legacyClientNormalize(input)).not.toBe(legacyAdminNormalize(input));
  });

  it.each(divergent)("%s: the shared rule takes the admin answer", (input, _client, admin) => {
    // The admin copy is a strict superset, so the client page gains mappings
    // rather than losing any. Casing was the only thing at stake - every
    // downstream comparison already lowercased.
    expect(normalizeConsultationStatus(input)).toBe(admin);
  });

  it("never changes a reschedule decision, even on the divergent inputs", () => {
    // The reason the divergence was harmless: canReschedule lowercases first.
    for (const [input] of divergent) {
      const legacy = legacyClientNormalize(input).toLowerCase();
      expect(canRescheduleConsultation(input)).toBe(
        !REJECTED_CONSULTATION_STATUSES.has(legacy) && legacy !== "completed"
      );
    }
  });
});

describe("normalizeConsultationStatus", () => {
  it("defaults an empty status to Pending", () => {
    expect(normalizeConsultationStatus("")).toBe("Pending");
    expect(normalizeConsultationStatus("   ")).toBe("Pending");
    expect(normalizeConsultationStatus(null)).toBe("Pending");
    expect(normalizeConsultationStatus(undefined)).toBe("Pending");
  });

  it("maps the stored 'Reject' row to the word users are shown", () => {
    // The status table stores "Reject"; every screen says "Rejected".
    expect(normalizeConsultationStatus("Reject")).toBe("Rejected");
  });

  it.each(["declined", "cancelled", "canceled", "REJECTED"])(
    "treats %s as rejected too",
    (value) => {
      expect(normalizeConsultationStatus(value)).toBe("Rejected");
    }
  );

  it("treats the legacy 'active' spelling as approved", () => {
    expect(normalizeConsultationStatus("active")).toBe("Approved");
  });

  it("accepts both reschedule spellings", () => {
    expect(normalizeConsultationStatus("reschedule")).toBe("Reschedule");
    expect(normalizeConsultationStatus("rescheduled")).toBe("Reschedule");
  });

  it("shows an unrecognised status verbatim rather than mislabelling it", () => {
    expect(normalizeConsultationStatus("Awaiting Payment")).toBe("Awaiting Payment");
    expect(normalizeConsultationStatus("  On Hold  ")).toBe("On Hold");
  });

  it("survives a non-string", () => {
    expect(normalizeConsultationStatus(42)).toBe("42");
  });

  it("never renders a falsy non-string as the status text", () => {
    // The fifth divergence, and the one this test suite found rather than the
    // read-through: the client copy guarded with `|| ""` and the admin copy with
    // `?? ""`, so a numeric 0 became "Pending" on one page and the literal "0"
    // on the other. Unreachable on both today, but "0" is never a status, so
    // the shared rule keeps the client's form.
    expect(normalizeConsultationStatus(0)).toBe("Pending");
    expect(normalizeConsultationStatus(false)).toBe("Pending");
    expect(normalizeConsultationStatus(NaN)).toBe("Pending");
  });
});

describe("canRescheduleConsultation", () => {
  it("allows a pending or approved consultation to be moved", () => {
    expect(canRescheduleConsultation("Pending")).toBe(true);
    expect(canRescheduleConsultation("Approved")).toBe(true);
    expect(canRescheduleConsultation("Reschedule")).toBe(true);
  });

  it.each(["Reject", "rejected", "declined", "cancelled", "canceled"])(
    "refuses a %s consultation",
    (status) => {
      // The server refuses these, so offering the action would accept a request
      // in the UI that is then quietly turned down.
      expect(canRescheduleConsultation(status)).toBe(false);
    }
  );

  it("refuses a completed consultation", () => {
    expect(canRescheduleConsultation("Completed")).toBe(false);
    expect(canRescheduleConsultation("completed")).toBe(false);
  });

  it("allows an empty status, which normalizes to Pending", () => {
    expect(canRescheduleConsultation("")).toBe(true);
    expect(canRescheduleConsultation(null)).toBe(true);
  });
});

describe("REJECTED_CONSULTATION_STATUSES", () => {
  it("holds exactly the spellings both pages recognised", () => {
    // Pinned as a set, so adding or dropping a spelling is a deliberate edit.
    expect([...REJECTED_CONSULTATION_STATUSES].sort()).toEqual([
      "canceled",
      "cancelled",
      "declined",
      "reject",
      "rejected",
    ]);
  });

  it("is keyed on lowercase, which is how every call site queries it", () => {
    expect(REJECTED_CONSULTATION_STATUSES.has("reject")).toBe(true);
    expect(REJECTED_CONSULTATION_STATUSES.has("Reject")).toBe(false);
  });
});
