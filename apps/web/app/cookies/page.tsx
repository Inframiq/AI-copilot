import Link from "next/link";
import { LegalPage } from "@/components/legal/LegalPage";
import { CompanyAddress } from "@/components/legal/CompanyAddress";

const LAST_UPDATED = "September 19, 2026";
const ENTITY_NAME = "Inframiq Solutions Private Limited";
const CONTACT_EMAIL = "support@inframiq.com";

export const metadata = {
  title: "Cookie Policy",
  description: "The cookies and browser storage KripaX uses, and why none of them need your consent.",
  robots: { index: false, follow: true },
};

export default function CookiePolicyPage() {
  return (
    <LegalPage title="Cookie Policy" lead={metadata.description} updated={LAST_UPDATED} art="cookies">
      <p>
        This policy lists every cookie and every item of browser storage that KripaX (the
        &quot;Service&quot;), operated by {ENTITY_NAME}, puts on your device, and what each one is for.
        It supplements Section 7 of our{" "}
        <Link href="/privacy">Privacy Policy</Link>.
      </p>

      <section>
        <h2>1. In short</h2>
        <p>
          We use cookies only to keep you signed in. We use browser storage only to remember a few
          choices you make in the app. We don&apos;t use advertising cookies, tracking pixels, or
          third-party cookies, and nothing we store follows you to other websites. Everything here is
          strictly necessary to provide the Service you asked for, or it remembers a setting you chose
          yourself. That is why we don&apos;t show a cookie banner or ask for consent.
        </p>
      </section>

      <section>
        <h2>2. Cookies</h2>
        <p>
          These are first-party cookies, set on our own domain by our authentication provider, Supabase.
          They are set only when you sign in or start signing in.
        </p>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Purpose</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>sb-&lt;project&gt;-auth-token</code><br />(may be split into <code>.0</code>, <code>.1</code>, …)</td>
                <td>Keeps you signed in after you log in with Google, so each page knows it&apos;s you.</td>
                <td>Until you sign out, or up to 400 days. Refreshed while you use the Service.</td>
              </tr>
              <tr>
                <td><code>sb-&lt;project&gt;-auth-token-code-verifier</code></td>
                <td>Protects the Google sign-in from being intercepted, by proving that the sign-in which finishes is the one your browser started.</td>
                <td>Only while you are signing in. Removed once sign-in completes.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>3. Browser storage</h2>
        <p>
          These are kept in your browser&apos;s local storage. They are never sent to us and are only
          read by the Service on your device.
        </p>
        <div className="overflow-x-auto">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Purpose</th>
                <th>Duration</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td><code>career-copilot-sidebar</code></td>
                <td>Remembers whether you collapsed or expanded the side menu.</td>
                <td>Until you clear your browser storage.</td>
              </tr>
              <tr>
                <td><code>career-copilot-tour-seen</code></td>
                <td>Remembers that you finished or skipped the guided tour, so it isn&apos;t shown again.</td>
                <td>Until you clear your browser storage.</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section>
        <h2>4. Analytics without cookies</h2>
        <p>
          We measure how the Service is used and how fast its pages load with Vercel Web Analytics and
          Vercel Speed Insights, provided by our hosting provider. Neither sets cookies or stores anything
          on your device. They count page views and load times from the request itself and do not
          identify you or follow you across websites. We also record which plan a signed-in visitor is on,
          so we can see how Free and Premium are used. That count is kept in the page&apos;s memory and
          is not stored on your device.
        </p>
      </section>

      <section>
        <h2>5. Controlling cookies and storage</h2>
        <p>
          Signing out removes the sign-in cookie. You can also delete cookies and local storage for our
          site in your browser&apos;s settings at any time. If you block cookies from our site, you will
          not be able to sign in. If you clear local storage, the app will only forget the choices listed
          in Section 3.
        </p>
      </section>

      <section>
        <h2>6. Changes to this policy</h2>
        <p>
          If we ever add a cookie or storage item that is not strictly necessary, such as for advertising
          or analytics that identify you, we will update this page first. Where the law requires, we will
          also ask for your consent before setting it, and let you withdraw that consent as easily as you
          gave it.
        </p>
      </section>

      <section>
        <h2>7. Contact</h2>
        <p>
          Questions about this policy can be sent to{" "}
          <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.
        </p>
        <CompanyAddress />
      </section>
    </LegalPage>
  );
}
