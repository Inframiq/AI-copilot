import { plainText } from "@/lib/plain-text";
import { startingFontFor, setOfTemplate } from "@/lib/resume-templates";
import { RESUME_FONT_STACKS, type FontChoice } from "@/lib/resume-fonts";
import type { Resume } from "@career-copilot/types";

/** A stored line as it reads: the Studio keeps Bold, Italic and Underline as
 *  tags and "&" escaped (lib/rich-text.ts). React escapes the result. */
const words = (text: string) =>
  plainText(text.replace(/<\/?(?:b|i|u|em|strong)>/gi, ""))
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** What tells one template from another at this size. The PDF itself is made
 *  by the API (services/pdf.py); this is a likeness for lists, not a proof. */
const LOOK: Record<
  string,
  { centre?: boolean; caps?: boolean; band?: boolean; accent?: string; skillsFirst?: boolean }
> = {
  ats_banner: { band: true, accent: "#1f3a78" },
  ats_compact: { accent: "#1a2a6c" },
  ats_corporate: { caps: true, accent: "#33415f" },
  ats_executive: { centre: true, caps: true },
  ats_impact: { accent: "#7d2a3c", skillsFirst: true },
  ats_minimal: { centre: true, caps: true },
  ats_modern: { accent: "#4a5565" },
  ats_portrait: { centre: true, caps: true, accent: "#6b3a3a" },
  ats_professional: { caps: true, accent: "#1f62b0" },
  ats_sidebar: { caps: true, accent: "#2f3b55", skillsFirst: true },
  ats_standard: { centre: true, caps: true, skillsFirst: true },
  ats_technical: { accent: "#1c5e48", skillsFirst: true },
  student_minimal: { centre: true, caps: true },
  student_modern: { accent: "#1a2a6c" },
  student_placement: { accent: "#1b6a8f" },
  student_technical: { accent: "#1c5e48" },
};

/**
 * The first page of a résumé, drawn from its own content: the person's name,
 * summary and jobs, in the look of its template. Sized in container units, so
 * it is the same page at any width, and cut off where the paper ends.
 */
export function ResumeSheet({ resume, className = "" }: { resume: Resume; className?: string }) {
  const { content } = resume;
  const look = LOOK[resume.template_id] ?? {};
  const accent = resume.accent_color ?? look.accent ?? "#18181b";
  const font = resume.font_choice ?? startingFontFor(resume.template_id) ?? "sans";
  const fontFamily = RESUME_FONT_STACKS[font as FontChoice] ?? RESUME_FONT_STACKS.sans;
  const contact = content.contact ?? { name: "", email: "" };
  const reach = [contact.location, contact.phone, contact.email].filter(Boolean).join("  |  ");

  const jobs = (content.experience ?? []).slice(0, 4);
  const skills = (content.skills ?? []).slice(0, 24);
  const projects = (content.projects ?? []).slice(0, 3);
  const education = (content.education ?? []).slice(0, 3);
  const summary = words(content.summary || content.objective || "");

  const parts = {
    summary: summary && (
      <Part key="summary" title="Summary" accent={accent}>
        <p>{summary}</p>
      </Part>
    ),
    experience: jobs.length > 0 && (
      <Part key="experience" title="Experience" accent={accent}>
        {jobs.map((job, i) => (
          <div key={i} className="mb-[1.6cqw]">
            <p className="font-bold text-[#18181b]">{[job.title, job.company].filter(Boolean).join(", ")}</p>
            <ul className="list-disc pl-[3.2cqw]">
              {(job.bullets ?? []).slice(0, 5).map((b, n) => (
                <li key={n}>{words(b)}</li>
              ))}
            </ul>
          </div>
        ))}
      </Part>
    ),
    projects: projects.length > 0 && (
      <Part key="projects" title="Projects" accent={accent}>
        {projects.map((p, i) => (
          <div key={i} className="mb-[1.6cqw]">
            <p className="font-bold text-[#18181b]">{p.name}</p>
            <ul className="list-disc pl-[3.2cqw]">
              {(p.bullets ?? []).slice(0, 3).map((b, n) => (
                <li key={n}>{words(b)}</li>
              ))}
            </ul>
          </div>
        ))}
      </Part>
    ),
    skills: skills.length > 0 && (
      <Part key="skills" title="Skills" accent={accent}>
        <p>{skills.join(", ")}</p>
      </Part>
    ),
    education: education.length > 0 && (
      <Part key="education" title="Education" accent={accent}>
        {education.map((e, i) => (
          <p key={i}>{[e.degree, e.institution].filter(Boolean).join(", ")}</p>
        ))}
      </Part>
    ),
  };
  const order: (keyof typeof parts)[] =
    setOfTemplate(resume.template_id) === "student"
      ? ["summary", "education", "experience", "projects", "skills"]
      : look.skillsFirst
        ? ["summary", "skills", "experience", "projects", "education"]
        : ["summary", "experience", "projects", "education", "skills"];
  const blank = order.every((k) => !parts[k]);

  return (
    <div
      aria-hidden
      className={`@container relative w-full select-none overflow-hidden rounded-[3px] bg-white ${
        resume.page_size === "Letter" ? "aspect-[8.5/11]" : "aspect-[210/297]"
      } ${className}`}
    >
      <div
        className={`absolute inset-0 overflow-hidden text-[2.45cqw] leading-[1.42] text-[#44444a] [overflow-wrap:anywhere]`}
        style={{ fontFamily }}
      >
        <header
          className={`px-[7cqw] pb-[2cqw] pt-[6cqw] ${look.centre ? "text-center" : ""} ${look.band ? "pb-[3.5cqw]! text-white" : ""}`}
          style={look.band ? { background: accent } : undefined}
        >
          {contact.name?.trim() ? (
            <p
              className={`text-[5.6cqw] font-bold leading-tight ${look.caps ? "uppercase" : ""} ${look.band ? "" : "text-[#18181b]"}`}
            >
              {contact.name}
            </p>
          ) : (
            <Line w="46%" h="3.4cqw" dark centre={look.centre} />
          )}
          {content.headline && <p className="mt-[0.4cqw] text-[2.8cqw]">{words(content.headline)}</p>}
          {reach && <p className={`truncate text-[2.1cqw] ${look.band ? "opacity-85" : ""}`}>{reach}</p>}
        </header>
        <div className="flex flex-col gap-[2.2cqw] px-[7cqw] pt-[1.4cqw]">
          {blank
            ? [0, 1, 2].map((n) => (
                <div key={n} className="flex flex-col gap-[2cqw] pb-[3cqw]">
                  <Line w="24%" h="2.4cqw" dark />
                  <Line w="100%" />
                  <Line w="92%" />
                  <Line w="68%" />
                </div>
              ))
            : order.map((k) => parts[k])}
        </div>
      </div>
      {/* The page runs on below the cut. */}
      <div className="absolute inset-x-0 bottom-0 h-[12%] bg-linear-to-t from-white to-transparent" />
    </div>
  );
}

function Part({ title, accent, children }: { title: string; accent: string; children: React.ReactNode }) {
  return (
    <section>
      <p
        className="mb-[0.8cqw] border-b pb-[0.3cqw] text-[2.5cqw] font-bold uppercase tracking-[0.04em]"
        style={{ color: accent, borderColor: accent }}
      >
        {title}
      </p>
      {children}
    </section>
  );
}

const Line = ({ w, h = "1.5cqw", dark, centre }: { w: string; h?: string; dark?: boolean; centre?: boolean }) => (
  <span
    className={`block rounded-full ${dark ? "bg-[#c9c9d4]" : "bg-[#e9e9ef]"} ${centre ? "mx-auto" : ""}`}
    style={{ width: w, height: h }}
  />
);
