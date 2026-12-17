// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AtsReport } from "@career-copilot/types";

const push = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/reveal", async (original) => ({ ...(await original<object>()), usePageReady: (r: boolean) => r }));
vi.mock("@/lib/career-profile-client", () => ({ fileUnplacedPoints: vi.fn(async () => null), getCareerProfile: vi.fn(async () => null) }));
const api = vi.hoisted(() => ({
  getResumes: vi.fn(), getJds: vi.fn(), getSubscription: vi.fn(), atsCheckUpload: vi.fn(), atsScore: vi.fn(), getPlans: vi.fn(),
  parseResumeFile: vi.fn(), createJd: vi.fn(), deleteJd: vi.fn(),
}));
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiClient: api }));

import AtsCheckPage from "@/app/(app)/ats-check/page";
import { areaTone, band, fixes } from "@/lib/ats-score";
import { useTailoringStore } from "@/stores/tailoring-store";
import { useUpgradeStore } from "@/stores/upgrade-store";

const REPORT: AtsReport = {
  score: 82,
  areas: [
    { key: "read", label: "Can it be read", points: 30, max: 45, score: 67, status: "fail" },
    { key: "impact", label: "Impact", points: 52, max: 55, score: 95, status: "warn" },
  ],
  counts: { first: 1, next: 1, passed: 1 },
  checks: [
    { key: "numbers", area: "impact", label: "Points show results in numbers", status: "warn",
      findings: [{ id: "few-numbers", level: "warning", message: "Add results." }] },
    { key: "dates", area: "read", label: "Dates a parser can read", status: "fail",
      findings: [{ id: "date-missing", level: "error", message: "This job has no dates.", quote: "Data Analyst, Example Retail" }] },
    { key: "columns", area: "format", label: "One column", status: "pass", findings: [] },
  ],
};
const SCAN: AtsReport = {
  score: 0, areas: [{ key: "read", label: "Can it be read", points: 0, max: 100, score: 0, status: "fail" }],
  counts: { first: 1, next: 0, passed: 0 },
  checks: [{ key: "text", area: "read", label: "Text", status: "fail", findings: [{ id: "no-text", level: "error", message: "No text." }] }],
};
const full = (report: AtsReport) => ({ text: "Asha Rao", page_count: 1, report, locked: false, receipt: null });
/** What Free gets: the same score and counts, none of the rest. */
const LOCKED = { text: "", page_count: 1, report: { ...REPORT, checks: [] }, locked: true, receipt: "r-1" };
const sub = (plan: string) => ({ plan, status: "active", costs: { tailor: 10, ats_check: 3 } });
const pdf = (name = "asha.pdf") => new File(["%PDF-1.4"], name, { type: "application/pdf" });

function open() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(<QueryClientProvider client={client}><AtsCheckPage /></QueryClientProvider>);
  return client;
}
async function checkFile(file = pdf()) {
  await userEvent.upload(await screen.findByLabelText("Resume PDF"), file, { applyAccept: false });
}

/** Advice outside the score. */
const TIP = { id: "said-twice", level: "warning" as const, message: "The same grade is in two sections: 90%." };

/** The popup's own button: the report behind it has one of the same name. */
async function tailorFromPopup() {
  const popup = await screen.findByRole("dialog", { name: /Good/ });
  await userEvent.click(within(popup).getByRole("button", { name: "Tailor to a job" }));
  await screen.findByRole("dialog", { name: "Paste the job description" });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getResumes.mockResolvedValue([{
    id: "r1", title: "My master", updated_at: "2026-12-01T00:00:00Z",
    content: { contact: { name: "Asha Rao", email: "asha@example.com" }, summary: "", experience: [], education: [], skills: ["SQL"] },
  }]);
  api.getJds.mockResolvedValue([{ id: "old", title: "Data Analyst", raw_text: "An older post" }]);
  api.getSubscription.mockResolvedValue(sub("premium"));
  api.getPlans.mockResolvedValue({ plans: [] });
  api.atsCheckUpload.mockResolvedValue(full(REPORT));
  api.atsScore.mockResolvedValue(full(REPORT));
  useUpgradeStore.setState({ open: false });
  api.parseResumeFile.mockResolvedValue({ id: "new" });
  api.createJd.mockResolvedValue({ id: "jd1", company_name: null });
  api.deleteJd.mockResolvedValue(undefined);
});

describe("ATS Checker", () => {
  it("answers an upload with the score, then what to fix, worst first", async () => {
    open();
    await checkFile();
    const sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByRole("img", { name: "ATS score 82 out of 100" })).toBeTruthy();
    expect(sheet.textContent).toContain("1 to fix first, 1 to improve");
    expect(sheet.textContent).toContain("KripaX's own score");
    await userEvent.click(within(sheet).getByRole("button", { name: "See what to fix" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByRole("list", { name: "Score by area" }).textContent).toBe("Can it be read30/45Impact52/55");
    const first = screen.getByRole("region", { name: "Fix first · 1" });
    expect(first.textContent).toContain("Data Analyst, Example Retail");
    expect(screen.getByRole("region", { name: "Passed · 1" }).textContent).toContain("One column");
    // Checking alone never reads the file into KripaX (which costs credits).
    expect(api.parseResumeFile).not.toHaveBeenCalled();
  });

  it("lists advice apart from what costs marks, and only when there is some", async () => {
    api.atsCheckUpload.mockResolvedValue(full({ ...REPORT, tips: [TIP] }));
    open();
    await checkFile();
    const sheet = await screen.findByRole("dialog");
    expect(sheet.textContent).toContain("1 to fix first, 1 to improve");
    await userEvent.click(within(sheet).getByRole("button", { name: "See what to fix" }));
    const tips = screen.getByRole("region", { name: "Worth a look · 1" });
    expect(tips.textContent).toContain("Not part of the score.");
    expect(tips.textContent).toContain(TIP.message);
    expect(screen.getByRole("region", { name: "Improve · 1" }).textContent).not.toContain(TIP.message);
  });

  it("refuses a file that isn't a PDF without sending it", async () => {
    open();
    await checkFile(new File(["x"], "cv.docx"));
    expect((await screen.findByRole("alert")).textContent).toMatch(/Only PDF/);
    expect(api.atsCheckUpload).not.toHaveBeenCalled();
  });

  it("shows what tailoring costs, then reads the file once and opens the review", async () => {
    open();
    await checkFile();
    await tailorFromPopup();
    const sheet = screen.getByRole("dialog");
    expect(sheet.textContent).toContain("Tailoring: 10 credits. Match check: 1. Reading: 1 credit. Missing summary: 3 more.");
    await userEvent.click(screen.getByLabelText("Job posting"));
    await userEvent.paste("Backend Engineer\nPython and SQL");
    await userEvent.type(screen.getByLabelText(/Target Company/), "Acme");
    api.createJd.mockRejectedValueOnce(new Error("Offline"));
    await userEvent.click(screen.getByRole("button", { name: "Tailor resume" }));
    expect((await screen.findByRole("alert")).textContent).toBe("Offline");
    await userEvent.click(screen.getByRole("button", { name: "Tailor resume" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/new/review"));
    expect(api.parseResumeFile).toHaveBeenCalledTimes(1);
    expect(api.createJd).toHaveBeenLastCalledWith({ title: "Backend Engineer", raw_text: "Backend Engineer\nPython and SQL", company_name: "Acme" });
    expect(useTailoringStore.getState()).toMatchObject({ jdId: "jd1", companyName: "Acme" });
  });

  it("asks before replacing a saved job of the same name", async () => {
    open();
    await userEvent.click(await screen.findByRole("button", { name: /My master/ }));
    await tailorFromPopup();
    // Already saved: nothing to read, so nothing extra to pay.
    expect(screen.getByRole("dialog").textContent).not.toContain("Reading:");
    await userEvent.click(screen.getByLabelText("Job posting"));
    await userEvent.paste("Data Analyst\nA new post");
    await userEvent.click(screen.getByRole("button", { name: "Tailor resume" }));
    expect(api.deleteJd).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Replace and tailor" }));
    await waitFor(() => expect(push).toHaveBeenCalledWith("/studio/r1/review"));
    expect(api.deleteJd).toHaveBeenCalledWith("old");
    expect(api.parseResumeFile).not.toHaveBeenCalled();
  });

  it("offers no tailoring for a scan: there is no text to tailor", async () => {
    api.atsCheckUpload.mockResolvedValue({ ...full(SCAN), text: "" });
    open();
    await checkFile();
    expect((await screen.findByRole("dialog")).textContent).toContain("Not readable");
    expect(screen.queryByRole("button", { name: "Tailor to a job" })).toBeNull();
  });

  it("shows the cost of a check before it is made", async () => {
    open();
    await screen.findByLabelText("Resume PDF");
    await waitFor(() => expect(document.body.textContent).toContain("3 credits a check."));
    expect(document.body.textContent).toContain("PDF up to 10 MB, 3 credits.");
    expect(document.body.textContent).toContain("Or check a saved resume3 credits");
  });

  it("pays once for a double click", async () => {
    api.atsScore.mockReturnValue(new Promise(() => {}));
    open();
    const card = await screen.findByRole("button", { name: /My master/ });
    act(() => { card.click(); card.click(); });
    expect(api.atsScore).toHaveBeenCalledTimes(1);
  });

  describe("while it runs", () => {
    /** A check that is answered, or fails, only when told to. */
    function held() {
      const calls: { signal: AbortSignal; answer: (v: unknown) => void; fail: (e: Error) => void }[] = [];
      api.atsCheckUpload.mockImplementation((_file: File, _receipt: undefined, signal: AbortSignal) =>
        new Promise((answer, fail) => {
          calls.push({ signal, answer, fail });
          signal.addEventListener("abort", () => fail(new DOMException("Aborted", "AbortError")));
        }));
      return calls;
    }

    it("moves to the report at once, all loading, with one popup that becomes the score", async () => {
      const calls = held();
      open();
      await checkFile();
      const popup = screen.getByRole("dialog", { name: "Checking the resume" });
      expect(popup.textContent).toContain("asha.pdf");
      // The picker is gone and the report's own shape is there, empty.
      expect(screen.queryByLabelText("Resume PDF")).toBeNull();
      expect(document.querySelector("[aria-busy]")).not.toBeNull();
      await act(async () => calls[0].answer(full(REPORT)));
      expect(screen.getByRole("dialog", { name: /Good/ })).toBe(popup);
      expect(within(popup).getByRole("img", { name: "ATS score 82 out of 100" })).toBeTruthy();
      expect(within(popup).getByRole("button", { name: "Close" })).toBeTruthy();
      expect(document.querySelector("[aria-busy]")).toBeNull();
    });

    it("leaves nothing else usable, and a click outside doesn't cancel", async () => {
      const shell = document.createElement("div");
      shell.setAttribute("data-app-shell", "");
      document.body.append(shell);
      const calls = held();
      open();
      await checkFile();
      expect(shell.hasAttribute("inert")).toBe(true);
      const popup = screen.getByRole("dialog");
      await userEvent.click(popup.parentElement!.querySelector("[aria-hidden]")!);
      expect(calls[0].signal.aborted).toBe(false);
      await act(async () => calls[0].answer(full(REPORT)));
      expect(shell.hasAttribute("inert")).toBe(false);
      shell.remove();
    });

    it.each(["the X", "Escape"])("%s cancels it: back to the picker, no error, ready for another", async (how) => {
      const calls = held();
      open();
      await checkFile();
      if (how === "Escape") await userEvent.keyboard("{Escape}");
      else await userEvent.click(screen.getByRole("button", { name: "Cancel the check" }));
      expect(calls[0].signal.aborted).toBe(true);
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
      await checkFile(pdf("second.pdf"));
      expect(screen.getByRole("dialog").textContent).toContain("second.pdf");
      await act(async () => calls[1].answer(full(REPORT)));
      expect(screen.getByRole("dialog", { name: /Good/ }).textContent).toContain("second.pdf");
    });

    it("stops when the page is left", async () => {
      const calls = held();
      const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      const { unmount } = render(<QueryClientProvider client={client}><AtsCheckPage /></QueryClientProvider>);
      await checkFile();
      unmount();
      expect(calls[0].signal.aborted).toBe(true);
    });

    it("a check that fails goes back to the picker and says why", async () => {
      const calls = held();
      open();
      await checkFile();
      await act(async () => calls[0].fail(new Error("Offline")));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(screen.getByRole("alert").textContent).toBe("Offline");
      expect(screen.getByLabelText("Resume PDF")).toBeTruthy();
    });
  });

  it("gives Free the score and offers the report with Premium", async () => {
    api.getSubscription.mockResolvedValue(sub("free"));
    api.atsCheckUpload.mockResolvedValue(LOCKED);
    open();
    await checkFile();
    const popup = await screen.findByRole("dialog");
    expect(within(popup).getByRole("img", { name: "ATS score 82 out of 100" })).toBeTruthy();
    expect(popup.textContent).toContain("1 to fix first, 1 to improve");
    expect(popup.textContent).toContain("part of Premium");
    await userEvent.click(within(popup).getByRole("button", { name: "See what to fix" }));
    expect(useUpgradeStore.getState().open).toBe(true);
    // Behind the checkout: the score by area, and the offer in place of the report.
    expect(screen.getByRole("list", { name: "Score by area" }).textContent).toContain("30/45");
    const offer = screen.getByRole("region", { name: "Full report: 1 to fix first, 1 to improve" });
    expect(within(offer).getByRole("button", { name: /Upgrade to Premium/ })).toBeTruthy();
    expect(screen.queryByRole("region", { name: /^Fix first/ })).toBeNull();
    expect(screen.queryByText("What an ATS reads")).toBeNull();
    expect(api.atsCheckUpload).toHaveBeenCalledTimes(1);
  });

  it("opens the same report once Premium is bought, on the receipt", async () => {
    api.getSubscription.mockResolvedValue(sub("free"));
    api.atsCheckUpload.mockResolvedValueOnce(LOCKED);
    const client = open();
    const file = pdf();
    await checkFile(file);
    await userEvent.click(await screen.findByRole("button", { name: "See what to fix" }));
    api.atsCheckUpload.mockRejectedValueOnce(new Error("Offline"));
    api.getSubscription.mockResolvedValue(sub("premium"));
    act(() => { client.setQueryData(["subscription"], sub("premium")); });  // what checkout does
    expect((await screen.findByRole("alert")).textContent).toBe("Offline");
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect((await screen.findByRole("region", { name: "Fix first · 1" })).textContent).toContain("Data Analyst, Example Retail");
    expect(screen.queryByRole("region", { name: /^Full report/ })).toBeNull();
    expect(api.atsCheckUpload.mock.calls.slice(1)).toEqual([[file, "r-1"], [file, "r-1"]]);
  });

  it("sells nothing when there is nothing to fix", async () => {
    api.getSubscription.mockResolvedValue(sub("free"));
    const clean = { ...LOCKED.report, score: 100, areas: [], counts: { first: 0, next: 0, passed: 24 } };
    api.atsCheckUpload.mockResolvedValue({ ...LOCKED, report: clean });
    open();
    await checkFile();
    await userEvent.click(await screen.findByRole("button", { name: "See the report" }));
    expect(document.body.textContent).toContain("Every check passed.");
    expect(screen.queryByRole("region", { name: /^Full report/ })).toBeNull();
    expect(useUpgradeStore.getState().open).toBe(false);
  });

  it("is called free nowhere", () => {
    const files = [
      "app/(site)/ats-checker/page.tsx", "app/(site)/features/page.tsx", "app/(site)/how-it-works/page.tsx",
      "components/marketing/AtsScore.tsx", "components/tour/tour-steps.ts", "app/(app)/ats-check/page.tsx", "app/(app)/dashboard/page.tsx",
    ];
    for (const file of files) {
      const text = readFileSync(join(__dirname, "../..", file), "utf8").replace(/\s+/g, " ");
      expect(text, file).not.toMatch(/free score|no credits used|uses no credits|Free with an account|It is free|ATS Checker: free|resume, free|fix, free/i);
    }
  });

  it("never calls a résumé strong while an ATS would lose something", () => {
    expect(band({ ...REPORT, score: 95 }).label).toBe("Good");
    expect(band({ ...REPORT, score: 95, areas: REPORT.areas.slice(1) }).label).toBe("Strong");
    expect(["read", "impact", "format"].map((a) => areaTone(REPORT, a))).toEqual(["low", "fair", "good"]);
    // A locked report reads the same: the score never changes with the plan.
    expect(band({ ...LOCKED.report, score: 95 })).toEqual(band({ ...REPORT, score: 95 }));
    expect(fixes(REPORT).first.map((f) => f.id)).toEqual(["date-missing"]);
  });

  it("says whether it is the reading or the work that is short", () => {
    const readable = { ...REPORT, areas: REPORT.areas.slice(1) };
    expect(band({ ...REPORT, score: 65 }).line).toMatch(/misread/);
    expect(band({ ...readable, score: 65 }).line).toBe("Readable, but it doesn't show enough results.");
    // No work written at all is red under Impact, and still nothing misread.
    const empty = { ...readable, areas: [{ ...REPORT.areas[1], points: 0, status: "fail" as const }] };
    expect(band({ ...empty, score: 52 }).line).toBe("It says too little about the work to judge it by.");
    // Plenty written, no results in it: not "too little".
    expect(band({ ...readable, score: 52 }).line).toBe("Readable, but it shows few results, or none.");
  });

  it("names the same five areas on the website as the API scores", () => {
    const api = readFileSync(join(__dirname, "../../../api/app/services/ats_report.py"), "utf8");
    const areas = [...api.split("AREAS:")[1].split("\n)")[0].matchAll(/\("\w+", "([^"]+)"\)/g)].map((m) => m[1]);
    expect(areas).toHaveLength(5);
    for (const file of ["app/(site)/ats-checker/page.tsx", "components/marketing/site/examples.tsx"]) {
      const page = readFileSync(join(__dirname, "../..", file), "utf8");
      for (const a of areas) expect(page).toContain(`name: "${a}"`);
    }
  });
});
