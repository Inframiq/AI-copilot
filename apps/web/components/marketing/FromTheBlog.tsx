import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { BLOG_POSTS, blogDate, blogPath } from "@/lib/blog/posts";
import { DISPLAY_FONT, EYEBROW, H2, FIGURE } from "./cta";

/** The landing page's link into the blog: the newest posts, newest first. */
export function FromTheBlog() {
  const posts = [...BLOG_POSTS].sort((a, b) => b.published.localeCompare(a.published)).slice(0, 3);
  if (!posts.length) return null;
  const [lead] = posts;

  return (
    <section id="blog" aria-labelledby="blog-heading" className="border-t border-[var(--line)] bg-white">
      <div className="mx-auto max-w-[var(--page)] px-gutter py-[var(--section)]">
        <div className="flex flex-wrap items-end justify-between gap-md">
          <div>
            <p className={`${EYEBROW} text-[var(--blue)]`}>From the blog</p>
            <h2 id="blog-heading" className={`${H2} mt-md max-w-[18ch] text-[var(--ink)]`}>
              What the research says about resumes.
            </h2>
          </div>
          <Link
            href="/blog"
            className="py-[6px] text-[15px] font-medium text-[var(--slate)] underline-offset-4 transition-colors hover:text-[var(--ink)] hover:underline"
          >
            All articles
          </Link>
        </div>

        <Link
          href={blogPath(lead.slug)}
          className="group mt-[36px] grid gap-lg rounded-[18px] bg-[var(--mist)] p-md transition-colors hover:bg-[#efefef] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--blue)] md:grid-cols-2 md:items-center md:gap-[28px] lg:mt-[48px] lg:gap-[48px]"
        >
          <div className="relative aspect-[3/2] overflow-hidden rounded-[10px] bg-[#e6e6e6]">
            <Image
              src={lead.cover.src}
              alt={lead.cover.alt}
              fill
              sizes="(min-width: 1680px) 660px, (min-width: 1240px) 560px, (min-width: 768px) 48vw, 100vw"
              className="object-cover transition-transform duration-700 group-hover:scale-[1.02] motion-reduce:transition-none motion-reduce:group-hover:scale-100"
            />
          </div>
          <div className="pb-sm md:pb-0 lg:pr-xl">
            <p className={`${FIGURE} text-[13px] text-[var(--slate)]`}>
              {lead.topic} <span aria-hidden>/</span> <time dateTime={lead.published}>{blogDate(lead.published)}</time>
            </p>
            <h3
              className={`${DISPLAY_FONT} mt-sm text-balance text-[clamp(26px,3.2vw,40px)] font-semibold leading-[1.08] tracking-[-0.03em] text-[var(--ink)] transition-colors group-hover:text-[var(--blue)]`}
            >
              {lead.title}
            </h3>
            <p className="mt-md text-[15px] leading-[1.6] text-[var(--slate)] max-sm:hidden lg:text-[16px]">{lead.description}</p>

            <span className="mt-lg inline-flex items-center gap-xs text-[15px] font-semibold text-[var(--ink)]">
              Read the article, {lead.readMinutes} min
              <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
            </span>
          </div>
        </Link>
      </div>
    </section>
  );
}
