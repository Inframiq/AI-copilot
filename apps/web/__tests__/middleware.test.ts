// @vitest-environment node
import { describe, it, expect, vi, beforeEach } from "vitest";
import { NextRequest } from "next/server";

let currentUser: { id: string; email?: string } | null = null;
vi.mock("@supabase/ssr", () => ({
  createServerClient: () => ({
    auth: {
      getUser: async () => ({ data: { user: currentUser } }),
      getSession: async () => ({ data: { session: currentUser ? { access_token: `token-${currentUser.id}` } : null } }),
    },
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";

const { middleware } = await import("../middleware");

const visit = (path: string) => middleware(new NextRequest(`https://kripax.inframiq.com${path}`));

describe("middleware: where a signed-in person lands", () => {
  beforeEach(() => {
    currentUser = null;
  });

  // The KripaX logo on the legal pages (linked from Account) points at "/".
  // Signed in, that showed the marketing page with "Sign In" — it read as
  // being logged out.
  it.each(["/", "/login", "/register"])("sends someone signed in from %s to the dashboard", async (path) => {
    currentUser = { id: "u1", email: "jane@example.com" };
    const res = await visit(path);
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/dashboard");
  });

  it("sends an admin-only account to the admin dashboard instead", async () => {
    currentUser = { id: "a1", email: "tanishqkundrapu@gmail.com" };
    const res = await visit("/");
    expect(new URL(res.headers.get("location")!).pathname).toBe("/admin");
  });

  it("still shows the home page and sign-in to someone signed out", async () => {
    for (const path of ["/", "/login", "/register"]) {
      const res = await visit(path);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("leaves the legal pages readable when signed in", async () => {
    currentUser = { id: "u1", email: "jane@example.com" };
    const res = await visit("/terms");
    expect(res.headers.get("location")).toBeNull();
  });
});

// Every page is for signed-in people unless it is one of these (test
// ATK-001). Pages are found on disk, so a page added later is checked too.
const PUBLIC_PAGES = [
  "/", "/login", "/register", "/privacy", "/terms", "/refunds", "/shipping", "/pricing", "/cookies", "/data-deletion", "/contact",
  "/how-it-works", "/features", "/ats-checker", "/accuracy", "/blog", "/blog/how-to-build-a-modern-resume",
];

function allPages(): string[] {
  const fs = require("node:fs") as typeof import("node:fs");
  const path = require("node:path") as typeof import("node:path");
  const root = path.join(__dirname, "..", "app");
  const pages: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "page.tsx") {
        const route = path.relative(root, dir).split(path.sep)
          .filter((seg) => seg && !/^\(.*\)$/.test(seg))
          .map((seg) => (/^\[.*\]$/.test(seg) ? "00000000-0000-4000-8000-000000000001" : seg));
        pages.push("/" + route.join("/"));
      }
    }
  };
  walk(root);
  return pages.map((p) => (p === "/" ? p : p.replace(/\/$/, ""))).sort();
}

describe("middleware: a visitor who isn't signed in", () => {
  beforeEach(() => {
    currentUser = null;
  });

  it("finds the app's pages", () => {
    expect(allPages()).toEqual(expect.arrayContaining(["/dashboard", "/cover-letters", "/studio/00000000-0000-4000-8000-000000000001/preview", "/admin"]));
    expect(allPages().length).toBeGreaterThanOrEqual(25);
  });

  it.each(allPages().filter((p) => !PUBLIC_PAGES.includes(p)))("is sent to sign-in from %s", async (path) => {
    const res = await visit(path);
    expect(res.status).toBe(307);
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  });

  it("is sent to sign-in from an address that isn't a page yet", async () => {
    const res = await visit("/settings/billing");
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  });

  it("opens only published blog posts, not any address under /blog", async () => {
    const res = await visit("/blog/not-a-post");
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
  });

  it.each([...PUBLIC_PAGES, "/callback"])("can open %s", async (path) => {
    const res = await visit(path);
    expect(res.headers.get("location")).toBeNull();
  });

  it.each(["/brand/logo-full.png", "/resume-templates/ats_clean.png", "/.well-known/security.txt", "/robots.txt", "/sitemap.xml", "/icon.png"])(
    "can load the public file %s",
    async (path) => {
      const res = await visit(path);
      expect(res.headers.get("location")).toBeNull();
    }
  );
});


describe("middleware: /admin is for admins only", () => {
  const api = "https://api.example.com";
  beforeEach(() => {
    currentUser = null;
    process.env.NEXT_PUBLIC_API_URL = api;
    vi.unstubAllGlobals();
  });

  function apiAnswers(status: number | "down") {
    const fetchMock = vi.fn(async () => {
      if (status === "down") throw new TypeError("fetch failed");
      return new Response(null, { status });
    });
    vi.stubGlobal("fetch", fetchMock);
    return fetchMock;
  }

  it.each(["/admin", "/admin/anything"])("gives someone who isn't an admin a bare 403 at %s", async (path) => {
    currentUser = { id: "u1", email: "jane@example.com" };
    const fetchMock = apiAnswers(403);
    const res = await visit(path);
    expect(res.status).toBe(403);
    const body = await res.text();
    expect(body).toContain("<h1");
    expect(body).toContain("403 Forbidden");
    expect(body).not.toMatch(/<script/i);
    expect(body).not.toMatch(/admin|sign out|users|support/i);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    // The API was asked, with the person's own token.
    expect(fetchMock).toHaveBeenCalledWith(`${api}/admin/access`, expect.objectContaining({
      headers: { Authorization: "Bearer token-u1" },
    }));
  });

  it("lets an admin through", async () => {
    currentUser = { id: "a1", email: "tanishqkundrapu@gmail.com" };
    apiAnswers(204);
    const res = await visit("/admin");
    expect(res.status).toBe(200);
    expect(res.headers.get("location")).toBeNull();
  });

  it("lets nobody in when the API can't be reached", async () => {
    currentUser = { id: "a1", email: "tanishqkundrapu@gmail.com" };
    apiAnswers("down");
    expect((await visit("/admin")).status).toBe(503);
    apiAnswers(500);
    expect((await visit("/admin")).status).toBe(503);
  });

  it("sends someone signed out to sign in, without asking the API", async () => {
    const fetchMock = apiAnswers(204);
    const res = await visit("/admin");
    expect(new URL(res.headers.get("location")!).pathname).toBe("/login");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks the API only about /admin", async () => {
    currentUser = { id: "u1", email: "jane@example.com" };
    const fetchMock = apiAnswers(403);
    await visit("/dashboard");
    await visit("/administration-tips");
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
