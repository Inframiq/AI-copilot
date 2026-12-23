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
      "Nmap", "Penetration Testing", "Cybersecurity", "Linux", "Security Information and Event Management (SIEM)",
    ]);
    expect(await skillsInCertifications(["A - B: SIEM, JS"], ["Security Information and Event Management (SIEM)", "JavaScript"])).toEqual([]);
  });

  it.each([
    // In brackets, in a sentence, in the name itself.
    ["Google Data Analytics - Coursera (Tableau, R, SQL)", ["Tableau", "R", "SQL"]],
    ["Google Data Analytics - Coursera (May 2025): Learned Tableau, R and SQL for data analysis", ["Tableau", "R", "SQL", "Data Analysis"]],
    ["Python for Data Science - IBM", ["Python", "Data Science"]],
    ["Microsoft Power BI Data Analyst", ["Power BI"]],
    ["Docker Essentials - IBM", ["Docker"]],
    ["AWS Certified Cloud Practitioner", ["Amazon Web Services (AWS)"]],
    ["Microsoft Certified: Azure Fundamentals (AZ-900)", ["Microsoft Azure"]],
    ["Natural Language Processing Specialization", ["Natural Language Processing (NLP)"]],
    ["Coursera - Introduction to R", ["R"]],
    ["Programming in C and C++", ["C", "C++"]],
    ["Go Programming Language", ["Go"]],
    ["CI/CD with ASP.NET and Node.js.", ["CI/CD", "ASP.NET", "Node.js"]],
  ])("reads %s", async (cert, skills) => {
    expect(await skillsInCertifications([cert], [])).toEqual(skills);
  });

  it.each([
    // Who issued it is not a skill, nor is an everyday word.
    "Cloud Practitioner - AWS (2024)", "Cloud Practitioner, AWS", "Associate Engineer (Google Cloud, 2024)",
    "Administrator issued by Salesforce", "Inbound - HubSpot Academy", "CCNA - Cisco Networking Academy", "PCEP - Python Institute", "LFCA - The Linux Foundation",
    "Head of R & D Program", "Where to Go Next", "Swift Response Award - Spring 2025", "Express Your Best Word at 9 PM",
    "C-Level Readiness", "Rust Prevention for Boilers", "eJPTv2 - INE Security (Jul 2026)", "",
  ])("offers nothing for %s", async (cert) => {
    expect(await skillsInCertifications([cert], [])).toEqual([]);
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
      "Python|SQL|Nmap|Penetration Testing|Cybersecurity|Linux|Security Information and Event Management (SIEM)");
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
