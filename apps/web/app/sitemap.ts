import type { MetadataRoute } from "next";
import { BLOG_POSTS, blogPath } from "@/lib/blog/posts";

const SITE_URL = "https://kripax.inframiq.com";

export default function sitemap(): MetadataRoute.Sitemap {
  const newest = BLOG_POSTS.map((p) => p.updated).sort().at(-1);
  return [
    { url: SITE_URL, lastModified: new Date(), changeFrequency: "weekly", priority: 1 },
    { url: `${SITE_URL}/how-it-works`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/features`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/ats-checker`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.8 },
    { url: `${SITE_URL}/accuracy`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.7 },
    { url: `${SITE_URL}/pricing`, lastModified: new Date(), changeFrequency: "monthly", priority: 0.6 },
    { url: `${SITE_URL}/blog`, lastModified: newest ? new Date(newest) : new Date(), changeFrequency: "weekly", priority: 0.7 },
    ...BLOG_POSTS.map((p) => ({
      url: `${SITE_URL}${blogPath(p.slug)}`,
      lastModified: new Date(p.updated),
      changeFrequency: "monthly" as const,
      priority: 0.7,
    })),
    { url: `${SITE_URL}/contact`, lastModified: new Date(), changeFrequency: "yearly", priority: 0.3 },
    // /login, /register, /terms, /privacy, /refunds, /shipping, /cookies, /data-deletion are deliberately omitted — each
    // carries `robots: { index: false }` in its own metadata (see their
    // page/layout files), so listing them here would just contradict that.
  ];
}
