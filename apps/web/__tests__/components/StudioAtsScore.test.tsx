// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { AtsCheckOut, AtsReport, Subscription } from "@career-copilot/types";

vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiClient: { getPlans: vi.fn(async () => ({ plans: [] })) } }));

import { StudioAtsScore } from "@/components/studio/StudioAtsScore";
import { useUpgradeStore } from "@/stores/upgrade-store";

const ERROR = { id: "date-missing", level: "error" as const, message: "Add a start date.", field: "experience.1.start" };
const WARNING = { id: "filler", level: "warning" as const, message: "Lead with what was done.", field: "experience.0.bullets.0" };
const PREMIUM: AtsCheckOut = { text: "Jane Doe", page_count: 1, findings: [ERROR, WARNING], locked: false, more: 0 };
const FREE: AtsCheckOut = { text: "", page_count: 1, findings: [ERROR], locked: true, more: 4 };
const REPORT: AtsReport = {
  score: 82, areas: [{ key: "read", label: "Can it be read", points: 30, max: 45, score: 67, status: "fail" }],
  counts: { first: 1, next: 4, passed: 18 }, checks: [],
};

function show(props: Partial<Parameters<typeof StudioAtsScore>[0]> = {}) {
  const onScore = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StudioAtsScore
        data={FREE} isPending={false} isError={false} onRetry={() => {}} report={null} changed={false} cost={3}
        scoring={false} scoreError={null} onScore={onScore} subscription={{ plan: "free" } as Subscription} {...props}
      />
    </QueryClientProvider>,
  );
  return onScore;
}

describe("the Studio's ATS score tab", () => {
  it("scores only when asked, with the price on the button", async () => {
    const onScore = show();
    expect(screen.queryByRole("img", { name: /ATS score/ })).toBeNull();
    expect(onScore).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Get the ATS score · 3 credits" }));
    expect(onScore).toHaveBeenCalledTimes(1);
  });

  it("shows the score, and offers another only once the résumé has changed", () => {
    show({ report: REPORT });
    expect(screen.getByRole("img", { name: "ATS score 82 out of 100" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /credits/ })).toBeNull();
  });

  it("says the score is of an older version after an edit", () => {
    show({ report: REPORT, changed: true });
    expect(screen.getByRole("status").textContent).toContain("has changed since this score");
    expect(screen.getByRole("button", { name: "Score again · 3 credits" })).toBeTruthy();
  });

  it("shows Free what an ATS would lose, and offers the rest with Premium", async () => {
    show();
    expect(screen.getByRole("region", { name: "Fix first · 1" }).textContent).toContain("Experience 2Add a start date.");
    expect(screen.getByRole("region", { name: "4 more to improve" })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^Improve/ })).toBeNull();
    expect(screen.queryByText("What an ATS reads")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: /Upgrade to Premium/ }));
    expect(useUpgradeStore.getState().open).toBe(true);
  });

  it("shows Premium everything", () => {
    show({ data: PREMIUM, subscription: { plan: "premium" } as Subscription });
    expect(screen.getByRole("region", { name: "Improve · 1" }).textContent).toContain("Lead with what was done.");
    expect(screen.getByText("What an ATS reads")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Upgrade/ })).toBeNull();
  });

  it("sells nothing when nothing more was found", () => {
    show({ data: { ...FREE, findings: [], more: 0 } });
    expect(document.body.textContent).toContain("Nothing an ATS would lose.");
    expect(screen.queryByRole("button", { name: /Upgrade/ })).toBeNull();
  });
});

const root = join(__dirname, "../..");
const read = (f: string) => readFileSync(join(root, f), "utf8");

it("the old ATS view is kept in the code and used nowhere", () => {
  const users = ["app", "components"].flatMap((dir) =>
    readdirSync(join(root, dir), { recursive: true, encoding: "utf8" })
      .filter((f) => /\.tsx?$/.test(f)).map((f) => `${dir}/${f.replaceAll("\\", "/")}`)
      .filter((f) => /\bAtsView\b|ATS view"/.test(read(f))));
  expect(users).toEqual(["components/studio/AtsView.tsx"]);
});

it("the Builder can open checkout: its Upgrade buttons did nothing without this", () => {
  // Both layouts show OutOfCreditsDialog, whose button only asks for checkout.
  for (const layout of ["app/(app)/layout.tsx", "app/(builder)/layout.tsx"]) {
    expect(read(layout), layout).toContain("<OutOfCreditsDialog />");
    expect(read(layout), layout).toContain("<UpgradeHost />");
  }
});
