import { describe, it, expect } from "vitest";
import { pageGeometry, pageStarts, type FlowBlock } from "../lib/page-geometry";

/**
 * The Studio's canvas has to be the same shape as the page WeasyPrint lays
 * out, or its line breaks are not the PDF's line breaks and the page
 * boundary it draws is in the wrong place.
 */
describe("pageGeometry", () => {
  it("defaults to A4, which is what WeasyPrint uses when @page names no size", () => {
    // Every résumé template declares only a margin. Measured off a real
    // render: 793.70 x 1122.52 CSS px.
    const g = pageGeometry("<style>@page { margin: 0.5in; }</style>");
    expect(g.width).toBeCloseTo(793.7, 1);
    expect(g.height).toBeCloseTo(1122.52, 1);
  });

  it("reads a named size when the document declares one", () => {
    const g = pageGeometry("<style>@page { size: Letter; margin: 1in; }</style>");
    expect(g.width).toBeCloseTo(816, 1);
    expect(g.height).toBeCloseTo(1056, 1);
  });

  it("converts the margin to pixels", () => {
    expect(pageGeometry("<style>@page { margin: 0.5in; }</style>").margin).toBeCloseTo(48, 3);
    expect(pageGeometry("<style>@page { size: Letter; margin: 1in; }</style>").margin).toBeCloseTo(96, 3);
  });

  it("gives the height one page of content actually gets", () => {
    // What the boundary maths divides by: the page less both margins.
    const g = pageGeometry("<style>@page { margin: 0.5in; }</style>");
    expect(g.contentHeight).toBeCloseTo(1122.52 - 96, 1);
  });

  it("handles a margin given in other units", () => {
    expect(pageGeometry("<style>@page { margin: 25.4mm; }</style>").margin).toBeCloseTo(96, 1);
    expect(pageGeometry("<style>@page { margin: 36pt; }</style>").margin).toBeCloseTo(48, 1);
  });

  it("falls back to A4 with no margin when the document declares no @page", () => {
    const g = pageGeometry("<p>hello</p>");
    expect(g.width).toBeCloseTo(793.7, 1);
    expect(g.margin).toBe(0);
  });
});

// Pages a flow takes when nothing in it is held together.
const pagesOf = (flow: number, height: number) => pageStarts([], flow, height).length + 1;
const row = (top: number, bottom: number): FlowBlock => ({ top, bottom, atomic: true, keepWithNext: false });
const text = (top: number, bottom: number): FlowBlock => ({ top, bottom, atomic: false, keepWithNext: false });
const head = (top: number, bottom: number): FlowBlock => ({ top, bottom, atomic: true, keepWithNext: true });

describe("page counting", () => {
  it("counts a page per content height, and never fewer than one", () => {
    expect(pagesOf(0, 1026.52)).toBe(1);
    expect(pagesOf(988, 1026.52)).toBe(1);
    expect(pagesOf(1350, 1026.52)).toBe(2);
    expect(pagesOf(2416, 1026.52)).toBe(3);
  });

  it("does not count a second page for a hair over", () => {
    // Sub-pixel rounding between the browser's measurement and the page
    // height must not invent a page the PDF does not have.
    expect(pagesOf(1026.8, 1026.52)).toBe(1);
  });
});

describe("where pages start", () => {
  it("ends the page at the boundary where text can break between lines", () => {
    expect(pageStarts([text(0, 400), text(420, 1500)], 1500, 1000)).toEqual([1000]);
  });

  it("moves a bullet row the boundary cuts through to the next page", () => {
    expect(pageStarts([text(0, 980), row(985, 1015), row(1015, 1045)], 1045, 1000)).toEqual([985]);
  });

  it("takes a role's heading over with its first point", () => {
    // The heading fits page 1; its first point does not. The PDF moves both.
    const blocks = [row(0, 950), head(960, 978), row(982, 1012), row(1012, 1042)];
    expect(pageStarts(blocks, 1042, 1000)).toEqual([960]);
  });

  it("takes a section heading over too when it sits right above the role", () => {
    const blocks = [row(0, 930), head(940, 960), head(964, 982), row(986, 1016)];
    expect(pageStarts(blocks, 1016, 1000)).toEqual([940]);
  });

  it("moves the heading even when only the gap under it crosses the boundary", () => {
    const blocks = [row(0, 970), head(975, 995), row(1003, 1033)];
    expect(pageStarts(blocks, 1033, 1000)).toEqual([975]);
  });

  it("leaves a heading whose first point fits on the page where it is", () => {
    const blocks = [head(900, 920), row(924, 954), row(954, 1010)];
    expect(pageStarts(blocks, 1010, 1000)).toEqual([954]);
  });

  it("can add a page: what moved over pushes the rest down", () => {
    // 2000px of flow is two pages at 1000, but the heading moved at 960
    // leaves page 2 ending at 1960, before the flow does.
    const blocks = [row(0, 950), head(960, 978), row(982, 1012), text(1012, 2000)];
    expect(pageStarts(blocks, 2000, 1000)).toEqual([960, 1960]);
  });

  it("splits a block taller than a page where it falls rather than loop", () => {
    expect(pageStarts([row(0, 2500)], 2500, 1000)).toEqual([1000, 2000]);
  });
});
