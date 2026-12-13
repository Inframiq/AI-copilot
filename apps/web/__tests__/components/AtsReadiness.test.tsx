// @vitest-environment jsdom
import { describe, it, expect, beforeEach } from "vitest";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { AtsView } from "../../components/studio/AtsView";
import { SpacingPanel } from "../../components/studio/controls/SpacingPanel";
import { TypePanel } from "../../components/studio/controls/TypePanel";
import { TemplateGallery } from "../../components/studio/controls/TemplateGallery";
import { useResumeStore } from "../../stores/resume-store";
import { accentReadsOnWhite, accentShowsOnWhite, contrastOnWhite } from "../../lib/accent-contrast";
import { ensureResumeFonts, resumeFontFaceCss, RESUME_FONT_FILES } from "../../lib/resume-fonts";
import { RESUME_TEMPLATES } from "../../lib/resume-templates";

// The checker's score, which Studio's view doesn't show.
const NO_REPORT = { score: 100, areas: [], checks: [] };

describe("ATS view", () => {
  const text = "Jane Doe\njane@x.com | +1 555 010 0100\nEXPERIENCE\nEngineer, Acme | Jun 2022 - Present";

  it("shows the extracted text beside the findings", () => {
    render(
      <AtsView
        data={{
          text,
          page_count: 1,
          report: NO_REPORT,
          findings: [
            { id: "link-unreadable", level: "error", message: "The link x.com did not come out.", field: "contact.linkedin" },
            { id: "filler", level: "warning", message: 'Lead with what was done, not "responsible for".', field: "experience.1.bullets.0" },
          ],
        }}
        isPending={false}
        isError={false}
        onRetry={() => {}}
      />,
    );
    expect(screen.getByRole("region", { name: "Text an ATS reads" }).textContent).toContain("Engineer, Acme | Jun 2022 - Present");
    expect(screen.getByText("1 problem an ATS would trip on")).toBeTruthy();
    expect(screen.getByRole("list", { name: "Problems" }).textContent).toContain("Contact: The link x.com did not come out.");
    expect(screen.getByRole("list", { name: "Suggestions" }).textContent).toContain("Experience 2:");
  });

  it("says so when nothing would trip a parser", () => {
    render(<AtsView data={{ text, page_count: 1, findings: [], report: NO_REPORT }} isPending={false} isError={false} onRetry={() => {}} />);
    expect(screen.getByRole("status").textContent).toMatch(/reads cleanly/i);
    expect(screen.queryByRole("list", { name: "Problems" })).toBeNull();
  });

  it("waits, then offers a retry on failure", () => {
    const { rerender } = render(<AtsView data={undefined} isPending isError={false} onRetry={() => {}} />);
    expect(screen.getByText("Reading the export")).toBeTruthy();
    let retried = false;
    rerender(<AtsView data={undefined} isPending={false} isError onRetry={() => { retried = true; }} />);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(retried).toBe(true);
  });
});

describe("paper size", () => {
  beforeEach(() => useResumeStore.getState().resetStore());

  it("starts on A4 and switches to Letter", () => {
    render(<SpacingPanel />);
    const a4 = screen.getByRole("radio", { name: /A4/ });
    const letter = screen.getByRole("radio", { name: /Letter/ });
    expect(a4.getAttribute("aria-checked")).toBe("true");
    fireEvent.click(letter);
    expect(useResumeStore.getState().pageSize).toBe("Letter");
    expect(useResumeStore.getState().isDirty).toBe(true);
  });

  it("is what a loaded résumé saved, and A4 when it saved none", () => {
    useResumeStore.getState().setResume("r1", { contact: { name: "J" } } as never, "ats_clean",
      undefined, undefined, undefined, undefined, undefined, undefined, null, "Letter");
    expect(useResumeStore.getState().pageSize).toBe("Letter");
    useResumeStore.getState().setResume("r2", { contact: { name: "J" } } as never, "ats_clean");
    expect(useResumeStore.getState().pageSize).toBe("A4");
  });

  it("new résumés start at 1.15 line spacing, the top of the ATS band", () => {
    expect(useResumeStore.getState().lineSpacing).toBe(1.15);
  });
});

describe("accent colour", () => {
  it("matches the server's 4.5:1 rule", () => {
    expect(accentReadsOnWhite("#111111")).toBe(true);
    expect(accentReadsOnWhite("#5c6bc0")).toBe(true);
    for (const light of ["#ffffff", "#f5f5f5", "#ffee88", "#00aa55"]) expect(accentReadsOnWhite(light)).toBe(false);
    expect(contrastOnWhite("not a colour")).toBe(0);
  });

  it("matches what the server renders", () => {
    for (const shown of ["#c1581f", "#c1c128", "#37c235", "#42c3be", "#4b79c3"]) expect(accentShowsOnWhite(shown)).toBe(true);
    for (const unseen of ["#ffffff", "#f5f5f5", "#ffee88", "#ffff00"]) expect(accentShowsOnWhite(unseen)).toBe(false);
  });

  const open = (color: string | null) => {
    useResumeStore.getState().resetStore();
    // A draft: no autosave timer.
    useResumeStore.setState({ resumeId: "r1", draftJdId: "jd1", accentColor: color, acceptedAccent: null } as never);
    return render(<TypePanel />);
  };
  const accent = () => useResumeStore.getState().accentColor;
  const use = (name: string) => fireEvent.click(screen.getByRole("button", { name }));

  it("warns about a light colour, and gives it up for the template's", () => {
    open("#37c235");
    expect(screen.getByRole("status").textContent).toMatch(/may be hard to read/);
    use("Use template colour");
    expect(accent()).toBeNull();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("keeps a light colour when told to, panel reopened included, and asks again for another", () => {
    const { unmount } = open("#37c235");
    use("Use this colour");
    expect(accent()).toBe("#37c235");
    expect(screen.queryByRole("status")).toBeNull();
    unmount();
    render(<TypePanel />);
    expect(screen.queryByRole("status")).toBeNull();
    act(() => useResumeStore.setState({ accentColor: "#c1c128" }));
    expect(screen.getByRole("status")).toBeInTheDocument();
  });

  it("offers only the template's colour for one that can't be seen", () => {
    open("#f5f5f5");
    expect(screen.getByRole("status").textContent).toMatch(/too light to see/i);
    expect(screen.queryByRole("button", { name: "Use this colour" })).toBeNull();
    use("Use template colour");
    expect(accent()).toBeNull();
  });

  it("says nothing of a colour that reads, or the template's own", () => {
    open("#0b6e3a");
    expect(screen.queryByRole("status")).toBeNull();
    act(() => useResumeStore.setState({ accentColor: null }));
    expect(screen.queryByRole("status")).toBeNull();
  });
});

describe("résumé fonts", () => {
  it("declares all four faces of every bundled family", () => {
    const css = resumeFontFaceCss();
    for (const [family, file] of Object.entries(RESUME_FONT_FILES)) {
      for (const suffix of ["Regular", "Bold", "Italic", "BoldItalic"]) {
        expect(css).toContain(`/fonts/resume/${file}-${suffix}.ttf`);
      }
      expect(css).toContain(`font-family: "${family}"`);
    }
  });

  it("registers once, on the document", () => {
    ensureResumeFonts();
    ensureResumeFonts();
    expect(document.head.querySelectorAll("style#resume-fonts")).toHaveLength(1);
  });
});

describe("template gallery", () => {
  it("labels the photo templates as not for job portals", () => {
    render(<TemplateGallery value="ats_clean" onChange={() => {}} />);
    const photo = RESUME_TEMPLATES.filter((t) => "photo" in t);
    expect(screen.getAllByText("Photo · not for job portals")).toHaveLength(photo.length);
  });
});
