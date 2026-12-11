import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight } from "@phosphor-icons/react/dist/ssr";
import { LandingNav } from "@/components/marketing/LandingNav";
import { LandingFooter } from "@/components/marketing/LandingFooter";
import { CTA_PRIMARY, CTA_SIZE_LG, DISPLAY_FONT, EYEBROW, MONO } from "@/components/marketing/cta";
import { ReadingProgress } from "@/components/blog/ReadingProgress";
import { ArticleToc, type TocSection } from "@/components/blog/ArticleToc";
import { RoleCompare } from "@/components/blog/RoleCompare";
import { EvidenceLadder } from "@/components/blog/EvidenceLadder";
import { AuditChecklist } from "@/components/blog/AuditChecklist";
import { Callout, Cite, H2, H3, P } from "@/components/blog/Prose";
import { blogDate, blogPath, blogPost } from "@/lib/blog/posts";
import { COMPANY } from "@/lib/company";

const SITE_URL = "https://kripax.inframiq.com";
const post = blogPost("how-to-build-a-modern-resume");
const URL_PATH = blogPath(post.slug);

export const metadata: Metadata = {
  title: post.seoTitle,
  description: post.description,
  keywords: post.keywords,
  alternates: { canonical: URL_PATH },
  openGraph: {
    type: "article",
    url: `${SITE_URL}${URL_PATH}`,
    siteName: "KripaX",
    title: post.title,
    description: post.description,
    publishedTime: post.published,
    modifiedTime: post.updated,
    section: post.topic,
    tags: post.keywords,
    images: [{ url: "/icon.png", width: 512, height: 512, alt: "KripaX" }],
  },
  twitter: { card: "summary", title: post.title, description: post.description, images: ["/icon.png"] },
};

const SECTIONS: readonly TocSection[] = [
  { id: "dual-audience", label: "The dual-audience reality" },
  { id: "anatomy", label: "Anatomy of an evidence-based resume" },
  { id: "before-and-after", label: "Before and after" },
  { id: "interview-contract", label: "The resume-to-interview contract" },
  { id: "audit", label: "Audit your resume" },
  { id: "references", label: "References" },
];

interface Reference {
  text: string;
  href?: string;
}

/** Numbered in the order the article first cites them. */
const REFERENCES: Reference[] = [
  {
    text: "Fuller, J. B., Raman, M., Sage-Gavin, E., & Hines, K. (2021). Hidden Workers: Untapped Talent. Harvard Business School Project on Managing the Future of Work and Accenture.",
    href: "https://www.hks.harvard.edu/centers/mrcbg/programs/growthpolicy/hidden-workers-untapped-talent-joseph-fuller",
  },
  { text: "TheLadders. (2012). Keeping an Eye on Recruiter Behavior: New Study Clarifies Recruiter Decision-Making. TheLadders." },
  { text: "TheLadders. (2018). Eye-Tracking Study: updated research on how recruiters screen resumes. TheLadders." },
  { text: "Nielsen, J. (2006). F-Shaped Pattern for Reading Web Content. Nielsen Norman Group." },
  {
    text: "Bertrand, M., & Mullainathan, S. (2004). Are Emily and Greg more employable than Lakisha and Jamal? A field experiment on labor market discrimination. American Economic Review, 94(4), 991-1013.",
    href: "https://doi.org/10.1257/0002828042002561",
  },
  {
    text: "Deming, D., & Kahn, L. B. (2018). Skill requirements across firms and labor markets: Evidence from job postings for professionals. Journal of Labor Economics, 36(S1), S337-S369.",
    href: "https://doi.org/10.1086/694106",
  },
  { text: "Bock, L. (2014, September 29). My Personal Formula for a Winning Resume. LinkedIn." },
  {
    text: "Schmidt, F. L., & Hunter, J. E. (1998). The validity and utility of selection methods in personnel psychology: Practical and theoretical implications of 85 years of research findings. Psychological Bulletin, 124(2), 262-274.",
    href: "https://doi.org/10.1037/0033-2909.124.2.262",
  },
  {
    text: "Sackett, P. R., Zhang, C., Berry, C. M., & Lievens, F. (2022). Revisiting meta-analytic estimates of validity in personnel selection: Addressing systematic overcorrection for restriction of range. Journal of Applied Psychology, 107(11), 2040-2068.",
  },
  {
    text: "Sigelman, M., Fuller, J., & Martin, A. (2024). Skills-Based Hiring: The Long Road from Pronouncements to Practice. Burning Glass Institute and Harvard Business School Project on Managing the Future of Work.",
    href: "https://www.burningglassinstitute.org/research/skills-based-hiring-2024",
  },
  {
    text: "Deming, D. J. (2017). The growing importance of social skills in the labor market. Quarterly Journal of Economics, 132(4), 1593-1640.",
    href: "https://doi.org/10.1093/qje/qjx022",
  },
  {
    text: "Levashina, J., Hartwell, C. J., Morgeson, F. P., & Campion, M. A. (2014). The structured employment interview: Narrative and quantitative review of the research literature. Personnel Psychology, 67(1), 241-293.",
  },
  { text: "Bock, L. (2015). Work Rules!: Insights from Inside Google That Will Transform How You Live and Lead. Twelve." },
  {
    text: "Taylor, P. J., & Small, B. (2002). Asking applicants what they would do versus what they did do: A meta-analytic comparison of situational and past behaviour employment interview questions. Journal of Occupational and Organizational Psychology, 75(3), 277-294.",
    href: "https://doi.org/10.1348/096317902320369712",
  },
];

const AUDIT = [
  "One column, standard section names, reverse-chronological order; no tables, text boxes, icons or header and footer content.",
  "Title, employer and dates sit in the same position for every role and can be read in a five-second glance.",
  "The target posting's key terms appear wherever they truthfully describe your work, in the posting's own wording.",
  "No generic self-descriptions (\"results-driven\", \"team player\") that a recruiter would never search for.",
  "Every number traces to a source you could show; where none exists, the bullet uses scope or a checkable result instead.",
  "Every skill in the skills section appears in at least one bullet that shows it in use.",
  "Interpersonal skills appear as actions with outcomes, not as adjectives.",
  "You can talk about each bullet for five minutes: context, your part, method, result.",
  "Nothing on the page would need to be qualified or walked back in an interview.",
] as const;

const JSON_LD = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "BlogPosting",
      "@id": `${SITE_URL}${URL_PATH}#article`,
      headline: post.title,
      description: post.description,
      datePublished: post.published,
      dateModified: post.updated,
      inLanguage: "en",
      articleSection: post.topic,
      keywords: post.keywords.join(", "),
      mainEntityOfPage: `${SITE_URL}${URL_PATH}`,
      author: { "@type": "Organization", name: "KripaX", url: SITE_URL },
      publisher: {
        "@type": "Organization",
        name: COMPANY.legalName,
        logo: { "@type": "ImageObject", url: `${SITE_URL}/icon.png` },
      },
      image: `${SITE_URL}/icon.png`,
      citation: REFERENCES.map((r) => r.text),
    },
    {
      "@type": "BreadcrumbList",
      itemListElement: [
        { "@type": "ListItem", position: 1, name: "Home", item: SITE_URL },
        { "@type": "ListItem", position: 2, name: "Blog", item: `${SITE_URL}/blog` },
        { "@type": "ListItem", position: 3, name: post.title, item: `${SITE_URL}${URL_PATH}` },
      ],
    },
  ],
};

const LINK = "text-[var(--blue)] underline-offset-2 hover:underline";

export default function ModernResumeArticle() {
  return (
    <div className="flex min-h-screen flex-col">
      <script
        type="application/ld+json"
        // eslint-disable-next-line react/no-danger -- static, hardcoded JSON-LD, not user input; "<" escaped so no text can end the script
        dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD).replace(/</g, "\\u003c") }}
      />
      <ReadingProgress targetId="article-body" />
      <LandingNav />

      <main className="flex-1">
        <article className="mx-auto max-w-[1120px] px-gutter pb-[96px] pt-[40px] sm:pt-[64px]">
          <header className="mx-auto max-w-[760px] xl:mx-0 xl:ml-[264px]">
            <nav aria-label="Breadcrumb" className={`${MONO} text-[12px] text-[var(--slate-2)]`}>
              <Link href="/blog" className="hover:text-[var(--ink)]">Blog</Link>
              <span aria-hidden className="mx-xs">/</span>
              <span>{post.topic}</span>
            </nav>
            <h1
              className={`${DISPLAY_FONT} mt-md text-[clamp(36px,5.4vw,64px)] font-semibold leading-[1.02] tracking-[-0.04em] text-[var(--ink)]`}
            >
              {post.title}
            </h1>
            <p className="mt-lg text-[18px] leading-[1.6] text-[var(--slate)] sm:text-[20px]">{post.deck}</p>
            <p className={`${MONO} mt-lg flex flex-wrap gap-x-md gap-y-1 text-[12px] uppercase tracking-[0.08em] text-[var(--slate-2)]`}>
              <span>By KripaX</span>
              <time dateTime={post.published}>{blogDate(post.published)}</time>
              <span>{post.readMinutes} min read</span>
              <span>{REFERENCES.length} sources</span>
            </p>
          </header>

          <div className="mt-[48px] xl:grid xl:grid-cols-[200px_minmax(0,760px)] xl:gap-[64px]">
            <aside className="hidden xl:block">
              <div className="sticky top-[100px]">
                <ArticleToc sections={SECTIONS} />
              </div>
            </aside>

            <div id="article-body" className="mx-auto max-w-[760px] border-t border-[var(--line)] xl:mx-0">
              <H2 id="dual-audience">1. The dual-audience reality</H2>
              <P>
                A modern resume is read by two readers with nothing in common. The first is software that stores, parses and
                searches applications. The second is a recruiter deciding, in seconds, whether the document deserves a full
                read. A resume that serves only one of them fails.
              </P>

              <H3>Reader one: the applicant tracking system</H3>
              <P>
                An applicant tracking system (ATS) is mostly a database with a search box. It converts a resume into structured
                fields, then lets recruiters filter by knockout questions (work authorization, a required license, minimum years)
                and search with keywords or Boolean strings such as{" "}
                <code className={`${MONO} rounded bg-[var(--mist)] px-1 py-[1px] text-[0.85em]`}>
                  &quot;product analyst&quot; AND (SQL OR BigQuery)
                </code>
                . Newer systems add semantic matching and ranking, but the principle holds: a resume is rarely rejected by an
                algorithm acting alone. More often, it is never found.
              </P>

              <Callout label="Myth: software rejects 75% of resumes">
                <P>
                  The most quoted statistic in resume advice, that applicant tracking software rejects 75 percent of resumes
                  before a human sees them, has no study behind it. It traces to a 2012 sales pitch from Preptel, a
                  resume-optimization company that has since closed, and no sample, method or data were ever published.
                </P>
                <P>
                  What the research does show is more useful. Harvard Business School&apos;s <em>Hidden Workers</em> study, which
                  surveyed 2,275 executives and 8,720 workers in the United States, the United Kingdom and Germany, found that 88
                  percent of employers agreed qualified high-skills candidates are screened out because they do not match the
                  exact criteria in the job description. For middle-skills roles the figure was 94 percent <Cite n={1} />. The
                  authors estimate some 27 million such &quot;hidden workers&quot; in the United States alone <Cite n={1} />.
                </P>
              </Callout>

              <P>
                The culprit is not autonomous software. It is literal matching on criteria that people configured: exact titles,
                degree requirements, unexplained gaps. The practical lesson is to describe real experience in the terms the
                employer is filtering for.
              </P>

              <H3>Reader two: the recruiter</H3>
              <P>
                TheLadders&apos; eye-tracking study of 30 professional recruiters found an average initial screen of about six
                seconds, with almost 80 percent of that time spent on six items: name, current title and company, previous title
                and company, the dates of both roles, and education <Cite n={2} />. A 2018 follow-up measured an average of 7.4
                seconds and found that resumes with simple layouts, clear section headings and bold job titles held attention,
                while cluttered layouts, dense text and multiple columns did not <Cite n={3} />.
              </P>
              <P>
                These are industry studies with small samples, not peer-reviewed research, and &quot;six seconds&quot; describes
                a first pass, not a final decision. Their direction is consistent with broader eye-tracking work showing that
                people scan text in an F-shaped pattern, weighting the top lines and the left edge <Cite n={4} />.
              </P>
              <P>
                Fast human screening is also not neutral. In Bertrand and Mullainathan&apos;s field experiment, identical resumes
                with White-sounding names received about 50 percent more callbacks than those with Black-sounding names{" "}
                <Cite n={5} />. Candidates cannot fix that bias, but the finding shows how much rides on a few cues read quickly,
                which makes clarity in the cues candidates do control more important, not less.
              </P>

              <H2 id="anatomy">2. Anatomy of an evidence-based resume</H2>
              <P>
                The two readers want the same thing more often than candidates expect: predictable structure, the
                employer&apos;s own vocabulary, and claims that carry their own evidence. Four design decisions follow.
              </P>

              <H3>Information hierarchy and visual scannability</H3>
              <P>
                Use one column, standard section names (Experience, Education, Skills) and reverse-chronological order, with
                title, employer and dates on the same predictable line for every role. Parsers read text in sequence, so
                two-column layouts, tables, text boxes, icons and content in page headers or footers can scramble the order or
                drop fields entirely.
              </P>
              <P>
                The evidence on parsing comes mainly from vendor documentation and practitioner testing rather than
                peer-reviewed studies. It still points the same way as the eye-tracking work: the clean layouts that parse
                reliably are also the ones recruiters scanned most easily <Cite n={3} />. Since most first-pass attention goes
                to titles, employers, dates and education <Cite n={2} />, those items belong at the left edge, in consistent
                positions, never inside graphics.
              </P>

              <H3>The vocabulary alignment problem</H3>
              <P>
                The same job title asks for different work at different employers. Deming and Kahn&apos;s analysis of online
                job postings for professionals found that skill requirements differ substantially even within narrowly defined
                occupations, and that the differences track pay and firm performance <Cite n={6} />. A &quot;data analyst&quot;
                at a bank and one at a consumer startup are searched for with different words.
              </P>
              <P>
                This is why generic language fails both readers. Phrases such as &quot;results-driven&quot; or &quot;strong
                communicator&quot; match no recruiter search and tell a person nothing. The domain term does both jobs: if a
                posting asks for &quot;A/B testing&quot; and you ran split tests, use the posting&apos;s phrase; if it asks for
                &quot;vendor management&quot; and you managed suppliers, say so in its words.
              </P>
              <P>
                The rule has one boundary. Align vocabulary to work you actually did; never add a term for work you did not do.
                In practice that means rewriting the same facts for each application, which is the job{" "}
                <Link href="/" className={LINK}>KripaX</Link> is built for: it rewords your existing points toward a specific
                job description and keeps the underlying facts unchanged.
              </P>

              <H3>Quantification without fabrication</H3>
              <P>
                Laszlo Bock, Google&apos;s former head of people operations, popularized a bullet structure often called X-Y-Z:
                &quot;Accomplished [X] as measured by [Y], by doing [Z]&quot; <Cite n={7} />. It works because it forces an
                outcome, a measure and a method into one line. It fails when candidates meet the &quot;Y&quot; requirement by
                inventing a percentage.
              </P>
              <P>An honest bullet uses the strongest evidence that actually exists. Pick the rung that matches your point:</P>
              <EvidenceLadder />
              <P>
                Scope is not a consolation prize. It lets a reader judge the scale of the work, which is often what they need.
                If a number cannot be traced to a dashboard, report or record, leave it out. A good tailoring tool should ask
                you for the figure rather than supply one; KripaX asks for the actual number on each point and leaves the point
                unquantified when there isn&apos;t one.
              </P>

              <H3>Skills and signal verification</H3>
              <P>
                A skills list is a claim; a bullet that shows the skill in use is evidence. The selection research explains why
                the difference matters. Schmidt and Hunter&apos;s review of 85 years of studies found that work samples, job
                knowledge tests and structured interviews predict job performance far better than years of job experience (a
                validity of .18) or years of education (.10) <Cite n={8} />. A 2022 reanalysis by Sackett and colleagues
                lowered most of those estimates and ranked structured interviews first, while years of experience stayed among
                the weakest predictors <Cite n={9} />.
              </P>
              <P>
                Employers say they have moved to skills-based hiring, yet a 2024 study by the Burning Glass Institute and
                Harvard Business School found that dropping degree requirements changed actual hiring in fewer than 1 in 700
                hires in 2023 <Cite n={10} />. Proxies persist, so candidates have to make skills legible as evidence. Every
                skill in the skills section should appear in at least one bullet that shows it producing something.
              </P>
              <P>
                The same applies to interpersonal skills. Deming found that jobs requiring high levels of social skill grew
                substantially as a share of US employment between 1980 and 2012, while math-intensive jobs with low social-skill
                demands declined <Cite n={11} />. Write those skills as acts (negotiated, trained, coordinated, resolved)
                attached to outcomes, not as adjectives.
              </P>

              <H2 id="before-and-after">3. Before and after: three roles</H2>
              <P>
                Each rewrite below keeps the original facts, borrows the target posting&apos;s vocabulary and uses only evidence
                the candidate could produce. Switch roles to compare, and mark the parts to see how each line is built. The
                examples are illustrative; the figures stand in for a candidate&apos;s own records.
              </P>
              <RoleCompare />
              <P>
                The invented versions look stronger at a glance, and that is the trap. If no one measured onboarding time before
                and after, &quot;improved onboarding efficiency by 45 percent&quot; invites the one question the candidate cannot
                answer: how was it measured? The honest version is longer, but every clause in it survives scrutiny.
              </P>

              <H2 id="interview-contract">4. The resume-to-interview contract</H2>
              <P>
                A resume is not only a ticket past screening. It is the script for the interview that follows, and every line
                is a promise to discuss it in detail.
              </P>
              <P>
                The hiring research explains why. Structured interviews, in which every candidate faces job-related questions
                scored against defined criteria, are among the strongest predictors of job performance <Cite n={[8, 9, 12]} />.
                Bock describes Google moving away from brainteasers toward structured behavioral and situational questions for
                that reason <Cite n={13} />. In Taylor and Small&apos;s meta-analysis, questions about what candidates actually
                did predicted performance better than questions about what they would do, when both were scored on anchored
                rating scales <Cite n={14} />. The natural source for those questions is the resume.
              </P>
              <P>
                That is where embellishment breaks down. A bullet claiming a 40 percent latency reduction will draw follow-up:
                What was the baseline? How was it measured? What did you change, and what did the rest of the team do? A real
                result produces specific, consistent answers. An inflated one produces vague answers that contradict the page,
                and an interviewer trained to probe hears the difference within a few questions.
              </P>
              <P>
                The practical discipline is to write each bullet so that you can talk about it for five minutes: the context,
                your own contribution as distinct from the team&apos;s, the method, the result and what you would do
                differently. Preparation should start from the resume itself. KripaX builds interview questions from the
                tailored resume and the job description it was tailored to, so candidates rehearse the claims they actually
                made.
              </P>
              <P>
                The contract runs both ways. Truthful tailoring changes the words, not the facts, so every rewritten bullet
                remains one the candidate can defend. A resume built on that rule never has to be walked back in the room.
              </P>

              <H2 id="audit">5. Audit your resume</H2>
              <P>Run these checks before every application. Your ticks stay in this browser.</P>
              <AuditChecklist items={AUDIT} storageKey="kx-blog-audit-modern-resume" />

              <section className="mt-[56px] rounded-[16px] bg-[var(--ink)] px-md py-xl text-white sm:px-xl">
                <p className={`${EYEBROW} text-[var(--blue-on-dark)]`}>Put it into practice</p>
                <p className={`${DISPLAY_FONT} mt-sm text-[clamp(24px,3vw,32px)] font-semibold leading-[1.15] tracking-[-0.025em]`}>
                  One set of facts, written for each job.
                </p>
                <p className="mt-sm max-w-[34rem] text-[16px] leading-[1.6] text-[#b5b5b5]">
                  KripaX rewords your real experience in the language of the job description, asks you for the numbers instead
                  of inventing them, and prepares interview questions from what you send.
                </p>
                <Link href="/register" className={`${CTA_PRIMARY} ${CTA_SIZE_LG} group mt-lg`}>
                  Tailor a resume free
                  <ArrowRight size={16} weight="bold" className="transition-transform duration-300 group-hover:translate-x-1" />
                </Link>
              </section>

              <H2 id="references">References</H2>
              <ol className="mt-md flex flex-col gap-sm">
                {REFERENCES.map((r, i) => (
                  <li
                    key={r.text}
                    id={`ref-${i + 1}`}
                    className="grid scroll-mt-[96px] grid-cols-[2.25rem_minmax(0,1fr)] rounded-[6px] text-[14px] leading-[1.6] text-[var(--slate)] target:bg-[var(--blue-soft)]"
                  >
                    <span className={`${MONO} text-[var(--slate-2)]`}>[{i + 1}]</span>
                    <span>
                      {r.text}
                      {r.href && (
                        <>
                          {" "}
                          <a href={r.href} target="_blank" rel="noopener noreferrer" className={LINK}>
                            Source
                          </a>
                        </>
                      )}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          </div>
        </article>
      </main>
      <LandingFooter />
    </div>
  );
}
