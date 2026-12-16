import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { BLOG_POSTS, blogPath } from "@/lib/blog/posts";
import { CARD_LINK, PANEL } from "@/components/ui/controls";

/** The newest post on the blog: its photo above the words in the narrow
 *  column, beside them where the page is one column. */
export function WorthReading() {
  const post = [...BLOG_POSTS].sort((a, b) => b.published.localeCompare(a.published))[0];
  if (!post) return null;
  return (
    <Link href={blogPath(post.slug)} className={`group flex min-w-0 overflow-hidden lg:flex-col ${PANEL} ${CARD_LINK}`}>
      <span className="relative order-last min-h-[112px] w-[34%] shrink-0 lg:order-first lg:h-36 lg:w-full">
        <Image src={post.cover.src} alt="" fill sizes="(min-width: 1024px) 380px, 34vw" className="object-cover" />
      </span>
      <span className="flex min-w-0 flex-1 flex-col justify-between gap-sm p-3 sm:p-lg">
        <span className="text-balance text-label-md font-semibold text-on-surface">{post.title}</span>
        <span className="flex items-center justify-between gap-sm text-label-sm font-normal text-on-surface-variant">
          From the blog · {post.readMinutes} min read
          <ArrowRight
            size={14}
            className="shrink-0 transition-[color,translate] duration-150 group-hover:translate-x-0.5 group-hover:text-primary motion-reduce:translate-x-0"
          />
        </span>
      </span>
    </Link>
  );
}
