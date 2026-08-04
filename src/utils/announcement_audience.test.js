import {
  ANNOUNCEMENT_AUDIENCE,
  ANNOUNCEMENT_AUDIENCE_OPTIONS,
  getAnnouncementAudienceLabel,
  isAnnouncementForRole,
  normalizeAnnouncementAudience,
} from "./announcement_audience";

const ADMIN = 1;
const SECRETARY = 2;
const ACCOUNTANT = 3;
const CLIENT = 4;
const CUSTOM_ROLE = 5;

describe("the audience the editor offers", () => {
  it("offers everyone, employees and clients", () => {
    expect(ANNOUNCEMENT_AUDIENCE_OPTIONS.map((option) => option.value)).toEqual([
      "all",
      "staff",
      "clients",
    ]);
  });

  it("gives every option a label and an explanation", () => {
    ANNOUNCEMENT_AUDIENCE_OPTIONS.forEach((option) => {
      expect(option.label).toBeTruthy();
      expect(option.hint).toBeTruthy();
    });
  });
});

describe("normalizing what came back from the server", () => {
  it("keeps the three known values", () => {
    expect(normalizeAnnouncementAudience("all")).toBe("all");
    expect(normalizeAnnouncementAudience("staff")).toBe("staff");
    expect(normalizeAnnouncementAudience("clients")).toBe("clients");
  });

  it("tolerates casing and padding", () => {
    expect(normalizeAnnouncementAudience("  STAFF ")).toBe("staff");
  });

  it("falls back to everyone rather than hiding an announcement", () => {
    // An announcement nobody can read must never be the result of a typo, a
    // stale row, or a column that does not exist yet.
    expect(normalizeAnnouncementAudience("")).toBe("all");
    expect(normalizeAnnouncementAudience(null)).toBe("all");
    expect(normalizeAnnouncementAudience(undefined)).toBe("all");
    expect(normalizeAnnouncementAudience("employees")).toBe("all");
    expect(normalizeAnnouncementAudience(42)).toBe("all");
  });
});

describe("who each audience reaches", () => {
  it("shows an everyone announcement to every role", () => {
    [ADMIN, SECRETARY, ACCOUNTANT, CLIENT, CUSTOM_ROLE].forEach((role) => {
      expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.ALL, role)).toBe(true);
    });
  });

  it("keeps an employees-only announcement away from clients", () => {
    // The reported requirement, stated directly.
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.STAFF, CLIENT)).toBe(false);
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.STAFF, ADMIN)).toBe(true);
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.STAFF, SECRETARY)).toBe(true);
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.STAFF, ACCOUNTANT)).toBe(true);
  });

  it("counts a role added later as an employee", () => {
    // "Employees" is every role that is not Client, so a role created through
    // New Role does not have to be added to a list somewhere.
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.STAFF, CUSTOM_ROLE)).toBe(true);
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.CLIENTS, CUSTOM_ROLE)).toBe(false);
  });

  it("keeps a clients-only announcement away from employees", () => {
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.CLIENTS, CLIENT)).toBe(true);
    expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.CLIENTS, ACCOUNTANT)).toBe(false);
  });

  it("shows only everyone announcements to an unplaceable role", () => {
    [0, -1, null, undefined, "client", NaN].forEach((role) => {
      expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.ALL, role)).toBe(true);
      expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.STAFF, role)).toBe(false);
      expect(isAnnouncementForRole(ANNOUNCEMENT_AUDIENCE.CLIENTS, role)).toBe(false);
    });
  });

  it("treats an unreadable audience as everyone", () => {
    expect(isAnnouncementForRole("nonsense", CLIENT)).toBe(true);
    expect(isAnnouncementForRole(null, CLIENT)).toBe(true);
  });
});

describe("labels", () => {
  it("names each audience the way the editor does", () => {
    expect(getAnnouncementAudienceLabel("all")).toBe("Everyone");
    expect(getAnnouncementAudienceLabel("staff")).toBe("Employees only");
    expect(getAnnouncementAudienceLabel("clients")).toBe("Clients only");
  });

  it("names an unknown audience Everyone, matching how it behaves", () => {
    expect(getAnnouncementAudienceLabel("")).toBe("Everyone");
    expect(getAnnouncementAudienceLabel("whatever")).toBe("Everyone");
  });

  it("matches the option list, so a chip cannot disagree with the dropdown", () => {
    ANNOUNCEMENT_AUDIENCE_OPTIONS.forEach((option) => {
      expect(getAnnouncementAudienceLabel(option.value)).toBe(option.label);
    });
  });
});
