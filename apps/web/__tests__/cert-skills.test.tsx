// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { CertSkillOffers } from "@/components/profile/CertSkillOffers";
import { certTopics, HINTS, skillsInCertifications } from "@/lib/cert-skills";

const CERTS = [
  "eJPTv2 - INE Security (Jul 2026): Nmap, Recon & Enumeration, Penetration Testing, Web and Network Attacks",
  "Google Cybersecurity Professional - Coursera (Oct 2025): Python, Linux, SQL, Security Information and Event Management (SIEM) tools",
];

describe("skills named in certifications", () => {
  it("finds known skills only, none already listed in any spelling", async () => {
    expect(await skillsInCertifications(CERTS, ["python", "SQL"])).toEqual([
      "Nmap", "Penetration Testing", "Linux", "Security Information and Event Management (SIEM)",
    ]);
    expect(await skillsInCertifications(["A - B: SIEM, JS"], ["Security Information and Event Management (SIEM)", "JavaScript"])).toEqual([]);
  });

  it("says nothing for a certification with no topics", async () => {
    const plain = ["AWS Certified Solutions Architect - Amazon (2024)", "Python", "Microsoft Certified: Azure Fundamentals (AZ-900)", ""];
    expect(await skillsInCertifications(plain, [])).toEqual([]);
  });

  it("splits joined names only when each is a skill, and keeps brackets whole", async () => {
    expect(await skillsInCertifications(["A: Python and SQL; R & D"], [])).toEqual(["Python", "SQL"]);
    expect(certTopics(["A: One (x, y), Two."])).toEqual(["One (x, y)", "Two"]);
  });

  it("never widens what the certification says", async () => {
    // "Unix" is a hint for Linux in the list, not the same skill.
    expect(await skillsInCertifications(["A: Unix, Cisco"], [])).toEqual(["Unix", "Cisco"]);
    expect(await skillsInCertifications(["A: Linux"], ["Unix"])).toEqual([]);
  });

  it("uses the API's list of hints", () => {
    const py = readFileSync(join(process.cwd(), "../api/app/services/skill_identity.py"), "utf8");
    const block = /_NOT_THE_SAME = \{([^}]*)\}/.exec(py)![1];
    expect(new Set([...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]))).toEqual(HINTS);
  });
});

describe("the offer under Skills", () => {
  beforeEach(() => localStorage.clear());
  const certs = CERTS.map((name, i) => ({ id: String(i), name, issuer: "", year: "" }));

  function Harness({ onAdd }: { onAdd?: (s: string[]) => void }) {
    const [skills, setSkills] = useState(["Python", "SQL"]);
    return (
      <>
        <output>{skills.join("|")}</output>
        <CertSkillOffers certifications={certs} skills={skills} onAdd={(p) => { onAdd?.(p); setSkills((s) => [...s, ...p]); }} />
      </>
    );
  }

  it("adds nothing on its own, then the one tapped, then the rest", async () => {
    const onAdd = vi.fn();
    render(<Harness onAdd={onAdd} />);
    await userEvent.click(await screen.findByRole("button", { name: "Add Nmap to skills" }));
    expect(onAdd.mock.calls).toEqual([[["Nmap"]]]);
    expect(screen.queryByRole("button", { name: "Add Nmap to skills" })).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Add all" }));
    expect(screen.getByRole("status")).toHaveTextContent(
      "Python|SQL|Nmap|Penetration Testing|Linux|Security Information and Event Management (SIEM)");
    await waitFor(() => expect(screen.queryByRole("group")).toBeNull());
  });

  it("stays away once dismissed", async () => {
    const first = render(<Harness />);
    await userEvent.click(await screen.findByRole("button", { name: "Dismiss" }));
    expect(screen.queryByRole("group")).toBeNull();
    first.unmount();
    render(<Harness />);
    await new Promise((r) => setTimeout(r, 50));
    expect(screen.queryByRole("group")).toBeNull();
  });
});
