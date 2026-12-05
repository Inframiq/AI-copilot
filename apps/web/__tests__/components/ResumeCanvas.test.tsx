// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, fireEvent } from "@testing-library/react";
import { ResumeCanvas } from "../../components/studio/ResumeCanvas";

const HTML = `<div><p data-field="summary">Old summary.</p>
<span data-field="experience.0.bullets.0">Old bullet.</span></div>`;

function shadow(container: HTMLElement) {
  const host = container.querySelector("[data-canvas]") as HTMLElement;
  return host.shadowRoot ?? host;
}

function fields(container: HTMLElement) {
  return shadow(container).querySelectorAll<HTMLElement>("[data-field]");
}

describe("ResumeCanvas", () => {
  it("renders the document", () => {
    const { container } = render(<ResumeCanvas html={HTML} editable={false} onEdit={() => {}} />);
    expect(fields(container).length).toBe(2);
  });

  it("isolates the document in a shadow root", () => {
    // The template ships its own <style> including @page rules; letting those
    // into the app's cascade would restyle the surrounding UI.
    const { container } = render(<ResumeCanvas html={HTML} editable={false} onEdit={() => {}} />);
    expect((container.querySelector("[data-canvas]") as HTMLElement).shadowRoot).toBeTruthy();
  });

  // jsdom does not implement the isContentEditable property, so assert on
  // the attribute the component actually sets.
  it("marks annotated regions editable in edit mode", () => {
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={() => {}} />);
    expect(fields(container)[0].getAttribute("contenteditable")).toBe("true");
  });

  it("leaves them read-only in preview mode", () => {
    const { container } = render(<ResumeCanvas html={HTML} editable={false} onEdit={() => {}} />);
    expect(fields(container)[0].getAttribute("contenteditable")).toBe("false");
  });

  it("reports an edit with its field path and new text", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "New summary.";
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("summary", "New summary.");
  });

  it("reports the indexed path for a bullet", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={onEdit} />);
    const node = fields(container)[1];
    node.textContent = "New bullet.";
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("experience.0.bullets.0", "New bullet.");
  });

  it("does not report an edit when the text is unchanged", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={onEdit} />);
    fireEvent.blur(fields(container)[0]);
    expect(onEdit).not.toHaveBeenCalled();
  });

  it("does not report edits at all in preview mode", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable={false} onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "Changed anyway.";
    fireEvent.blur(node);
    expect(onEdit).not.toHaveBeenCalled();
  });

  // §13 — without this, an editable region is indistinguishable from a
  // read-only one and the only way to discover editing is to click and hope.
  it("gives editable regions a visible affordance", () => {
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={() => {}} />);
    const style = shadow(container).querySelector("style[data-studio-affordance]");
    expect(style?.textContent).toContain("[data-field]:hover");
  });

  // The browser gives editable text "break-word", which beats the template's
  // inherited rule and lets one long word widen the whole list of points.
  it("wraps a long word in a point being edited", () => {
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={() => {}} />);
    const style = shadow(container).querySelector("style[data-studio-affordance]");
    expect(style!.textContent).toMatch(/\[data-field\] \{[^}]*overflow-wrap: anywhere;/);
  });

  it("adds no affordance styling in preview mode", () => {
    const { container } = render(<ResumeCanvas html={HTML} editable={false} onEdit={() => {}} />);
    expect(shadow(container).querySelector("style[data-studio-affordance]")).toBeNull();
  });

  it("commits the field on Enter rather than inserting a line break", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "New summary.";
    // dispatchEvent returns false when the handler called preventDefault, which
    // is what stops the browser injecting a <br> into a one-line résumé field.
    expect(fireEvent.keyDown(node, { key: "Enter" })).toBe(false);
    expect(onEdit).toHaveBeenCalledWith("summary", "New summary.");
  });

  it("does not report the same edit twice when Enter is followed by blur", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "New summary.";
    fireEvent.keyDown(node, { key: "Enter" });
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledTimes(1);
  });

  it("leaves Shift+Enter alone", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "New summary.";
    expect(fireEvent.keyDown(node, { key: "Enter", shiftKey: true })).toBe(true);
    expect(onEdit).not.toHaveBeenCalled();
  });

  // @page is a print-only rule: browsers ignore it entirely, so the document
  // rendered edge-to-edge on screen while the exported PDF had half an inch
  // of margin. The Studio's whole premise is that they are the same document.
  // Asserted in pixels because the canvas now resolves the rule rather than
  // passing it through: the page-boundary maths needs a number.
  it("gives the page the margin its own @page rule declares", () => {
    const html = `<style>@page { margin: 0.5in; }</style><p data-field="summary">x</p>`;
    const { container } = render(<ResumeCanvas html={html} editable={false} onEdit={() => {}} />);
    const host = container.querySelector("[data-canvas]") as HTMLElement;
    expect(host.style.padding).toBe("48px");
  });

  it("reads the margin past other @page descriptors", () => {
    const html = `<style>@page { size: Letter; margin: 1in; }</style><p data-field="summary">x</p>`;
    const { container } = render(<ResumeCanvas html={html} editable={false} onEdit={() => {}} />);
    expect((container.querySelector("[data-canvas]") as HTMLElement).style.padding).toBe("96px");
  });

  it("leaves the page unpadded when it declares no page margin", () => {
    const { container } = render(<ResumeCanvas html={HTML} editable={false} onEdit={() => {}} />);
    expect((container.querySelector("[data-canvas]") as HTMLElement).style.padding).toBe("0px");
  });

  // Skills render as one comma-joined line, so the whole line is the field and
  // it has to be split back into the array the résumé actually stores.
  it("splits a joined list back into an array on its own separator", () => {
    const onEdit = vi.fn();
    const html = `<div data-field="skills" data-field-split=", ">Python, SQL</div>`;
    const { container } = render(<ResumeCanvas html={html} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "Python, SQL, Go";
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("skills", ["Python", "SQL", "Go"]);
  });

  it("drops blanks left by trailing or doubled separators", () => {
    const onEdit = vi.fn();
    const html = `<div data-field="skills" data-field-split=", ">Python</div>`;
    const { container } = render(<ResumeCanvas html={html} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "Python,  , SQL,";
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("skills", ["Python", "SQL"]);
  });

  it("splits on a separator that is not a comma", () => {
    const onEdit = vi.fn();
    const html = `<div data-field="skills" data-field-split=" · ">Python · SQL</div>`;
    const { container } = render(<ResumeCanvas html={html} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "Python · SQL · Go";
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("skills", ["Python", "SQL", "Go"]);
  });

  it("leaves an ordinary field a plain string", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={HTML} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.textContent = "New summary.";
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("summary", "New summary.");
  });

  // Prose fields carry the toolbar's formatting, so they must round-trip
  // markup. Reading textContent would silently throw every bold away on the
  // next blur, which is worse than not offering the button at all.
  it("keeps the formatting on a field marked rich", () => {
    const onEdit = vi.fn();
    const html = `<p data-field="summary" data-field-rich>Old.</p>`;
    const { container } = render(<ResumeCanvas html={html} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.innerHTML = "Owned <b>end-to-end</b> delivery.";
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("summary", "Owned <b>end-to-end</b> delivery.");
  });

  it("strips the wrapper markup contenteditable adds to a rich field", () => {
    const onEdit = vi.fn();
    const html = `<p data-field="summary" data-field-rich>Old.</p>`;
    const { container } = render(<ResumeCanvas html={html} editable onEdit={onEdit} />);
    const node = fields(container)[0];
    node.innerHTML = '<div><b style="">x</b></div>';
    fireEvent.blur(node);
    expect(onEdit).toHaveBeenCalledWith("summary", "<b>x</b>");
  });

  it("lets a rich field accept formatting at all", () => {
    // plaintext-only would make execCommand("bold") a no-op, so these fields
    // opt out of the paste protection the others keep.
    const html = `<p data-field="summary" data-field-rich>Old.</p>`;
    const { container } = render(<ResumeCanvas html={html} editable onEdit={() => {}} />);
    expect(fields(container)[0].getAttribute("contenteditable")).toBe("true");
  });

  it("reports nothing when a rich field's markup is unchanged", () => {
    const onEdit = vi.fn();
    const html = `<p data-field="summary" data-field-rich>Old <b>bold</b>.</p>`;
    const { container } = render(<ResumeCanvas html={html} editable onEdit={onEdit} />);
    fireEvent.blur(fields(container)[0]);
    expect(onEdit).not.toHaveBeenCalled();
  });

  const PAGED = `<style>@page { margin: 0.5in; }</style><p data-field="summary">x</p>`;

  // A browser ignores @page entirely: no margin, no page breaks. The canvas
  // has to be the page's real shape, or its line breaks are not the PDF's.
  it("sizes the page from the document's own rule, not a guess", () => {
    const { container } = render(<ResumeCanvas html={PAGED} editable={false} onEdit={() => {}} />);
    const host = container.querySelector("[data-canvas]") as HTMLElement;
    // A4 — what WeasyPrint uses when @page names no size, as ours do not.
    expect(host.style.width).toBe("793.7007874015749px");
    expect(host.style.padding).toBe("48px");
  });

  it("marks where each page ends so an overflow is visible", () => {
    const { container } = render(
      <ResumeCanvas html={PAGED} editable={false} onEdit={() => {}} pageCount={3} />,
    );
    const marks = shadow(container).querySelectorAll("[data-page-break]");
    // Two boundaries for three pages: the end of the last needs no marker.
    expect(marks.length).toBe(2);
    // Numbered in the gutter; the meter above the sheet carries the wording.
    expect([...marks].map((m) => m.getAttribute("data-page-break"))).toEqual(["2", "3"]);
    expect(marks[0].textContent).toBe("2");
  });

  it("marks nothing on a résumé that fits one page", () => {
    const { container } = render(
      <ResumeCanvas html={PAGED} editable={false} onEdit={() => {}} pageCount={1} />,
    );
    expect(shadow(container).querySelectorAll("[data-page-break]").length).toBe(0);
  });

  it("puts each mark at the page boundary it names", () => {
    const { container } = render(
      <ResumeCanvas html={PAGED} editable={false} onEdit={() => {}} pageCount={2} />,
    );
    const mark = shadow(container).querySelector("[data-page-break]") as HTMLElement;
    // Content starts below the top margin, so the first page ends one
    // content-height further down: 48 + (1122.52 - 96).
    expect(Math.round(parseFloat(mark.style.top))).toBe(Math.round(48 + 1122.5196850393702 - 96));
  });

  it("reports how many pages the document takes", async () => {
    const onPageCount = vi.fn();
    render(
      <ResumeCanvas html={PAGED} editable={false} onEdit={() => {}} onPageCount={onPageCount} />,
    );
    // jsdom lays nothing out, so every measurement is 0 — one page.
    await vi.waitFor(() => expect(onPageCount).toHaveBeenCalledWith(1));
  });

  it("makes the document's body rule apply inside the shadow root", () => {
    const html = `<style>body { font-size: 10pt; }</style><p data-field="summary">x</p>`;
    const { container } = render(<ResumeCanvas html={html} editable={false} onEdit={() => {}} />);
    const css = shadow(container).querySelector("style")!.textContent!;
    expect(css).toContain(":host { font-size: 10pt; }");
  });
});

describe("ResumeCanvas: removing an entry", () => {
  const ENTRIES = `<div class="section">
<div id="e0"><span data-field="education.0.degree">BS</span>, <span data-field="education.0.institution">State</span></div>
<div id="e1"><span data-field="education.1.degree"></span><span data-field="education.1.institution">School</span></div>
<table><tr><td class="bdot">•</td><td class="btxt" data-field="experience.0.bullets.0" data-field-rich>Ran it.</td></tr></table>
<p data-field="summary">Summary.</p></div>`;
  const open = (props: Partial<Parameters<typeof ResumeCanvas>[0]> = {}) => {
    const { container } = render(<ResumeCanvas html={ENTRIES} editable onEdit={() => {}} {...props} />);
    return shadow(container) as ShadowRoot;
  };
  const removes = (root: ShadowRoot) => Array.from(root.querySelectorAll<HTMLElement>("[data-studio-remove]"));
  const q = (root: ShadowRoot, path: string) => root.querySelector<HTMLElement>(`[data-field="${path}"]`)!;

  it("offers Remove on each entry, and names the one it removes", () => {
    const onRemoveEntry = vi.fn();
    const root = open({ onRemoveEntry });
    expect(removes(root).map((b) => b.getAttribute("aria-label"))).toEqual(["Remove BS", "Remove School", "Remove Ran it."]);
    removes(root)[1].click();
    expect(onRemoveEntry).toHaveBeenCalledExactlyOnceWith("education.1");
    // None of it is in the text that gets saved.
    expect(q(root, "education.0.degree").textContent).toBe("BS");
    expect(q(root, "experience.0.bullets.0").textContent).toBe("Ran it.");
  });

  it("says on the bin what it removes, where Undo is, and how a point goes", () => {
    const root = open({ onRemoveEntry: () => {} });
    const hint = (button: HTMLElement) =>
      root.getElementById(button.getAttribute("aria-describedby") ?? "")?.textContent ?? "";
    const [school, , job] = removes(root);
    expect(hint(school)).toContain("Removes this education entry");
    expect(hint(school)).toContain("Undo appears at the top of the page for 10 seconds.");
    expect(hint(school)).not.toContain("point");
    expect(hint(job)).toContain("Removes this job");
    expect(hint(job)).toContain("To remove a single point, clear its text.");
    // The hint is the button's description, not its name.
    expect(job.getAttribute("aria-label")).toBe("Remove Ran it.");
  });

  it("offers nothing in preview", () => {
    expect(removes(open({ editable: false, onRemoveEntry: () => {} }))).toHaveLength(0);
  });

  it("shows the button of the entry the pointer or the caret is in, and no other", () => {
    const root = open({ onRemoveEntry: () => {} });
    const on = () => removes(root).map((button) => button.hasAttribute("data-on"));
    fireEvent.pointerOver(q(root, "education.0.institution"));
    expect(on()).toEqual([true, false, false]);
    fireEvent.pointerOver(root.querySelector("#e1")!);
    expect(on()).toEqual([false, true, false]);
    fireEvent.focusIn(q(root, "experience.0.bullets.0"));
    expect(on()).toEqual([false, false, true]);
  });

  it("hides it soon after the pointer is in no entry", () => {
    vi.useFakeTimers();
    try {
      const root = open({ onRemoveEntry: () => {} });
      fireEvent.pointerOver(q(root, "education.0.degree"));
      // The whole section holds several entries: it is none of them.
      fireEvent.pointerOver(root.querySelector(".section")!);
      vi.advanceTimersByTime(700);
      expect(removes(root).some((button) => button.hasAttribute("data-on"))).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("drops typing left in the removed entry, which would land on the next one", () => {
    const onEdit = vi.fn();
    const root = open({ onEdit, onRemoveEntry: () => {} });
    const field = q(root, "education.0.degree");
    field.textContent = "BSc";
    removes(root)[0].click();
    fireEvent.blur(field);
    expect(onEdit).not.toHaveBeenCalled();
  });
});

describe("ResumeCanvas: a job's role", () => {
  // The role line as the templates print it: an empty role is an empty
  // field, except in Standard, which prints no role line at all.
  const ROW = `<div><span data-field="experience.0.title"></span><b data-field="experience.0.company">Acme</b>
<span data-field="experience.1.title">Technical Manager</span>, <b data-field="experience.1.company">Globex</b>
<span data-field="experience.2.title">Engineer</span>, <b data-field="experience.2.company">Initech</b></div>`;
  const STANDARD = `<div><div class="entry-sub"><b data-field="experience.0.company">Acme</b></div>
<ul><li data-field="experience.0.bullets.0">Ran it.</li></ul></div>`;

  function q(root: ShadowRoot | HTMLElement, path: string) {
    return root.querySelector<HTMLElement>(`[data-field="${path}"]`)!;
  }

  it("warns where an empty role prints, and nowhere else", () => {
    const { container } = render(<ResumeCanvas html={ROW} editable onEdit={() => {}} />);
    const root = shadow(container);
    expect(q(root, "experience.0.title").getAttribute("data-studio-role-missing")).toBe("Add the role");
    expect(q(root, "experience.0.title").getAttribute("aria-label")).toMatch(/No role given/);
    expect(root.querySelectorAll("[data-studio-role-missing]")).toHaveLength(1);
    // It is drawn by the editing styles only, never written into the text.
    expect(q(root, "experience.0.title").textContent).toBe("");
  });

  it("gives Standard's empty role a place before the company, where it can be typed", () => {
    const onEdit = vi.fn();
    const { container } = render(<ResumeCanvas html={STANDARD} editable onEdit={onEdit} />);
    const root = shadow(container);
    const role = q(root, "experience.0.title");
    expect(role.nextElementSibling).toBe(q(root, "experience.0.company"));
    expect(role.getAttribute("data-studio-role-missing")).toBe("Add the role");
    expect(role.getAttribute("contenteditable")).toBe("true");
    role.textContent = "Engineer";
    fireEvent.blur(role);
    expect(onEdit).toHaveBeenCalledWith("experience.0.title", "Engineer");
  });

  it("marks a role to check, and Looks right keeps it", () => {
    const onKeepRole = vi.fn();
    const { container } = render(
      <ResumeCanvas html={ROW} editable onEdit={() => {}} roleChecks={["experience.1.title"]} onKeepRole={onKeepRole} />,
    );
    const root = shadow(container);
    expect(q(root, "experience.1.title").hasAttribute("data-studio-role-check")).toBe(true);
    // A role printed in its heading is taken as it is.
    expect(q(root, "experience.2.title").hasAttribute("data-studio-role-check")).toBe(false);
    const bars = root.querySelectorAll("[data-studio-role-bar]");
    expect(bars).toHaveLength(1);
    expect(bars[0].textContent).toContain("Read from the job's points");
    bars[0].querySelector("button")!.click();
    expect(onKeepRole).toHaveBeenCalledExactlyOnceWith("experience.1.title");
    // The bar is no part of the role's text.
    expect(q(root, "experience.1.title").textContent).toBe("Technical Manager");
  });

  it("shows neither in preview", () => {
    const { container } = render(
      <ResumeCanvas html={STANDARD + ROW} editable={false} onEdit={() => {}} roleChecks={["experience.1.title"]} />,
    );
    const root = shadow(container);
    expect(root.querySelectorAll("[data-studio-role-missing], [data-studio-role-check], [data-studio-role-bar]")).toHaveLength(0);
  });
});

describe("ResumeCanvas: choosing points", () => {
  const ENTRIES = `<div class="section">
<div><span data-field="experience.0.title">Engineer</span><span data-field="experience.0.bullets.0">Ran it.</span></div>
<div><span data-field="experience.0.projects.0.name">Pay</span><span data-field="experience.0.projects.0.bullets.0">Shipped.</span></div>
<div><span data-field="projects.0.name">Site</span></div>
<div><span data-field="education.0.degree">BS</span></div></div>`;
  const open = (props: Partial<Parameters<typeof ResumeCanvas>[0]> = {}) => {
    const { container } = render(
      <ResumeCanvas html={ENTRIES} editable onEdit={() => {}} onRemoveEntry={() => {}} {...props} />,
    );
    return shadow(container) as ShadowRoot;
  };
  const chooses = (root: ShadowRoot) => Array.from(root.querySelectorAll<HTMLElement>("[data-studio-choose]"));

  // The page's area is wider than the page: room in the gutter on its right.
  const roomy = (root: ShadowRoot) => {
    const area = (root.host as HTMLElement).parentElement!.parentElement!;
    Object.defineProperty(area, "clientWidth", { configurable: true, value: 2000 });
    return root;
  };
  const over = (root: ShadowRoot, path: string) => fireEvent.pointerOver(root.querySelector(`[data-field="${path}"]`)!);

  it("offers one Choose points, for the job or project the pointer is in, never a degree", () => {
    vi.useFakeTimers();
    try {
      const onChoosePoints = vi.fn();
      const root = roomy(open({ onChoosePoints }));
      expect(chooses(root)).toHaveLength(1);
      const [choose] = chooses(root);
      over(root, "experience.0.projects.0.bullets.0");
      expect(choose.hasAttribute("data-on")).toBe(true);
      expect(choose.getAttribute("data-studio-choose")).toBe("experience.0.projects.0");
      expect(choose.getAttribute("aria-label")).toBe("Choose points for Pay");
      choose.click();
      expect(onChoosePoints).toHaveBeenCalledExactlyOnceWith("experience.0.projects.0");
      over(root, "projects.0.name");
      choose.click();
      expect(onChoosePoints).toHaveBeenLastCalledWith("projects.0");
      over(root, "education.0.degree");
      vi.advanceTimersByTime(2000);
      expect(choose.hasAttribute("data-on")).toBe(false);
      expect(root.querySelector('[data-field="experience.0.bullets.0"]')!.textContent).toBe("Ran it.");
    } finally {
      vi.useRealTimers();
    }
  });

  it("gives way to Replace on a point, and shows on the entry's other lines", () => {
    const root = roomy(open({ onChoosePoints: () => {}, onReplacePoint: () => {} }));
    const [choose] = chooses(root);
    const replace = root.querySelector<HTMLElement>("[data-studio-replace]")!;
    over(root, "experience.0.bullets.0");
    expect(replace.hasAttribute("data-on")).toBe(true);
    expect(choose.hasAttribute("data-on")).toBe(false);
    over(root, "experience.0.title");
    expect(replace.hasAttribute("data-on")).toBe(false);
    expect(choose.hasAttribute("data-on")).toBe(true);
    expect(choose.getAttribute("data-studio-choose")).toBe("experience.0");
  });

  it("counts the whole line: the space after a title, the dates' separators, a bullet's dot", () => {
    const ROWS = `<div class="section">
<div class="job-row"><span data-field="experience.0.title">Engineer</span></div>
<div class="entry-sub"><b data-field="experience.0.company">Acme</b> <span class="dates">&nbsp;|&nbsp; <span data-field="experience.0.start">2021</span></span></div>
<table><tr><td class="bdot">&#8226;</td><td data-field="experience.0.bullets.0">Ran it.</td></tr>
<tr><td class="bdot">&#8226;</td><td data-field="experience.0.bullets.1">Shipped it.</td></tr></table>
<div class="job-row"><span data-field="education.0.degree">BS</span></div></div>`;
    const { container } = render(
      <ResumeCanvas html={ROWS} editable onEdit={() => {}} onChoosePoints={() => {}} onReplacePoint={() => {}} />,
    );
    const root = roomy(shadow(container) as ShadowRoot);
    const [choose] = chooses(root);
    const replace = root.querySelector<HTMLElement>("[data-studio-replace]")!;
    fireEvent.pointerOver(root.querySelectorAll(".job-row")[0]);
    expect(choose.hasAttribute("data-on")).toBe(true);
    expect(choose.getAttribute("data-studio-choose")).toBe("experience.0");
    fireEvent.pointerOver(root.querySelector(".dates")!);
    expect(choose.hasAttribute("data-on")).toBe(true);
    fireEvent.pointerOver(root.querySelectorAll(".bdot")[1]);
    expect(replace.hasAttribute("data-on")).toBe(true);
    expect(replace.getAttribute("aria-label")).toBe("Replace point: Shipped it.");
    expect(choose.hasAttribute("data-on")).toBe(false);
  });

  it("stays hidden where the page leaves no gutter (the toolbar offers it there)", () => {
    const root = open({ onChoosePoints: () => {} });
    fireEvent.pointerOver(root.querySelector('[data-field="projects.0.name"]')!);
    expect(chooses(root).filter((b) => b.hasAttribute("data-on"))).toHaveLength(0);
  });

  it("offers nothing without the handler or in preview", () => {
    expect(chooses(open())).toHaveLength(0);
    expect(chooses(open({ editable: false, onChoosePoints: () => {} }))).toHaveLength(0);
  });
});

describe("ResumeCanvas: where the caret is", () => {
  const ENTRIES = `<div><span data-field="experience.0.title">Engineer</span>
<span data-field="experience.0.bullets.0">Ran it.</span><span data-field="education.0.degree">BS</span></div>`;

  it("reports the entry and the point the caret is in, and nothing outside a job or project", () => {
    const onCaret = vi.fn();
    const { container } = render(<ResumeCanvas html={ENTRIES} editable onEdit={() => {}} onCaret={onCaret} />);
    const root = shadow(container) as ShadowRoot;
    root.querySelector<HTMLElement>('[data-field="experience.0.bullets.0"]')!.focus();
    expect(onCaret).toHaveBeenLastCalledWith({ entry: "experience.0", point: "experience.0.bullets.0" });
    root.querySelector<HTMLElement>('[data-field="experience.0.title"]')!.focus();
    expect(onCaret).toHaveBeenLastCalledWith({ entry: "experience.0", point: undefined });
    root.querySelector<HTMLElement>('[data-field="education.0.degree"]')!.focus();
    expect(onCaret).toHaveBeenLastCalledWith(null);
  });
});

describe("ResumeCanvas: replacing a point", () => {
  const ENTRIES = `<div class="section">
<span data-field="experience.0.title">Engineer</span>
<span data-field="experience.0.bullets.0">Ran it.</span><span data-field="experience.0.bullets.1">Led it.</span>
<span data-field="experience.0.projects.0.bullets.0">Shipped.</span>
<span data-field="education.0.degree">BS</span></div>`;
  const open = (props: Partial<Parameters<typeof ResumeCanvas>[0]> = {}) => {
    const { container } = render(<ResumeCanvas html={ENTRIES} editable onEdit={() => {}} {...props} />);
    return shadow(container) as ShadowRoot;
  };
  const replaceButton = (root: ShadowRoot) => root.querySelector<HTMLElement>("[data-studio-replace]");

  it("shows Replace beside the page on the point the pointer is in, and names that point", () => {
    const onReplacePoint = vi.fn();
    const root = open({ onReplacePoint });
    Object.defineProperty((root.host as HTMLElement).parentElement!.parentElement!, "clientWidth", { configurable: true, value: 2000 });
    const button = replaceButton(root)!;
    expect(button.hasAttribute("data-on")).toBe(false);
    fireEvent.pointerOver(root.querySelector('[data-field="experience.0.bullets.1"]')!);
    expect(button.hasAttribute("data-on")).toBe(true);
    expect(button.getAttribute("aria-label")).toBe("Replace point: Led it.");
    button.click();
    expect(onReplacePoint).toHaveBeenCalledExactlyOnceWith("experience.0.bullets.1");
    fireEvent.pointerOver(root.querySelector('[data-field="experience.0.projects.0.bullets.0"]')!);
    button.click();
    expect(onReplacePoint).toHaveBeenLastCalledWith("experience.0.projects.0.bullets.0");
  });

  it("is not offered on anything but a point, nor without the handler or in preview", () => {
    const root = open({ onReplacePoint: () => {} });
    fireEvent.pointerOver(root.querySelector('[data-field="education.0.degree"]')!);
    fireEvent.pointerOver(root.querySelector('[data-field="experience.0.title"]')!);
    expect(root.querySelector('[data-field="experience.0.title"]')!.textContent).toBe("Engineer");
    expect(replaceButton(open())).toBeNull();
    expect(replaceButton(open({ editable: false, onReplacePoint: () => {} }))).toBeNull();
  });
});
