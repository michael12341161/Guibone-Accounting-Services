import { formatDocumentTypeLabel as sharedLabel, FALLBACK_DOCUMENT_TYPES } from "./client_management_helpers";
import { formatDocumentTypeLabel as utilsLabel } from "../../utils/document_management";

// There were once two formatDocumentTypeLabel implementations: a page-local copy
// in client_management_helpers.js and the canonical one in
// utils/document_management.js. They have been consolidated onto the canonical
// one, which recognises every alias the local copy did plus two more, and
// normalises punctuation and spacing before matching.
//
// These tests pin the evidence that made the consolidation safe: for every value
// that actually reaches the function, both produced identical output.

// Exactly the Document_name values stored in the document_type table.
const DOCUMENT_TYPE_ROWS = [
  "valid_id",
  "birth_certificate",
  "marriage_contract",
  "business_permit",
  "dti",
  "sec",
  "bir",
  "sss",
  "philhealth",
  "pag_ibig",
];

describe("formatDocumentTypeLabel consolidation", () => {
  it("the client-management pages now use the canonical implementation", () => {
    expect(sharedLabel).toBe(utilsLabel);
  });

  it("labels every value stored in the document_type table", () => {
    const labels = DOCUMENT_TYPE_ROWS.map((name) => sharedLabel(name));
    expect(labels).toEqual([
      "Valid ID",
      "PSA Birth Certificate",
      "Marriage Contract (if applicable)",
      "Business Permit",
      "DTI",
      "SEC",
      "BIR",
      "SSS",
      "PhilHealth",
      "Pag-IBIG",
    ]);
  });

  it("keeps FALLBACK_DOCUMENT_TYPES aligned with the table", () => {
    // If the fallback list drifts away from document_type, the UI would offer
    // upload slots the backend cannot store against.
    expect(FALLBACK_DOCUMENT_TYPES.map((d) => d.name).sort()).toEqual([...DOCUMENT_TYPE_ROWS].sort());
  });

  it("gives every fallback entry a label with no leftover underscores", () => {
    FALLBACK_DOCUMENT_TYPES.forEach((doc) => {
      const label = sharedLabel(doc.name);
      expect(label).toBeTruthy();
      expect(label).not.toContain("_");
    });
  });

  describe("aliases the retired local copy could not resolve", () => {
    it("resolves the compact and PSA-prefixed spellings", () => {
      expect(sharedLabel("validid")).toBe("Valid ID");
      expect(sharedLabel("psa_birth_certificate")).toBe("PSA Birth Certificate");
      expect(sharedLabel("pagibig")).toBe("Pag-IBIG");
    });

    it("normalises punctuation, spacing and casing before matching", () => {
      expect(sharedLabel("Pag-IBIG")).toBe("Pag-IBIG");
      expect(sharedLabel("  business permit  ")).toBe("Business Permit");
      expect(sharedLabel("VALID_ID")).toBe("Valid ID");
    });
  });

  it("passes an unrecognised value through as a readable label", () => {
    expect(sharedLabel("some_new_document")).toBe("Some New Document");
    expect(sharedLabel("")).toBe("");
    expect(sharedLabel(null)).toBe("");
  });
});
