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
  const onResume = () => within(screen.getByRole("region", { name: /on this résumé/i }));
  const add = (text: RegExp) => fireEvent.click(screen.getByRole("button", { name: new RegExp(`^add: ${text.source}`, "i") }));
  const apply = () => screen.getByRole("button", { name: /apply changes/i }) as HTMLButtonElement;
  return { onApply, onResume, add, apply };
}

describe("ChoosePointsDialog", () => {
  it("shows the section as it prints and what could go in it, by where it comes from", () => {
    const { onResume } = setup();
    expect(onResume().getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      expect.stringContaining("Led the rework."), expect.stringContaining("Mentored two."),
    ]);
    const add = within(screen.getByRole("region", { name: /add a point/i }));
    expect(add.getByText("From your profile")).toBeTruthy();
    expect(add.getByText("Your wording before tailoring")).toBeTruthy();
    expect(add.getByText(/AI · Kubernetes/)).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("2 of 3 points");
  });

  it("puts the next point picked where one was taken off", () => {
    const { onApply, onResume, add, apply } = setup();
    expect(apply().disabled).toBe(true);
    fireEvent.click(onResume().getByRole("button", { name: /^take off: led the rework/i }));
    expect(onResume().getByRole("button", { name: /empty place, was: led the rework/i }).getAttribute("aria-pressed")).toBe("true");
    // Taken off, it can go straight back.
    expect(screen.getByText("Was on this résumé")).toBeTruthy();
    add(/ran the on-call rota/);
    fireEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith(["Ran the on-call rota.", "Mentored two."]);
  });

  it("adds after the rest when there is no gap", () => {
    const { onApply, add, apply } = setup();
    add(/did the rework/);
    fireEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith(["Led the rework.", "Mentored two.", "Did the rework."]);
  });

  it("stops at the section's limit until one is taken off", () => {
    const { onResume, add } = setup();
    add(/ran the on-call rota/);
    expect(screen.getAllByRole("status")[0].textContent).toBe("3 of 3 points");
    expect(screen.getByText(/holds 3 points\. take one off to add another/i)).toBeTruthy();
    expect((screen.getByRole("button", { name: /^add: did the rework/i }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(onResume().getByRole("button", { name: /^take off: mentored two/i }));
    expect((screen.getByRole("button", { name: /^add: did the rework/i }) as HTMLButtonElement).disabled).toBe(false);
  });

  it("closes a gap without filling it", () => {
    const { onApply, onResume, apply } = setup();
    fireEvent.click(onResume().getByRole("button", { name: /^take off: led the rework/i }));
    fireEvent.click(onResume().getByRole("button", { name: /close this gap/i }));
    expect(onResume().queryByRole("button", { name: /empty place/i })).toBeNull();
    fireEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith(["Mentored two."]);
  });

  it("adds an AI-written point only once the user confirms the work is theirs", () => {
    const { onApply, add, apply } = setup();
    expect(screen.queryByRole("checkbox")).toBeNull();
    add(/ran kubernetes clusters/);
    expect(apply().disabled).toBe(true);
    fireEvent.click(screen.getByRole("checkbox", { name: /i have done the work in the ai-written point/i }));
    fireEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith(["Led the rework.", "Mentored two.", "Ran Kubernetes clusters."]);
  });

  it("says when there is nothing else, and while the rest loads", () => {
    setup({ yours: [], ai: [] });
    expect(screen.getByText(/no other points for this job/i)).toBeTruthy();
  });

  it("shows loading in place of the empty note", () => {
    setup({ yours: [], ai: [] }, { loadingMore: true });
    expect(screen.getByText(/loading your other points/i)).toBeTruthy();
    expect(screen.queryByText(/no other points/i)).toBeNull();
  });

  it("names a project as a project, and says when points failed to load", () => {
    setup({ section: { kind: "project", label: "Pay", bullets: [], max: 4 }, onResume: [], yours: [], ai: [] }, { moreFailed: true });
    expect(screen.getByText(/no other points for this project/i)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toMatch(/could not be loaded/i);
  });
});

describe("ChoosePointsDialog — Replace", () => {
  it("opens with the point as the gap, old text shown, and fills it in place", () => {
    const { onApply, onResume, add, apply } = setup({}, { replacing: "Led the rework." });
    expect(screen.getByText("Replace point")).toBeTruthy();
    const gap = onResume().getByRole("button", { name: /empty place, was: led the rework/i });
    expect(gap.textContent).toMatch(/next point goes here/i);
    expect(screen.getByRole("status").textContent).toBe("1 of 3 points");
    add(/did the rework/);
    fireEvent.click(apply());
    expect(onApply).toHaveBeenCalledWith(["Did the rework.", "Mentored two."]);
  });
});
