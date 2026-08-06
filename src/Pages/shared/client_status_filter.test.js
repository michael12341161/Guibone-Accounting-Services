import {
  CLIENT_STATUS_ACTIVE,
  CLIENT_STATUS_INACTIVE,
  createEmptyAddressSelection,
  getClientStatusPageLabel,
  matchesClientStatusFilter,
  resolveAddressTextValue,
  resolveClientStatusId,
} from "./client_management_helpers";

/**
 * The client-management role differences, pinned before the pages are merged.
 *
 * These two pages are the last unmerged pair and the furthest apart - 24% of
 * their lines differ, and much of that is genuine UX rather than palette. The
 * status helpers below decide which clients a board shows at all, so getting
 * one wrong empties a table or leaks deactivated accounts into an active list.
 *
 * `createAddressSelectionFromRecord` is deliberately not unit-tested here: it
 * is a thin composition of three `useAddress` resolvers over a large static
 * dataset, so a test would either duplicate that dataset or assert on real
 * province codes that are not this module's to define.
 */

describe("resolveClientStatusId", () => {
  it("prefers an explicit id, in either casing the endpoints use", () => {
    expect(resolveClientStatusId({ status_id: 2 })).toBe(CLIENT_STATUS_INACTIVE);
    expect(resolveClientStatusId({ statusId: 1 })).toBe(CLIENT_STATUS_ACTIVE);
    expect(resolveClientStatusId({ status_id: "2" })).toBe(CLIENT_STATUS_INACTIVE);
  });

  it("falls back to the status text when no id is present", () => {
    expect(resolveClientStatusId({ status: "Active" })).toBe(CLIENT_STATUS_ACTIVE);
    expect(resolveClientStatusId({ status: "  INACTIVE " })).toBe(CLIENT_STATUS_INACTIVE);
  });

  it("returns null rather than guessing", () => {
    // "Unknown" and "active" have to stay distinguishable: defaulting to active
    // would silently list a client whose status never loaded.
    expect(resolveClientStatusId({})).toBeNull();
    expect(resolveClientStatusId(null)).toBeNull();
    expect(resolveClientStatusId({ status: "pending" })).toBeNull();
    expect(resolveClientStatusId({ status_id: 0 })).toBeNull();
    expect(resolveClientStatusId({ status_id: -1 })).toBeNull();
  });
});

describe("matchesClientStatusFilter", () => {
  const active = { status: "Active", status_id: 1 };
  const inactive = { status: "Inactive", status_id: 2 };
  const idOnly = { status_id: 2 };
  const textOnly = { status: "Active" };
  const unknown = {};

  it("passes everything through when no filter is set", () => {
    // This is what keeps the secretary board unchanged when it moves onto the
    // shared component: it never filtered, and an empty filter still does not.
    [active, inactive, unknown].forEach((client) => {
      expect(matchesClientStatusFilter(client, "")).toBe(true);
      expect(matchesClientStatusFilter(client, undefined)).toBe(true);
      expect(matchesClientStatusFilter(client, "all")).toBe(true);
    });
  });

  it("separates active from inactive", () => {
    expect(matchesClientStatusFilter(active, "active")).toBe(true);
    expect(matchesClientStatusFilter(active, "inactive")).toBe(false);
    expect(matchesClientStatusFilter(inactive, "inactive")).toBe(true);
    expect(matchesClientStatusFilter(inactive, "active")).toBe(false);
  });

  it("matches on either the id or the text alone", () => {
    expect(matchesClientStatusFilter(idOnly, "inactive")).toBe(true);
    expect(matchesClientStatusFilter(textOnly, "active")).toBe(true);
  });

  it("never shows a status-less client on a filtered board", () => {
    // The important direction. A row whose status did not load must not appear
    // on the Inactive Users page as though it had been deactivated.
    expect(matchesClientStatusFilter(unknown, "active")).toBe(false);
    expect(matchesClientStatusFilter(unknown, "inactive")).toBe(false);
  });

  it("is case- and whitespace-insensitive on the filter", () => {
    expect(matchesClientStatusFilter(inactive, "  INACTIVE  ")).toBe(true);
  });

  it("falls through to an exact text match for an unknown filter", () => {
    // Not a silent "show everything": a filter nobody renders should still
    // behave predictably rather than emptying or flooding the table.
    expect(matchesClientStatusFilter({ status: "Suspended" }, "suspended")).toBe(true);
    expect(matchesClientStatusFilter(active, "suspended")).toBe(false);
  });
});

describe("getClientStatusPageLabel", () => {
  /**
   * The drift this pair carried: the admin board tells you where a record went
   * after a status change, the secretary board's message stopped at "Client
   * updated successfully." Only the admin board has a second page to move
   * things to, so the label is reachable only where a filter is in force.
   */
  it("names the page a client moves to", () => {
    expect(getClientStatusPageLabel(CLIENT_STATUS_INACTIVE)).toBe("Inactive Users");
    expect(getClientStatusPageLabel(CLIENT_STATUS_ACTIVE)).toBe("Client Management");
  });

  it("treats anything that is not 'inactive' as the main board", () => {
    expect(getClientStatusPageLabel("2")).toBe("Inactive Users");
    expect(getClientStatusPageLabel(null)).toBe("Client Management");
    expect(getClientStatusPageLabel(undefined)).toBe("Client Management");
    expect(getClientStatusPageLabel(99)).toBe("Client Management");
  });
});

describe("address selection", () => {
  it("starts blank, with the country fixed", () => {
    expect(createEmptyAddressSelection()).toEqual({
      province: "",
      city: "",
      barangay: "",
      postalCode: "",
      country: "Philippines",
    });
  });

  it("hands back a fresh object each time", () => {
    // It is used as useState's initializer and as a reset value; a shared
    // object would let one modal's edits leak into the next one opened.
    const a = createEmptyAddressSelection();
    const b = createEmptyAddressSelection();
    expect(a).not.toBe(b);
    a.province = "0722";
    expect(b.province).toBe("");
  });
});

describe("resolveAddressTextValue", () => {
  it("prefers the override", () => {
    expect(resolveAddressTextValue("Cebu", "Bohol")).toBe("Cebu");
  });

  it("treats an empty or absent override as no override", () => {
    // The submit path passes selected dropdown names as overrides. A field the
    // user never touched arrives empty and must fall back to what was stored,
    // not blank out the saved value.
    expect(resolveAddressTextValue("", "Bohol")).toBe("Bohol");
    expect(resolveAddressTextValue(null, "Bohol")).toBe("Bohol");
    expect(resolveAddressTextValue(undefined, "Bohol")).toBe("Bohol");
  });

  it("returns an empty string when neither side has anything", () => {
    expect(resolveAddressTextValue(undefined, undefined)).toBe("");
    expect(resolveAddressTextValue(null, null)).toBe("");
  });

  it("trims both sides", () => {
    expect(resolveAddressTextValue("  Cebu  ", "")).toBe("Cebu");
    expect(resolveAddressTextValue("", "  Bohol  ")).toBe("Bohol");
  });

  it("does not treat 0 as absent", () => {
    // Postal codes go through here too, and a leading-zero code is a string -
    // but a numeric 0 must not be mistaken for "nothing supplied".
    expect(resolveAddressTextValue(0, "fallback")).toBe("0");
  });
});
