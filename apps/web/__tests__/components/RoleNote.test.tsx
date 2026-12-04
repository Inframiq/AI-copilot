// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RoleNote } from "../../components/resume/RoleNote";

describe("RoleNote", () => {
  it("asks for a role that is missing", () => {
    render(<RoleNote title="  " check onKeep={() => {}} />);
    expect(screen.getByRole("status").textContent).toMatch(/No role given/);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("asks to check a role read from the points, and keeps it", () => {
    const onKeep = vi.fn();
    render(<RoleNote title="Technical Manager" check onKeep={onKeep} />);
    expect(screen.getByRole("status").textContent).toMatch(/read from the job's points/);
    fireEvent.click(screen.getByRole("button", { name: "Looks right" }));
    expect(onKeep).toHaveBeenCalledOnce();
  });

  it("says nothing about a role printed in the job's heading", () => {
    const { container } = render(<RoleNote title="Engineer" />);
    expect(container.innerHTML).toBe("");
  });
});
