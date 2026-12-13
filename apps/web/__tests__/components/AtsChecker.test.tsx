// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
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
  getResumes: vi.fn(), getJds: vi.fn(), getSubscription: vi.fn(), atsCheckUpload: vi.fn(), atsCheck: vi.fn(),
  parseResumeFile: vi.fn(), createJd: vi.fn(), deleteJd: vi.fn(),
}));
vi.mock("@/lib/api-client", async (original) => ({ ...(await original<object>()), apiClient: api }));

import AtsCheckPage from "@/app/(app)/ats-check/page";
import { areaTone, band, fixes } from "@/lib/ats-score";
import { useTailoringStore } from "@/stores/tailoring-store";

const REPORT: AtsReport = {
  score: 82,
  areas: [
    { key: "read", label: "Can it be read", points: 30, max: 45, score: 67 },
    { key: "impact", label: "Impact", points: 52, max: 55, score: 95 },
  ],
  checks: [
    { key: "numbers", area: "impact", label: "Points show results in numbers", status: "warn",
      findings: [{ id: "few-numbers", level: "warning", message: "Add results." }] },
    { key: "dates", area: "read", label: "Dates a parser can read", status: "fail",
      findings: [{ id: "date-missing", level: "error", message: "This job has no dates.", quote: "Data Analyst, Example Retail" }] },
    { key: "columns", area: "format", label: "One column", status: "pass", findings: [] },
  ],
};
const SCAN: AtsReport = {
  score: 0, areas: [{ key: "read", label: "Can it be read", points: 0, max: 100, score: 0 }],
  checks: [{ key: "text", area: "read", label: "Text", status: "fail", findings: [{ id: "no-text", level: "error", message: "No text." }] }],
};
const pdf = (name = "asha.pdf") => new File(["%PDF-1.4"], name, { type: "application/pdf" });

function open() {
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <AtsCheckPage />
    </QueryClientProvider>,
  );
}
async function checkFile(file = pdf()) {
  await userEvent.upload(await screen.findByLabelText("Resume PDF"), file, { applyAccept: false });
}

/** The popup's own button: the report behind it has one of the same name. */
async function tailorFromPopup() {
  const popup = await screen.findByRole("dialog", { name: /Good/ });
  await userEvent.click(within(popup).getByRole("button", { name: "Tailor to a job" }));
  await screen.findByRole("dialog", { name: "Paste the job description" });
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getResumes.mockResolvedValue([{ id: "r1", title: "My master", updated_at: "2026-12-01T00:00:00Z" }]);
  api.getJds.mockResolvedValue([{ id: "old", title: "Data Analyst", raw_text: "An older post" }]);
  api.getSubscription.mockResolvedValue({ costs: { tailor: 10 } });
  api.atsCheckUpload.mockResolvedValue({ text: "Asha Rao", page_count: 1, report: REPORT });
  api.atsCheck.mockResolvedValue({ text: "Asha Rao", page_count: 1, report: REPORT, findings: [] });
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
    expect(sheet.textContent).toContain("Tailoring: 10 credits. Reading: 1 credit. Missing summary: 3 more.");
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
    api.atsCheckUpload.mockResolvedValue({ text: "", page_count: 1, report: SCAN });
    open();
    await checkFile();
    expect((await screen.findByRole("dialog")).textContent).toContain("Not readable");
    expect(screen.queryByRole("button", { name: "Tailor to a job" })).toBeNull();
  });

  it("never calls a résumé strong while an ATS would lose something", () => {
    expect(band({ ...REPORT, score: 95 }).label).toBe("Good");
    expect(band({ ...REPORT, score: 95, checks: [] }).label).toBe("Strong");
    expect(["read", "impact", "format"].map((a) => areaTone(REPORT, a))).toEqual(["low", "fair", "good"]);
    expect(fixes(REPORT).first.map((f) => f.id)).toEqual(["date-missing"]);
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
