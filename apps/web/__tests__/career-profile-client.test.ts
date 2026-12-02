import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import type { MiscPoint } from "@/lib/misc-points";

// Chainable Supabase query double: .select()/.eq()/.upsert() return `this`,
// .maybeSingle()/.single() resolve the configured result, and the object
// itself is thenable so `await sb.from(...).upsert(...)` (no .select())
// also resolves it — matching how setProfileMasterResume calls it.
class FakeQuery implements PromiseLike<{ data: unknown; error: unknown }> {
  constructor(private result: { data: unknown; error: unknown }) {}
  select() { return this; }
  eq() { return this; }
  upsert(payload: unknown, opts: unknown) {
    upsertCalls.push({ payload, opts });
    return this;
  }
  update(payload: unknown) {
    updateCalls.push(payload);
    return this;
  }
  maybeSingle() { return Promise.resolve(this.result); }
  single() { return Promise.resolve(this.result); }
  then<TResult1, TResult2 = never>(
    onfulfilled?: ((value: { data: unknown; error: unknown }) => TResult1 | PromiseLike<TResult1>) | null
  ): PromiseLike<TResult1 | TResult2> {
    return Promise.resolve(this.result).then(onfulfilled as any) as PromiseLike<TResult1 | TResult2>;
  }
}

let queryResult: { data: unknown; error: unknown } = { data: null, error: null };
let upsertCalls: Array<{ payload: unknown; opts: unknown }> = [];
let updateCalls: unknown[] = [];
const getUserMock = vi.fn();

vi.mock("@/lib/supabase", () => ({
  createBrowserClient: () => ({
    auth: { getUser: getUserMock },
    from: () => new FakeQuery(queryResult),
  }),
}));

import {
  getCareerProfile,
  upsertCareerProfile,
  appendMiscPoints,
  fileUnplacedPoints,
  setMiscPoints,
  NoProfileError,
  MiscUnavailableError,
  setProfileMasterResume,
  profileToResumeContent,
  resumeContentToCareerProfileInput,
  inferExpType,
  sameCompany,
  formatRoleDuration,
  formatCompanyTotalDuration,
  blankExperienceEntry,
  insertRoleAfter,
  moveExperience,
  withDegreeField,
  type CareerProfile,
  type ExperienceEntry,
} from "../lib/career-profile-client";

const SAMPLE_PROFILE: CareerProfile = {
  user_id: "user-1",
  master_resume_id: null,
  contact: { name: "Jane Doe", email: "jane@example.com" },
  experience: [
    {
      id: "e1",
      type: "internship",
      company: "Acme",
      title: "SWE Intern",
      location: "Boston, MA",
      start: "2024-06",
      end: "2024-08",
      current: false,
      responsibilities: "Built things",
      achievements: "Shipped a feature",
      projects: "",
      impact: "",
    },
  ],
  projects: [
    {
      id: "p1",
      name: "Campus Marketplace",
      techStack: "React, Supabase",
      link: "https://github.com/jane/campus-marketplace",
      start: "2024-01",
      end: "2024-05",
      description: "Built a full-stack listings app; Reached 200 active users",
    },
  ],
  education: [
    { id: "ed1", institution: "MIT", degree: "BSc", field: "CS", year: "2025" },
  ],
  skills: ["React", "Python"],
  certifications: [{ id: "c1", name: "AWS SAA", issuer: "AWS", year: "2025" }],
  headline: "Aspiring SWE",
  role_status: "student",
  photo_url: null,
  photo_path: null,
  created_at: "2026-01-01T00:00:00Z",
  updated_at: "2026-01-01T00:00:00Z",
};

describe("career-profile-client", () => {
  beforeEach(() => {
    getUserMock.mockReset();
    getUserMock.mockResolvedValue({ data: { user: { id: "user-1" } } });
    queryResult = { data: null, error: null };
    upsertCalls = [];
    updateCalls = [];
  });

  describe("getCareerProfile", () => {
    it("returns the profile row when one exists", async () => {
      queryResult = { data: SAMPLE_PROFILE, error: null };
      const result = await getCareerProfile();
      expect(result).toEqual(SAMPLE_PROFILE);
    });

    it("returns null when no profile row exists yet", async () => {
      queryResult = { data: null, error: null };
      const result = await getCareerProfile();
      expect(result).toBeNull();
    });

    it("throws when the query errors", async () => {
      queryResult = { data: null, error: { message: "boom" } };
      await expect(getCareerProfile()).rejects.toThrow("boom");
    });

    it("throws Not authenticated when there is no user", async () => {
      getUserMock.mockResolvedValue({ data: { user: null } });
      await expect(getCareerProfile()).rejects.toThrow("Not authenticated");
    });
  });

  describe("upsertCareerProfile", () => {
    it("upserts with the current user id merged in and returns the row", async () => {
      queryResult = { data: SAMPLE_PROFILE, error: null };
      const { user_id: _uid, created_at: _c, updated_at: _u, ...input } = SAMPLE_PROFILE;
      const result = await upsertCareerProfile(input);
      expect(result).toEqual(SAMPLE_PROFILE);
      expect(upsertCalls[0].payload).toMatchObject({ user_id: "user-1" });
      expect(upsertCalls[0].opts).toEqual({ onConflict: "user_id" });
    });

    it("saves the phone in its standard form, however it was typed", async () => {
      queryResult = { data: SAMPLE_PROFILE, error: null };
      const { user_id: _uid, created_at: _c, updated_at: _u, ...input } = SAMPLE_PROFILE;
      await upsertCareerProfile({ ...input, contact: { ...input.contact, phone: "(+91)-9966009727" } });
      expect((upsertCalls[0].payload as any).contact.phone).toBe("+91 99660 09727");
    });

    it("saves keyboard text: no curly quotes, long dashes or odd spaces", async () => {
      queryResult = { data: SAMPLE_PROFILE, error: null };
      const { user_id: _uid, created_at: _c, updated_at: _u, ...input } = SAMPLE_PROFILE;
      await upsertCareerProfile({
        ...input,
        headline: "Engineer\u00a0\u2014 \u201cPayments\u201d",
        experience: [{ ...SAMPLE_PROFILE.experience[0], responsibilities: "Owned Jane\u2019s rollout\u2026" }],
      });
      const row = upsertCalls[0].payload as any;
      expect(row.headline).toBe('Engineer - "Payments"');
      expect(row.experience[0].responsibilities).toBe("Owned Jane's rollout...");
    });

    it("reads a profile saved before that as keyboard text", async () => {
      queryResult = { data: { ...SAMPLE_PROFILE, headline: "Aspiring\u00a0SWE \u2192 SRE" }, error: null };
      expect((await getCareerProfile())!.headline).toBe("Aspiring SWE -> SRE");
    });

    it("keeps Miscellaneous points as keyboard text", async () => {
      queryResult = { data: SAMPLE_PROFILE, error: null };
      await setMiscPoints([{ id: "m1", text: "Won the \u201cbest demo\u201d award" } as never]);
      expect((updateCalls[0] as any).miscellaneous[0].text).toBe('Won the "best demo" award');
    });

    it("forwards photo_url and photo_path in the upsert payload", async () => {
      getUserMock.mockResolvedValue({ data: { user: { id: "user-1" } } });
      queryResult = { data: { user_id: "user-1" }, error: null };
      upsertCalls = [];

      await upsertCareerProfile({
        master_resume_id: null,
        contact: { name: "Jane", email: "j@x.com" },
        headline: null,
        experience: [],
        projects: [],
        education: [],
        skills: [],
        certifications: [],
        role_status: null,
        photo_url: "https://sb.example/avatars/user-1/profile.png",
        photo_path: "user-1/profile.png",
      });

      expect(upsertCalls[0].payload).toMatchObject({
        user_id: "user-1",
        photo_url: "https://sb.example/avatars/user-1/profile.png",
        photo_path: "user-1/profile.png",
      });
    });
  });

  describe("Miscellaneous", () => {
    const point = (id: string) => ({
      id, text: `Point ${id}`, section: "awards" as const, created_at: "2026-10-08T00:00:00Z",
    });

    it("never sends miscellaneous with the main profile save, even from a whole loaded profile", async () => {
      queryResult = { data: SAMPLE_PROFILE, error: null };
      const { user_id: _uid, created_at: _c, updated_at: _u, ...input } = {
        ...SAMPLE_PROFILE, miscellaneous: [point("stale")],
      };
      await upsertCareerProfile(input);
      expect(upsertCalls[0].payload).not.toHaveProperty("miscellaneous");
    });

    it("appends to the points already saved and writes only that column", async () => {
      queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: [point("a")] }, error: null };
      await appendMiscPoints([point("b")]);
      expect(updateCalls).toEqual([{ miscellaneous: [point("a"), point("b")] }]);
      expect(upsertCalls).toEqual([]);
    });

    it("refuses when there is no profile row yet", async () => {
      queryResult = { data: null, error: null };
      await expect(appendMiscPoints([point("a")])).rejects.toBeInstanceOf(NoProfileError);
      expect(updateCalls).toEqual([]);
    });

    it("refuses when the database has no miscellaneous column yet", async () => {
      queryResult = { data: SAMPLE_PROFILE, error: null };
      await expect(appendMiscPoints([point("a")])).rejects.toBeInstanceOf(MiscUnavailableError);
      expect(updateCalls).toEqual([]);
    });

    it("refuses rather than dropping points past the 50 cap", async () => {
      const full = Array.from({ length: 50 }, (_, i) => point(String(i)));
      queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: full }, error: null };
      await expect(appendMiscPoints([point("x")])).rejects.toThrow(/at most 50/);
      expect(updateCalls).toEqual([]);
    });

    describe("an upload's loose points", () => {
      const duties = [{ heading: "Roles and Responsibilities", points: ["Monitored SOC alerts.", "Point a", " "] }];

      it("files them under their heading, skipping any already there", async () => {
        queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: [point("a")] }, error: null };
        await fileUnplacedPoints(duties);
        expect(updateCalls).toHaveLength(1);
        const [kept, added] = (updateCalls[0] as { miscellaneous: MiscPoint[] }).miscellaneous;
        expect(kept).toEqual(point("a"));
        expect(added).toMatchObject({ text: "Monitored SOC alerts.", section: "miscellaneous", heading: "Roles and Responsibilities" });
        expect((updateCalls[0] as { miscellaneous: MiscPoint[] }).miscellaneous).toHaveLength(2);
      });

      it("adds what fits under the 50 cap", async () => {
        const most = Array.from({ length: 49 }, (_, i) => point(String(i)));
        queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: most }, error: null };
        await fileUnplacedPoints([{ heading: "Roles and Responsibilities", points: ["One.", "Two."] }]);
        expect((updateCalls[0] as { miscellaneous: MiscPoint[] }).miscellaneous).toHaveLength(50);
      });

      it("does nothing with no points, no profile, or no Miscellaneous column", async () => {
        expect(await fileUnplacedPoints(undefined)).toBeNull();
        expect(await fileUnplacedPoints([])).toBeNull();
        queryResult = { data: null, error: null };
        expect(await fileUnplacedPoints(duties)).toBeNull();
        queryResult = { data: SAMPLE_PROFILE, error: null };
        expect(await fileUnplacedPoints(duties)).toBeNull();
        expect(updateCalls).toEqual([]);
      });

      it("on a replace, the previous résumé's points go bar those kept; notes and filed points stay", async () => {
        const old1 = { ...point("Old duty."), heading: "Key Responsibilities" };
        const old2 = { ...point("Other duty."), heading: "Key Responsibilities" };
        const filed = { ...point("Filed duty."), section: "experience" } as MiscPoint;
        queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: [old1, old2, point("Mine."), filed] }, error: null };
        await fileUnplacedPoints(duties, { replace: true, keep: [old2.id] });
        const saved = (updateCalls[0] as { miscellaneous: MiscPoint[] }).miscellaneous;
        expect(saved.map((p) => p.text))
          .toEqual(["Point Other duty.", "Point Mine.", "Point Filed duty.", "Monitored SOC alerts.", "Point a"]);
      });

      it("without a replace, adds and removes nothing else", async () => {
        const old = { ...point("Old duty."), heading: "Key Responsibilities" };
        queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: [old] }, error: null };
        await fileUnplacedPoints([{ heading: "Duties", points: ["New."] }]);
        expect((updateCalls[0] as { miscellaneous: MiscPoint[] }).miscellaneous.map((p) => p.text))
          .toEqual(["Point Old duty.", "New."]);
      });

      it("on a replace with no new points, still removes the previous résumé's", async () => {
        const old = { ...point("Old duty."), heading: "Key Responsibilities" };
        queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: [old, point("Mine.")] }, error: null };
        await fileUnplacedPoints([], { replace: true });
        expect((updateCalls[0] as { miscellaneous: MiscPoint[] }).miscellaneous.map((p) => p.text)).toEqual(["Point Mine."]);
      });

      it("on a replace with nothing to remove or add, saves nothing", async () => {
        queryResult = { data: { ...SAMPLE_PROFILE, miscellaneous: [point("Mine.")] }, error: null };
        expect(await fileUnplacedPoints([], { replace: true })).toBeNull();
        expect(updateCalls).toEqual([]);
      });
    });
  });

  describe("setProfileMasterResume", () => {
    it("upserts just the master_resume_id", async () => {
      queryResult = { data: null, error: null };
      await setProfileMasterResume("resume-42");
      expect(upsertCalls[0].payload).toEqual({ user_id: "user-1", master_resume_id: "resume-42" });
    });

    it("throws on error", async () => {
      queryResult = { data: null, error: { message: "db down" } };
      await expect(setProfileMasterResume("resume-42")).rejects.toThrow("db down");
    });
  });

  describe("profileToResumeContent", () => {
    // A standard résumé: the company as it is (the title says "Intern"),
    // and plain points with no "Responsibilities:" label in front.
    it("maps experience as a standard résumé shows it", () => {
      const result = profileToResumeContent(SAMPLE_PROFILE) as any;
      expect(result.experience[0].company).toBe("Acme");
      expect(result.experience[0].title).toBe("SWE Intern");
      expect(result.experience[0].end).toBe("2024-08");
      expect(result.experience[0].bullets).toEqual(["Built things", "Shipped a feature"]);
    });

    it("says an internship in the title, once", () => {
      const intern = (title: string) =>
        (profileToResumeContent({ ...SAMPLE_PROFILE, experience: [{ ...SAMPLE_PROFILE.experience[0], title }] }) as any).experience[0];
      expect(intern("Software Engineer").title).toBe("Software Engineer Intern");
      expect(intern("Data Science Intern").title).toBe("Data Science Intern");
      expect(intern("Summer Internship").title).toBe("Summer Internship");
      expect(intern("").title).toBe("Intern");
      const fullTime = { ...SAMPLE_PROFILE, experience: [{ ...SAMPLE_PROFILE.experience[0], type: "full-time" as const, title: "Engineer" }] };
      expect((profileToResumeContent(fullTime) as any).experience[0].title).toBe("Engineer");
    });

    it("makes one point per item in a box, without labels or typed bullet marks", async () => {
      const { resumePoints } = await import("../lib/career-profile-client");
      expect(resumePoints("Built the API; Mentored two juniors")).toEqual(["Built the API", "Mentored two juniors"]);
      expect(resumePoints("• Built the API\n- Cut costs 20%\n\n3. Led the launch")).toEqual(["Built the API", "Cut costs 20%", "Led the launch"]);
      // A semicolon inside a point without a space after it stays.
      expect(resumePoints("Owned A;B testing")).toEqual(["Owned A;B testing"]);
      expect(resumePoints("  ")).toEqual([]);
      expect(resumePoints(undefined)).toEqual([]);
    });

    it("reads a box of lines line by line, so a point keeps its own semicolon", async () => {
      const { resumePoints } = await import("../lib/career-profile-client");
      expect(resumePoints("• Built the API; cut latency 40%\n• Mentored two juniors"))
        .toEqual(["Built the API; cut latency 40%", "Mentored two juniors"]);
      expect(resumePoints("• Built the API; cut latency 40%")).toEqual(["Built the API; cut latency 40%"]);
      // A bullet left with nothing after it is no point.
      expect(resumePoints("• Built the API\n• \n•")).toEqual(["Built the API"]);
    });

    it("shows a box saved as \"a; b\" one point per line, as the résumé prints it", async () => {
      const { asPointLines, pointLines } = await import("../lib/career-profile-client");
      expect(asPointLines("Built the API; Mentored two juniors")).toBe("• Built the API\n• Mentored two juniors");
      expect(asPointLines("• Built the API\n• Mentored")).toBe("• Built the API\n• Mentored");
      expect(asPointLines("")).toBe("");
      // An upload's points go in one per line, each whole.
      expect(pointLines(["Built the API; cut latency 40%", "- Mentored two juniors", " "]))
        .toBe("• Built the API; cut latency 40%\n• Mentored two juniors");
    });

    it("prints a project's points from its box, a point's semicolon kept", () => {
      const result = profileToResumeContent({
        ...SAMPLE_PROFILE,
        projects: [{ id: "p", name: "Market", techStack: "", link: "", liveLink: "", start: "", end: "",
          description: "• Built listings for 200+ students; launched in a week\n• Added real-time chat" }],
      } as any) as any;
      expect(result.projects[0].bullets).toEqual(["Built listings for 200+ students; launched in a week", "Added real-time chat"]);
    });

    it("marks current roles as Present", () => {
      const profile = {
        ...SAMPLE_PROFILE,
        experience: [{ ...SAMPLE_PROFILE.experience[0], current: true }],
      };
      const result = profileToResumeContent(profile) as any;
      expect(result.experience[0].end).toBe("Present");
    });

    it("maps education and certifications", () => {
      const result = profileToResumeContent(SAMPLE_PROFILE) as any;
      expect(result.education[0]).toEqual({ institution: "MIT", degree: "BSc in CS", year: "2025" });
      expect(result.certifications).toEqual(["AWS SAA - AWS (2025)"]);
    });

    // The templates print honors after the year and GPA; a blank one stays
    // off the résumé so no separator prints with nothing after it.
    it("carries an education's honors onto the résumé, and leaves a blank one off", () => {
      const withHonors = profileToResumeContent({
        ...SAMPLE_PROFILE,
        education: [
          { id: "ed1", institution: "MIT", degree: "BSc", field: "CS", year: "2025", gpa: "3.9/4.0", honors: "  Summa Cum Laude " },
          { id: "ed2", institution: "MIT", degree: "MSc", field: "", year: "2026", honors: "  " },
        ],
      }) as any;
      expect(withHonors.education[0]).toEqual({
        institution: "MIT", degree: "BSc in CS", year: "2025", gpa: "3.9/4.0", honors: "Summa Cum Laude",
      });
      expect("honors" in withHonors.education[1]).toBe(false);
    });

    it("maps projects, splitting the description into bullets", () => {
      const result = profileToResumeContent(SAMPLE_PROFILE) as any;
      expect(result.projects[0]).toEqual({
        name: "Campus Marketplace",
        tech_stack: "React, Supabase",
        link: "https://github.com/jane/campus-marketplace",
        start: "2024-01",
        end: "2024-05",
        bullets: ["Built a full-stack listings app", "Reached 200 active users"],
      });
    });

    it("omits empty project fields rather than emitting empty strings", () => {
      const profile = {
        ...SAMPLE_PROFILE,
        projects: [{ id: "p2", name: "Solo Script", techStack: "", link: "", start: "", end: "", description: "" }],
      };
      const result = profileToResumeContent(profile) as any;
      expect(result.projects[0]).toEqual({
        name: "Solo Script",
        tech_stack: undefined,
        link: undefined,
        start: undefined,
        end: undefined,
        bullets: [],
      });
    });
  });

  describe("inferExpType", () => {
    it("detects 'Intern' as a whole word in the title", () => {
      expect(inferExpType("Talent Acquisition Intern", "K12 Techno Services")).toBe("internship");
    });

    it("detects 'Internship' as a whole word in the title", () => {
      expect(inferExpType("Software Engineering Internship", "Acme")).toBe("internship");
    });

    it("detects intern mentioned in the company instead of the title", () => {
      expect(inferExpType("Analyst", "Acme Internship Program")).toBe("internship");
    });

    it("is case-insensitive", () => {
      expect(inferExpType("INTERN", "Acme")).toBe("internship");
    });

    it("does not false-positive on 'International' containing 'intern' as a substring", () => {
      expect(inferExpType("International Business Analyst", "Acme")).toBe("full-time");
    });

    it("defaults to full-time when neither title nor company mentions intern", () => {
      expect(inferExpType("Software Engineer", "Acme")).toBe("full-time");
    });
  });

  describe("resumeContentToCareerProfileInput", () => {
    it("infers internship type from an uploaded resume's parsed job title", () => {
      const result = resumeContentToCareerProfileInput(
        {
          contact: { name: "Jane Doe", email: "jane@example.com" },
          experience: [
            { company: "K12 Techno Services", title: "Talent Acquisition Intern", start: "Apr 2022", end: "Jun 2022", bullets: [] },
            { company: "Acme Corp", title: "Senior Engineer", start: "Jan 2022", bullets: [] },
          ],
          education: [],
          skills: [],
        } as any,
        null
      );
      expect(result.experience[0].type).toBe("internship");
      expect(result.experience[1].type).toBe("full-time");
    });

    it("carries the headline and personal website in from a parsed résumé", () => {
      const result = resumeContentToCareerProfileInput(
        {
          contact: { name: "Jane Doe", email: "jane@example.com", website: "https://jane.dev" },
          headline: "Supply Chain Analyst | SAP",
          experience: [], education: [], skills: [],
        } as any,
        null
      );
      expect(result.contact.website).toBe("https://jane.dev");
      expect(result.headline).toBe("Supply Chain Analyst | SAP");
    });

    // Both mappings rebuild each entry field by field, so anything they do
    // not name is dropped the first time a résumé passes through the profile.
    it("carries the role location in from a résumé", () => {
      const result = resumeContentToCareerProfileInput(
        {
          contact: { name: "Jane Doe", email: "jane@example.com" },
          experience: [
            { company: "Acme", title: "Engineer", location: "Berlin, DE", start: "2022", bullets: [] },
            { company: "Beta", title: "Analyst", start: "2020", end: "2022", bullets: [] },
          ],
          education: [],
          skills: [],
        } as any,
        null
      );
      expect(result.experience[0].location).toBe("Berlin, DE");
      // Absent upstream becomes blank here, not undefined — the form binds to it.
      expect(result.experience[1].location).toBe("");
    });
  });

  describe("the education honors round trip", () => {
    it("survives résumé -> profile -> résumé", () => {
      const content = {
        contact: { name: "Jane Doe", email: "jane@example.com" },
        experience: [],
        education: [{ institution: "GITAM", degree: "B.Tech", year: "2019", gpa: "8.6/10", honors: "First Class with Distinction" }],
        skills: [],
      } as any;
      const profile = resumeContentToCareerProfileInput(content, null) as any;
      expect(profile.education[0].honors).toBe("First Class with Distinction");
      const back = profileToResumeContent(profile) as any;
      expect(back.education[0]).toMatchObject({ gpa: "8.6/10", honors: "First Class with Distinction" });
    });
  });

  describe("the role location round trip", () => {
    it("survives résumé -> profile -> résumé", () => {
      const content = {
        contact: { name: "Jane Doe", email: "jane@example.com" },
        experience: [
          { company: "Acme", title: "Engineer", location: "Berlin, DE", start: "2022", bullets: ["Did a thing."] },
        ],
        education: [],
        skills: [],
      } as any;
      const back = profileToResumeContent(
        resumeContentToCareerProfileInput(content, null)
      ) as any;
      expect(back.experience[0].location).toBe("Berlin, DE");
    });

    it("leaves the key off entirely when the profile has no location", () => {
      // The templates render a separator whenever the key is truthy, so a
      // blank string would print a middot with nothing after it.
      const back = profileToResumeContent({
        ...SAMPLE_PROFILE,
        experience: [{ ...SAMPLE_PROFILE.experience[0], location: "   " }],
      } as any) as any;
      expect("location" in back.experience[0]).toBe(false);
    });

    it("trims a location the user padded", () => {
      const back = profileToResumeContent({
        ...SAMPLE_PROFILE,
        experience: [{ ...SAMPLE_PROFILE.experience[0], location: "  Boston, MA  " }],
      } as any) as any;
      expect(back.experience[0].location).toBe("Boston, MA");
    });
  });

  describe("the project links round trip", () => {
    it("keeps both links and their labels through résumé -> profile -> résumé", () => {
      const content = {
        contact: { name: "Jane Doe", email: "jane@example.com" },
        experience: [],
        projects: [{
          name: "OdTect", link: "https://github.com/j/o", link_label: "GitHub",
          live_link: "https://odtect.app", live_link_label: "Live", bullets: [],
        }],
        education: [],
        skills: [],
      } as any;
      const back = profileToResumeContent(
        resumeContentToCareerProfileInput(content, null)
      ) as any;
      expect(back.projects[0]).toMatchObject({
        link: "https://github.com/j/o", link_label: "GitHub",
        live_link: "https://odtect.app", live_link_label: "Live",
      });
    });

    it("drops a label whose link was cleared", () => {
      const back = profileToResumeContent({
        ...SAMPLE_PROFILE,
        projects: [{ ...SAMPLE_PROFILE.projects[0], link: "", linkLabel: "GitHub", liveLink: "", liveLinkLabel: "Live" }],
      } as any) as any;
      expect(back.projects[0].link_label).toBeUndefined();
      expect(back.projects[0].live_link).toBeUndefined();
      expect(back.projects[0].live_link_label).toBeUndefined();
    });
  });

  describe("sameCompany", () => {
    it("matches identical company names", () => {
      expect(sameCompany("Acme Corp", "Acme Corp")).toBe(true);
    });

    it("is case and whitespace insensitive", () => {
      expect(sameCompany("Acme Corp", " acme corp ")).toBe(true);
    });

    it("does not match different companies", () => {
      expect(sameCompany("Acme Corp", "Beta Inc")).toBe(false);
    });

    it("blank/missing company never matches anything, even itself", () => {
      expect(sameCompany("", "")).toBe(false);
      expect(sameCompany(undefined, undefined)).toBe(false);
      expect(sameCompany("Acme Corp", "")).toBe(false);
    });
  });

  describe("formatRoleDuration", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-15"));
    });
    afterEach(() => vi.useRealTimers());

    it("computes years and months for a Month YYYY range", () => {
      expect(formatRoleDuration("Jan 2022", "Dec 2022", false)).toBe("1 yr");
    });

    it("computes a mixed years+months duration", () => {
      expect(formatRoleDuration("Jan 2020", "Mar 2022", false)).toBe("2 yrs 3 mos");
    });

    it("treats current=true as running through today", () => {
      // Jan 2026 -> Jun 2026 (system time) inclusive = 6 months
      expect(formatRoleDuration("Jan 2026", undefined, true)).toBe("6 mos");
    });

    it("treats a literal 'Present' end string as current even without the toggle", () => {
      expect(formatRoleDuration("Jan 2026", "Present", false)).toBe("6 mos");
    });

    it("accepts bare-year dates, treating a year-only value as January of that year", () => {
      // "2020" -> "2022" = Jan 2020 through Jan 2022 inclusive = 25 months.
      expect(formatRoleDuration("2020", "2022", false)).toBe("2 yrs 1 mo");
    });

    it("returns null for unparseable dates rather than guessing", () => {
      expect(formatRoleDuration("Sometime last year", "Dec 2022", false)).toBeNull();
      expect(formatRoleDuration("Jan 2022", "TBD", false)).toBeNull();
    });

    it("returns null for a malformed inverted range (end before start)", () => {
      expect(formatRoleDuration("Dec 2022", "Jan 2022", false)).toBeNull();
    });

    it("returns null when start is missing", () => {
      expect(formatRoleDuration(undefined, "Dec 2022", false)).toBeNull();
    });
  });

  describe("formatCompanyTotalDuration", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-06-15"));
    });
    afterEach(() => vi.useRealTimers());

    it("spans from the earliest role's start to the latest role's end", () => {
      const roles = [
        { start: "Jan 2023", end: "Present", current: true },
        { start: "Jun 2020", end: "Dec 2022", current: false },
      ];
      // Jun 2020 -> Jun 2026 inclusive = 73 months = 6 yrs 1 mo
      expect(formatCompanyTotalDuration(roles)).toBe("6 yrs 1 mo");
    });

    it("does not use a role order dependency — earliest/latest are found regardless of list order", () => {
      const roles = [
        { start: "Jun 2020", end: "Dec 2022" },
        { start: "Jan 2023", end: "Dec 2023" },
      ];
      expect(formatCompanyTotalDuration(roles)).toBe(formatCompanyTotalDuration([...roles].reverse()));
    });

    it("returns null for an empty group", () => {
      expect(formatCompanyTotalDuration([])).toBeNull();
    });

    it("returns null when no role's dates are parseable", () => {
      expect(formatCompanyTotalDuration([{ start: "unknown", end: "unknown" }])).toBeNull();
    });
  });

  describe("blankExperienceEntry", () => {
    it("returns an all-empty full-time entry with a unique id", () => {
      const a = blankExperienceEntry();
      const b = blankExperienceEntry();
      expect(a.company).toBe("");
      expect(a.title).toBe("");
      expect(a.start).toBe("");
      expect(a.end).toBe("");
      expect(a.current).toBe(false);
      expect(a.responsibilities).toBe("");
      expect(a.achievements).toBe("");
      expect(a.projects).toBe("");
      expect(a.impact).toBe("");
      expect(a.type).toBe("full-time");
      expect(a.id).toBeTruthy();
      expect(a.id).not.toBe(b.id);
    });

    it("applies overrides", () => {
      const e = blankExperienceEntry({ company: "Acme Corp", type: "internship" });
      expect(e.company).toBe("Acme Corp");
      expect(e.type).toBe("internship");
      expect(e.title).toBe(""); // untouched fields stay blank
    });
  });

  describe("insertRoleAfter", () => {
    const list = (): ExperienceEntry[] => [
      blankExperienceEntry({ id: "a", company: "Acme Corp", type: "internship", title: "Senior Engineer" }),
      blankExperienceEntry({ id: "b", company: "Beta Inc", title: "Engineer" }),
    ];

    it("inserts a new entry immediately after the given index", () => {
      const out = insertRoleAfter(list(), 0);
      expect(out.map((e) => e.id).slice(0, 1)).toEqual(["a"]);
      expect(out[2].id).toBe("b");
      expect(out).toHaveLength(3);
    });

    it("prefills the new entry's company and type from the entry at that index", () => {
      const out = insertRoleAfter(list(), 0);
      expect(out[1].company).toBe("Acme Corp");
      expect(out[1].type).toBe("internship");
      expect(out[1].title).toBe(""); // but not the title — it's a different role
      expect(out[1].id).not.toBe("a");
    });

    it("appends at the end when index is the last entry", () => {
      const out = insertRoleAfter(list(), 1);
      expect(out).toHaveLength(3);
      expect(out[2].company).toBe("Beta Inc");
    });

    it("does not mutate the input list", () => {
      const input = list();
      const copy = JSON.parse(JSON.stringify(input));
      insertRoleAfter(input, 0);
      expect(input).toEqual(copy);
    });

    it("returns an unchanged copy for an out-of-range index", () => {
      expect(insertRoleAfter(list(), 5)).toHaveLength(2);
      expect(insertRoleAfter(list(), -1)).toHaveLength(2);
    });
  });

  describe("moveExperience", () => {
    const list = (): ExperienceEntry[] => [
      blankExperienceEntry({ id: "a" }),
      blankExperienceEntry({ id: "b" }),
      blankExperienceEntry({ id: "c" }),
    ];

    it("moves an entry up (swaps with the previous)", () => {
      expect(moveExperience(list(), 1, "up").map((e) => e.id)).toEqual(["b", "a", "c"]);
    });

    it("moves an entry down (swaps with the next)", () => {
      expect(moveExperience(list(), 1, "down").map((e) => e.id)).toEqual(["a", "c", "b"]);
    });

    it("is a no-op at the top boundary", () => {
      expect(moveExperience(list(), 0, "up").map((e) => e.id)).toEqual(["a", "b", "c"]);
    });

    it("is a no-op at the bottom boundary", () => {
      expect(moveExperience(list(), 2, "down").map((e) => e.id)).toEqual(["a", "b", "c"]);
    });

    it("does not mutate the input list", () => {
      const input = list();
      const copy = JSON.parse(JSON.stringify(input));
      moveExperience(input, 1, "up");
      expect(input).toEqual(copy);
    });

    it("returns an unchanged copy for an invalid index", () => {
      expect(moveExperience(list(), 9, "up").map((e) => e.id)).toEqual(["a", "b", "c"]);
    });
  });
});

describe("withDegreeField — Field of Study is part of the degree now", () => {
  const edu = (degree: string, field?: string) => ({ id: "e", institution: "MIT", degree, year: "2025", ...(field !== undefined ? { field } : {}) });

  it("reads an old field into the degree, as résumés print it", () => {
    expect(withDegreeField(edu("B.Tech", "Computer Science"))).toEqual({ id: "e", institution: "MIT", degree: "B.Tech in Computer Science", year: "2025" });
  });

  it("doesn't name the field twice, and a field alone becomes the degree", () => {
    expect(withDegreeField(edu("B.Tech in Computer Science", "computer science")).degree).toBe("B.Tech in Computer Science");
    expect(withDegreeField(edu("", "Computer Science")).degree).toBe("Computer Science");
  });

  it("leaves an entry with no field as it is, without the key", () => {
    expect(withDegreeField(edu("MBA", ""))).toEqual({ id: "e", institution: "MIT", degree: "MBA", year: "2025" });
    expect(withDegreeField(edu("MBA"))).toEqual({ id: "e", institution: "MIT", degree: "MBA", year: "2025" });
  });
});

describe("uploadedEnd", () => {
  it("is Present only where the read says so, or a start date is left open", async () => {
    const { uploadedEnd } = await import("@/lib/career-profile-client");
    expect(uploadedEnd({ start: "Jan 2022", end: "Present" })).toEqual({ end: "Present", current: true });
    expect(uploadedEnd({ start: "Jan 2022", end: "" })).toEqual({ end: "Present", current: true });
    expect(uploadedEnd({ start: "Dec 2024", end: "Dec 2024" })).toEqual({ end: "Dec 2024", current: false });
    // No dates printed: not a role held today.
    expect(uploadedEnd({ start: "", end: null })).toEqual({ end: "", current: false });
  });
});
