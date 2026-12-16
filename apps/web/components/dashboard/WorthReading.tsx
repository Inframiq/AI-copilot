import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react";
import { BLOG_POSTS, blogPath } from "@/lib/blog/posts";
import { CARD_LINK } from "@/components/ui/controls";

/**
 * The newest post on the blog, as a cover: the photo is the card, with the
 * headline set over a fade of the brand's deep navy. The one picture on the
 * Dashboard, so it is given the room to be one.
 */
export function WorthReading() {
  const post = [...BLOG_POSTS].sort((a, b) => b.published.localeCompare(a.published))[0];
  if (!post) return null;
  return (
    <Link
      href={blogPath(post.slug)}
      className={`group relative isolate flex h-60 min-w-0 flex-col justify-end overflow-hidden rounded-2xl bg-on-primary-fixed p-md shadow-md sm:p-lg lg:h-auto lg:aspect-[10/11] ${CARD_LINK}`}
    >
      <Image
        src={post.cover.src}
        alt=""
        fill
        sizes="(min-width: 1024px) 560px, 100vw"
        className="-z-10 object-cover object-[50%_30%] transition-transform duration-500 ease-out group-hover:scale-[1.03] motion-reduce:transform-none lg:object-[68%_50%]"
      />
      {/* Dark enough under the words for white text on any photo. */}
      <span
        aria-hidden
        className="absolute inset-0 -z-10 bg-linear-to-t from-on-primary-fixed from-12% via-on-primary-fixed/80 via-36% to-transparent to-64%"
      />
      <span className="text-label-sm font-medium text-white">From the blog · {post.readMinutes} min read</span>
      <span className="mt-1.5 flex items-end justify-between gap-md">
        <span className="max-w-[24rem] text-balance font-display text-[21px] font-semibold leading-[1.2] tracking-[-0.02em] text-white sm:text-[23px]">
          {post.title}
        </span>
        <span
          aria-hidden
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-white text-on-primary-fixed transition-colors duration-200 group-hover:bg-primary group-hover:text-white"
        >
          <ArrowRight
            size={18}
            weight="bold"
            className="transition-transform duration-200 group-hover:translate-x-0.5 motion-reduce:transform-none"
          />
        </span>
      </span>
    </Link>
  );
}
