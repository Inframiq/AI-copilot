// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const leaveMock = vi.fn();
const signOutMock = vi.fn().mockResolvedValue({ error: null });
const getUserMock = vi.fn().mockResolvedValue({ data: { user: { email: "u@example.com" } } });

vi.mock("@/lib/api-client", () => ({
  apiClient: { getSubscription: vi.fn(), deleteAccount: vi.fn() },
  ApiError: class ApiError extends Error {},
}));
vi.mock("@/lib/supabase", () => ({
  createBrowserClient: () => ({ auth: { signOut: signOutMock, getUser: getUserMock } }),
  signOutHere: () => signOutMock(),
  leaveSignedOut: () => leaveMock(),
}));
vi.mock("@/lib/career-profile-client", () => ({ getCareerProfile: vi.fn() }));

import AccountPage from "../app/(app)/account/page";
import { apiClient } from "../lib/api-client";
import { getCareerProfile } from "../lib/career-profile-client";

const SUB = {
  plan: "free",
  status: "active",
  credits_remaining: 34,
  credits_allotment: 50,
  current_period_end: null,
  renews: false,
  costs: {
    tailor: 10, generate_resume: 3, cover_letter: 3, prep_questions: 2,
    rewrite_bullet: 1, restructure_notes: 1, analyze: 1, parse_resume: 1,
  },
};

const PROFILE = {
  user_id: "u1",
  contact: { name: "Jordan Ramirez", email: "jordan@example.com", phone: "+1 415 555 0182" },
  role_status: "working",
};

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <AccountPage />
    </QueryClientProvider>
  );
}

describe("Account page", () => {
  beforeEach(() => {
    vi.mocked(apiClient.getSubscription).mockReset();
    vi.mocked(getCareerProfile).mockReset();
    leaveMock.mockClear();
    signOutMock.mockClear();
  });

  it("shows plan, balance, tailors-left estimate and the cost table", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    renderPage();

    expect(await screen.findByText(/free plan/i)).toBeInTheDocument();
    expect(screen.getByText("34")).toBeInTheDocument();
    expect(screen.getByText(/about 3 more resume tailors/i)).toBeInTheDocument();
    expect(screen.getByText("Tailor a resume to a job description")).toBeInTheDocument();
    expect(screen.getByText("10 credits")).toBeInTheDocument();
    expect(screen.getByText(/does not refill/i)).toBeInTheDocument();
  });

  it("prices everything that uses AI, interview prep included, and calls nothing free", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    renderPage();

    const row = async (label: string) =>
      (await screen.findByText(label)).parentElement!.textContent;
    expect(await row("Make interview prep questions for a job (Premium)")).toContain("2 credits");
    expect(await row("Analyze a job description")).toContain("1 credit");
    expect(await row("Read an uploaded resume")).toContain("1 credit");
    expect(await row("Generate a resume from your profile")).toContain("3 credits");
    expect(await row("Tidy your notes into resume points")).toContain("1 credit");
    expect(screen.queryByText("Free")).toBeNull();
    expect(screen.queryByText(/don.t cost extra/i)).toBeNull();
  });

  it("warns when the balance is below one tailor", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue({
      ...SUB,
      credits_remaining: 6,
      costs: { tailor: 10, analyze: 0 },
    });
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText(/not enough for another resume tailor/i)).toBeInTheDocument();
  });

  it("shows the user's details and an Edit link to My Profile", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    vi.mocked(getCareerProfile).mockResolvedValue(PROFILE as never);
    renderPage();

    expect(await screen.findByText("Jordan Ramirez")).toBeInTheDocument();
    expect(screen.getByText("jordan@example.com")).toBeInTheDocument();
    expect(screen.getByText("+1 415 555 0182")).toBeInTheDocument();
    expect(screen.getByText("Experience Level")).toBeInTheDocument();
    expect(screen.getByText("Working")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /edit in my profile/i })).toHaveAttribute("href", "/profile");
  });

  it("prompts onboarding when there is no profile yet", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    renderPage();
    expect(await screen.findByText(/finish setting it up/i)).toHaveAttribute("href", "/onboarding");
  });

  it("signs out and leaves for /login with a full page load", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    renderPage();

    await userEvent.click(await screen.findByRole("button", { name: /sign out/i }));
    expect(signOutMock).toHaveBeenCalledOnce();
    expect(leaveMock).toHaveBeenCalledOnce();
  });

  it("the upgrade card opens checkout itself, not the Plans page", async () => {
    const { useUpgradeStore } = await import("@/stores/upgrade-store");
    useUpgradeStore.setState({ open: false });
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: /get premium|renew premium/i }));
    expect(useUpgradeStore.getState().open).toBe(true);
  });

  it("exposes a danger-zone delete action that requires typing DELETE to confirm", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    renderPage();

    expect(await screen.findByText("Danger zone")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /delete account/i }));
    expect(await screen.findByRole("dialog", { name: /delete your account/i })).toBeInTheDocument();
    expect(screen.getByText(/type/i)).toBeInTheDocument();

    const confirmButton = screen.getByRole("button", { name: /delete my account/i });
    expect(confirmButton).toBeDisabled();
    await userEvent.type(screen.getByPlaceholderText("DELETE"), "DELETE");
    expect(confirmButton).toBeEnabled();
  });
});
