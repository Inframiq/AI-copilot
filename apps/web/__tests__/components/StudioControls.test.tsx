// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";

import { StudioControls } from "../../components/studio/StudioControls";
import { useResumeStore } from "../../stores/resume-store";
import { REST_MS } from "../../lib/use-at-rest";

beforeEach(() => useResumeStore.getState().resetStore());

describe("StudioControls", () => {
  it("offers the template picker the studio lost when the dock was removed", () => {
    render(<StudioControls />);
    expect(screen.getByRole("button", { name: /template/i })).toBeTruthy();
  });

  it("opens the gallery and switches the résumé's template", () => {
    render(<StudioControls />);
    fireEvent.click(screen.getByRole("button", { name: /template/i }));
    fireEvent.click(screen.getByRole("radio", { name: "Minimal" }));
    expect(useResumeStore.getState().templateId).toBe("ats_minimal");
  });

  it("marks the current template as chosen", () => {
    useResumeStore.setState({ templateId: "ats_modern" } as never);
    render(<StudioControls />);
    fireEvent.click(screen.getByRole("button", { name: /template/i }));
    expect(
      screen.getByRole("radio", { name: /ats modern/i }).getAttribute("aria-checked"),
    ).toBe("true");
  });

  it("closes the gallery on a click outside", () => {
    render(<StudioControls />);
    fireEvent.click(screen.getByRole("button", { name: /template/i }));
    expect(screen.getByRole("dialog", { name: /template/i })).toBeTruthy();
    fireEvent.mouseDown(document.body);
    expect(screen.queryByRole("dialog", { name: /template/i })).toBeNull();
  });

  it("closes the gallery on Escape, without leaving the trigger unfocusable", () => {
    render(<StudioControls />);
    const trigger = screen.getByRole("button", { name: /template/i });
    fireEvent.click(trigger);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog", { name: /template/i })).toBeNull();
  });

  it("carries the type and spacing controls too", () => {
    render(<StudioControls />);
    expect(screen.getByRole("button", { name: /^type$/i })).toBeTruthy();
    expect(screen.getByRole("button", { name: /spacing/i })).toBeTruthy();
  });

  // The dock opened upward because it sat at the bottom of the screen. In a
  // top header that puts every panel off-screen.
  it("opens its panels downward", () => {
    render(<StudioControls />);
    fireEvent.click(screen.getByRole("button", { name: /template/i }));
    const panel = screen.getByRole("dialog", { name: /template/i });
    expect(panel.className).toContain("top-full");
    expect(panel.className).not.toContain("bottom-full");
  });
});

// Every colour the store is given is a render on the server, and a drag
// reports dozens: past its limit, the preview failed with a 429.
describe("the accent colour, applied when the picker is at rest", () => {
  const accent = () => useResumeStore.getState().accentColor;
  const given: (string | null)[] = [];
  let stop = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    useResumeStore.setState({ resumeId: "r1", draftJdId: "jd1" } as never); // a draft: no autosave timer
    given.length = 0;
    stop = useResumeStore.subscribe((s, p) => { if (s.accentColor !== p.accentColor) given.push(s.accentColor); });
  });
  afterEach(() => { stop(); vi.useRealTimers(); });

  function picker() {
    const view = render(<StudioControls />);
    fireEvent.click(screen.getByRole("button", { name: /^type$/i }));
    return { ...view, input: screen.getByLabelText("Accent color") as HTMLInputElement };
  }
  const drag = (input: HTMLInputElement, steps: number) => {
    for (let i = 1; i <= steps; i++) {
      fireEvent.change(input, { target: { value: `#0000${(i + 16).toString(16).padStart(2, "0")}` } });
      act(() => { vi.advanceTimersByTime(50); });
    }
  };

  it("gives the résumé one colour for a whole drag, the one it stops on", () => {
    const { input } = picker();
    drag(input, 60);
    // Three seconds of moving: the swatch has followed, the résumé hasn't.
    expect(input.value).toBe("#00004c");
    expect(given).toEqual([]);
    act(() => { vi.advanceTimersByTime(REST_MS); });
    expect(given).toEqual(["#00004c"]);
    expect(input.value).toBe("#00004c");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(given).toHaveLength(1);
  });

  it("applies the colour at once on leaving the picker, or closing the panel", () => {
    const { input } = picker();
    drag(input, 3);
    fireEvent.blur(input);
    expect(accent()).toBe("#000013");
    drag(input, 5);
    fireEvent.mouseDown(document.body); // closes the popover
    expect(accent()).toBe("#000015");
    act(() => { vi.advanceTimersByTime(5000); });
    expect(given).toEqual(["#000013", "#000015"]);
  });

  it("warns of a too-light colour while it's being picked", () => {
    const { input } = picker();
    fireEvent.change(input, { target: { value: "#ffff00" } });
    expect(screen.getByRole("status").textContent).toMatch(/too light/i);
    expect(given).toEqual([]);
  });

  it("never colours another résumé opened meanwhile", () => {
    const { input } = picker();
    drag(input, 3);
    act(() => useResumeStore.setState({ resumeId: "r2", accentColor: null } as never));
    act(() => { vi.advanceTimersByTime(REST_MS); });
    expect(accent()).toBeNull();
  });
});

describe("the spacing sliders, applied when they are at rest", () => {
  const given: string[] = [];
  let stop = () => {};
  beforeEach(() => {
    vi.useFakeTimers();
    useResumeStore.setState({ resumeId: "r1", draftJdId: "jd1", lineSpacing: 1.15, paragraphSpacing: 12 } as never);
    given.length = 0;
    stop = useResumeStore.subscribe((s, p) => {
      if (s.lineSpacing !== p.lineSpacing || s.paragraphSpacing !== p.paragraphSpacing) given.push(`${s.lineSpacing}/${s.paragraphSpacing}`);
    });
  });
  afterEach(() => { stop(); vi.useRealTimers(); });

  function sliders() {
    render(<StudioControls />);
    fireEvent.click(screen.getByRole("button", { name: /^spacing$/i }));
    fireEvent.click(screen.getByRole("button", { name: "Custom" }));
    return { line: screen.getByLabelText("Line spacing"), paragraph: screen.getByLabelText("Paragraph spacing") };
  }
  const drag = (input: HTMLElement, values: string[]) => {
    for (const value of values) {
      fireEvent.change(input, { target: { value } });
      act(() => { vi.advanceTimersByTime(80); });
    }
  };

  it("gives the résumé one spacing for a drag, the one it stops on", () => {
    const { line } = sliders();
    drag(line, ["1.2", "1.25", "1.3", "1.35", "1.4"]);
    expect(screen.getByText("1.40")).toBeTruthy();
    expect(given).toEqual([]);
    act(() => { vi.advanceTimersByTime(REST_MS); });
    expect(given).toEqual(["1.4/12"]);
  });

  it("applies it at once when the slider is let go", () => {
    const { paragraph } = sliders();
    drag(paragraph, ["14", "16", "18"]);
    fireEvent.pointerUp(paragraph);
    expect(given).toEqual(["1.15/18"]);
    act(() => { vi.advanceTimersByTime(5000); });
    expect(given).toHaveLength(1);
  });

  it("keeps both sliders when one is moved straight after the other", () => {
    const { line, paragraph } = sliders();
    drag(line, ["1.2", "1.25"]);
    drag(paragraph, ["14", "16"]);
    act(() => { vi.advanceTimersByTime(REST_MS); });
    expect(given).toEqual(["1.25/16"]);
  });

  it("applies a preset at once, over a position still waiting", () => {
    const { line } = sliders();
    drag(line, ["1.2", "1.25"]);
    fireEvent.click(screen.getByRole("button", { name: "Compact" }));
    act(() => { vi.advanceTimersByTime(5000); });
    expect(given).toEqual(["1/8"]);
  });

  it("applies a waiting position when the panel closes", () => {
    const { line } = sliders();
    drag(line, ["1.2"]);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(given).toEqual(["1.2/12"]);
  });
});
