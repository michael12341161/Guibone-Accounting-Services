import {
  buildActiveSpecializationMaps,
  userMatchesEnabledService,
} from "./task_assignee_helpers";

/**
 * The assignee matcher, replayed against the real endpoint payload.
 *
 * This file exists because of a mistake worth keeping visible. A first version
 * replayed the matcher against the two database catalogues directly - the rows
 * of `specialization_type` and the labels of `services_type` - and reported that
 * two of the five live services had no eligible staff. That looked like a live
 * defect and was not one. The fixture was wrong: it omitted `service_names`,
 * the field the endpoint actually sends, which forced the matcher down a
 * fallback path the running application never takes.
 *
 * What the fixture had missed is that the mapping between the two vocabularies
 * already exists. It is stored in `settings.specialization_management_settings`
 * as `service_ids` per specialization, and `specialization_type_list.php`
 * resolves those ids into service **labels** before sending them:
 *
 *     specialization 1 "Tax Filing Operations" -> service_ids [1, 2]
 *                                              -> ["Tax Filing - Non-VAT", "Tax Filing - VAT"]
 *
 * So the VAT / Non-VAT split is handled by configuration, and the matcher never
 * needs to reason about it. The lesson is the one this test now enforces:
 * replay the payload the endpoint sends, not the tables behind it.
 */

/**
 * `specialization_type_list.php` output for the live data, verbatim - including
 * `service_names` resolved from the configured `service_ids`.
 */
const ENDPOINT_PAYLOAD = [
  {
    id: 1,
    name: "Tax Filing Operations",
    disabled: false,
    service_names: ["Tax Filing - Non-VAT", "Tax Filing - VAT"],
  },
  { id: 2, name: "Auditing Operations", disabled: false, service_names: ["Auditing"] },
  { id: 3, name: "Book Keeping Operations", disabled: false, service_names: ["Book Keeping"] },
  {
    // The generalist. Mapped to every service, which is why holding a
    // specialization with no same-named service costs its holder nothing.
    id: 4,
    name: "Accounting Operations",
    disabled: false,
    service_names: [
      "Tax Filing - Non-VAT",
      "Tax Filing - VAT",
      "Auditing",
      "Book Keeping",
      "Processing",
    ],
  },
];

/** `user_specialization`, verbatim. */
const STAFF = [
  { username: "shahanie", employee_specialization_type_ids: [1] },
  { username: "roberth", employee_specialization_type_ids: [2] },
  { username: "francis", employee_specialization_type_ids: [3] },
  { username: "dong", employee_specialization_type_ids: [4] },
];

const SERVICE_LABELS = [
  "Tax Filing - Non-VAT",
  "Tax Filing - VAT",
  "Auditing",
  "Book Keeping",
  "Processing",
];

const maps = buildActiveSpecializationMaps(ENDPOINT_PAYLOAD);
const eligibleFor = (label) =>
  STAFF.filter((user) => userMatchesEnabledService(user, label, maps.byId, maps.byName))
    .map((user) => user.username)
    .sort();

describe("every live service can be assigned", () => {
  it.each(SERVICE_LABELS)("%s has at least one eligible specialist", (label) => {
    // The blunt end-to-end assertion. An empty assignee dropdown is how this
    // class of bug is actually reported.
    expect(eligibleFor(label).length).toBeGreaterThan(0);
  });

  it.each([
    ["Tax Filing - Non-VAT", ["dong", "shahanie"]],
    ["Tax Filing - VAT", ["dong", "shahanie"]],
    ["Auditing", ["dong", "roberth"]],
    ["Book Keeping", ["dong", "francis"]],
    ["Processing", ["dong"]],
  ])("%s resolves to exactly the configured staff", (label, expected) => {
    expect(eligibleFor(label)).toEqual(expected);
  });
});

describe("the VAT split is configuration, not string matching", () => {
  it("gives both Tax Filing variants the same staff", () => {
    // The property the first version of this file wrongly reported as broken.
    // It holds because service_ids [1, 2] names both variants explicitly.
    expect(eligibleFor("Tax Filing - VAT")).toEqual(eligibleFor("Tax Filing - Non-VAT"));
    expect(eligibleFor("Tax Filing - VAT")).toContain("shahanie");
  });

  it("would NOT match on name similarity alone", () => {
    // Proof that the configured mapping is doing the work. Strip service_names
    // and the same specialist stops matching, because "Tax Filing Operations"
    // and "Tax Filing - VAT" are not the same string. This is the fallback the
    // broken fixture accidentally exercised.
    const unmapped = [{ id: 1, name: "Tax Filing Operations", disabled: false, service_names: [] }];
    const unmappedMaps = buildActiveSpecializationMaps(unmapped);
    const shahanie = STAFF[0];

    expect(
      userMatchesEnabledService(shahanie, "Tax Filing - VAT", unmappedMaps.byId, unmappedMaps.byName)
    ).toBe(false);
  });
});

describe("the mapping stays authoritative", () => {
  it("keeps the disciplines apart", () => {
    expect(eligibleFor("Auditing")).not.toContain("francis");
    expect(eligibleFor("Book Keeping")).not.toContain("roberth");
    expect(eligibleFor("Tax Filing - VAT")).not.toContain("roberth");
  });

  it("drops a specialist whose specialization is disabled", () => {
    // The reason the catalogue is fetched with include_disabled=1 at all.
    const disabled = ENDPOINT_PAYLOAD.map((entry) =>
      entry.id === 2 ? { ...entry, disabled: true } : entry
    );
    const disabledMaps = buildActiveSpecializationMaps(disabled);
    const roberth = STAFF.find((user) => user.username === "roberth");

    expect(userMatchesEnabledService(roberth, "Auditing", disabledMaps.byId, disabledMaps.byName)).toBe(
      false
    );
  });

  it("offers nobody a service that is mapped to no specialization", () => {
    const orphan = "Estate Planning";
    expect(eligibleFor(orphan)).toEqual([]);
  });
});
