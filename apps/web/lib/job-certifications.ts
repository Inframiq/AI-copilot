/** Splits a job's terms into skills and certifications, by the names the API
 * said are certifications (services/certification_names.py). */
export function splitCertifications(terms: readonly string[], certifications: readonly string[] = []) {
  const names = new Set(certifications);
  return {
    skills: terms.filter((t) => !names.has(t)),
    certifications: terms.filter((t) => names.has(t)),
  };
}

export const withoutCertifications = (terms: readonly string[], certifications: readonly string[] = []) =>
  splitCertifications(terms, certifications).skills;

const CERT = "cert_add:";
/** The review's decision on adding one ("accept": the person says they hold it). */
export const certKey = (name: string) => `${CERT}${name}`;
export const isCertKey = (key: string) => key.startsWith(CERT);

/** `content` with the certifications switched on in the review, under
 * Certifications; `content` itself when there are none. */
export function withChosenCertifications<T extends { certifications?: string[] }>(content: T, decisions: Record<string, string>): T {
  const have = content.certifications ?? [];
  const listed = new Set(have.map((c) => c.trim().toLowerCase()));
  const added = Object.keys(decisions)
    .filter((k) => isCertKey(k) && decisions[k] === "accept")
    .map((k) => k.slice(CERT.length))
    .filter((name) => !listed.has(name.trim().toLowerCase()));
  return added.length > 0 ? { ...content, certifications: [...have, ...added] } : content;
}
