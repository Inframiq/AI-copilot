import { Geist, Geist_Mono } from "next/font/google";

// The landing page's own faces: Geist for headlines, Geist Mono for small
// labels and figures. Body text stays in the app's Inter. Loaded here, not
// in the root layout, so the app itself never downloads them.
const display = Geist({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-geist",
  display: "swap",
});
const mono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-geist-mono",
  display: "swap",
});

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  return <div className={`kx-mk ${display.variable} ${mono.variable}`}>{children}</div>;
}
