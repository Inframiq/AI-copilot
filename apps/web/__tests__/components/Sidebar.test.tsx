// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

vi.mock("next/navigation", () => ({
  usePathname: () => "/dashboard",
}));

// Sidebar renders <CreditMeter/>, which fetches the subscription. Keep it
// pending so the meter renders nothing and the nav assertions stay clean.
vi.mock("@/lib/api-client", () => ({
  apiClient: { getSubscription: vi.fn(() => new Promise(() => {})) },
}));

// The avatar reads the career profile; pending, it shows its placeholder.
const getCareerProfile = vi.fn(() => new Promise(() => {}));
vi.mock("@/lib/career-profile-client", () => ({ getCareerProfile: () => getCareerProfile() }));

const SUB = {
  plan: "free",
  status: "active",
  credits_remaining: 34,
  credits_allotment: 50,
  current_period_end: null,
  renews: false,
  costs: { tailor: 10, cover_letter: 3, rewrite_bullet: 1, analyze: 0 },
};

import { Sidebar } from "../../components/layout/Sidebar";
import { apiClient } from "../../lib/api-client";

// CreditMeter calls useQuery(), which needs a provider in the tree.
function renderSidebar() {
  const queryClient = new QueryClient();
  return render(
    <QueryClientProvider client={queryClient}>
      <Sidebar />
    </QueryClientProvider>
  );
}

describe("Sidebar", () => {
  it("lists the tools, and only the tools", () => {
    const { container } = renderSidebar();
    const labels = [...container.querySelector("nav")!.querySelectorAll("a")].map((a) => a.getAttribute("aria-label"));
    expect(labels).toEqual([
      "Dashboard",
      "JD Analyzer",
      "Resume Builder",
      "ATS Checker",
      "Improve Resume",
      "Cover Letter",
      "Interview Center",
      "Analytics",
    ]);
  });

  // Beside Resume Builder, My Profile read as a second way to make a résumé.
  it("keeps My Profile and Account behind the avatar, above the credit meter", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValueOnce(SUB);
    getCareerProfile.mockResolvedValueOnce(null);
    const { container } = renderSidebar();
    const nav = container.querySelector("nav")!;
    expect(nav.querySelector('a[href="/profile"]')).toBeNull();
    expect(nav.querySelector('a[href="/account"]')).toBeNull();
    const avatar = screen.getByRole("button", { name: /account menu/i });
    expect(nav.contains(avatar)).toBe(false);
    await waitFor(() => expect(avatar).toBeEnabled());
    fireEvent.click(avatar);
    expect(screen.getByRole("menuitem", { name: "My Profile" })).toHaveAttribute("href", "/profile");
    expect(screen.getByRole("menuitem", { name: "Account" })).toHaveAttribute("href", "/account");
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toBeInTheDocument();
  });

  it("links the KripaX wordmark back to the dashboard", () => {
    renderSidebar();
    const wordmarkLink = screen.getByAltText("KripaX").closest("a");
    expect(wordmarkLink).toHaveAttribute("href", "/dashboard");
  });

  it("marks the current route active", () => {
    renderSidebar();
    expect(screen.getByRole("link", { current: "page" })).toHaveAttribute("aria-label", "Dashboard");
  });

  it("does not render dead Settings/Support links", () => {
    renderSidebar();
    expect(screen.queryByText("Settings")).not.toBeInTheDocument();
    expect(screen.queryByText("Support")).not.toBeInTheDocument();
  });

  it("shows Sign out only once the avatar menu is open", () => {
    renderSidebar();
    expect(screen.queryByText(/sign ?out/i)).not.toBeInTheDocument();
  });
});

// ── Collapsible rail ────────────────────────────────────────────────────────
// At md-xl the 280px sidebar squeezes content (the Studio's editor+preview
// pane most of all). It now collapses to a 72px icon rail, with an explicit
// user toggle that overrides the breakpoint rule and persists.
import { useSidebarStore } from "../../stores/sidebar-store";
import { SIDEBAR_OVERRIDE_KEY } from "../../lib/sidebar";

describe("Sidebar collapse", () => {
  beforeEach(() => {
    localStorage.clear();
    useSidebarStore.setState({ override: null });
    delete document.documentElement.dataset.sidebar;
    vi.mocked(apiClient.getSubscription).mockImplementation(() => new Promise(() => {}));
  });

  it("shows nav labels when expanded", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(screen.getByText("JD Analyzer")).toBeTruthy();
  });

  it("collapses nav labels to zero width rather than unmounting them", () => {
    // Unmounting made the text vanish instantly while the container took
    // 300ms to narrow — the "pop" behind the reported flicker. Keeping the
    // label mounted lets width and opacity animate with the sidebar.
    useSidebarStore.setState({ override: "collapsed" });
    renderSidebar();
    const label = screen.getByText("JD Analyzer");
    expect(label.className).toMatch(/max-w-0/);
    expect(label.className).toMatch(/opacity-0/);
  });

  it("shows nav labels at full width when expanded", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(screen.getByText("JD Analyzer").className).toMatch(/opacity-100/);
  });

  it("never scales nav links, which made the icons appear to resize", () => {
    // The scale was only ever on the ACTIVE link, so this has to check that
    // one — usePathname is mocked to /dashboard.
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(screen.getByLabelText("Dashboard").className).not.toMatch(/scale-/);
  });

  it("animates only specific properties, not transition-all", () => {
    // transition-all animated the padding and gap swap too, dragging the icon
    // across the row on every toggle.
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(screen.getByLabelText("JD Analyzer").className).not.toMatch(/transition-all/);
  });

  it("keeps every nav item reachable by name when collapsed", () => {
    // The icons are the only visible affordance at 72px, so the accessible
    // name has to survive or the rail is unusable with a screen reader.
    useSidebarStore.setState({ override: "collapsed" });
    renderSidebar();
    expect(screen.getByLabelText("JD Analyzer")).toBeTruthy();
  });

  // Swapping the logo's src, or cross-fading two files, meant a fetch
  // mid-animation and a mark that jumped. One image serves both widths: the
  // rail covers the name and leaves the K where it was.
  it("keeps one logo image in both states, covering the name on the rail", () => {
    useSidebarStore.setState({ override: "collapsed" });
    const { container } = renderSidebar();
    const logo = screen.getByAltText("KripaX");
    expect(container.querySelectorAll('img[src*="logo-"]')).toHaveLength(1);
    const covered = logo.className;
    expect(covered).toMatch(/clip-path:inset\(0_75\.5%/);
    act(() => useSidebarStore.setState({ override: "expanded" }));
    expect(screen.getByAltText("KripaX")).toBe(logo);
    expect(logo.className).not.toBe(covered);
    expect(logo.className).toMatch(/transition-\[clip-path\]/);
  });

  it("sets the current page's icon on its section's colour, and no other", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    const tile = (name: string) => screen.getByLabelText(name).querySelector<HTMLElement>("span")!;
    expect(tile("Dashboard").style.backgroundColor).not.toBe("");
    expect(tile("ATS Checker").style.backgroundColor).toBe("");
  });

  it("animates the aside's padding alongside its width", () => {
    // Padding snapped while width took 300ms, so content lurched before the
    // sidebar finished moving.
    useSidebarStore.setState({ override: "expanded" });
    const { container } = renderSidebar();
    expect(container.querySelector("aside")!.className).toMatch(/transition-\[width,padding\]/);
  });

  it("animates each nav row's padding and gap, not just its colours", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(screen.getByLabelText("Dashboard").className).toMatch(/transition-\[padding,gap,background-color,color\]/);
  });

  it("rotates one chevron rather than swapping two icons", () => {
    // Swapping components remounts a different SVG mid-animation; rotating a
    // single one is a transform the browser can actually tween.
    useSidebarStore.setState({ override: "collapsed" });
    renderSidebar();
    const flap = screen.getByRole("button", { name: /expand sidebar/i });
    expect(flap.querySelectorAll("svg")).toHaveLength(1);
    expect(flap.querySelector("svg")!.getAttribute("class")).toMatch(/rotate-180/);
  });

  it("offers a control to collapse the sidebar", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(screen.getByRole("button", { name: /collapse sidebar/i })).toBeTruthy();
  });

  it("offers a control to expand it again once collapsed", () => {
    useSidebarStore.setState({ override: "collapsed" });
    renderSidebar();
    expect(screen.getByRole("button", { name: /expand sidebar/i })).toBeTruthy();
  });

  it("collapses when the control is clicked", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    screen.getByRole("button", { name: /collapse sidebar/i }).click();
    expect(useSidebarStore.getState().override).toBe("collapsed");
  });

  it("remembers the choice", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    screen.getByRole("button", { name: /collapse sidebar/i }).click();
    expect(localStorage.getItem(SIDEBAR_OVERRIDE_KEY)).toBe("collapsed");
  });

  // --sidebar-w must resolve for BOTH the aside and <main>, which are
  // siblings — so the override lives on the document element, the one
  // ancestor both share, not inline on the aside.
  // The suite's api-client mock keeps getSubscription pending so the meter
  // renders nothing and the nav assertions stay clean. These two resolve it
  // on purpose — asserting "no allotment shown" against an empty meter would
  // pass no matter what variant the sidebar picked.
  it("uses the rail credit meter when collapsed, which is the one that fits", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    getCareerProfile.mockResolvedValueOnce(null);
    useSidebarStore.setState({ override: "collapsed" });
    renderSidebar();
    await screen.findByText(String(SUB.credits_remaining));
    // The rail form drops the "/ allotment"; compact keeps it and overflows.
    expect(screen.queryByText(/\/\s*50/)).toBeNull();
  });

  it("uses the full credit meter when expanded", async () => {
    vi.mocked(apiClient.getSubscription).mockResolvedValue(SUB);
    getCareerProfile.mockResolvedValueOnce(null);
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    await screen.findByRole("link", { name: /credits left/i });
    // Only the full variant names the plan.
    expect(screen.getByText(/free/i)).toBeTruthy();
  });

  // The control began as a row in the footer, directly beneath eight nav
  // links styled the same way, and was invisible as a result. It is now a
  // flap on the sidebar's outer edge — off the list entirely, where an edge
  // handle is the conventional place to look for one.
  it("keeps the flap out of the scrolling nav so it cannot be clipped", () => {
    // The flap hangs outside the sidebar's border. The nav must scroll on
    // short viewports, and overflow-y:auto computes overflow-x to auto too —
    // so a flap inside the nav would be clipped or add a scrollbar. It lives
    // in a non-scrolling wrapper that shares the nav's top edge instead.
    useSidebarStore.setState({ override: "expanded" });
    const { container } = renderSidebar();
    const flap = screen.getByRole("button", { name: /collapse sidebar/i });
    expect(container.querySelector("nav")!.contains(flap)).toBe(false);
  });

  it("still lets the nav scroll on a short viewport", () => {
    useSidebarStore.setState({ override: "expanded" });
    const { container } = renderSidebar();
    expect(container.querySelector("nav")!.className).toMatch(/overflow-y-auto/);
  });

  it("anchors the flap to the aside, which never scrolls", () => {
    // The aside is position:fixed (already a containing block) and sets no
    // overflow, so the flap can hang past its border without being clipped —
    // no extra wrapper needed.
    useSidebarStore.setState({ override: "expanded" });
    const { container } = renderSidebar();
    const flap = screen.getByRole("button", { name: /collapse sidebar/i });
    expect(flap.parentElement).toBe(container.querySelector("aside"));
  });

  it("hangs the flap outside the sidebar's right border", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    const flap = screen.getByRole("button", { name: /collapse sidebar/i });
    expect(flap.className).toMatch(/absolute/);
    expect(flap.className).toMatch(/translate-x-full/);
  });

  it("centres the flap on the top bar's search pill", () => {
    // TopNav's bar is h-14 (56px), so the pill centres 28px down the viewport.
    // The aside starts at the viewport top, so top-sm (8px) puts this 40px
    // flap's centre on that same line.
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(
      screen.getByRole("button", { name: /collapse sidebar/i }).className,
    ).toMatch(/\btop-sm\b/);
  });

  it("sits near the top rather than centred on the edge", () => {
    // Centred, it landed mid-content on every page. Anchored to the top it
    // sits beside the logo, clear of whatever the page renders below.
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    const flap = screen.getByRole("button", { name: /collapse sidebar/i });
    expect(flap.className).not.toMatch(/top-1\/2/);
    expect(flap.className).not.toMatch(/-translate-y-1\/2/);
    expect(flap.className).toMatch(/top-\w+/);
  });

  it("keeps the flap a small tab, not a slab", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    const flap = screen.getByRole("button", { name: /collapse sidebar/i });
    // h-16 (64px) read as a bar stuck to the side; h-10 is 40px, still a
    // comfortable target but clearly a tab.
    expect(flap.className).toMatch(/\bh-10\b/);
  });

  it("keeps the flap reachable when collapsed", () => {
    useSidebarStore.setState({ override: "collapsed" });
    renderSidebar();
    expect(screen.getByRole("button", { name: /expand sidebar/i }).className).toMatch(/absolute/);
  });

  it("carries no text label, so the rail width never constrains it", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(
      screen.getByRole("button", { name: /collapse sidebar/i }).textContent,
    ).toBe("");
  });

  it("publishes the override on the document element so <main> can offset by it", () => {
    useSidebarStore.setState({ override: "collapsed" });
    renderSidebar();
    expect(document.documentElement.dataset.sidebar).toBe("collapsed");
  });

  it("publishes an expanded override too", () => {
    useSidebarStore.setState({ override: "expanded" });
    renderSidebar();
    expect(document.documentElement.dataset.sidebar).toBe("expanded");
  });

  it("leaves the width to CSS breakpoints when there is no override", () => {
    // No explicit choice: the width comes from the stylesheet alone, so the
    // correct rail paints before React hydrates.
    renderSidebar();
    expect(document.documentElement.dataset.sidebar).toBeUndefined();
  });
});

// Between 768 and 1279px the stylesheet narrows the sidebar to its rail with
// no choice stored. The contents didn't follow: the full sidebar's credits
// card and owner line spilled out of 72px.
describe("Sidebar at tablet widths", () => {
  const rail = (matches: boolean) =>
    vi.stubGlobal("matchMedia", (media: string) => ({ matches, media, addEventListener: () => {}, removeEventListener: () => {} }));

  beforeEach(() => {
    localStorage.clear();
    useSidebarStore.setState({ override: null });
  });
  afterEach(() => vi.unstubAllGlobals());

  it("shows the rail's contents, and the toggle opens it", () => {
    rail(true);
    renderSidebar();
    expect(screen.getByRole("link", { name: "Analytics" })).toHaveAttribute("title", "Analytics");
    fireEvent.click(screen.getByRole("button", { name: "Expand sidebar" }));
    expect(useSidebarStore.getState().override).toBe("expanded");
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
  });

  it("keeps the full sidebar on a laptop", () => {
    rail(false);
    renderSidebar();
    expect(screen.getByRole("button", { name: "Collapse sidebar" })).toBeInTheDocument();
  });
});
