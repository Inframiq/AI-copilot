import { describe, expect, it } from "vitest";
import { gstinValid, normalizeGstin } from "../lib/gstin";

// The same cases as apps/api tests/test_invoicing.py: the sheet and the API agree.
describe("gstinValid", () => {
  it("accepts real GSTINs, check character and all", () => {
    expect(gstinValid("37AAICI9668M1ZK")).toBe(true);
    expect(gstinValid(" 29aagcb7383j1z4 ")).toBe(true);
  });
  it("refuses a wrong check character, an unknown state, and the wrong length", () => {
    expect(gstinValid("37AAICI9668M1ZA")).toBe(false);
    expect(gstinValid("99AAICI9668M1ZK")).toBe(false);
    expect(gstinValid("37AAICI9668M1Z")).toBe(false);
  });
  it("normalizes spaces and case", () => {
    expect(normalizeGstin(" 37 aaici9668m1zk")).toBe("37AAICI9668M1ZK");
  });
});
