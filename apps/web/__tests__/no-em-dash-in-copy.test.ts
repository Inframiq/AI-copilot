/**
 * No em dash in anything KripaX shows: an em dash is one of the clearest
 * marks of machine-written text, so the app's own words use a hyphen.
 * This reads every string, template and JSX text in the app's source
 * (comments are not shown, so they are not checked). The only files allowed
 * one are those that recognise an em dash in text a user brings in.
 */
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";

const ROOT = join(__dirname, "..");
const DIRS = ["app", "components", "lib", "stores"];
// Parsers and normalisers that must match an em dash in uploaded or pasted text.
const READS_USER_TEXT = new Set(["lib/degree-names.ts", "lib/plain-text.ts"]);
const K = ts.SyntaxKind;
const TEXT = new Set([
  K.StringLiteral, K.NoSubstitutionTemplateLiteral, K.TemplateHead, K.TemplateMiddle, K.TemplateTail, K.JsxText,
]);

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    if (e.isDirectory()) return sources(p);
    return /\.(tsx?|mjs|js)$/.test(e.name) && !e.name.endsWith(".d.ts") ? [p] : [];
  });
}

describe("app copy", () => {
  it("uses hyphens, never an em dash", () => {
    const found: string[] = [];
    for (const file of DIRS.flatMap((d) => sources(join(ROOT, d)))) {
      const rel = relative(ROOT, file).split(sep).join("/");
      if (READS_USER_TEXT.has(rel)) continue;
      const text = readFileSync(file, "utf8");
      if (!text.includes("—")) continue;
      const sf = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node: ts.Node) => {
        if (TEXT.has(node.kind) && node.getText(sf).includes("—")) {
          const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
          found.push(`${rel}:${line + 1}  ${node.getText(sf).trim().slice(0, 80)}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(found).toEqual([]);
  });
});
