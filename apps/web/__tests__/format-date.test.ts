import { describe, it, expect } from "vitest";
import { formatDate, formatDayMonth } from "../lib/format-date";

describe("formatDate", () => {
  it("writes the month in words, day first, so a date never reads two ways", () => {
    expect(formatDate("2027-01-07T16:03:38Z")).toBe("7 Jan 2027");
    expect(formatDayMonth("2027-01-07T16:03:38Z")).toBe("7 Jan");
  });

  it("takes a Date as well as an ISO string", () => {
    expect(formatDate(new Date(2026, 11, 8))).toBe("8 Dec 2026");
  });
});
