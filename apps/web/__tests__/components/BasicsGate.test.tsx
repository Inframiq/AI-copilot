// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

const replace = vi.fn();
let pathname = "/profile";
vi.mock("next/navigation", () => ({ usePathname: () => pathname, useRouter: () => ({ replace }) }));
vi.mock("@/lib/supabase", () => ({ createBrowserClient: () => ({}) }));
vi.mock("@/lib/career-profile-client", () => ({ getCareerProfile: vi.fn() }));

import { getCareerProfile } from "@/lib/career-profile-client";
import { BasicsGate } from "@/components/auth/BasicsGate";

function open(path: string) {
  pathname = path;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <BasicsGate><p>the page</p></BasicsGate>
    </QueryClientProvider>,
  );
  return client;
}

beforeEach(() => replace.mockReset());

describe("the sign-up details come first", () => {
  it.each(["/profile", "/dashboard", "/jd", "/studio/abc"])("%s leads to the form without them", async (path) => {
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    open(path);
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
    expect(screen.queryByText("the page")).toBeNull();
  });

  it("counts a profile without a name as without them", async () => {
    vi.mocked(getCareerProfile).mockResolvedValue({ contact: { name: " " } } as never);
    open("/dashboard");
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/onboarding"));
  });

  // Account has the way out: deleting the account.
  it.each(["/onboarding", "/account"])("%s opens", async (path) => {
    vi.mocked(getCareerProfile).mockResolvedValue(null);
    const client = open(path);
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.getByText("the page")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("asks for nothing beyond the basics: an otherwise empty profile is enough", async () => {
    vi.mocked(getCareerProfile).mockResolvedValue({ contact: { name: "Jane" }, experience: [], skills: [] } as never);
    const client = open("/profile");
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.getByText("the page")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("locks nobody out when the profile can't be read", async () => {
    vi.mocked(getCareerProfile).mockRejectedValue(new Error("offline"));
    const client = open("/dashboard");
    await waitFor(() => expect(client.isFetching()).toBe(0));
    expect(screen.getByText("the page")).toBeInTheDocument();
    expect(replace).not.toHaveBeenCalled();
  });

  it("holds both of the app's layouts", () => {
    for (const group of ["(app)", "(builder)"]) {
      const layout = readFileSync(join(__dirname, "../../app", group, "layout.tsx"), "utf8");
      expect(layout).toContain("<BasicsGate>{children}</BasicsGate>");
    }
  });
});
