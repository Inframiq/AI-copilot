import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { BLOG_POSTS, blogDate, blogPath } from "@/lib/blog/posts";
import { DISPLAY_FONT, EYEBROW, H2, MONO } from "./cta";

/** The landing page's link into the blog: the newest posts, newest first. */
export function FromTheBlog() {
  const posts = [...BLOG_POSTS].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 3);
  if (!posts.length) return null;
  const [lead] = posts;

  return (
    <section id="blog" aria-labelledby="blog-heading" className="border-t border-[var(--line)] bg-white">
      <div className="mx-auto max-w-[1240px] px-gutter py-[96px] sm:py-[128px]">
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div>
            <p className={`${EYEBROW} text-[var(--blue)]`}>From the blog</p>
            <h2 id="blog-heading" className={`${H2} mt-md max-w-[18ch] text-[var(--ink)]`}>
              What the research says about resumes.
            </h2>
          </div>
          <Link
            href="/blog"
            className="text-[15px] font-medium text-[var(--slate)] underline-offset-4 transition-colors hover:text-[var(--ink)] hover:underline"
          >
            All articles
          </Link>
        </div>

        <Link
          href={blogPath(lead.slug)}
          className="group mt-[48px] grid gap-lg rounded-[16px] bg-[var(--mist)] p-md transition-colors hover:bg-[#efefef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--blue)] sm:p-xl md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:gap-[56px]"
        >
          <div>
            <p className={`${MONO} text-[12px] uppercase tracking-[0.08em] text-[var(--slate-2)]`}>
              {lead.topic} <span aria-hidden>/</span> <time dateTime={lead.published}>{blogDate(lead.published)}</time>
            </p>
            <h3
              className={`${DISPLAY_FONT} mt-sm text-[clamp(26px,3.2vw,40px)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)] transition-colors group-hover:text-[var(--blue)]`}
            >
              {lead.title}
            </h3>
          </div>
          <div className="flex flex-col justify-between gap-md">
            <p className="text-[16px] leading-[1.6] text-[var(--slate)]">{lead.description}</p>
            <span className="inline-flex items-center gap-xs text-[15px] font-semibold text-[var(--ink)]">
              Read the article, {lead.readMinutes} min
              <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
            </span>
          </div>
        </Link>
      </div>
    </section>
  );
}
