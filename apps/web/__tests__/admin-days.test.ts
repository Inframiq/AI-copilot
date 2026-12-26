import { describe, expect, it } from "vitest";
import { dayBars, indiaDay } from "@/components/admin/days";

describe("Admin's days", () => {
  it("counts a day by India's calendar", () => {
    expect(indiaDay("2026-12-17T20:00:00Z")).toBe("2026-12-18");
  });

  it("draws every day, empty ones too, ending on the last", () => {
    const bars = dayBars(new Map([["2026-11-30", 2], ["2026-12-02", 1]]), "2026-11-30", "2026-12-02");
    expect(bars.map((b) => [b.key, b.value])).toEqual([["2026-11-30", 2], ["2026-12-01", 0], ["2026-12-02", 1]]);
  });

  it("draws a long period by week and loses nothing", () => {
    const days = Array.from({ length: 100 }, (_, i) => new Date(Date.UTC(2026, 8, 1 + i)).toISOString().slice(0, 10));
    const bars = dayBars(new Map(days.map((d) => [d, 1])), days[0], days[99]);
    expect(bars).toHaveLength(15);
    expect(bars.at(-1)!.key).toBe(days[99]);
    expect(bars.reduce((n, b) => n + b.value, 0)).toBe(100);
  });
});
