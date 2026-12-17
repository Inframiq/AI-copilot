// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/image", () => ({ default: (props: { alt: string }) => <span>{props.alt}</span> }));
vi.mock("@/components/marketing/fonts", () => ({ SITE_ROOT: "kx-mk" }));
vi.mock("@/lib/supabase", () => ({
  createBrowserClient: () => ({ auth: { getSession: () => Promise.resolve({ data: { session: null } }) } }),
}));

import TermsPage from "@/app/terms/page";
import PrivacyPage from "@/app/privacy/page";
import CookiesPage from "@/app/cookies/page";
import RefundsPage from "@/app/refunds/page";
import ShippingPage from "@/app/shipping/page";
import DeletionPage from "@/app/data-deletion/page";

const PAGES = [
  ["terms", TermsPage, "Terms of Service"],
  ["privacy", PrivacyPage, "Privacy Policy"],
  ["cookies", CookiesPage, "Cookie Policy"],
  ["refunds", RefundsPage, "Refund and Cancellation Policy"],
  ["shipping", ShippingPage, "Shipping and Delivery Policy"],
  ["data-deletion", DeletionPage, "Delete your data"],
] as const;

describe("the policy pages", () => {
  it.each(PAGES)("%s lists every section, in order, and each link lands on it", (path, Page, title) => {
    const { container } = render(<Page />);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(title);
    expect(screen.getByText(/^Last updated: \w+ \d+, \d{4}$/)).toBeTruthy();
    const written = [...readFileSync(join(process.cwd(), `app/${path}/page.tsx`), "utf8").matchAll(/<h2>/g)];
    expect(written.length).toBeGreaterThan(3);
    const links = within(screen.getByRole("navigation", { name: "On this page" })).getAllByRole("link");
    expect(links).toHaveLength(written.length);
    links.forEach((link, i) => {
      const section = container.querySelector(link.getAttribute("href")!);
      expect(section?.querySelector("h2")?.textContent).toBe(`${i + 1}. ${link.textContent}`);
    });
  });
});
