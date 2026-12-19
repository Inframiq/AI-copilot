// @vitest-environment jsdom
import { describe, it, expect, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { render, screen, within } from "@testing-library/react";

vi.mock("next/image", () => ({ default: (props: { alt: string }) => <span>{props.alt}</span> }));
vi.mock("@/components/marketing/fonts", () => ({ SITE_ROOT: "kx-mk" }));
vi.mock("@/lib/supabase", () => ({
  createBrowserClient: () => ({ auth: { getSession: () => Promise.resolve({ data: { session: null } }) } }),
}));

import { COMPANY, ownershipLine } from "@/lib/company";
import { LandingFooter } from "@/components/marketing/LandingFooter";
import { WordmarkLockup } from "@/components/ui/ByCompany";
import { AppOwnership } from "@/components/legal/AppOwnership";
import { CompanyAddress } from "@/components/legal/CompanyAddress";
import ContactPage from "@/app/contact/page";

// Payment reviewers check that the company taking the money owns the site:
// the owner is named on every public page, on Contact, and at the top of
// the legal pages.
const LINE = "© 2026 KripaX. Owned and operated by Inframiq Solutions Private Limited. All rights reserved.";

describe("who owns KripaX", () => {
  it("reads the ownership line exactly", () => {
    expect(ownershipLine(2026)).toBe(LINE);
  });

  it("is at the foot of the landing page and of every other public page", () => {
    const year = new Date().getFullYear();
    render(<LandingFooter />);
    expect(screen.getAllByText(ownershipLine(year))).toHaveLength(1);
    const source = (file: string) => readFileSync(join(process.cwd(), file), "utf8");
    expect(source("components/legal/LegalPage.tsx")).toContain("<LandingFooter />");
    for (const file of [
      "app/terms/page.tsx", "app/privacy/page.tsx", "app/refunds/page.tsx", "app/cookies/page.tsx",
      "app/shipping/page.tsx", "app/pricing/page.tsx",
      "app/data-deletion/page.tsx", "app/contact/page.tsx", "app/(auth)/layout.tsx",
    ]) {
      // Their own, or through the frame the policy pages and Contact share,
      // itself checked above.
      expect(source(file), file).toMatch(/<LegalPage |<LandingFooter \/>/);
    }
  });

  it("names the owner under the logo wherever the logo is", () => {
    render(<WordmarkLockup width={100} height={22} />);
    const by = screen.getByTestId("by-company");
    expect(by.textContent).toBe("by Inframiq");
    expect(by.getAttribute("title")).toBe(COMPANY.legalName);
    // Every file showing the wordmark shows it through the lockup, or (the
    // sidebar, which cross-fades two marks) with the line beside it.
    const sources = (dir: string): string[] =>
      readdirSync(join(process.cwd(), dir), { withFileTypes: true }).flatMap((entry) => {
        const path = `${dir}/${entry.name}`;
        if (entry.isDirectory()) return sources(path);
        return /\.tsx$/.test(entry.name) ? [path] : [];
      });
    const files = [...sources("app"), ...sources("components")].filter((file) => file !== "components/ui/ByCompany.tsx");
    const logo = files.filter((file) => readFileSync(join(process.cwd(), file), "utf8").includes("logo-wordmark"));
    const lockup = files.filter((file) => readFileSync(join(process.cwd(), file), "utf8").includes("<WordmarkLockup"));
    // The policy pages and Contact share one frame, the 404 and error pages another.
    expect(lockup.length).toBeGreaterThanOrEqual(6);
    for (const file of logo) {
      expect(readFileSync(join(process.cwd(), file), "utf8"), file).toMatch(/<ByCompany/);
    }
  });

  it("stays in sight when signed in: the sidebar, the collapsed rail and the phone's More sheet", () => {
    const { unmount } = render(<AppOwnership variant="sidebar" />);
    expect(screen.getByText(ownershipLine())).toBeTruthy();
    expect(screen.getByRole("link", { name: "Contact" }).getAttribute("href")).toBe("/contact");
    unmount();
    render(<AppOwnership variant="rail" />);
    expect(screen.getByRole("link", { name: ownershipLine() }).getAttribute("href")).toBe("/contact");
    const sidebar = readFileSync(join(process.cwd(), "components/layout/Sidebar.tsx"), "utf8");
    const topNav = readFileSync(join(process.cwd(), "components/layout/TopNav.tsx"), "utf8");
    expect(sidebar).toMatch(/<AppOwnership\s+variant=\{collapsed \? "rail" : "sidebar"\}/);
    expect(topNav).toContain('<AppOwnership variant="sheet"');
  });

  it('starts "by Inframiq" flush with the K mark, with nothing pushing it in', () => {
    render(<WordmarkLockup width={128} height={28} />);
    const by = screen.getByTestId("by-company");
    expect(by.style.paddingLeft).toBe("");
    expect(by.className).not.toMatch(/(pl|px|ml|mx)-/);
  });

  it("gives the same address and phone wherever a legal page says how to reach Inframiq", () => {
    const section = (file: string, heading: string) => {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      const start = source.indexOf(heading);
      expect(start, `${file}: ${heading}`).toBeGreaterThan(-1);
      return source.slice(start, source.indexOf("</section>", start));
    };
    for (const [file, heading] of [
      ["app/terms/page.tsx", "12. Contact"],
      ["app/privacy/page.tsx", "1. Who we are and how to reach us"],
      ["app/privacy/page.tsx", "15. Contact and governing law"],
      ["app/refunds/page.tsx", "8. Contact"],
      ["app/shipping/page.tsx", "6. Contact"],
      ["app/cookies/page.tsx", "7. Contact"],
    ]) {
      expect(section(file, heading), `${file}: ${heading}`).toContain("<CompanyAddress />");
    }
    expect(section("app/privacy/page.tsx", "13. Grievance Officer")).toContain("by post to the address in Section 1");
    // The Grievance Officer the user named (2026-12-19): name, designation
    // and email published, as Indian law expects.
    const privacy = readFileSync(join(process.cwd(), "app/privacy/page.tsx"), "utf8");
    expect(privacy).toContain('const GRIEVANCE_OFFICER = "Annam Hema Kumar";');
    expect(privacy).toContain('const GRIEVANCE_EMAIL = "annamhemakumar25@gmail.com";');
    const grievance = section("app/privacy/page.tsx", "13. Grievance Officer");
    for (const must of ["{GRIEVANCE_OFFICER}", "Grievance Officer, {ENTITY_NAME}", "mailto:${GRIEVANCE_EMAIL}"]) {
      expect(grievance).toContain(must);
    }
    expect(grievance).not.toContain("not yet formally designated");
    render(<CompanyAddress />);
    const block = screen.getByTestId("company-address");
    expect(block.textContent).toContain("Door No: 31-45-13/1");
    expect(block.textContent).toContain("Visakhapatnam, Andhra Pradesh 530046");
    expect(within(block).getByRole("link", { name: COMPANY.phone }).getAttribute("href")).toBe("tel:+918985454058");
  });

  it("opens the Terms, the Privacy Policy and the Refund Policy", () => {
    for (const file of ["app/terms/page.tsx", "app/privacy/page.tsx", "app/refunds/page.tsx", "app/shipping/page.tsx"]) {
      const source = readFileSync(join(process.cwd(), file), "utf8");
      const opening = source.slice(source.indexOf("updated={LAST_UPDATED}"), source.indexOf("<section"));
      expect(opening, file).toContain("KripaX is a product and service offered by {ENTITY_NAME}");
    }
  });

  it("lists the company beside KripaX on the Contact page, with no empty rows", () => {
    render(<ContactPage />);
    expect(screen.getByRole("heading", { name: COMPANY.legalName })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "KripaX" })).toBeTruthy();
    expect(screen.getAllByRole("link", { name: COMPANY.email }).length).toBeGreaterThan(0);
    expect(screen.getByRole("link", { name: "+91 89854 54058" }).getAttribute("href")).toBe("tel:+918985454058");
    // The address exactly as filed, PIN code included.
    const address = document.querySelector("address");
    expect(address?.textContent).toContain("Door No: 31-45-13/1");
    expect(address?.textContent).toContain("Visakhapatnam, Andhra Pradesh 530046");
    expect(screen.getByText("Principal place of business")).toBeTruthy();
    for (const term of screen.getAllByRole("term")) {
      expect(term.nextElementSibling?.textContent?.trim(), term.textContent ?? "").toBeTruthy();
    }
  });
});
