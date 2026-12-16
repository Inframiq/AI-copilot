/** Where a new résumé starts: the two ways in, then each one's own form.
 * In the address, so a refresh, the browser's Back or a reload of the résumé
 * list never drops the user back on the list. */
export const NEW_RESUME = "/studio?new";
export const NEW_FROM_SCRATCH = "/studio?new=blank";
export const NEW_FROM_UPLOAD = "/studio?new=upload";

const MAX_BYTES = 10 * 1024 * 1024;

/** Why a file can't be uploaded, or null. The server's own checks. */
export function pdfProblem(file: File): string | null {
  if (!file.name.toLowerCase().endsWith(".pdf")) {
    return "Only PDF files are supported. Convert your resume to PDF and re-upload.";
  }
  if (file.size > MAX_BYTES) return "File must be smaller than 10 MB.";
  return null;
}

/** `name`, or `name (2)`, `name (3)`… when it is taken: as the server names
 * uploads, so two résumés can be told apart in a list. */
export function freeName(name: string, taken: string[]): string {
  if (!taken.includes(name)) return name;
  let n = 2;
  while (taken.includes(`${name} (${n})`)) n += 1;
  return `${name} (${n})`;
}

/** A file name that says nothing about whose or what résumé it is. */
const GENERIC = /^(?:my |final |new |updated )*(?:cv|resume|résumé|document|untitled|scan)(?: ?\(?\d+\)?| final| new| updated)*$/i;

/** "Priya_Data-Analyst.pdf" as a name: "Priya Data Analyst". Null when the
 * file is only called something like "resume (1).pdf". */
export function nameFromFile(fileName: string): string | null {
  const words = fileName.replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
  return words.length < 3 || GENERIC.test(words) ? null : words;
}

/** What a new résumé is called until the user says otherwise. */
export function nameForPerson(person: string | null | undefined): string {
  const name = person?.trim();
  return name ? `${name}'s Resume` : "My Resume";
}
