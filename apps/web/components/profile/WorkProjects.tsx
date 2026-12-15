"use client";
import { useState } from "react";
import { ArrowDown, ArrowUp, CaretDown, Plus, Trash } from "@phosphor-icons/react";
import { SuggestInput } from "@/components/ui/SuggestInput";
import { MonthYearField } from "@/components/ui/MonthYearPicker";
import { blankWorkProject, workToResumeProject, type ExperienceEntry, type WorkProjectEntry } from "@/lib/career-profile-client";
import { allRolePoints, projectLine } from "@/lib/work-projects";
import { inputCls } from "./ProfileFormParts";
import { PointsTextarea } from "./PointsTextarea";

const iconBtn =
  "w-7 h-7 rounded-full flex items-center justify-center text-on-surface-variant hover:bg-primary/10 hover:text-primary disabled:opacity-30 disabled:cursor-not-allowed transition-colors";
const labelCls = "text-caption text-on-surface-variant";

const workProjectsId = (entryId: string) => `exp-projects-${entryId}`;

/**
 * Under the Projects heading: the projects kept inside jobs, which that
 * section doesn't list. Work done for an employer is read into the job it
 * was done at, and an empty Projects section looked like it was lost. Each
 * link opens the job and goes to its projects.
 */
export function ProjectsInJobs({ experiences, onShow }: {
  experiences: ExperienceEntry[];
  onShow: (entryId: string) => void;
}) {
  const jobs = experiences
    .map((e) => ({
      id: e.id,
      title: e.title?.trim(),
      company: e.company?.trim(),
      count: (e.workProjects ?? []).map(workToResumeProject).filter((p) => projectLine(p) || allRolePoints(p).length > 0).length,
    }))
    .filter((j) => j.count > 0);
  if (jobs.length === 0) return null;
  // The company names the job, unless two jobs share it.
  const name = (j: (typeof jobs)[number]) => {
    const shared = jobs.filter((o) => o.company === j.company).length > 1;
    return (shared ? [j.title, j.company].filter(Boolean).join(", ") : j.company || j.title) || "Untitled role";
  };
  const counted = (n: number) => `${n} ${n === 1 ? "project" : "projects"}`;
  const go = (id: string) => {
    onShow(id);
    // After the job has opened.
    requestAnimationFrame(() =>
      document.getElementById(workProjectsId(id))?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  return (
    <div className="flex flex-wrap items-center gap-xs mb-md">
      <span className="text-caption text-on-surface-variant">Listed under Experience:</span>
      {jobs.map((j) => (
        <button key={j.id} type="button" onClick={() => go(j.id)} aria-label={`${name(j)} · ${counted(j.count)}`}
          className="max-w-full flex items-center px-sm py-xs rounded-full text-caption font-semibold text-primary bg-primary/5 hover:bg-primary/10 transition-colors">
          {/* A long name gives way; the count always shows. */}
          <span className="min-w-0 truncate">{name(j)}</span>
          <span className="shrink-0 whitespace-pre"> · {counted(j.count)}</span>
        </button>
      ))}
    </div>
  );
}

/**
 * The projects inside one experience entry on the Profile: one card per
 * client at a services company, or per project anywhere. Every field is
 * optional — a client and a domain matter mostly at services companies.
 * The Profile keeps all of it; a résumé prints the short line (client, or
 * else name · domain · role), the dates and the points.
 */
export function WorkProjects({ entryId, projects, startOpen, onChange }: {
  entryId: string;
  projects: WorkProjectEntry[];
  /** Cards that start open: an upload's, so what was read is in view. */
  startOpen?: ReadonlySet<string>;
  onChange: (projects: WorkProjectEntry[]) => void;
}) {
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const set = (id: string, patch: Partial<WorkProjectEntry>) =>
    onChange(projects.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  const move = (i: number, by: -1 | 1) => {
    const next = [...projects];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    onChange(next);
  };
  const add = () => {
    const p = blankWorkProject();
    setOpen((o) => ({ ...o, [p.id]: true }));
    onChange([...projects, p]);
  };

  return (
    <div id={workProjectsId(entryId)} className="flex flex-col gap-sm scroll-mt-[72px]">
      <div className="flex items-baseline justify-between gap-sm">
        <span className="text-label-sm text-on-surface-variant/90 font-semibold">Projects</span>
        <span className="text-caption text-on-surface-variant text-right">
          Optional - one per client or project
        </span>
      </div>
      {projects.map((p, i) => {
        const id = `${entryId}-project-${p.id}`;
        // A new card opens; a filled one starts folded to its line.
        const asResume = workToResumeProject(p);
        const line = projectLine(asResume);
        const expanded = open[p.id] ?? (startOpen?.has(p.id) || !line);
        const points = asResume.bullets.length;
        // Beside the line on a laptop, under it on a phone, where it left the
        // project's own name a few letters wide.
        const dates = p.start && p.start === p.end ? p.start : `${p.start}${p.start ? " – " : ""}${p.end || (p.start ? "Present" : "")}`;
        return (
          <div key={p.id} className="rounded-xl border border-outline-variant/30 bg-surface-container-low/40">
            <div className="flex items-center gap-xs px-sm py-xs">
              <button type="button" onClick={() => setOpen((o) => ({ ...o, [p.id]: !expanded }))}
                aria-expanded={expanded} aria-controls={`${id}-body`}
                className="flex-1 min-w-0 flex items-center gap-xs text-left py-xs">
                <CaretDown size={14} className={`shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`} />
                <span className="min-w-0 flex flex-col">
                  <span className="truncate text-label-sm font-semibold text-on-surface">{line || `Project ${i + 1}`}</span>
                  {points > 0 && (
                    <span className="text-caption text-on-surface-variant">{points} {points === 1 ? "point" : "points"}</span>
                  )}
                  {dates && <span className="truncate text-caption text-on-surface-variant sm:hidden">{dates}</span>}
                </span>
                {dates && <span className="hidden shrink-0 text-caption text-on-surface-variant sm:inline">{dates}</span>}
              </button>
              <button type="button" onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Move project ${i + 1} up`} className={iconBtn}>
                <ArrowUp size={14} />
              </button>
              <button type="button" onClick={() => move(i, 1)} disabled={i === projects.length - 1} aria-label={`Move project ${i + 1} down`} className={iconBtn}>
                <ArrowDown size={14} />
              </button>
              <button type="button" onClick={() => onChange(projects.filter((x) => x.id !== p.id))}
                aria-label={`Remove project ${i + 1}`} className={`${iconBtn} hover:bg-error/10 hover:text-error`}>
                <Trash size={14} />
              </button>
            </div>
            {expanded && (
              <div id={`${id}-body`} className="grid grid-cols-2 gap-sm px-sm sm:px-md pb-sm sm:pb-md">
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-client`} className={labelCls}>Client</label>
                  <input id={`${id}-client`} value={p.client} onChange={(e) => set(p.id, { client: e.target.value })}
                    placeholder="Barclays, or a leading US bank" className={inputCls} />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-name`} className={labelCls}>Project name</label>
                  <input id={`${id}-name`} value={p.name} onChange={(e) => set(p.id, { name: e.target.value })}
                    placeholder="Payments Hub" className={inputCls} />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-role`} className={labelCls}>Your role</label>
                  <SuggestInput id={`${id}-role`} kind="jobTitle" value={p.role} onValueChange={(role) => set(p.id, { role })}
                    placeholder="Module Lead" className={inputCls} />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-domain`} className={labelCls}>Domain</label>
                  <SuggestInput id={`${id}-domain`} kind="domain" value={p.domain} onValueChange={(domain) => set(p.id, { domain })}
                    placeholder="Banking" className={inputCls} />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-start`} className={labelCls}>Start</label>
                  <MonthYearField id={`${id}-start`} label="Project start" value={p.start}
                    onChange={(start) => set(p.id, { start })} placeholder="Jan 2022" className={inputCls} />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-end`} className={labelCls}>End</label>
                  <MonthYearField id={`${id}-end`} label="Project end" value={p.end} start={p.start} allowPresent
                    onChange={(end) => set(p.id, { end })} placeholder="Present" className={inputCls} />
                </div>
                <div className="col-span-2 flex flex-col gap-xs">
                  <label htmlFor={`${id}-tech`} className={labelCls}>Technologies</label>
                  <SuggestInput id={`${id}-tech`} kind="skill" list value={p.techStack} onValueChange={(techStack) => set(p.id, { techStack })}
                    placeholder="Java, Spring Boot, Kafka" className={inputCls} />
                </div>
                <div className="col-span-2 flex flex-col gap-xs">
                  <label htmlFor={`${id}-resp`} className={labelCls}>Responsibilities</label>
                  <PointsTextarea id={`${id}-resp`} value={p.responsibilities} onChange={(responsibilities) => set(p.id, { responsibilities })}
                    placeholder="• Led the payments module for a team of 12…" />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-ach`} className={labelCls}>Achievements</label>
                  <PointsTextarea id={`${id}-ach`} value={p.achievements} onChange={(achievements) => set(p.id, { achievements })}
                    placeholder="• Shipped settlement v2 a month early…" />
                </div>
                <div className="flex flex-col gap-xs">
                  <label htmlFor={`${id}-impact`} className={labelCls}>Impact</label>
                  <PointsTextarea id={`${id}-impact`} value={p.impact} onChange={(impact) => set(p.id, { impact })}
                    placeholder="• Cut settlement time by 30%…" />
                </div>
              </div>
            )}
          </div>
        );
      })}
      <button type="button" onClick={add}
        className="self-start flex items-center gap-xs px-md py-xs rounded-full text-label-sm font-semibold text-primary bg-primary/5 hover:bg-primary/10 transition-colors">
        <Plus size={14} weight="bold" /> Add project
      </button>
    </div>
  );
}
