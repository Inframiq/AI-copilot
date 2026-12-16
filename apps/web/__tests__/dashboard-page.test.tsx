// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const push = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ push, replace: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/api-client", () => ({
  apiClient: {
    getResumes: vi.fn().mockResolvedValue([]),
    getResumesMade: vi.fn().mockResolvedValue({ built: 0, tailored: 0, total: 0 }),
    getJds: vi.fn().mockResolvedValue([]),
    getLearningItems: vi.fn().mockResolvedValue([]),
    getMyQuestions: vi.fn().mockResolvedValue([]),
    getSubscription: vi.fn().mockResolvedValue({ plan: "free", credits_remaining: 34, credits_allotment: 50, costs: {} }),
  },
}));
vi.mock("@/lib/career-profile-client", () => ({
  getCareerProfile: vi.fn().mockResolvedValue(null),
}));
vi.mock("@/lib/supabase", () => ({
  createBrowserClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }),
}));

import DashboardPage from "../app/(app)/dashboard/page";
import { getCareerProfile, type CareerProfile } from "@/lib/career-profile-client";
import { apiClient } from "@/lib/api-client";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <DashboardPage />
    </QueryClientProvider>
  );
}

describe("Dashboard page", () => {
  beforeEach(() => push.mockClear());

  // A metric card used to be a <button> holding the InfoTooltip's <button>.
  // The browser's HTML parser won't nest buttons, so the server-rendered page
  // came apart, hydration failed, and a stray copy of the dashboard sat on top
  // of the real one.
  it("never nests a button inside a button", () => {
    const { container } = renderPage();
    expect(container.querySelectorAll("button button")).toHaveLength(0);
  });

  it("opens a metric card's page from the keyboard", async () => {
    renderPage();
    const card = screen.getByRole("button", { name: /Profile Health/ });
    card.focus();
    await userEvent.keyboard("{Enter}");
    expect(push).toHaveBeenCalledWith("/profile");
  });

  it("does not open the card when its info icon is used", async () => {
    renderPage();
    const [info] = screen.getAllByRole("button", { name: "More info" });
    await userEvent.click(info);
    info.focus();
    await userEvent.keyboard("{Enter}");
    expect(push).not.toHaveBeenCalled();
  });

  // Profile Health is how complete My Profile is, part by part
  // (lib/profile-health; its own tests cover the scoring). The card shows
  // the step that adds the most, so it says what to do next.
  describe("Profile Health", () => {
    it("shows the score and the next step", async () => {
      vi.mocked(getCareerProfile).mockResolvedValueOnce({
        contact: { name: "Jane Doe", email: "jane@example.com" },
        experience: [{ title: "Accountant", company: "Acme", start: "Jan 2020", end: "", current: true,
                       responsibilities: "", achievements: "", impact: "" }],
      } as unknown as CareerProfile);
      renderPage();
      const card = await screen.findByRole("button", { name: /Profile Health.*8%/ });
      expect(card).toHaveTextContent("Add points to 1 job");
    });

    it("is gone once every part is filled in", async () => {
      vi.mocked(getCareerProfile).mockResolvedValueOnce({
        role_status: "working",
        contact: { name: "Jane Doe", email: "jane@example.com", phone: "+91 90000 00000", location: "Pune",
                   linkedin: "linkedin.com/in/jane" },
        headline: "Accountant",
        summary: "Accountant with six years of monthly closes.",
        experience: [{ title: "Accountant", company: "Acme", start: "Jan 2020", end: "", current: true,
                       responsibilities: "• Closed the books", achievements: "", impact: "" }],
        education: [{ institution: "Pune University", degree: "B.Com", year: "2017" }],
        skills: ["a", "b", "c", "d", "e", "f"],
      } as unknown as CareerProfile);
      renderPage();
      await waitFor(() => expect(screen.queryByRole("button", { name: /Profile Health/ })).toBeNull());
      expect(screen.getByRole("button", { name: /Interview Readiness/ })).toBeInTheDocument();
    });
  });

  // Each part used to draw itself when its own request came back: "No
  // resumes yet" and zeros first, then the name, the numbers and the résumés
  // over the next two seconds. Now nothing shows a value until all of it can.
  it("shows placeholders, never interim values, until every part has loaded", async () => {
    let finish!: (v: unknown) => void;
    vi.mocked(apiClient.getResumes).mockReturnValueOnce(new Promise((r) => (finish = r)) as never);
    vi.mocked(getCareerProfile).mockResolvedValueOnce({
      contact: { name: "Jane Doe", email: "jane@example.com" },
    } as unknown as CareerProfile);
    const { container } = renderPage();
    await waitFor(() => expect(apiClient.getJds).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    // Everything else is in; the résumés aren't.
    expect(screen.queryByText("No resumes yet")).toBeNull();
    expect(container.querySelector("h1")).toBeNull();
    expect(screen.getByRole("button", { name: /Profile Health/ })).not.toHaveTextContent("%");
    finish([{ id: "r1", title: "Backend CV", updated_at: "2026-10-01T00:00:00Z", ats_score: null }]);
    expect(await screen.findByText("Backend CV")).toBeInTheDocument();
    expect(container.querySelector("h1")).toHaveTextContent("Jane");
    // Name and email: 8 of the 100 points.
    expect(screen.getByRole("button", { name: /Profile Health/ })).toHaveTextContent("8%");
  });

  // The user, 2026-12-08: the fourth card counts every résumé built or
  // tailored, deleted ones included (GET /resumes/made).
  describe("Resumes Made", () => {
    it("shows the lifetime count, built and tailored", async () => {
      vi.mocked(apiClient.getResumesMade).mockResolvedValueOnce({ built: 4, tailored: 7, total: 11 });
      renderPage();
      const card = await screen.findByRole("button", { name: /Resumes Made/ });
      await waitFor(() => expect(card.textContent).toContain("11"));
      expect(card.textContent).toContain("4 built · 7 tailored");
      await userEvent.click(card);
      expect(push).toHaveBeenCalledWith("/studio");
    });

    it("points to the JD Analyzer before the first one", async () => {
      renderPage();
      const card = await screen.findByRole("button", { name: /Resumes Made/ });
      await waitFor(() => expect(card.textContent).toContain("Build or tailor one"));
      await userEvent.click(card);
      expect(push).toHaveBeenCalledWith("/jd");
    });
  });

  it("says the next thing to do under the greeting", async () => {
    vi.mocked(apiClient.getJds).mockResolvedValueOnce([
      { id: "j1", title: "Data Analyst", status: "not_applied", created_at: "2026-10-01T00:00:00Z" },
    ] as never);
    renderPage();
    expect(await screen.findByRole("link", { name: "tailor a résumé for Data Analyst" })).toHaveAttribute("href", "/jd/j1");
  });

  // Each tile says what it does and opens the section it names.
  it("links each quick action to its section", async () => {
    renderPage();
    expect(screen.getByRole("link", { name: /Analyze a job/ })).toHaveAttribute("href", "/jd");
    expect(screen.getByRole("link", { name: /Check ATS score/ })).toHaveAttribute("href", "/ats-check");
    expect(screen.getByRole("link", { name: /Practice interviews/ })).toHaveAttribute("href", "/interview");
    // To the two ways in. It used to make an "Untitled Resume" on the click.
    expect(screen.getByRole("link", { name: /Create a resume/ })).toHaveAttribute("href", "/studio?new");
  });

  it("splits Active Applications by the stage each one is at", async () => {
    vi.mocked(apiClient.getJds).mockResolvedValueOnce(
      ["interview", "final_round", "applied", "rejected"].map((status, i) => ({
        id: `j${i}`, title: `Job ${i}`, status, created_at: "2026-10-01T00:00:00Z",
      })) as never,
    );
    renderPage();
    const card = screen.getByRole("button", { name: /Active Applications/ });
    await waitFor(() => expect(card).toHaveTextContent("2 interviewing"));
    // Counted: applied for and undecided. The rejected one is only listed.
    expect(card).toHaveTextContent("3of 4 saved jobs");
    expect(card).toHaveTextContent("1 applied");
    expect(card).toHaveTextContent("1 rejected");
    // A stage nothing is at isn't listed.
    expect(card).not.toHaveTextContent("offer");
  });

  it("shows five learning skills, and the rest on request", async () => {
    vi.mocked(apiClient.getLearningItems).mockResolvedValueOnce(
      Array.from({ length: 7 }, (_, i) => ({ id: `l${i}`, skill: `Skill ${i}`, status: "not_started" })) as never,
    );
    renderPage();
    expect(await screen.findByText("Skill 4")).toBeInTheDocument();
    expect(screen.queryByText("Skill 5")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Show all 7" }));
    expect(screen.getByText("Skill 6")).toBeInTheDocument();
  });
});
