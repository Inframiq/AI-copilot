// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { LandingFooter } from "@/components/marketing/LandingFooter";

const read = (file: string) => readFileSync(join(__dirname, "..", file), "utf8");

describe("the name Google shows for the site", () => {
  it("is given as WebSite data on the home page, at the subdomain's own address", () => {
    const page = read("app/(marketing)/page.tsx");
    const block = page.match(/const WEBSITE = (\{[\s\S]*?\r?\n\});/)![1];
    expect(block).toContain('"@type": "WebSite"');
    expect(block).toContain('name: "KripaX"');
    // The parent domain here would hand the name back to inframiq.com.
    expect(block).toContain('  url: "https://kripax.inframiq.com/"');
    expect(page).toContain('"@graph": [WEBSITE, APP]');
    expect(page).toContain("JSON.stringify(JSON_LD)");
  });

  it("is the same in the page's own tags", () => {
    expect(read("app/layout.tsx")).toContain('siteName: "KripaX"');
  });

  it("links back to the company's site, which links here", () => {
    render(<LandingFooter />);
    expect(screen.getByRole("link", { name: "Inframiq" }).getAttribute("href")).toBe("https://www.inframiq.com");
  });
});
