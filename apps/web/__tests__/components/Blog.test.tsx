// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { RoleCompare } from "@/components/blog/RoleCompare";
import { EvidenceLadder } from "@/components/blog/EvidenceLadder";
import { AuditChecklist } from "@/components/blog/AuditChecklist";
import sitemap from "@/app/sitemap";
import { BLOG_PATHS, BLOG_POSTS, blogPath } from "@/lib/blog/posts";

describe("RoleCompare", () => {
  it("keeps every role's text in the page and shows one role at a time", () => {
    const { container } = render(<RoleCompare />);
    // All three rewrites are in the HTML for search engines, two of them hidden.
    expect(container.textContent).toContain("Cut p95 API latency");
    expect(container.textContent).toContain("Built a weekly SQL and Power BI pipeline dashboard");
    expect(container.textContent).toContain("Mapped the 11-step merchant onboarding flow");
    expect(screen.getAllByRole("tabpanel")).toHaveLength(1);

    fireEvent.click(screen.getByRole("tab", { name: "Data analyst" }));
    expect(screen.getByRole("tab", { name: "Data analyst" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveTextContent("4 regional sales managers");
  });

  it("moves between roles with the arrow keys", () => {
    render(<RoleCompare />);
    fireEvent.keyDown(screen.getByRole("tab", { name: "Backend engineer" }), { key: "ArrowLeft" });
    expect(screen.getByRole("tab", { name: "Operations / product" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Operations / product" })).toHaveFocus();
  });

  it("marks the parts of the rewrite, and unmarks them on request", () => {
    const { container } = render(<RoleCompare />);
    expect(container.querySelectorAll("[role=tabpanel]:not([hidden]) mark").length).toBeGreaterThan(0);
    fireEvent.click(screen.getByRole("button", { name: "Hide the parts" }));
    expect(container.querySelectorAll("mark")).toHaveLength(0);
    expect(screen.getByRole("tabpanel")).toHaveTextContent("Cut p95 API latency for the order service from 820 ms to 310 ms");
  });
});

describe("EvidenceLadder", () => {
  it("opens the advice for the rung the reader picks", () => {
    render(<EvidenceLadder />);
    expect(screen.getByText(/Could you show the report/)).toBeVisible();
    fireEvent.click(screen.getByRole("radio", { name: /Operational scope/ }));
    expect(screen.getByText(/is each one a count you know/)).toBeVisible();
    expect(screen.getByText(/Could you show the report/)).not.toBeVisible();
  });
});

describe("AuditChecklist", () => {
  const items = ["One column", "Numbers trace to a source"];
  beforeEach(() => localStorage.clear());

  it("counts ticks and keeps them for the next visit", () => {
    const { unmount } = render(<AuditChecklist items={items} storageKey="test-audit" />);
    expect(screen.getByText(/0 of 2/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "One column" }));
    expect(screen.getByText(/1 of 2/)).toBeInTheDocument();
    unmount();

    render(<AuditChecklist items={items} storageKey="test-audit" />);
    expect(screen.getByRole("checkbox", { name: "One column" })).toBeChecked();
    fireEvent.click(screen.getByRole("button", { name: "Clear" }));
    expect(screen.getByRole("checkbox", { name: "One column" })).not.toBeChecked();
  });
});

describe("blog for search engines", () => {
  it("lists the blog and every post in the sitemap", () => {
    const urls = sitemap().map((e) => new URL(e.url).pathname);
    for (const path of BLOG_PATHS) expect(urls).toContain(path);
  });

  it("gives each post a short title and description for search results", () => {
    for (const p of BLOG_POSTS) {
      expect(p.seoTitle.length).toBeLessThanOrEqual(60);
      expect(p.description.length).toBeLessThanOrEqual(160);
      expect(blogPath(p.slug)).toMatch(/^\/blog\/[a-z0-9-]+$/);
    }
  });
});
