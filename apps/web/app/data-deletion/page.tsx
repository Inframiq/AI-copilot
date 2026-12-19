import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { DeletionRequestForm } from "@/components/legal/DeletionRequestForm";

const LAST_UPDATED = "September 19, 2026";
const ENTITY_NAME = "Inframiq Solutions Private Limited";
const CONTACT_EMAIL = "support@inframiq.com";

export const metadata = {
  title: "Delete Your Data",
  description: "How to delete your KripaX account and data, or ask us to delete data about you.",
  robots: { index: false, follow: true },
};

export default function DataDeletionPage() {
  return (
    <LegalPage title="Delete your data" lead={metadata.description} updated={LAST_UPDATED} art="deletion">
      <p>
        You can have your personal data deleted from KripaX at any time. If you can sign in, you can do it
        yourself in a few seconds. If you can&apos;t, or you never had an account, send us a request below.
        This page describes how {ENTITY_NAME} handles deletion under our{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <section>
        <h2>1. If you can sign in</h2>
        <p>
          Go to <Link href="/account">Account</Link> and choose{" "}
          <strong>Delete account</strong>. Your account and everything in it is
          deleted straight away. You can also delete a single resume, job description, or cover letter from
          the page where it appears, without closing your account.
        </p>
      </section>

      <section>
        <h2>
          2. If you can&apos;t sign in, or you don&apos;t use KripaX
        </h2>
        <p>
          Use this form if you&apos;ve lost access to the Google account you signed in with, or if you think a
          KripaX user entered your details, for example as a contact. You can also email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>{" "}
          with the same information.
        </p>
        <DeletionRequestForm />
      </section>

      <section>
        <h2>3. What happens next</h2>
        <ul>
          <li>
            Within 7 days, we email you from {CONTACT_EMAIL} to confirm the request came from you. Anyone can
            fill in this form, so we delete nothing until you reply from the address you gave. We will never
            ask for your password.
          </li>
          <li>
            Within 30 days of your confirmation, we delete the data and email you to say it&apos;s done. If
            the law gives you a shorter deadline, we meet that one.
          </li>
          <li>
            If we can&apos;t delete something, for example because the law requires us to keep it, we tell you
            what and why.
          </li>
        </ul>
      </section>

      <section>
        <h2>4. What is deleted, and what we keep</h2>
        <p>
          Deleting an account removes your profile, resumes, uploaded files and photos, job descriptions,
          cover letters, interview preparation, feedback, and generated content. We keep only:
        </p>
        <ul>
          <li>
            <strong>Payment records</strong>, for 8 years, because Indian tax and
            accounting law requires it.
          </li>
          <li>
            <strong>Encrypted backups</strong>, which roll over within 90 days, after
            which no copy remains.
          </li>
          <li>
            <strong>A record of your request</strong>: the email address, what you
            asked for, and what we did. We keep it for 3 years to show that we handled it. It doesn&apos;t
            contain the data we deleted.
          </li>
          <li>
            <strong>A one-way fingerprint of your email address</strong> and the
            number of free credits your account had left, for 12 months. The fingerprint cannot be turned back
            into your email address. It ensures the free credit allowance is granted once per email address: a
            new account created with the same address starts with the credits that were left, not a fresh
            allowance.
          </li>
        </ul>
        <p>
          Text already sent to our AI provider before the deletion may be kept by that provider for a limited
          time under its own policies, as described in Section 5 of the Privacy Policy.
        </p>
      </section>

      <section>
        <h2>5. Your other rights</h2>
        <p>
          You can also ask for a copy of your data, or for it to be corrected. Email{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>. If
          you&apos;re not satisfied with how we handled your request, you can raise a grievance with our Grievance Officer, Annam Hema Kumar, at{" "}
          <a href="mailto:annamhemakumar25@gmail.com">annamhemakumar25@gmail.com</a> (Section 13 of the
          Privacy Policy), or complain to the data protection authority where
          you live.
        </p>
      </section>
    </LegalPage>
  );
}
