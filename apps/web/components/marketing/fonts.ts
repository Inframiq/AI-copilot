import { Geist_Mono } from "next/font/google";
import { display } from "./display-font";

// The public site's own faces: Geist for headlines, Geist Mono for small
// labels and figures. Body text stays in the app's Inter. Loaded only by the
// public pages' layouts (landing, pricing, sign-in); the signed-in app takes
// only the headline face (display-font.ts).
const mono = Geist_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  variable: "--font-geist-mono",
  display: "swap",
});

/** The class for a public page's outermost element: the faces and the palette (.kx-mk, globals.css). */
export const SITE_ROOT = `kx-mk ${display.variable} ${mono.variable}`;
