// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, within } from "@testing-library/react";
import { ChoosePointsDialog } from "@/components/studio/ChoosePointsDialog";
import type { PointPool } from "@/lib/point-pool";
import type { AtsFix } from "@/lib/api-client";

const ai = { id: "bullet:k8s", type: "bullet", gap: "Kubernetes", importance: "high", grounded: false,
  text: "Ran Kubernetes clusters.", experience_index: 0, score_delta: 2, default_accept: false } as AtsFix;

const pool = (over: Partial<PointPool> = {}): PointPool => ({
  section: { kind: "role", label: "Engineer · Acme", bullets: ["Led the rework.", "Mentored two."], max: 3 },
  onResume: ["Led the rework.", "Mentored two."],
  yours: [{ text: "Ran the on-call rota.", from: "profile" }, { text: "Did the rework.", from: "original" }],
  ai: [ai],
  ...over,
});

function setup(over: Partial<PointPool> = {}, props: Partial<Parameters<typeof ChoosePointsDialog>[0]> = {}) {
  const onApply = vi.fn();
  render(<ChoosePointsDialog pool={pool(over)} loadingMore={false} moreFailed={false} onApply={onApply} onCancel={() => {}} {...props} />);
  return { onApply, box: (name: RegExp) => screen.getByRole("checkbox", { name }) as HTMLInputElement };
}

describe("ChoosePointsDialog", () => {
  it("ticks what the résumé shows and lists the rest by where it comes from", () => {
    const { box } = setup();
    expect(box(/led the rework/i).checked).toBe(true);
    expect(box(/ran the on-call rota/i).checked).toBe(false);
    expect(screen.getByText("From your profile")).toBeTruthy();
    expect(screen.getByText("Your wording before tailoring")).toBeTruthy();
    expect(screen.getByText(/written for “kubernetes”/i)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 of 3 points");
  });

  it("swaps a point: untick one, tick another; kept ones first", () => {
    const { onApply, box } = setup();
    const apply = screen.getByRole("button", { name: /use these points/i }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.click(box(/led the rework/i));
    fireEvent.click(box(/ran the on-call rota/i));
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith(["Mentored two.", "Ran the on-call rota."]);
  });

  it("stops ticking at the section's limit", () => {
    const { box } = setup();
    fireEvent.click(box(/ran the on-call rota/i));
    expect(screen.getByRole("status").textContent).toBe("3 of 3 points");
    expect(box(/did the rework/i).disabled).toBe(true);
    fireEvent.click(box(/mentored two/i));
    expect(box(/did the rework/i).disabled).toBe(false);
  });

  it("adds an AI-written point only once the user confirms the work is theirs", () => {
    const { onApply, box } = setup();
    expect(screen.queryByRole("checkbox", { name: /i have checked/i })).toBeNull();
    fireEvent.click(box(/ran kubernetes clusters/i));
    const apply = screen.getByRole("button", { name: /use these points/i }) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.click(box(/i have checked the ticked ai-written point/i));
    fireEvent.click(apply);
    expect(onApply).toHaveBeenCalledWith(["Led the rework.", "Mentored two.", "Ran Kubernetes clusters."]);
  });

  it("says when there is nothing else, and while the rest loads", () => {
    setup({ yours: [], ai: [] });
    expect(screen.getByText(/none for this job beyond what the résumé shows/i)).toBeTruthy();
  });

  it("shows loading and failure", () => {
    setup({ yours: [], ai: [] }, { loadingMore: true });
    expect(screen.getByText(/loading your other points/i)).toBeTruthy();
    expect(screen.queryByText(/none for this job/i)).toBeNull();
  });

  it("names a project as a project", () => {
    setup({ section: { kind: "project", label: "Pay", bullets: [], max: 4 }, onResume: [], yours: [], ai: [] }, { moreFailed: true });
    const dialog = screen.getByRole("dialog");
    expect(within(dialog).getByText(/tick the points this project shows, up to 4/i)).toBeTruthy();
    expect(within(dialog).getByRole("alert").textContent).toMatch(/could not be loaded/i);
  });
});

describe("ChoosePointsDialog — Replace", () => {
  it("starts with the point being replaced unticked and says so", () => {
    const { onApply, box } = setup({}, { replacing: "Led the rework." });
    expect(box(/led the rework/i).checked).toBe(false);
    expect(screen.getByTestId("replacing").textContent).toMatch(/replacing “led the rework\.”/i);
    expect(screen.getByRole("status").textContent).toBe("1 of 3 points");
    fireEvent.click(box(/did the rework/i));
    fireEvent.click(screen.getByRole("button", { name: /use these points/i }));
    expect(onApply).toHaveBeenCalledWith(["Mentored two.", "Did the rework."]);
  });
});
