// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock("@/lib/api-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api-client")>()),
  apiClient: { getResumes: vi.fn(async () => []) },
}));
vi.mock("@/lib/career-profile-client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/career-profile-client")>()),
  getCareerProfile: vi.fn(async () => null),
}));

import StudioIndexPage from "../app/(app)/studio/page";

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
});
