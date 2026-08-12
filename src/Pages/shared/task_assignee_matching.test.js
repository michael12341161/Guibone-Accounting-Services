import {
  buildActiveSpecializationMaps,
  canUserBeAssignedService,
  isPartnerAccountantOptional,
  isProcessingService,
  userMatchesEnabledService,
} from "./task_assignee_helpers";

/**
 * Who may be assigned a task.
 *
 * The admin and secretary task pages used to answer this with two different
 * functions that disagreed on 11 of 30 realistic combinations. They now share
 * one, and the only surviving role difference is the `allowSecretaries` flag.
 *
 * These tests do two jobs. Most of them pin the rule itself. The last block
 * pins **what changed on the secretary page** when the two were unified - the
 * old answers are written down there deliberately, because "a name quietly
 * disappeared from a dropdown" is not something anyone would trace back to a
 * refactor six months later.
 *
 * The catalogue covers the three shapes that matter: an enabled specialization,
 * a disabled one, and one with no service names of its own (which falls back to
 * matching on its own name).
 */

const CATALOGUE = [
  { id: 1, name: "Bookkeeping", service_names: ["Bookkeeping"], disabled: false },
  { id: 2, name: "Tax Filing VAT", service_names: ["Tax Filing VAT"], disabled: true },
  { id: 3, name: "Payroll", service_names: [], disabled: false },
];

// Shaped the way user_list.php emits them: ids, names and the denormalised
// service names all present on the same row.
const user = (role, specialization) => {
  if (!specialization) {
    return {
      role,
      employee_specialization_type_ids: [],
      employee_specialization_type_names: [],
      employee_specialization_service_names: [],
    };
  }
  return {
    role,
    employee_specialization_type_ids: [specialization.id],
    employee_specialization_type_names: [specialization.name],
    employee_specialization_service_names: specialization.service_names,
  };
};

const ACCOUNTANT_ENABLED = user("accountant", CATALOGUE[0]);
const ACCOUNTANT_DISABLED = user("accountant", CATALOGUE[1]);
const ACCOUNTANT_NO_SERVICE_NAMES = user("accountant", CATALOGUE[2]);
const ACCOUNTANT_NONE = user("accountant", null);
const SECRETARY_NONE = user("secretary", null);
const SECRETARY_ENABLED = user("secretary", CATALOGUE[0]);

const MAPS = buildActiveSpecializationMaps(CATALOGUE);

// The two scopes, exactly as the pages pass them.
const asAdmin = (u, service) => canUserBeAssignedService(u, service, MAPS, { allowSecretaries: false });
const asSecretary = (u, service) => canUserBeAssignedService(u, service, MAPS, { allowSecretaries: true });

describe("buildActiveSpecializationMaps", () => {
  it("drops disabled specializations from both maps", () => {
    // This is the whole reason the catalogue is fetched with include_disabled=1
    // - it has to see them in order to exclude them.
    expect(MAPS.byId.has(2)).toBe(false);
    expect(MAPS.byName.has("taxfilingvat")).toBe(false);
    expect(MAPS.byId.has(1)).toBe(true);
  });

  it("indexes the same specialization under both its id and its name", () => {
    // Identity, not equality: a hit through either route has to be the same
    // object, or the two lookup paths could drift apart.
    expect(MAPS.byId.get(1)).toBe(MAPS.byName.get("bookkeeping"));
  });

  it("ignores entries with no usable id", () => {
    const { byId } = buildActiveSpecializationMaps([
      { id: 0, name: "Zero" },
      { id: -1, name: "Negative" },
      { id: "x", name: "NaN" },
      { name: "Missing" },
    ]);
    expect(byId.size).toBe(0);
  });

  it("survives a non-array", () => {
    // The catalogue is undefined on first paint, before the fetch resolves.
    expect(buildActiveSpecializationMaps(null).byId.size).toBe(0);
    expect(buildActiveSpecializationMaps(undefined).byName.size).toBe(0);
  });
});

describe("userMatchesEnabledService", () => {
  const match = (u, service) => userMatchesEnabledService(u, service, MAPS.byId, MAPS.byName);

  it("matches a user whose enabled specialization covers the service", () => {
    expect(match(ACCOUNTANT_ENABLED, "Bookkeeping")).toBe(true);
  });

  it("does not match a service the specialization does not cover", () => {
    expect(match(ACCOUNTANT_ENABLED, "Payroll")).toBe(false);
  });

  it("falls back to the specialization name when it lists no services", () => {
    expect(match(ACCOUNTANT_NO_SERVICE_NAMES, "Payroll")).toBe(true);
    expect(match(ACCOUNTANT_NO_SERVICE_NAMES, "Bookkeeping")).toBe(false);
  });

  it("excludes a user whose only specialization is disabled", () => {
    expect(match(ACCOUNTANT_DISABLED, "Tax Filing VAT")).toBe(false);
  });

  it("requires at least one enabled specialization even with no service chosen", () => {
    expect(match(ACCOUNTANT_ENABLED, "")).toBe(true);
    expect(match(ACCOUNTANT_NONE, "")).toBe(false);
  });

  it("accepts the legacy single-value payload shape", () => {
    // Rows predating multi-specialization support carry the scalar fields only.
    expect(match({ role: "accountant", employee_specialization_type_id: 1 }, "Bookkeeping")).toBe(true);
    expect(match({ role: "accountant", employee_specialization_type_name: "Bookkeeping" }, "Bookkeeping")).toBe(true);
  });

  it("has no opinion about roles", () => {
    // The secretary exception lives in canUserBeAssignedService, not here.
    expect(match(SECRETARY_NONE, "Bookkeeping")).toBe(false);
  });
});

describe("canUserBeAssignedService", () => {
  it("applies the same specialization rule to both scopes", () => {
    [asAdmin, asSecretary].forEach((check) => {
      expect(check(ACCOUNTANT_ENABLED, "Bookkeeping")).toBe(true);
      expect(check(ACCOUNTANT_ENABLED, "Payroll")).toBe(false);
      expect(check(ACCOUNTANT_DISABLED, "Tax Filing VAT")).toBe(false);
      expect(check(ACCOUNTANT_NONE, "")).toBe(false);
    });
  });

  it("lets the secretary board assign any secretary", () => {
    expect(asSecretary(SECRETARY_NONE, "Bookkeeping")).toBe(true);
    expect(asSecretary(SECRETARY_ENABLED, "Payroll")).toBe(true);
  });

  it("does not extend that exception to the admin board", () => {
    expect(asAdmin(SECRETARY_NONE, "Bookkeeping")).toBe(false);
    expect(asAdmin(SECRETARY_ENABLED, "Payroll")).toBe(false);
  });

  it("never lets the exception reach a non-secretary", () => {
    // The flag is about secretaries specifically, not about being lenient.
    expect(asSecretary(ACCOUNTANT_DISABLED, "Tax Filing VAT")).toBe(false);
    expect(asSecretary(ACCOUNTANT_NONE, "Bookkeeping")).toBe(false);
  });

  it("defaults to the strict rule when no options are passed", () => {
    // A forgotten options argument must not silently grant the exception.
    expect(canUserBeAssignedService(SECRETARY_NONE, "Bookkeeping", MAPS)).toBe(false);
  });

  it("survives missing maps", () => {
    // Both pages render before the catalogue fetch resolves.
    expect(canUserBeAssignedService(ACCOUNTANT_ENABLED, "Bookkeeping", undefined)).toBe(false);
    expect(canUserBeAssignedService(ACCOUNTANT_ENABLED, "Bookkeeping", {})).toBe(false);
    // ...but the secretary exception does not depend on the catalogue at all.
    expect(canUserBeAssignedService(SECRETARY_NONE, "Bookkeeping", undefined, { allowSecretaries: true })).toBe(true);
  });
});

describe("what the unification changed on the secretary page", () => {
  /**
   * The secretary page used to run `accountantMatchesService`, which read the
   * denormalised `employee_specialization_service_names` off the user row and
   * knew nothing about the catalogue. These are the cases whose answers moved.
   * Written down so the change is auditable, and so that reverting it fails
   * loudly instead of quietly re-widening an assignee list.
   */
  it.each([
    // [case, subject, service, was, now]
    ["a disabled specialization no longer matches", ACCOUNTANT_DISABLED, "Tax Filing VAT", true, false],
    ["...nor does it pass the blank-service check", ACCOUNTANT_DISABLED, "", true, false],
    ["a user with no specialization is no longer listed before a service is picked", ACCOUNTANT_NONE, "", true, false],
  ])("%s", (_label, subject, service, was, now) => {
    expect(was).toBe(true);
    expect(asSecretary(subject, service)).toBe(now);
  });

  it("left the ordinary case alone", () => {
    // The disagreement was always confined to the edges, which is why it went
    // unnoticed: an accountant holding a plain enabled specialization always
    // got the same answer from both implementations.
    ["Bookkeeping", "Payroll", "Tax Filing VAT", "Processing"].forEach((service) => {
      expect(asSecretary(ACCOUNTANT_ENABLED, service)).toBe(asAdmin(ACCOUNTANT_ENABLED, service));
    });
  });

  it("left secretaries alone on the secretary board", () => {
    // The one axis that was deliberate, preserved exactly.
    expect(asSecretary(SECRETARY_NONE, "Bookkeeping")).toBe(true);
  });
});

describe("isProcessingService", () => {
  it("recognises the catch-all service both pages special-case", () => {
    expect(isProcessingService("Processing")).toBe(true);
    expect(isProcessingService("  processing  ")).toBe(true);
    expect(isProcessingService("Bookkeeping")).toBe(false);
    expect(isProcessingService("")).toBe(false);
  });
});

describe("isPartnerAccountantOptional", () => {
  /**
   * The partner accountant is required on every service a secretary can be
   * assigned, with one exception: Processing, the counter work they can finish
   * alone. Pinned here because "optional" is the loosening - if this ever
   * returns true for a specialized service, the form and the API both stop
   * asking for the accountant who is supposed to sign the work off.
   */
  it("lets the secretary work solo on Processing only", () => {
    expect(isPartnerAccountantOptional("Processing")).toBe(true);
    expect(isPartnerAccountantOptional("  processing  ")).toBe(true);
  });

  it("still requires a partner on every specialized service", () => {
    ["Bookkeeping", "Tax Filing VAT", "Payroll", "Auditing", "Consultation"].forEach((service) => {
      expect(isPartnerAccountantOptional(service)).toBe(false);
    });
  });

  it("requires a partner when no service has been picked yet", () => {
    // The create form starts blank. Defaulting to "optional" there would let a
    // secretary-assigned task through before the service is even known.
    expect(isPartnerAccountantOptional("")).toBe(false);
    expect(isPartnerAccountantOptional(undefined)).toBe(false);
    expect(isPartnerAccountantOptional(null)).toBe(false);
  });
});
