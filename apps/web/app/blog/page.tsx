import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { LandingNav } from "@/components/marketing/LandingNav";
import { LandingFooter } from "@/components/marketing/LandingFooter";
import { DISPLAY_FONT, EYEBROW, FIGURE } from "@/components/marketing/cta";
import { BLOG_POSTS, blogDate, blogPath } from "@/lib/blog/posts";

export const metadata: Metadata = {
  title: "Blog: Resume and Hiring Research",
  description:
    "Research-backed guides on building resumes, tailoring them to job descriptions and preparing for interviews, from the team behind KripaX.",
  alternates: { canonical: "/blog" },
};

export default function BlogIndex() {
  const posts = [...BLOG_POSTS].sort((a, b) => b.published.localeCompare(a.published));
  return (
    <div className="flex min-h-screen flex-col">
      <LandingNav />
      <main className="flex-1">
        <div className="mx-auto max-w-[var(--read)] px-gutter pb-[var(--section)] pt-[32px] sm:pt-[56px] lg:pb-[120px] lg:pt-[72px]">
          <header className="max-w-[44rem]">
            <p className={`${EYEBROW} text-[var(--blue)]`}>Blog</p>
            <h1
              className={`${DISPLAY_FONT} mt-md text-[clamp(40px,6vw,72px)] font-semibold leading-[1] tracking-[-0.045em] text-[var(--ink)]`}
            >
              What the research says about getting hired.
            </h1>
            <p className="mt-lg text-[17px] leading-[1.6] text-[var(--slate)] sm:text-[19px]">
              Guides on resumes, tailoring and interviews, grounded in hiring studies and cited to their sources.
            </p>
          </header>

          <ul className="mt-[56px] flex flex-col border-t border-[var(--line)]">
            {posts.map((p) => (
              <li key={p.slug} className="border-b border-[var(--line)]">
                <Link
                  href={blogPath(p.slug)}
                  className="group grid gap-sm py-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--blue)] md:grid-cols-[320px_minmax(0,1fr)] md:gap-[48px]"
                >
                  <div className="relative aspect-[3/2] self-start overflow-hidden rounded-[12px] bg-[var(--mist)] max-md:mb-sm">
                    <Image src={p.cover.src} alt={p.cover.alt} fill sizes="(min-width: 768px) 320px, 100vw" className="object-cover" />
                  </div>
                  <div>
                    <p className={`${FIGURE} text-[13px] leading-[1.6] text-[var(--slate)]`}>
                      {p.topic} <span aria-hidden>/</span> <time dateTime={p.published}>{blogDate(p.published)}</time>
                    </p>
                    <h2
                      className={`${DISPLAY_FONT} mt-sm text-balance text-[clamp(24px,2.8vw,32px)] font-semibold leading-[1.15] tracking-[-0.025em] text-[var(--ink)] transition-colors group-hover:text-[var(--blue)]`}
                    >
                      {p.title}
                    </h2>
                    <p className="mt-sm max-w-[44rem] text-[16px] leading-[1.6] text-[var(--slate)]">{p.description}</p>
                    <span className="mt-md inline-flex items-center gap-xs text-[14px] font-semibold text-[var(--ink)]">
                      Read the article, {p.readMinutes} min
                      <ArrowRight size={14} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </main>
      <LandingFooter />
    </div>
  );
}
