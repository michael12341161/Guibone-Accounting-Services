import {
  canActOnAppointmentStatus,
  collectAttachmentEntries,
  extractProcessingDocuments,
  formatActionBy,
  formatAppointmentTime,
  formatPaymentDueDate,
  formatRescheduleDateTime,
  getAppointmentDecisionStatusSortRank,
  normalizeAppointmentDecisionStatus,
  normalizePaymentStatusKey,
  normalizeStatusLabel,
  readMetaLines,
  resolveRowAttachments,
  statusPillClass,
} from "./appointment_helpers";
import { hasMissingBusinessPermit, hasUploadedBusinessPermit } from "./business_permit_helpers";
import {
  buildBusinessTypeOptions,
  createEmptyBusinessAddress,
  createEmptyForm,
  getStatusPillClass,
  getTradeName,
  hasBusinessDetails,
  isValidEmailCandidate,
  normalizeEmail,
  normalizeIdValue,
  normalizeTin,
} from "./client_management_helpers";
import {
  getAccountantSpecialization,
  getClientDisplayName,
  getClientSecondaryLabel,
  getReadableUserRole,
  getUserRoleLabel,
  isAccountantUser,
  isActiveClient,
  isSecretaryUser,
} from "./task_helpers";

// These helpers were byte-identical copies inside the admin and secretary page
// files before they were extracted here. The tests below pin the behaviour that
// was in production at extraction time, so the shared copy cannot silently drift
// from what each page used to do on its own.

describe("business permit helpers", () => {
  it("reads the boolean form", () => {
    expect(hasUploadedBusinessPermit({ has_business_permit: true })).toBe(true);
    expect(hasUploadedBusinessPermit({ has_business_permit: false })).toBe(false);
  });

  it("reads the numeric form", () => {
    expect(hasUploadedBusinessPermit({ has_business_permit: 1 })).toBe(true);
    expect(hasUploadedBusinessPermit({ has_business_permit: 0 })).toBe(false);
  });

  it("reads the string forms the API sends", () => {
    ["1", "true", "yes", "y", "YES", " True "].forEach((value) => {
      expect(hasUploadedBusinessPermit({ has_business_permit: value })).toBe(true);
    });
    ["0", "false", "no", "", "maybe"].forEach((value) => {
      expect(hasUploadedBusinessPermit({ has_business_permit: value })).toBe(false);
    });
  });

  it("treats an absent flag as not uploaded", () => {
    expect(hasUploadedBusinessPermit({})).toBe(false);
    expect(hasUploadedBusinessPermit(null)).toBe(false);
  });

  it("hasMissingBusinessPermit is the exact inverse", () => {
    [{ has_business_permit: 1 }, {}, null, { has_business_permit: "yes" }].forEach((client) => {
      expect(hasMissingBusinessPermit(client)).toBe(!hasUploadedBusinessPermit(client));
    });
  });
});

describe("client management helpers", () => {
  it("validates an email candidate", () => {
    expect(isValidEmailCandidate("a@b.co")).toBe(true);
    expect(isValidEmailCandidate("  a@b.co  ")).toBe(true);
    expect(isValidEmailCandidate("a@b")).toBe(false);
    expect(isValidEmailCandidate("no-at-sign")).toBe(false);
    expect(isValidEmailCandidate("")).toBe(false);
    expect(isValidEmailCandidate(null)).toBe(false);
  });

  it("normalises email and TIN", () => {
    expect(normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
    expect(normalizeEmail(null)).toBe("");
    expect(normalizeTin("  123-456 ")).toBe("123-456");
    expect(normalizeTin(null)).toBe("");
  });

  it("normalises an id to a positive integer or null", () => {
    expect(normalizeIdValue("7")).toBe(7);
    expect(normalizeIdValue(7)).toBe(7);
    expect(normalizeIdValue("0")).toBeNull();
    expect(normalizeIdValue("-3")).toBeNull();
    expect(normalizeIdValue("abc")).toBeNull();
    expect(normalizeIdValue(null)).toBeNull();
  });

  it("creates an empty form with a nested business object", () => {
    const form = createEmptyForm();
    expect(form.status_id).toBe("1");
    expect(form.business).toEqual(expect.objectContaining({ trade_name: "", business_type_id: "" }));
    // Must be a fresh object each call or two modals would share state.
    expect(createEmptyForm()).not.toBe(form);
    expect(createEmptyForm().business).not.toBe(form.business);
  });

  it("defaults a new business address to the Philippines", () => {
    expect(createEmptyBusinessAddress()).toEqual({
      street: "",
      barangay: "",
      city: "",
      province: "",
      postalCode: "",
      country: "Philippines",
    });
  });

  it("colours the status pill by state", () => {
    expect(getStatusPillClass("Active")).toContain("emerald");
    expect(getStatusPillClass("Inactive")).toContain("rose");
    expect(getStatusPillClass("-")).toContain("slate");
    expect(getStatusPillClass(null)).toContain("slate");
  });

  it("resolves a trade name across the column spellings", () => {
    expect(getTradeName({ business_trade_name: "Acme" })).toBe("Acme");
    expect(getTradeName({ business_brand: "Acme" })).toBe("Acme");
    expect(getTradeName({ business: { trade_name: "Acme" } })).toBe("Acme");
    expect(getTradeName({})).toBe("");
  });

  it("detects whether a business form carries any detail", () => {
    expect(hasBusinessDetails({ trade_name: "Acme" })).toBe(true);
    expect(hasBusinessDetails({ contact_number: "0917" })).toBe(true);
    expect(hasBusinessDetails({ trade_name: "   " })).toBe(false);
    expect(hasBusinessDetails({})).toBe(false);
  });

  describe("buildBusinessTypeOptions", () => {
    it("puts All first, then catalogue order, then extras alphabetically", () => {
      const options = buildBusinessTypeOptions(
        [{ name: "Sole Proprietorship" }, { name: "Partnership" }],
        [{ business_type: "Zeta" }, { business_type: "Alpha" }]
      );
      expect(options).toEqual(["All", "Sole Proprietorship", "Partnership", "Alpha", "Zeta"]);
    });

    it("de-duplicates case-insensitively", () => {
      const options = buildBusinessTypeOptions(
        [{ name: "Partnership" }],
        [{ business_type: "partnership" }]
      );
      expect(options).toEqual(["All", "Partnership"]);
    });

    it("ignores blank entries", () => {
      expect(buildBusinessTypeOptions([{ name: "" }, {}], [{ business_type: "  " }])).toEqual(["All"]);
    });
  });
});

describe("task helpers", () => {
  it("builds a client display name with sensible fallbacks", () => {
    expect(getClientDisplayName({ first_name: "Ada", last_name: "Lovelace" })).toBe("Ada Lovelace");
    expect(getClientDisplayName({ email: "ada@example.com" })).toBe("ada@example.com");
    expect(getClientDisplayName({})).toBe("Client");
  });

  it("builds a secondary label", () => {
    expect(getClientSecondaryLabel({ business_trade_name: "Acme" })).toBe("Acme");
    expect(getClientSecondaryLabel({ email: "a@b.co" })).toBe("a@b.co");
    expect(getClientSecondaryLabel({})).toBe("");
  });

  it("treats status text or status id 1 as active", () => {
    expect(isActiveClient({ status: "Active" })).toBe(true);
    expect(isActiveClient({ status_id: 1 })).toBe(true);
    expect(isActiveClient({ status: "Inactive" })).toBe(false);
    expect(isActiveClient({ status_id: 2 })).toBe(false);
    expect(isActiveClient({})).toBe(false);
  });

  it("joins multiple accountant specializations", () => {
    expect(
      getAccountantSpecialization({ employee_specialization_type_names: ["Tax", "Audit"] })
    ).toBe("Tax, Audit");
    expect(getAccountantSpecialization({ employee_specialization_type_name: "Tax" })).toBe("Tax");
    expect(getAccountantSpecialization({})).toBe("");
  });

  it("reads and classifies the user role", () => {
    expect(getUserRoleLabel({ role: "  Secretary " })).toBe("Secretary");
    expect(getReadableUserRole({ role: "accountant" })).toBe("Accountant");
    expect(getReadableUserRole({ role: "secretary" })).toBe("Secretary");
    expect(getReadableUserRole({ role: "Auditor" })).toBe("Auditor");
    expect(getReadableUserRole({})).toBe("User");
    expect(isSecretaryUser({ role: "SECRETARY" })).toBe(true);
    expect(isAccountantUser({ role: "accountant" })).toBe(true);
    expect(isSecretaryUser({ role: "accountant" })).toBe(false);
  });
});

describe("appointment helpers", () => {
  describe("normalizeAppointmentDecisionStatus", () => {
    it("folds every spelling onto one key", () => {
      expect(normalizeAppointmentDecisionStatus("")).toBe("pending");
      expect(normalizeAppointmentDecisionStatus("Not Started")).toBe("pending");
      expect(normalizeAppointmentDecisionStatus("active")).toBe("approved");
      expect(normalizeAppointmentDecisionStatus("In Progress")).toBe("approved");
      expect(normalizeAppointmentDecisionStatus("rescheduled")).toBe("reschedule");
      ["declined", "reject", "rejected", "cancelled", "canceled"].forEach((value) =>
        expect(normalizeAppointmentDecisionStatus(value)).toBe("declined")
      );
    });
  });

  it("allows action only on pending and reschedule", () => {
    expect(canActOnAppointmentStatus("Pending")).toBe(true);
    expect(canActOnAppointmentStatus("reschedule")).toBe(true);
    expect(canActOnAppointmentStatus("Approved")).toBe(false);
    expect(canActOnAppointmentStatus("declined")).toBe(false);
  });

  it("sorts pending first and approved last", () => {
    expect(getAppointmentDecisionStatusSortRank("pending")).toBe(0);
    expect(getAppointmentDecisionStatusSortRank("reschedule")).toBe(1);
    expect(getAppointmentDecisionStatusSortRank("approved")).toBe(2);
  });

  it("labels a display status", () => {
    expect(normalizeStatusLabel("")).toBe("Pending");
    expect(normalizeStatusLabel("active")).toBe("Approved");
    expect(normalizeStatusLabel("rescheduled")).toBe("Reschedule");
    expect(normalizeStatusLabel("cancelled")).toBe("Rejected");
    expect(normalizeStatusLabel("Something Else")).toBe("Something Else");
  });

  it("colours the status pill", () => {
    expect(statusPillClass("approved")).toContain("emerald");
    expect(statusPillClass("declined")).toContain("rose");
    expect(statusPillClass("reschedule")).toContain("sky");
    expect(statusPillClass("pending")).toContain("amber");
  });

  describe("normalizePaymentStatusKey", () => {
    it("collapses separators and casing", () => {
      expect(normalizePaymentStatusKey("PAID")).toBe("paid");
      expect(normalizePaymentStatusKey("due_today")).toBe("due_today");
      expect(normalizePaymentStatusKey("last-day-extension")).toBe("last_day_extension");
    });

    it("collapses every rejection spelling to `reject`", () => {
      // This is why the two paymentStatusPillClass copies behave identically
      // despite differing textually - "rejected" and "declined" never survive
      // this call.
      ["reject", "rejected", "declined"].forEach((value) =>
        expect(normalizePaymentStatusKey(value)).toBe("reject")
      );
    });

    it("falls back to pending", () => {
      expect(normalizePaymentStatusKey("")).toBe("pending");
      expect(normalizePaymentStatusKey("anything else")).toBe("pending");
    });
  });

  describe("formatAppointmentTime", () => {
    it("converts 24-hour to 12-hour", () => {
      expect(formatAppointmentTime("13:30")).toBe("1:30 pm");
      expect(formatAppointmentTime("00:15")).toBe("12:15 am");
      expect(formatAppointmentTime("12:00")).toBe("12:00 pm");
      expect(formatAppointmentTime("09:05:00")).toBe("9:05 am");
    });

    it("normalises an already-formatted value", () => {
      expect(formatAppointmentTime("1:30 PM")).toBe("1:30 pm");
    });

    it("passes through what it cannot parse", () => {
      expect(formatAppointmentTime("-")).toBe("-");
      expect(formatAppointmentTime("")).toBe("");
      expect(formatAppointmentTime("25:99")).toBe("25:99");
    });
  });

  it("formats a payment due date", () => {
    expect(formatPaymentDueDate("2026-03-10")).toBe("Mar 10, 2026");
    expect(formatPaymentDueDate("")).toBe("");
    expect(formatPaymentDueDate("not a date")).toBe("not a date");
  });

  it("combines date and time for a reschedule label", () => {
    expect(formatRescheduleDateTime("2026-03-10", "13:30")).toBe("Mar 10, 2026 and 1:30 pm");
    expect(formatRescheduleDateTime("2026-03-10", "")).toBe("Mar 10, 2026");
    expect(formatRescheduleDateTime("", "13:30")).toBe("");
  });

  describe("formatActionBy", () => {
    it("shows a dash while still pending", () => {
      expect(formatActionBy({ status: "pending", actionBy: "Ada" })).toBe("-");
      expect(formatActionBy({})).toBe("-");
    });

    it("collapses a name repeated by a join", () => {
      expect(formatActionBy({ status: "approved", actionBy: "Ada Ada" })).toBe("Ada");
    });

    it("returns the name once a decision is made", () => {
      expect(formatActionBy({ status: "approved", actionBy: "Ada Lovelace" })).toBe("Ada Lovelace");
    });
  });

  describe("readMetaLines", () => {
    it("pulls every tagged line out of a description", () => {
      const text = "[Note] one\nplain\n[Note] two";
      expect(readMetaLines(text, "Note")).toEqual(["one", "two"]);
    });

    it("returns an empty list when the tag is absent", () => {
      expect(readMetaLines("nothing here", "Note")).toEqual([]);
      expect(readMetaLines("", "Note")).toEqual([]);
    });

    it("escapes regex characters in the key", () => {
      expect(readMetaLines("[a.b] value", "a.b")).toEqual(["value"]);
      expect(readMetaLines("[axb] value", "a.b")).toEqual([]);
    });
  });

  describe("collectAttachmentEntries", () => {
    it("merges description tags, API rows, and the fallback column", () => {
      const entries = collectAttachmentEntries(
        { attachments: [{ path: "b/2.png", filename: "two.png" }], attachment_path: "c/3.png" },
        "[Attachment] a/1.png"
      );
      expect(entries.map((e) => e.path)).toEqual(["a/1.png", "b/2.png", "c/3.png"]);
    });

    it("de-duplicates by path and derives a filename", () => {
      const entries = collectAttachmentEntries({ attachments: [{ path: "a/1.png" }] }, "[Attachment] a/1.png");
      expect(entries).toHaveLength(1);
      expect(entries[0].filename).toBe("1.png");
    });

    it("returns nothing when there are no attachments", () => {
      expect(collectAttachmentEntries({}, "")).toEqual([]);
      expect(collectAttachmentEntries(null, null)).toEqual([]);
    });
  });

  describe("resolveRowAttachments", () => {
    it("prefers the array", () => {
      const rows = [{ path: "a.png" }];
      expect(resolveRowAttachments({ attachments: rows })).toBe(rows);
    });

    it("falls back to the single-path form", () => {
      expect(resolveRowAttachments({ attachmentPath: "x/y.png" })).toEqual([
        { path: "x/y.png", filename: "y.png" },
      ]);
    });

    it("returns an empty list otherwise", () => {
      expect(resolveRowAttachments({})).toEqual([]);
      expect(resolveRowAttachments(null)).toEqual([]);
    });
  });

  describe("extractProcessingDocuments", () => {
    it("splits comma lists and de-duplicates", () => {
      const labels = extractProcessingDocuments({ processing_documents: ["dti, sec"] }, "");
      expect(labels).toEqual(["DTI", "SEC"]);
    });

    it("reads the tagged description lines too", () => {
      expect(extractProcessingDocuments({}, "[Processing_Document] bir")).toEqual(["BIR"]);
    });

    it("returns an empty list when there is nothing to read", () => {
      expect(extractProcessingDocuments({}, "")).toEqual([]);
    });
  });
});
