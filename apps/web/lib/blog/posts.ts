/**
 * The public blog's posts, in one place: the blog index, the sitemap, the
 * landing page's teaser and the middleware's public-path list all read it,
 * so a new post is public, listed and indexed as soon as it is added here.
 */
export interface BlogPost {
  slug: string;
  /** The headline on the page. */
  title: string;
  /** The <title> and search-result headline; under ~60 characters. */
  seoTitle: string;
  /** Meta description; under ~160 characters. */
  description: string;
  /** The two-sentence summary under the headline. */
  deck: string;
  /** Small label above the headline. */
  topic: string;
  published: string;
  updated: string;
  readMinutes: number;
  keywords: string[];
  /** The photo beside the post on the landing page and the blog index. */
  cover: { src: string; alt: string };
}

export const BLOG_POSTS: readonly BlogPost[] = [
  {
    slug: "how-to-build-a-modern-resume",
    title: "How a Modern Resume Should Actually Be Built",
    seoTitle: "How to Build a Modern Resume: What Hiring Research Shows",
    description:
      "What eye-tracking, hiring and labor research say about building a resume that passes ATS search, holds a recruiter's attention and survives the interview.",
    deck:
      "Much of what candidates believe about resumes is folklore: an unsourced claim that software rejects 75 percent of applicants, a misread six-second rule, and the idea that more keywords always help. The research on recruiter attention, hiring validity and screening practice points to a different design, one in which every line can be found by software, read in seconds by a person, and defended in an interview.",
    topic: "Hiring research",
    published: "2026-12-12",
    updated: "2026-12-12",
    readMinutes: 11,
    keywords: [
      "how to write a resume",
      "modern resume",
      "ATS resume",
      "resume tips backed by research",
      "resume bullet points",
      "XYZ resume formula",
      "tailor resume to job description",
      "recruiter eye tracking resume",
    ],
    cover: {
      src: "/photos/reading-a-resume.jpg",
      alt: "Hands holding a printed resume across a table from the applicant",
    },
  },
];

export const blogPath = (slug: string) => `/blog/${slug}`;

/** Every public blog address: the index and each post. */
export const BLOG_PATHS: readonly string[] = ["/blog", ...BLOG_POSTS.map((p) => blogPath(p.slug))];

export function blogPost(slug: string): BlogPost {
  const post = BLOG_POSTS.find((p) => p.slug === slug);
  if (!post) throw new Error(`No blog post "${slug}"`);
  return post;
}

/** "12 December 2026", the way the site writes dates. */
export function blogDate(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}
