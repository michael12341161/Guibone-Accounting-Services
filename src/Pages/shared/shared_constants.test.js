import {
  APPOINTMENT_PAYMENT_FILTER_OPTIONS,
  APPOINTMENT_PAYMENT_STATUS_OPTIONS,
  APPOINTMENT_STATUS_FILTER_OPTIONS,
  PAGE_SIZE as APPOINTMENT_PAGE_SIZE,
  normalizePaymentStatusKey,
} from "./appointment_helpers";
import {
  CLIENT_LIST_PARAMS,
  EMAIL_CHECK_DEBOUNCE_MS,
  FALLBACK_BUSINESS_TYPES,
  FALLBACK_CIVIL_STATUS_TYPES,
  FALLBACK_DOCUMENT_TYPES,
  PAGE_SIZE as CLIENT_PAGE_SIZE,
  formatDocumentTypeLabel,
} from "./client_management_helpers";
import { cleanDescription as cleanTaskDescription } from "./task_helpers";
import { cleanDescription as cleanWorkUpdateDescription } from "./work_update_helpers";
import { TASK_META_LINE_TAGS } from "./task_step_helpers";

// Constants and the two cleanDescription variants that were extracted last.
// The two variants are deliberately NOT shared - see the assertions at the
// bottom, which pin the fact that they behave differently.

describe("client management constants", () => {
  it("paginates in tens", () => {
    expect(CLIENT_PAGE_SIZE).toBe(10);
  });

  it("debounces the email availability check", () => {
    expect(EMAIL_CHECK_DEBOUNCE_MS).toBe(400);
  });

  it("asks the list endpoint to hide unapproved self sign-ups", () => {
    expect(CLIENT_LIST_PARAMS).toEqual({ exclude_unapproved_self_signup: 1 });
  });

  it("ships fallback lookups with unique ids and names", () => {
    [FALLBACK_BUSINESS_TYPES, FALLBACK_CIVIL_STATUS_TYPES, FALLBACK_DOCUMENT_TYPES].forEach((list) => {
      expect(list.length).toBeGreaterThan(0);
      expect(new Set(list.map((item) => item.id)).size).toBe(list.length);
      expect(new Set(list.map((item) => item.name)).size).toBe(list.length);
      list.forEach((item) => {
        expect(typeof item.id).toBe("number");
        expect(String(item.name).trim()).not.toBe("");
      });
    });
  });

  it("gives every fallback document type a human label", () => {
    FALLBACK_DOCUMENT_TYPES.forEach((doc) => {
      const label = formatDocumentTypeLabel(doc.name);
      expect(label).toBeTruthy();
      // A raw key would still contain an underscore; a label never does.
      expect(label).not.toContain("_");
    });
  });
});

describe("appointment constants", () => {
  it("paginates in tens, independently of the client pages", () => {
    expect(APPOINTMENT_PAGE_SIZE).toBe(10);
    // Same value today, but they are separate knobs on purpose - one screen
    // changing its page size must not move the other.
    expect(APPOINTMENT_PAGE_SIZE).toBe(CLIENT_PAGE_SIZE);
  });

  it("offers every payment status the normalizer can produce", () => {
    const keys = APPOINTMENT_PAYMENT_STATUS_OPTIONS.map((option) => option.value);
    ["pending", "due_today", "last_day_extension", "penalty", "processing", "paid", "reject"].forEach(
      (key) => expect(keys).toContain(key)
    );
  });

  it("keeps every option value aligned with normalizePaymentStatusKey", () => {
    APPOINTMENT_PAYMENT_STATUS_OPTIONS.forEach((option) => {
      expect(normalizePaymentStatusKey(option.label)).toBe(option.value);
    });
  });

  it("prefixes the payment filter with an All entry and keeps the rest", () => {
    expect(APPOINTMENT_PAYMENT_FILTER_OPTIONS[0]).toEqual({ value: "all", label: "All Payment Status" });
    expect(APPOINTMENT_PAYMENT_FILTER_OPTIONS).toHaveLength(APPOINTMENT_PAYMENT_STATUS_OPTIONS.length + 1);
  });

  it("offers the status filter with an All entry and unique values", () => {
    expect(APPOINTMENT_STATUS_FILTER_OPTIONS[0].value).toBe("all");
    const values = APPOINTMENT_STATUS_FILTER_OPTIONS.map((option) => option.value);
    expect(new Set(values).size).toBe(values.length);
  });
});

describe("cleanDescription — task-management variant", () => {
  it("strips the bracketed meta lines", () => {
    const out = cleanTaskDescription("Real text\n[Progress] 40\n[Priority] High\n[Deadline] 01/02/2026");
    expect(out).toBe("Real text");
  });

  it("strips step lines", () => {
    expect(cleanTaskDescription("Body\nStep 1 (Accountant): do it")).toBe("Body");
  });

  it("joins the surviving lines with a space", () => {
    expect(cleanTaskDescription("one\ntwo")).toBe("one two");
  });

  it("handles empty input", () => {
    expect(cleanTaskDescription("")).toBe("");
    expect(cleanTaskDescription(null)).toBe("");
  });
});

describe("cleanDescription — work-update variant", () => {
  it("strips the bracketed meta lines", () => {
    const out = cleanWorkUpdateDescription("Real text\n[Progress] 40\n[Priority] High");
    expect(out).toContain("Real text");
    expect(out).not.toContain("[Progress]");
    expect(out).not.toContain("[Priority]");
  });

  it("strips step lines", () => {
    const out = cleanWorkUpdateDescription("Body\nStep 1 (Accountant): do it");
    expect(out).toContain("Body");
    expect(out).not.toContain("Step 1");
  });

  it("handles empty input", () => {
    expect(cleanWorkUpdateDescription("")).toBe("");
    expect(cleanWorkUpdateDescription(null)).toBe("");
  });
});

describe("partner meta lines never reach the screen", () => {
  // The bug this pins: [PartnerId]/[PartnerName] arrived with the
  // partner-accountant feature and were added to one of four strip lists, so
  // three screens rendered "[PartnerId] 36 [PartnerName] Roberth Namoc" as if it
  // were the task description. Both variants now read one shared tag list.
  const withPartnerMeta = "Prepare the BIR filing\n[PartnerId] 36\n[PartnerName] Roberth Namoc";

  it("is stripped by the task-management variant", () => {
    expect(cleanTaskDescription(withPartnerMeta)).toBe("Prepare the BIR filing");
  });

  it("is stripped by the work-update variant", () => {
    const out = cleanWorkUpdateDescription(withPartnerMeta);
    expect(out).toBe("Prepare the BIR filing");
    expect(out).not.toContain("PartnerId");
    expect(out).not.toContain("Roberth Namoc");
  });

  it("covers every tag the app writes, in both variants", () => {
    TASK_META_LINE_TAGS.forEach((tag) => {
      const input = `Visible text\n[${tag}] some value`;
      expect(cleanTaskDescription(input)).toBe("Visible text");
      expect(cleanWorkUpdateDescription(input)).toBe("Visible text");
    });
  });

  it("leaves an ordinary bracketed line alone", () => {
    // Only known tags are metadata - a client note in brackets is still text.
    const input = "[Note] call the client back";
    expect(cleanTaskDescription(input)).toBe(input);
    expect(cleanWorkUpdateDescription(input)).toBe(input);
  });
});

describe("the two cleanDescription variants are intentionally different", () => {
  // Pinned so nobody "consolidates" them without realising they diverge. The
  // task-management copy joins surviving lines with a space; the work-update
  // copy replaces in place and keeps the line breaks.
  it("produce different output for the same multi-line input", () => {
    const input = "one\ntwo";
    expect(cleanTaskDescription(input)).toBe("one two");
    expect(cleanWorkUpdateDescription(input)).toBe("one\ntwo");
    expect(cleanTaskDescription(input)).not.toBe(cleanWorkUpdateDescription(input));
  });
});
