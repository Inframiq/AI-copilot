// When two skills are the same skill, as the review merges them: the API's
// rule (apps/api/app/services/skill_identity.py) without its alias list,
// which the server applies on save anyway. Case, spacing and punctuation,
// "&" for "and", a trailing "Skills", "MS" for "Microsoft" and a trailing
// bracket ("Python (Basic)") don't make another skill.

const MS_PRODUCTS = new Set(["excel", "word", "powerpoint", "outlook", "office", "teams", "access", "visio", "project", "azure", "sharepoint"]);

function words(name: string): string[] {
  const text = name.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ");
  return text.match(/[a-z0-9+#]+/g) ?? [];
}

export function skillKey(name: string): string {
  const base = name.replace(/\s*\([^()]*\)\s*$/, "");
  let w = words(base);
  if (!w.length) w = words(name);
  if (w.length > 1 && (w[w.length - 1] === "skill" || w[w.length - 1] === "skills")) w = w.slice(0, -1);
  if (w[0] === "ms") w = ["microsoft", ...w.slice(1)];
  if (w.length === 2 && w[0] === "microsoft" && MS_PRODUCTS.has(w[1])) w = w.slice(1);
  return w.join("");
}

/** `skills` with each skill once, first spelling kept. */
export function uniqueSkills(skills: readonly string[]): string[] {
  const seen = new Set<string>();
  return skills.filter((s) => {
    const k = skillKey(s);
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}
