"use client";
import { BTN_PRIMARY, BTN_SECONDARY, BTN_SM, FIELD } from "@/components/ui/controls";
import { useResumeStore } from "@/stores/resume-store";
import { templateRequiresPhoto } from "@/lib/resume-templates";
import { useAvatarSrc } from "@/lib/avatar-url";
import type { ResumeContent } from "@career-copilot/types";
import { SOCIAL_HINT, isSocialLinkOk, tidySocialLink } from "@/lib/social-links";
import { tidyPhone } from "@/lib/phone";
import { SuggestInput } from "@/components/ui/SuggestInput";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { authUserQuery, careerProfileQuery } from "@/lib/reveal";
import { accountContact } from "@/lib/contact-lock";
import { ProfileDifference } from "./ProfileDifference";

// Ported from EditorPanel's "Contact Tab" — same store calls, same fields.
const CONTACT_FIELDS: Array<{ key: keyof ResumeContent["contact"]; label: string; type?: string }> = [
  { key: "name", label: "Full Name" },
  { key: "email", label: "Email", type: "email" },
  { key: "phone", label: "Phone", type: "tel" },
  { key: "location", label: "Location" },
  { key: "linkedin", label: "LinkedIn URL" },
  { key: "github", label: "GitHub URL" },
];

export function ContactSection() {
  const content = useResumeStore((s) => s.content);
  const updateContent = useResumeStore((s) => s.updateContent);
  const templateId = useResumeStore((s) => s.templateId);
  const setPhotoModal = useResumeStore((s) => s.setPhotoModal);
  const photoSrc = useAvatarSrc(content?.contact.photo_url);
  // Name, email and phone are the account's on every résumé (the API puts
  // them there on save and on every render): shown here, not edited.
  const profile = useQuery(careerProfileQuery).data;
  const authUser = useQuery(authUserQuery).data;
  const account = accountContact(profile?.contact, authUser?.email ?? null);
  if (!content) return null;

  return (
    <section className="flex flex-col gap-md">
      <h2 className="text-label-caps text-on-surface-variant">Contact</h2>
      <ProfileDifference field="headline" />
      <div className="bg-surface-container-lowest p-lg rounded-xl border border-line flex flex-col gap-md">
        {templateRequiresPhoto(templateId) && (
          <div className="flex flex-col gap-xs">
            <label className="text-label-sm text-on-surface-variant">
              Profile Photo <span className="text-primary">· required by this template</span>
            </label>
            {content.contact.photo_url ? (
              <div className="flex items-center gap-md">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={photoSrc ?? undefined}
                  alt="Profile"
                  className="w-16 h-16 rounded-lg object-cover border border-line"
                />
                <button
                  type="button"
                  onClick={() => setPhotoModal(true)}
                  className={`${BTN_SECONDARY} ${BTN_SM}`}
                >
                  Change photo
                </button>
                <button
                  type="button"
                  onClick={() =>
                    updateContent({ contact: { ...content.contact, photo_url: undefined } })
                  }
                  className="px-md py-sm rounded-lg text-label-sm text-on-surface-variant hover:text-error transition-colors"
                >
                  Remove photo
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-md">
                <p className="text-caption text-on-surface-variant">
                  This template needs a profile photo. Manage your default in My Profile.
                </p>
                <button
                  type="button"
                  onClick={() => setPhotoModal(true)}
                  className={`${BTN_PRIMARY} ${BTN_SM}`}
                >
                  Choose photo
                </button>
              </div>
            )}
          </div>
        )}

        {CONTACT_FIELDS.map(({ key, label, type }) => {
          // LinkedIn and GitHub: a profile link, put in the standard form on
          // leaving the field. One that isn't — an upload can bring one in —
          // stays, flagged.
          const social = key === "linkedin" || key === "github" ? key : null;
          const bad = social !== null && !isSocialLinkOk(social, content.contact[social]);
          const id = `builder-contact-${key}`;
          const fixed = key === "name" || key === "email" || key === "phone" ? account[key] : undefined;
          if (fixed) {
            return (
              <div key={key} className="flex flex-col gap-xs">
                <label htmlFor={id} className="text-label-sm text-on-surface-variant">{label}</label>
                <input
                  id={id}
                  type={type ?? "text"}
                  value={fixed}
                  readOnly
                  aria-describedby={`${id}-note`}
                  className={`${FIELD} h-10 w-full cursor-default bg-surface-container! px-3 text-on-surface-variant!`}
                />
                <p id={`${id}-note`} className="text-caption text-on-surface-variant">
                  {key === "phone"
                    ? <>From the account. Change it in <Link href="/profile" className="text-primary font-semibold hover:underline">My Profile</Link>.</>
                    : "From the account. It cannot be changed."}
                </p>
              </div>
            );
          }
          return (
            <div key={key} className="flex flex-col gap-xs">
              <label htmlFor={id} className="text-label-sm text-on-surface-variant">{label}</label>
              {key === "location" ? (
                <SuggestInput
                  id={id}
                  kind="city"
                  value={content.contact.location ?? ""}
                  onValueChange={(location) => updateContent({ contact: { ...content.contact, location } })}
                  className={`${FIELD} h-10 w-full px-3`}
                />
              ) : (
                <input
                  id={id}
                  type={type ?? "text"}
                  value={content.contact[key] ?? ""}
                  onChange={(e) =>
                    updateContent({
                      contact: { ...content.contact, [key]: e.target.value },
                    })
                  }
                  onBlur={
                    social
                      ? (e) => {
                          const tidy = tidySocialLink(social, e.target.value);
                          if (tidy !== null && tidy !== e.target.value) {
                            updateContent({ contact: { ...content.contact, [social]: tidy } });
                          }
                        }
                      : key === "phone"
                        // "(+91)-9966009727" → "+91 99660 09727" (lib/phone).
                        ? (e) => {
                            const tidy = tidyPhone(e.target.value);
                            if (tidy !== e.target.value) updateContent({ contact: { ...content.contact, phone: tidy } });
                          }
                        : undefined
                  }
                  placeholder={social ? `${social}.com/${social === "linkedin" ? "in/your-name" : "your-username"}` : undefined}
                  aria-invalid={bad || undefined}
                  aria-describedby={bad ? `${id}-hint` : undefined}
                  className={`${FIELD} h-10 w-full px-3 ${bad ? "border-error! focus:ring-error/20!" : ""}`}
                />
              )}
              {bad && (
                <p id={`${id}-hint`} className="text-caption text-error">
                  {SOCIAL_HINT[social]}
                </p>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}
