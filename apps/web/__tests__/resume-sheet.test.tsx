// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import type { Resume } from "@career-copilot/types";
import { ResumeSheet } from "@/components/resume/ResumeSheet";

const resume = (content: object, x: object = {}) =>
  ({ id: "r1", title: "CV", template_id: "ats_clean", content, ...x }) as unknown as Resume;

describe("ResumeSheet", () => {
  it("draws the page from the résumé's own text, without its markup", () => {
    render(
      <ResumeSheet
        resume={resume({
          contact: { name: "Asha Rao", email: "a@example.com" },
          summary: "Analyst with <strong>five</strong> years.",
          experience: [
            { title: "Analyst", company: "Northwind", start: "2020", bullets: ["Built <b>P&amp;L</b> reports."] },
          ],
          education: [],
          skills: ["SQL", "Excel"],
        })}
      />,
    );
    expect(screen.getByText("Asha Rao")).toBeInTheDocument();
    expect(screen.getByText("Analyst with five years.")).toBeInTheDocument();
    expect(screen.getByText("Analyst, Northwind")).toBeInTheDocument();
    expect(screen.getByText("Built P&L reports.")).toBeInTheDocument();
    expect(screen.getByText("SQL, Excel")).toBeInTheDocument();
    expect(screen.queryByText("Education")).not.toBeInTheDocument();
  });

  it("an empty résumé is blank lines, never sample text", () => {
    const { container } = render(<ResumeSheet resume={resume({}, { template_id: "unknown" })} />);
    expect(container.textContent).toBe("");
  });
});
