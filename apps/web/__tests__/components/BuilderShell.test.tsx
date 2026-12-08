// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
// fireEvent, not node.click(): a raw DOM click fires the handler but is not
// wrapped in act(), so React never flushes the state update and the next
// section does not render.
import { render, screen, fireEvent, act } from "@testing-library/react";

// The six editors are existing, already-tested components; mounting them
// would pull the whole store graph into what is a navigation test.
vi.mock("@/components/builder/SectionBody", () => ({
  SectionBody: ({ id }: { id: string }) => <div data-testid={`body-${id}`} />,
}));
vi.mock("@/lib/api-client", () => ({ apiClient: {} }));

import { BuilderShell } from "../../components/builder/BuilderShell";
import { useResumeStore } from "../../stores/resume-store";
import { useTailoringStore } from "../../stores/tailoring-store";

const CONTENT = {
  contact: { name: "Jane", email: "jane@example.com" },
  experience: [],
  education: [],
  skills: [],
};

const READY = {
  ...CONTENT,
  summary: "Backend engineer with five years of Java services.",
  skills: ["Java", "Spring Boot", "SQL"],
  education: [{ institution: "GITAM", degree: "B.Tech" }],
};

function renderShell(onPreview = () => {}) {
  return render(
    <BuilderShell title="R" onBack={() => {}} backLabel="Back" onPreview={onPreview} />,
  );
}

describe("BuilderShell", () => {
  beforeEach(() => {
    useResumeStore.getState().resetStore();
    useTailoringStore.getState().resetStore();
    useResumeStore.setState({ content: CONTENT } as never);
  });

  it("opens on Contact", () => {
    renderShell();
    expect(screen.getByTestId("body-contact")).toBeTruthy();
  });

  it("shows only one section at a time", () => {
    renderShell();
    expect(screen.queryByTestId("body-skills")).toBeNull();
  });

  it("advances with Continue", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    expect(screen.getByTestId("body-summary")).toBeTruthy();
  });

  it("goes back with Previous", () => {
    renderShell();
    fireEvent.click(screen.getByRole("button", { name: /continue/i }));
    fireEvent.click(screen.getByRole("button", { name: /previous/i }));
    expect(screen.getByTestId("body-contact")).toBeTruthy();
  });

  it("jumps straight to a section from the stepper", () => {
    renderShell();
    fireEvent.click(screen.getByTestId("step-extras"));
    expect(screen.getByTestId("body-extras")).toBeTruthy();
  });

  it("calls onPreview from the last section", () => {
    useResumeStore.setState({ content: READY } as never);
    const onPreview = vi.fn();
    renderShell(onPreview);
    fireEvent.click(screen.getByTestId("step-extras"));
    fireEvent.click(screen.getByRole("button", { name: /preview resume/i }));
    expect(onPreview).toHaveBeenCalled();
  });

  // The user, 2026-12-08: skipping every section made a résumé of just the
  // header. Preview lists what's missing instead, each item a jump.
  it("won't preview a résumé below the minimum, and says what to add", () => {
    const onPreview = vi.fn();
    renderShell(onPreview);
    fireEvent.click(screen.getByTestId("step-extras"));
    fireEvent.click(screen.getByRole("button", { name: /preview resume/i }));
    expect(onPreview).not.toHaveBeenCalled();
    const sheet = screen.getByRole("dialog", { name: "Add these to continue" });
    expect(sheet.textContent).toContain("A professional summary");
    expect(sheet.textContent).toContain("At least 3 skills");
    expect(sheet.textContent).toContain("A job or an education entry");
    expect(sheet.textContent).not.toContain("Name and email"); // CONTENT has both
  });

  it("each missing item jumps to its section", () => {
    renderShell();
    fireEvent.click(screen.getByTestId("step-extras"));
    fireEvent.click(screen.getByRole("button", { name: /preview resume/i }));
    fireEvent.click(screen.getByRole("button", { name: /at least 3 skills/i }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("body-skills")).toBeTruthy();
  });

  it("checks the minimum before Tailor too", () => {
    const onTailor = vi.fn();
    render(<BuilderShell title="R" onBack={() => {}} backLabel="Back" onPreview={() => {}} onTailor={onTailor} />);
    fireEvent.click(screen.getByRole("button", { name: /tailor to a job description/i }));
    expect(onTailor).not.toHaveBeenCalled();
    expect(screen.getByRole("dialog", { name: "Add these to continue" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    act(() => useResumeStore.setState({ content: READY } as never));
    fireEvent.click(screen.getByRole("button", { name: /tailor to a job description/i }));
    expect(onTailor).toHaveBeenCalled();
  });

  it("hides the context rail without a JD", () => {
    renderShell();
    expect(screen.queryByText(/target jd match/i)).toBeNull();
  });

  it("shows the context rail once a JD is attached", () => {
    useTailoringStore.setState({ jdId: "jd-1" } as never);
    renderShell();
    expect(screen.getByText(/target jd match/i)).toBeTruthy();
  });

  // Scrolled halfway down Experience, jumping to Contact left you looking at
  // the middle of a short section with its heading off-screen above.
  it("returns to the top of the page when the section changes", () => {
    const { container } = renderShell();
    const scroller = container.querySelector("[data-section-scroll]") as HTMLElement;
    // jsdom has no layout, so scrollTop is permanently 0 unless it is given
    // real storage. Without this the assertion would pass against any code.
    let scrollTop = 400;
    Object.defineProperty(scroller, "scrollTop", {
      get: () => scrollTop,
      set: (v: number) => { scrollTop = v; },
      configurable: true,
    });
    fireEvent.click(screen.getByTestId("step-education"));
    expect(scrollTop).toBe(0);
  });

  it("fades the incoming section rather than swapping it instantly", () => {
    const { container } = renderShell();
    expect(container.querySelector("main")?.className).toContain("section-enter");
  });
});

