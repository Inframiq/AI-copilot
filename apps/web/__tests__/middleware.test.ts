// @vitest-environment node
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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

  // The API sleeps when nobody uses it and takes about a minute to start. An
  // admin-only account is sent here from every page, so a 503 that stayed put
  // looked like the whole site being down.
  it("tries again by itself while the API doesn't answer, and never after a refusal", async () => {
    currentUser = { id: "a1", email: "tanishqkundrapu@gmail.com" };
    for (const answer of ["down", 429, 503] as const) {
      apiAnswers(answer);
      const res = await visit("/admin");
      expect(res.status).toBe(503);
      expect(res.headers.get("Retry-After")).toBe("5");
      const page = await res.text();
      expect(page).toContain('<meta http-equiv="refresh" content="5">');
      expect(page).not.toContain("<script");
    }
    apiAnswers(403);
    const refused = await visit("/admin");
    expect(refused.status).toBe(403);
    expect(refused.headers.get("Retry-After")).toBeNull();
    expect(await refused.text()).not.toContain("http-equiv");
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

// The repo is public, so the dashboard's address is a server setting and is
// written nowhere in it. This one is made up.
describe("middleware: the admin dashboard at the address set in ADMIN_PATH", () => {
  const admin = { id: "a1", email: "tanishqkundrapu@gmail.com" };
  const plainAdmin = { id: "a2", email: "another-admin@example.com" };
  const customer = { id: "u1", email: "jane@example.com" };
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    currentUser = null;
    process.env.NEXT_PUBLIC_API_URL = "https://api.example.com";
    vi.stubEnv("ADMIN_PATH", "made-up-1");
    apiSays(204);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  function apiSays(status: number) {
    fetchMock = vi.fn(async () => new Response(null, { status }));
    vi.stubGlobal("fetch", fetchMock);
  }
  const shows = (res: Response) => {
    const to = res.headers.get("x-middleware-rewrite");
    return to && new URL(to).pathname;
  };
  const sentTo = (res: Response) => {
    const to = res.headers.get("location");
    return to && new URL(to).pathname;
  };

  it.each([admin, plainAdmin])("opens for an admin ($email)", async (who) => {
    currentUser = who;
    const res = await visit("/made-up-1");
    expect(res.status).toBe(200);
    expect(shows(res)).toBe("/admin");
    expect(res.headers.get("content-security-policy")).toContain("nonce-");
  });

  it.each(["/made-up-1", "/made-up-1/anything", "/%6dade-up-1"])("refuses anyone else at %s", async (path) => {
    currentUser = customer;
    apiSays(403);
    const res = await visit(path);
    expect(res.status).toBe(403);
    expect(shows(res)).toBeNull();
    expect(fetchMock).toHaveBeenCalled();
  });

  it("sends someone signed out to sign in", async () => {
    expect(sentTo(await visit("/made-up-1"))).toBe("/login");
  });

  it.each(["/", "/dashboard", "/admin"])("sends an admin-only account there from %s", async (path) => {
    currentUser = admin;
    expect(sentTo(await visit(path))).toBe("/made-up-1");
  });

  // Nobody is told the dashboard moved, and /admin never shows it.
  it.each(["/admin", "/admin/anything", "/%61dmin"])("has no page at %s", async (path) => {
    for (const who of [customer, plainAdmin]) {
      currentUser = who;
      const res = await visit(path);
      expect(shows(res)).toBe("/not-a-page");
      expect(allPages()).not.toContain("/not-a-page");
      expect(sentTo(res)).toBeNull();
      expect(JSON.stringify([...res.headers])).not.toContain("made-up-1");
    }
    currentUser = null;
    expect(sentTo(await visit(path))).toBe("/login");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(["/made-up-1", "made-up-1/", " made-up-1 "])("reads the setting written as %j", async (value) => {
    vi.stubEnv("ADMIN_PATH", value);
    currentUser = plainAdmin;
    expect(shows(await visit("/made-up-1"))).toBe("/admin");
  });

  it.each(["", "two words", "a/b", "https://example.com"])("stays at /admin when the setting is %j", async (value) => {
    vi.stubEnv("ADMIN_PATH", value);
    currentUser = plainAdmin;
    const res = await visit("/admin");
    expect(res.status).toBe(200);
    expect(shows(res)).toBeNull();
    expect(fetchMock).toHaveBeenCalled();
  });

  // Turborepo hides a setting it wasn't told about from the build.
  it("reaches the build", () => {
    const fs = require("node:fs") as typeof import("node:fs");
    const path = require("node:path") as typeof import("node:path");
    const turbo = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "..", "..", "turbo.json"), "utf8"));
    expect(turbo.tasks.build.env).toContain("ADMIN_PATH");
  });
});
