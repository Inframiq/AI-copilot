// Career Copilot shared types — canonical source of truth

/** A project inside one experience entry. Every field is optional but the
 *  points: most projects have no client or domain — those matter mainly at
 *  services companies. Name and technologies are kept but not printed. */
export interface WorkProject {
  /** "Barclays", or a description for an NDA client: "a leading US bank". */
  client?: string;
  name?: string;
  /** The candidate's role on this project ("Module Lead"), which can differ
   *  from the designation on the entry. */
  role?: string;
  /** "Banking", "Retail" — recruiters shortlist by domain. */
  domain?: string;
  /** "Jan 2022" (lib/month-year); projects in one role can overlap. */
  start?: string;
  end?: string;
  tech_stack?: string;
  bullets: string[];
}

export interface ResumeContent {
  contact: {
    name: string;
    email: string;
    phone?: string;
    location?: string;
    linkedin?: string;
    github?: string;
    website?: string;
    // What a link shows instead of its URL. Absent or blank shows the URL.
    linkedin_label?: string;
    github_label?: string;
    website_label?: string;
    photo_url?: string;
  };
  headline?: string;
  summary?: string;
  /** How the skills list is laid out, when the résumé groups it ("Tools:
   *  Power BI, SQL"): `skills` is still the list of what is claimed. A skill
   *  in no group prints on a last line, one not in `skills` not at all. */
  skill_groups?: Array<{ name: string; skills: string[] }>;
  objective?: string;
  experience: Array<{
    company: string;
    title: string;
    /** Where the role was based, as it should print: "London, UK",
     *  "Remote", "Austin, TX". Optional — plenty of résumés omit it,
     *  and every template leaves the separator out when it is absent. */
    location?: string;
    start: string;
    end?: string;
    bullets: string[];
    /** The role was read from the job's points (or from nowhere), not its
     *  heading, on upload: shown as a check until it is edited or kept.
     *  Set only by the API's reader (resume_repair.mark_roles_to_check). */
    title_check?: boolean;
    /** Projects inside this role — a services company's client engagements,
     *  or any project the role was made of. Printed under the role's own
     *  points as one line each (client, or else name · domain · role), its
     *  dates and its points; see apps/api/templates/_job_projects.html. */
    projects?: WorkProject[];
  }>;
  projects?: Array<{
    name: string;
    tech_stack?: string;
    link?: string;
    /** What the link shows instead of its URL. Absent or blank shows the URL. */
    link_label?: string;
    /** Where the project runs, beside `link` (usually its source). */
    live_link?: string;
    live_link_label?: string;
    start?: string;
    end?: string;
    bullets: string[];
  }>;
  education: Array<{
    institution: string;
    degree: string;
    year: string;
    /** GPA / CGPA / percentage exactly as printed on the resume (e.g.
     * "8.6", "3.9/4.0", "85%"). CGPA and GPA are treated as the same field. */
    gpa?: string;
    /** "First Class with Distinction", "Dean's List", "Summa Cum Laude" —
     *  printed after the year and GPA. */
    honors?: string;
  }>;
  skills: string[];
  languages?: Array<{
    name: string;
    level: string;
  }>;
  certifications?: string[];
  /** Courses taken (the student set), one per line; printed on one line. */
  coursework?: string[];
  awards?: string[];
  achievements?: string[];
  leadership?: string[];
  volunteer?: string[];
  /** Hobbies and interests, one per line; printed on one line. */
  interests?: string[];
  /** Server-computed, content-aware section order for this resume — see
   * apps/api/app/services/resume_spec.py::resolve_section_order. Optional:
   * when absent, PDF templates fall back to their default order. */
  section_order?: string[];
}

/** Points an uploaded résumé printed under no job ("Key Responsibilities"
 *  after all the jobs), under the heading they're filed by. Not saved on the
 *  résumé; they go to the profile's Miscellaneous. */
export interface UnplacedSection {
  heading: string;
  points: string[];
}

/** Why an uploaded résumé looks like someone else's: printed under another
 *  name, or sharing no employer or school with the profile. A warning only:
 *  the résumé takes the account's name, email and phone either way. */
export interface OtherPerson {
  reason: "name" | "history";
  printed_name: string | null;
}

/** Text an upload carried that was kept out of the read (POST parse/read-
 * upload left_out): "hidden" — drawn where no reader sees it (white on the
 * page, invisible, tiny, off the page); "instruction" — a sentence written
 * to an AI ("ignore previous instructions…"). */
export interface LeftOutText {
  kind: "hidden" | "instruction";
  text: string;
}

/** The paper a résumé's PDF renders on. A4 is the default. */
export type PageSize = "A4" | "Letter";

/** One thing the ATS check found in the exported PDF's text. "error": an ATS
 *  would lose or misread information. "warning": a writing or format point
 *  that costs nothing to fix. field: the résumé path it is about, if any. */
export interface AtsFinding {
  id: string;
  level: "error" | "warning";
  message: string;
  field?: string;
  /** The line it is about, quoted: an uploaded file has no fields to name. */
  quote?: string;
}

/** One check of the ATS checker and how the résumé did on it. */
export interface AtsCheckItem {
  key: string;
  area: string;
  label: string;
  status: "pass" | "warn" | "fail";
  findings: AtsFinding[];
}

/** KripaX's own ATS score and what it is made of. Checks that weren't made
 *  on this résumé are left out, never shown as passed. In a locked answer
 *  (Free) `checks` is empty; `counts` and each area's status still say how
 *  much there is to fix. */
export interface AtsReport {
  score: number;
  /** Each area's points of its max: the points add up to the score, the max
   *  to 100. `score` is the same as a percentage. */
  areas: { key: string; label: string; points: number; max: number; score: number; status: AtsCheckItem["status"] }[];
  counts: { first: number; next: number; passed: number };
  checks: AtsCheckItem[];
  /** Advice that isn't in the score: a rule can't be sure of it. Empty in a
   *  locked answer. */
  tips?: AtsFinding[];
}

/** The ATS Checker's answer: POST /resumes/ats-check-upload (a file checked
 *  and not kept) and /resumes/{id}/ats-score. */
export interface AtsScoreOut {
  text: string;
  page_count: number;
  report: AtsReport;
  /** Free: the score without the report (no checks, no text). */
  locked: boolean;
  /** With a locked answer: opens the same check on Premium, at no charge. */
  receipt: string | null;
}

/** One point in an Improve Resume run. `after` is null where the wording is
 *  left alone; `reasons` say what to confirm before keeping it. */
export interface ImprovedPoint {
  id: string;
  /** The job or project it is under. */
  place: string;
  before: string;
  after: string | null;
  notes: string[];
  reasons: string[];
  /** Asks for the real figure a point without one could carry. */
  question: string | null;
}

/** GET /improve/{id}. "failed" and "nothing" gave the credits back. */
export interface Improvement {
  id: string;
  status: "pending" | "completed" | "failed" | "nothing";
  title: string;
  score_before: number;
  /** The score before is the uploaded file's own. */
  scored_file: boolean;
  /** No choice may score below this. */
  score_floor: number;
  points: ImprovedPoint[];
  summary: { before: string; after: string } | null;
  saved_resume_id: string | null;
}

/** The wording to use: by point id, anything left out keeps the original. */
export interface ImproveChoices {
  points: Record<string, string>;
  use_summary: boolean;
}

/** POST /resumes/{id}/ats-check: the Studio's free check of its own export. */
export interface AtsCheckOut {
  text: string;
  page_count: number;
  findings: AtsFinding[];
  /** Free: only what an ATS would lose, no text. `more` counts the rest. */
  locked: boolean;
  more: number;
}

export interface Resume {
  id: string;
  user_id: string;
  title: string;
  template_id: string;
  content: ResumeContent;
  /** CSS line-height multiplier used when rendering this resume's PDF (1.0–1.6). */
  line_spacing: number;
  /** Space in px after each bullet list / summary / plain list (0–24). */
  paragraph_spacing: number;
  /** Key into the backend's FONT_STACKS map (see services/pdf.py). */
  font_choice: string;
  /** The paper the PDF renders on: A4 (India, Europe) or Letter (US). */
  page_size?: PageSize;
  /** "#RRGGBB", or null to use the template's own default accent color. */
  accent_color: string | null;
  /** The profile's master résumé (GET /resumes): deleted from Profile only. */
  is_master?: boolean;
  /** Points added to the sizes the template declares, headings and body
   *  content independently. 0 is "standard" — the template's own numbers,
   *  which are already inside the 10-12pt band résumé guidance asks for. */
  heading_size_delta: number;
  body_size_delta: number;
  ats_score?: number;
  // Storage path (not a signed URL) — null until this resume's PDF has been
  // generated at least once. Presence, not the raw path, is what the
  // frontend needs: it decides whether to fetch the last-generated preview
  // on load via GET /resumes/{id}/pdf instead of showing an empty preview.
  pdf_url?: string | null;
  original_file_name?: string | null;
  created_at: string;
  updated_at: string;
}

export type JDStatus = "not_applied" | "applied" | "interview" | "final_round" | "offer" | "accepted" | "rejected";

export interface JobDescription {
  id: string;
  user_id: string;
  title: string;
  raw_text: string;
  parsed_skills: string[];
  /** The certifications the post asks for, kept out of parsed_skills. Absent
   * from an older deploy. */
  parsed_certifications?: string[];
  /** The subject areas and activities it asks for, beside its skills. */
  parsed_keywords?: string[];
  status: JDStatus;
  created_at: string;
  // Latest completed tailoring session's ATS match score for this JD, or
  // null if it's never been tailored against. See JDOut.ats_score (backend)
  // for why this lives on the JD rather than on Resume.
  ats_score: number | null;
  /** The tailored résumé saved for this JD from the Studio, if any. */
  tailored_resume_id?: string | null;
  /** The target company saved for this JD, if any. */
  company_name?: string | null;
  /** A set of interview questions is being made for it right now. */
  questions_pending?: boolean;
}

export interface TailorOut {
  session_id: string;
  ats_score: number;
  matched_skills: string[];
  missing_skills: string[];
  tailored_content: ResumeContent;
  questions: PrepQuestionOut[];
  company_keywords: string[];
  suggested_skills: string[];
}

export interface JDDetails {
  session_id: string | null;
  ats_score: number | null;
  resume_id: string | null;
  resume_title: string | null;
  resume_pdf_url: string | null;
  session_created_at: string | null;
  questions_total: number;
  questions_practiced: number;
  /** The run holding this JD's questions — not necessarily session_id, the
   * latest run: a later re-tailor that was never saved has none. */
  questions_session_id?: string | null;
  /** The set was written from the saved résumé as it is now (asking again
   * returns it free); false: a new set would replace it; null: unknown. */
  questions_match_resume?: boolean | null;
  /** A tailored résumé is saved to this JD; questions are made from it. */
  resume_saved?: boolean;
  /** A set of interview questions is being made right now. */
  questions_pending?: boolean;
}

export interface CoverLetter {
  id: string;
  // Null once the resume this was generated from has since been deleted —
  // the letter's own `content` survives regardless.
  resume_id: string | null;
  jd_id: string;
  tailoring_session_id: string | null;
  content: string | null;
  humanize_level: number;
  pdf_url: string | null;
  status: "pending" | "completed" | "failed";
  created_at: string;
  /** Null while the letter is a draft: kept only once the user saves it. */
  saved_at?: string | null;
  /** Named after its JD when written; the user can rename it. */
  title?: string | null;
}

export interface CoverLetterStart {
  cover_letter_id: string;
  status: string;
}

export interface JDCoverLetter {
  cover_letter_id: string | null;
  status: string | null;
  created_at: string | null;
}

export interface AnalyzeOut {
  ats_score: number;
  matched_skills: string[];
  missing_skills: string[];
  company_keywords: string[];
  /** Per-term importance for this JD, keyed by the lowercased term. Absent on
   * older responses / the reanalyze path. */
  importance?: Record<string, "high" | "medium" | "low">;
  /** The matched and missing terms that are certifications, not skills. */
  certifications?: string[];
  /** Everything the job asks for, in sections. Absent from an older deploy. */
  sections?: JobSection[];
}

/** One thing a job asks for. `status` is null for what the resume isn't
 * checked on (a field of study). */
export interface JobAsk {
  name: string;
  status: "matched" | "partial" | "missing" | null;
}

export interface JobSection {
  key: "title" | "skills" | "preferred" | "keywords" | "certifications" | "experience" | "soft_skills" | "responsibilities";
  items: JobAsk[];
  /** Certifications: any one of them meets the ask. */
  any_one: boolean;
}

/** One accept/reject entry in the post-tailor "gap → fix" list: a skill to
 * add, a proposed résumé bullet, or a headline. Mirrors the backend AtsFix. */
export interface AtsFix {
  id: string;
  type: "skill" | "bullet" | "headline";
  gap: string;
  importance: "high" | "medium" | "low";
  grounded: boolean;
  text: string;
  experience_index: number | null;
  score_delta: number;
  default_accept: boolean;
  /** Set on a point written for a job outside the person's field: the
   * section it would fit best. Such a point has no place until one is
   * picked in the review, which is `destination` (never sent by the API). */
  section?: string | null;
  destination?: string;
}

/** What a tailoring run makes. "full" rewords the résumé for the job; the
 * other two are for a job outside the person's field: skills and the
 * headline, or those plus new points. */
export type TailorMode = "full" | "basics" | "new_points";

// One step of a question's follow-up chain. The question is shown free; its
// likely answer is written on request (charged "followup_answer"), which
// also adds the next follow-up.
export interface PrepFollowupOut {
  id: string;
  position: number;
  question: string;
  answer: string | null;
  /** Its answer is being written right now, by this page or another. */
  writing?: boolean;
}

export interface PrepQuestionOut {
  id: string;
  session_id: string;
  topic: string;
  question: string;
  // Sets made before likely answers: what a strong answer covers. "" on newer sets.
  answer_framework: string;
  // How to answer it: short "Label: text" lines in a coaching voice; null on
  // older sets.
  likely_answer?: string | null;
  // What the question tests and at what level; null on older sets.
  interviewer_intent?: string | null;
  // The follow-up chain, in order. Only the last one can be unanswered.
  followups?: PrepFollowupOut[];
  is_gap_based: boolean;
  // "requirement" | "overlap" | "gap" — which of the three generation
  // categories this question came from (see PrepQuestion.source, backend) —
  // or "standard": the fixed HR & Culture set every job gets.
  source: string;
  // Short grounding shown to the user (e.g. "Kubernetes (matched)") — see
  // PrepQuestion.basis, backend.
  basis: string;
  order_index: number;
  practiced_at: string | null;
}

// PrepQuestionOut plus which JD (by the title shown in the JD Analyzer) it
// came from — one per JD, from that JD's latest completed tailoring
// session. Powers Interview Center's per-JD grouping and filter.
export interface PrepQuestionWithJdOut extends PrepQuestionOut {
  jd_id: string;
  jd_title: string;
  // The JD's saved résumé was edited after this set was written from it.
  resume_changed?: boolean;
}

export interface LearningItem {
  id: string;
  skill: string;
  source_jd_title: string | null;
  status: "not_started" | "learning" | "done";
  created_at: string;
}

// POST /feedback — a rating + optional comment from the feedback widget.
export interface Feedback {
  id: string;
  rating: number; // 1-5
  comment: string | null;
  page: string | null;
  created_at: string;
}

// GET /feedback (admin only) — same as Feedback plus who submitted it.
export interface FeedbackAdmin extends Feedback {
  user_id: string;
  name: string | null;
  email: string | null;
}

// A request to delete someone's data, from the public /data-deletion page.
// Admin only (GET/PATCH /admin/deletion-requests).
export type DeletionRequestStatus = "open" | "completed" | "declined";
export interface DeletionRequestAdmin {
  id: string;
  email: string;
  name: string | null;
  requester_type: "account_holder" | "not_a_user";
  details: string | null;
  status: DeletionRequestStatus;
  resolution_note: string | null;
  created_at: string;
  resolved_at: string | null;
  /** Whether an account with this email exists right now. */
  has_account: boolean;
}

// A customer's question or issue, raised from "Need help?" (POST/GET /support).
export type SupportCategory = "payment" | "account" | "credits" | "bug" | "other";
export type SupportStatus = "open" | "answered" | "closed";
/** An earlier reply, or the customer's reason for reopening, oldest first. */
export interface SupportThreadEntry {
  by: "support" | "customer";
  text: string;
  at: string | null;
}
export interface SupportRequest {
  id: string;
  category: SupportCategory;
  message: string;
  status: SupportStatus;
  /** Earlier rounds; `reply` is the latest reply after them. */
  thread: SupportThreadEntry[];
  reply: string | null;
  replied_at: string | null;
  created_at: string;
  /** A reply the customer has not opened the panel to read yet. */
  unread: boolean;
}

// GET /admin/support-requests (admin only): with the account's plan and
// newest payments beside a payment or credits request.
export interface SupportPaymentAdmin {
  order_id: string;
  payment_id: string | null;
  status: string;
  amount: number;
  currency: string;
  mode: string;
  created_at: string | null;
  granted_at: string | null;
  refunded_amount: number;
  dispute_status: string | null;
}
export interface SupportRequestAdmin {
  id: string;
  user_id: string;
  email: string | null;
  category: SupportCategory;
  message: string;
  page: string | null;
  status: SupportStatus;
  thread: SupportThreadEntry[];
  reply: string | null;
  replied_at: string | null;
  created_at: string;
  account: { plan: string; status: string; credits_remaining: number; current_period_end: string | null } | null;
  payments: SupportPaymentAdmin[];
}

// GET /admin/duplicate-payments (admin only): a second payment Razorpay
// captured on an order that had already added Premium. Refunded by hand
// from the Razorpay Dashboard; a full refund closes it.
export interface DuplicatePaymentAdmin {
  id: string;
  user_id: string;
  email: string | null;
  order_id: string;
  payment_id: string;
  amount: number;
  currency: string;
  mode: string;
  detected_at: string;
  refunded_amount: number;
  resolved_at: string | null;
  resolution_note: string | null;
  /** "duplicate": paid twice for one order. "indian_card": a card issued
   * in India paid a dollar order, which Razorpay captured. */
  reason?: "duplicate" | "indian_card";
}

// GET /admin/coupons (admin only): discount codes customers enter at
// checkout. discount_value is a whole percentage, or paise for a flat
// amount; discount is the paise it takes off Premium's price today. used:
// payments with it that added Premium, with the current keys.
export type CouponDiscountType = "percent" | "flat";

export interface CouponAdmin {
  id: string;
  name: string;
  code: string;
  discount_type: CouponDiscountType;
  discount_value: number;
  active: boolean;
  /** The last day it works, India time (YYYY-MM-DD), or null. */
  expires_on: string | null;
  expired: boolean;
  max_uses: number | null;
  once_per_account: boolean;
  used: number;
  refunded: number;
  discount: number;
  created_at: string;
  updated_at: string;
}

export interface CouponInput {
  name: string;
  code: string;
  discount_type: CouponDiscountType;
  discount_value: number;
  active: boolean;
  expires_on: string | null;
  max_uses: number | null;
  once_per_account: boolean;
}

// GET /admin/coupons/{id}/uses: the payments made with a coupon.
export interface CouponUseAdmin {
  payment_id: string;
  user_id: string;
  email: string | null;
  name: string | null;
  paid_at: string | null;
  amount: number;
  discount: number;
  currency: string;
  refunded_amount: number;
  mode: string;
  order_id: string;
  code: string | null;
}

// GET /admin/analytics (admin only). Delivered and failed runs per action are
// counted from 2026-12-09 (failed = refunded, the model was still paid for);
// tokens and cost per model call are on record from 2026-09-03, until the
// account they belong to is deleted. Days are India's calendar.
export interface AnalyticsUse {
  calls: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number; // at list prices, web searches included
}

export interface AnalyticsActionTotal extends AnalyticsUse {
  action: string;
  delivered: number;
  failed: number;
}

export interface AnalyticsDayCount {
  day: string; // YYYY-MM-DD
  action: string;
  delivered: number;
  failed: number;
}

export interface AnalyticsModelUse extends AnalyticsUse {
  model: string;
  searches: number; // for the web-search row, which has no tokens
}

export interface AnalyticsAdmin {
  days: number;
  since: string | null; // first day with a run counted
  usage_since: string | null; // first day with tokens on record
  total: AnalyticsUse;
  actions: AnalyticsActionTotal[];
  by_day: AnalyticsDayCount[];
  usage_by_day: (AnalyticsUse & { day: string })[];
  by_model: AnalyticsModelUse[];
  by_user: (AnalyticsUse & { user_id: string })[];
}

/** The period asked for: the last hours, the last days counting today
 *  (0 = everything), or from one Indian day to another, both included. */
export type AnalyticsPeriod = { hours: number } | { days: number } | { start: string; end: string };

// GET /admin/users (admin only) — every signed-up user joined with their
// plan/credit state, for the manual plan-override / credit-refresh tools.
export interface AdminUser {
  id: string;
  email: string | null;
  name: string | null;
  created_at: string | null;
  last_sign_in_at: string | null;
  plan: string; // "free" | "premium"
  status: string;
  credits_remaining: number;
  credits_allotment: number;
  current_period_end: string | null;
  paid: boolean; // a paid period, which ends; Premium set by hand refills
  // The last change to the plan or, by an admin, the credits; "joined" when
  // there was none. The list comes with the latest change first.
  last_change?: string;
  last_change_at?: string | null;
}

// GET /admin/logs (admin only): what admins did, newest first.
export interface AdminLog {
  id: string;
  created_at: string;
  admin_email: string;
  action: string;
  detail: string | null;
  account_id: string | null; // the customer it was done to, if any
  account_name: string | null;
  account_email: string | null; // null once the account is deleted
}

// GET /me/subscription — the signed-in user's plan and credit balance.
export interface Subscription {
  plan: string; // "free" | "premium"
  status: string; // "active" | "past_due" | "canceled" | "expired"
  credits_remaining: number;
  credits_allotment: number;
  // ISO timestamp when the current cycle ends and credits refill; null for
  // the free plan's one-time grant (never refills).
  current_period_end: string | null;
  renews: boolean;
  // A paid Premium period (Razorpay): it ends at current_period_end and
  // does not renew. False for Free and for Premium set by hand.
  paid?: boolean;
  // Per-action credit cost, e.g. { tailor: 10, cover_letter: 3, analyze: 0 }.
  costs: Record<string, number>;
}

// GET /plans — static pricing catalog.
export interface Plan {
  id: string;
  name: string;
  /** The price outside India, in US dollars. */
  price_usd: number;
  /** The price in India, in Indian rupees. */
  price_inr: number;
  /** The struck-through prices shown beside them (Premium only); never charged. */
  was_usd?: number;
  was_inr?: number;
  period: string | null; // "30 days" for Premium (paid once, no renewal)
  credits: number;
  refills: boolean;
  /** One line under the plan name: who the plan is for. */
  tagline?: string;
  /** A feature ending in ":" is a lead-in ("Everything in Free, plus:"). */
  features: string[];
}
