"use client";

import { useState } from "react";
import { AuthScreen, CONSENT_BOX, CONSENT_ROW, CONSENT_TEXT, GOOGLE_BUTTON, GoogleMark, TEXT_LINK } from "@/components/auth/AuthScreen";
import { createBrowserClient } from "@/lib/supabase";
import { markPolicyConsent } from "@/lib/legal-versions";

export default function RegisterPage() {
  const [error, setError] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  const supabase = createBrowserClient();

  async function handleGoogleSignUp() {
    if (!agreed) return;
    setError("");
    setLoading(true);
    markPolicyConsent();
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: `${window.location.origin}/callback`,
        // Always show Google's account picker, so a signed-out person can switch accounts.
        queryParams: { prompt: "select_account" },
      },
    });
    if (error) {
      setError(error.message);
      setLoading(false);
    }
  }

  return (
    <AuthScreen
      eyebrow="Create account"
      title="Start with the résumé you have."
      lead="Free to start. Bring your résumé and a job description, and review every change before it is saved."
    >
      <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--ink)]">Create account</h2>

      {error && (
        <div role="alert" className="mt-md rounded-[6px] bg-[#fdecec] p-md text-[14px] leading-[1.55] text-[#9b1c1c]">
          {error}
        </div>
      )}

      <label className={`${CONSENT_ROW} mt-lg`}>
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} className={CONSENT_BOX} />
        <span className={CONSENT_TEXT}>
          I agree to the{" "}
          <a href="/terms" target="_blank" className={TEXT_LINK}>Terms of Service</a>{" "}
          and{" "}
          <a href="/privacy" target="_blank" className={TEXT_LINK}>Privacy Policy</a>.
        </span>
      </label>

      <button onClick={handleGoogleSignUp} disabled={!agreed || loading} className={`${GOOGLE_BUTTON} mt-lg`}>
        <GoogleMark />
        {loading ? "Redirecting…" : "Continue with Google"}
      </button>

      <p className="mt-lg border-t border-[var(--line)] pt-md text-center text-[14px] text-[var(--slate)]">
        Already have an account?{" "}
        <a href="/login" className={TEXT_LINK}>
          Sign in
        </a>
      </p>
    </AuthScreen>
  );
}
