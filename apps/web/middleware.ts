import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { buildCsp, createNonce } from "@/lib/csp";
import { SESSION_COOKIE_OPTIONS } from "@/lib/supabase";
import { BLOG_PATHS } from "@/lib/blog/posts";

// kripax.inframiq.com is live and confirmed working (Google Sign-In tested
// end to end on 2026-09-14) — resumebuilder.inframiq.com now 308-redirects
// here instead of serving its own copy of the app.
const OLD_DOMAIN_CUTOVER_LIVE = true;
const OLD_HOST = "resumebuilder.inframiq.com";
const NEW_HOST = "kripax.inframiq.com";

// Mirrors app/core/config.py's ADMIN_ONLY_EMAILS on the backend — these
// accounts have no normal app access at all, only the admin dashboard.
// The backend still enforces this on every API call regardless of what
// happens here; this just keeps an admin-only account from landing on a
// normal page shell before its first API call 403s.
const ADMIN_ONLY_EMAILS = ["bharathrockz.k@gmail.com", "tanishqkundrapu@gmail.com"];

// Pages only a signed-out visitor needs: someone signed in is sent to the app.
const SIGNED_IN_ELSEWHERE = ["/", "/login", "/register"];

// The folder the admin dashboard is built from (app/admin).
const ADMIN_FOLDER = "/admin";

/**
 * The address the admin dashboard opens at: ADMIN_PATH, set in Vercel. The
 * repo is public, so the address is never written in it. Unset or unusable,
 * the dashboard stays at /admin. The address protects nothing by itself: the
 * API's check below does. (The API's own /admin/... routes are separate.)
 */
function adminPage(): string {
  const name = (process.env.ADMIN_PATH ?? "").trim().replace(/^\/+|\/+$/g, "");
  return /^[a-z0-9-]+$/i.test(name) ? `/${name}` : ADMIN_FOLDER;
}

/** What follows `page` in this address ("" for the page itself), however it
 *  was encoded, or null when the address isn't under it. */
function restUnder(pathname: string, page: string): string | null {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname);
  } catch {
    // Not decodable: compared as it came.
  }
  return path === page || path.startsWith(`${page}/`) ? path.slice(page.length) : null;
}

/** What the API says about this sign-in and the admin dashboard. */
async function adminAccess(token: string | null): Promise<"allowed" | "forbidden" | "unavailable"> {
  const api = process.env.NEXT_PUBLIC_API_URL;
  if (!token) return "forbidden";
  if (!api) return "unavailable";
  try {
    const res = await fetch(`${api}/admin/access`, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });
    if (res.status === 204 || res.status === 200) return "allowed";
    if (res.status === 401 || res.status === 403) return "forbidden";
    return "unavailable";
  } catch {
    return "unavailable";
  }
}

/** Seconds between tries while the API doesn't answer. */
const RETRY_SECONDS = 5;

/**
 * A bare refusal: no app layout, no scripts. A 503 loads itself again: the
 * API can take about a minute to start after a quiet spell, longer than the
 * check above waits, and an admin-only account has no other page to go to.
 */
function plainRefusal(status: 403 | 503): NextResponse {
  const retry = status === 503;
  const text = retry ? "The server is starting" : "403 Forbidden";
  const note = retry
    ? `<p style="margin:8px 0 0;font-size:15px;color:#55555f">This can take a minute. The page opens by itself when it is ready.</p>`
    : "";
  const body =
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">` +
    (retry ? `<meta http-equiv="refresh" content="${RETRY_SECONDS}">` : "") +
    `<title>${text}</title></head><body style="margin:0;min-height:100vh;display:grid;place-items:center;` +
    `font-family:system-ui,sans-serif;color:#1b1b1f;background:#fafafa"><main style="padding:24px;text-align:center">` +
    `<h1 style="margin:0;font-size:20px;font-weight:600">${text}</h1>${note}</main></body></html>`;
  return new NextResponse(body, {
    status,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex",
      ...(retry ? { "Retry-After": String(RETRY_SECONDS) } : {}),
    },
  });
}

export async function middleware(request: NextRequest) {
  if (OLD_DOMAIN_CUTOVER_LIVE) {
    const host = request.headers.get("host") ?? "";
    if (host === OLD_HOST || host.startsWith(`${OLD_HOST}:`)) {
      const url = request.nextUrl.clone();
      url.protocol = "https";
      url.hostname = NEW_HOST;
      url.port = "";
      return NextResponse.redirect(url, 308);
    }
  }

  // A fresh nonce per request. Next reads it from the request's CSP header
  // and stamps it on every script it renders; the root layout reads x-nonce
  // for its own inline script.
  const nonce = createNonce();
  const csp = buildCsp(nonce, {
    apiUrl: process.env.NEXT_PUBLIC_API_URL,
    supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL,
    isDev: process.env.NODE_ENV === "development",
  });
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  let response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set("Content-Security-Policy", csp);

  // Skip Supabase when running with placeholder credentials (local preview)
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  const isPlaceholder = supabaseUrl.includes("placeholder");

  const adminAddress = adminPage();
  const adminRest = restUnder(request.nextUrl.pathname, adminAddress);
  const isAdminRoute = adminRest !== null;

  let user: { id: string; email?: string | null } | null = null;
  let accessToken: string | null = null;

  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "";
  if (!isPlaceholder && supabaseAnonKey) {
    const supabase = createServerClient(
      supabaseUrl,
      supabaseAnonKey,
      {
        cookieOptions: SESSION_COOKIE_OPTIONS,
        cookies: {
          getAll: () => request.cookies.getAll(),
          setAll: (cookies) => {
            cookies.forEach(({ name, value, options }) => {
              response.cookies.set(name, value, options);
            });
          },
        },
      }
    );
    // Refresh session if expired — required for Server Components
    const { data } = await supabase.auth.getUser();
    user = data.user;
    if (user && isAdminRoute) {
      // Only handed to the API, which verifies it (GET /admin/access).
      const { data: session } = await supabase.auth.getSession();
      accessToken = session.session?.access_token ?? null;
    }
  }

  const { pathname } = request.nextUrl;

  // Every page needs a sign-in unless it is listed here (test ATK-001). A
  // list of protected pages instead had already missed /cover-letters; a
  // page added later is protected without anyone remembering to add it.
  const PUBLIC_PATHS = [
    "/",
    "/login",
    "/register",
    "/callback",
    "/privacy",
    "/terms",
    "/refunds",
    "/shipping",
    "/pricing",
    "/cookies",
    "/data-deletion",
    "/contact",
    "/how-it-works",
    "/features",
    "/ats-checker",
    "/accuracy",
    // The visitor's country, signed, for Premium's price (no page).
    "/price-region",

    // The blog index and each published post, from the post list itself.
    ...BLOG_PATHS,
  ];

  // Files, not pages: the public/ folder (logos, template previews,
  // security.txt), robots.txt, sitemap.xml and the app icon. No page path
  // has a dot in its last segment.
  const isFile = /\.[a-z0-9]+$/i.test(pathname) || pathname.startsWith("/.well-known/");

  const isPublic =
    PUBLIC_PATHS.includes(pathname) ||
    pathname.startsWith("/_next") ||
    isFile;

  const isProtected = !isPublic;

  // Signed in, the home page and the sign-in screens are the wrong place to
  // land: the KripaX logo on the legal pages (linked from Account) points at
  // "/", and the marketing page's "Sign In" there read as being logged out.
  // Their place is the app.
  if (user && SIGNED_IN_ELSEWHERE.includes(pathname)) {
    const appUrl = request.nextUrl.clone();
    appUrl.pathname = user.email && ADMIN_ONLY_EMAILS.includes(user.email.toLowerCase()) ? adminAddress : "/dashboard";
    appUrl.search = "";
    const redirectResponse = NextResponse.redirect(appUrl);
    // Keep any session cookies Supabase just refreshed on `response`.
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  }

  // Auth redirect disabled in placeholder/preview mode
  if (!isPlaceholder && !isPublic && isProtected && !user) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/login";
    return NextResponse.redirect(loginUrl);
  }

  // Admin-only accounts have no normal app access — bounce them off any
  // other protected route to the admin dashboard before they land on a page
  // shell whose data calls would just 403 anyway (the backend is the real
  // enforcement point; this is just a smoother redirect).

  // The admin dashboard is for admins only. The API decides who is one (its
  // allowlist and a Google sign-in, app/core/security.require_admin); anyone
  // else gets a bare 403, without the page or its code. Fails closed: with the
  // API unreachable, nobody gets in.
  if (isAdminRoute && user && !isPlaceholder) {
    const access = await adminAccess(accessToken);
    if (access !== "allowed") {
      const refused = plainRefusal(access === "forbidden" ? 403 : 503);
      response.cookies.getAll().forEach((cookie) => refused.cookies.set(cookie));
      return refused;
    }
  }
  if (
    user?.email &&
    isProtected &&
    !isAdminRoute &&
    ADMIN_ONLY_EMAILS.includes(user.email.toLowerCase())
  ) {
    const adminUrl = request.nextUrl.clone();
    adminUrl.pathname = adminAddress;
    // NextResponse.redirect(...) builds a brand-new response, which would
    // silently drop any refreshed session cookies Supabase just wrote onto
    // `response` above — copy them across so a token refresh on this exact
    // request isn't lost.
    const redirectResponse = NextResponse.redirect(adminUrl);
    response.cookies.getAll().forEach((cookie) => redirectResponse.cookies.set(cookie));
    return redirectResponse;
  }

  // With ADMIN_PATH set, that address shows the dashboard, and /admin is an
  // address like any other that doesn't exist: not found, for admins too.
  if (adminAddress !== ADMIN_FOLDER) {
    const showing =
      adminRest !== null
        ? ADMIN_FOLDER + adminRest
        : restUnder(pathname, ADMIN_FOLDER) !== null
          ? "/not-a-page"
          : null;
    if (showing) {
      const url = request.nextUrl.clone();
      url.pathname = showing;
      const shown = NextResponse.rewrite(url, { request: { headers: requestHeaders } });
      shown.headers.set("Content-Security-Policy", csp);
      response.cookies.getAll().forEach((cookie) => shown.cookies.set(cookie));
      return shown;
    }
  }

  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
