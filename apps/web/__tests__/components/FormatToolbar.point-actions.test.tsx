// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { FormatToolbar } from "@/components/studio/FormatToolbar";

describe("FormatToolbar — Replace and Choose points", () => {
  it("offers them beside the formatting when the caret is in a point, with labels above the page", () => {
    const onReplacePoint = vi.fn();
    const onChoosePoints = vi.fn();
    render(<FormatToolbar orientation="horizontal" onReplacePoint={onReplacePoint} onChoosePoints={onChoosePoints} />);
    const replace = screen.getByRole("button", { name: "Replace this point" });
    expect(replace.textContent).toBe("Replace");
    // The caret must stay in the point while the button is pressed.
    expect(fireEvent.mouseDown(replace)).toBe(false);
    fireEvent.click(replace);
    fireEvent.click(screen.getByRole("button", { name: "Choose this entry's points" }));
    expect(onReplacePoint).toHaveBeenCalledOnce();
    expect(onChoosePoints).toHaveBeenCalledOnce();
  });

  it("shows only formatting outside a job or project, and icons alone in the gutter", () => {
    const { rerender } = render(<FormatToolbar />);
    expect(screen.queryByRole("button", { name: /replace this point/i })).toBeNull();
    rerender(<FormatToolbar onChoosePoints={() => {}} />);
    expect(screen.getByRole("button", { name: "Choose this entry's points" }).textContent).toBe("");
    expect(screen.queryByRole("button", { name: /replace this point/i })).toBeNull();
  });
});
