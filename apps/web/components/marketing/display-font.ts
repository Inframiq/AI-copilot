import { Geist } from "next/font/google";

/**
 * Geist, the headline face. Apart from fonts.ts so the signed-in app can wear
 * it on page titles without also downloading the public site's Geist Mono.
 */
export const display = Geist({
  subsets: ["latin"],
  weight: ["500", "600"],
  variable: "--font-geist",
  display: "swap",
});
