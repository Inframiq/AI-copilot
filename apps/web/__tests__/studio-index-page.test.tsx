// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiClient: { getResumes: vi.fn(async () => []), deleteResume: vi.fn(async () => undefined) },
}));
vi.mock("@/lib/career-profile-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/career-profile-client")>()),
  getCareerProfile: vi.fn(async () => null),
}));

import StudioIndexPage from "../app/(app)/studio/page";
import { apiClient } from "@/lib/api-client";

function renderPage() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <StudioIndexPage />
    </QueryClientProvider>,
  );
}

const follows = (a: Node, b: Node) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);

describe("Resume Builder", () => {
  // The user, 2026-12-05: after uploading, Parse & Build sat below every
  // template, a scroll away. It is the next thing to press, so it comes
  // right after the upload; the templates follow (Standard is picked).
  it("puts Parse & Build right after the upload, above the templates", async () => {
    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: "Upload Resume" }));
    const input = document.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, { target: { files: [new File(["%PDF"], "cv.pdf", { type: "application/pdf" })] } });
    const build = await screen.findByRole("button", { name: "Parse & Build Resume" });
    await waitFor(() => expect(build).toHaveProperty("disabled", false));
    expect(follows(screen.getByText("cv.pdf"), build)).toBe(true);
    expect(follows(build, screen.getByText("Choose a template"))).toBe(true);
  });

  it("puts Create Resume above the templates when starting blank", async () => {
    renderPage();
    const create = await screen.findByRole("button", { name: "Create Resume" });
    expect(follows(create, screen.getByText("Choose a template"))).toBe(true);
  });

  // The user, 2026-12-08: the master résumé is deleted from Profile only.
  it("offers no Delete for the master résumé, only for the others", async () => {
    const resume = (id: string, title: string, is_master: boolean) => ({
      id, title, is_master, updated_at: new Date().toISOString(), template_id: "ats_clean", content: {},
    });
    vi.mocked(apiClient.getResumes).mockResolvedValueOnce([
      resume("m", "Master CV", true), resume("o", "Other CV", false),
    ] as never);
    renderPage();
    await screen.findByText("Master CV");
    expect(screen.getAllByRole("button", { name: "Delete resume" })).toHaveLength(1);
    expect(screen.getByText("Master résumé · delete it from Profile")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Delete resume" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete resume" }));
    await waitFor(() => expect(apiClient.deleteResume).toHaveBeenCalledWith("o"));
  });
});
