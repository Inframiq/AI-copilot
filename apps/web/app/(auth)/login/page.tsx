"use client";

import { useEffect, useState } from "react";
import { AuthScreen, CONSENT_BOX, CONSENT_ROW, CONSENT_TEXT, GOOGLE_BUTTON, GoogleMark, TEXT_LINK } from "@/components/auth/AuthScreen";
import { createBrowserClient } from "@/lib/supabase";
import { DEVICES_AT_A_TIME } from "@/lib/devices";
import { markPolicyConsent } from "@/lib/legal-versions";

export default function LoginPage() {
  const [error, setError] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [loading, setLoading] = useState(false);
  // Sent here by lib/supabase leaveEndedSession: this device's sign-in ended.
  const [ended, setEnded] = useState(false);
  useEffect(() => {
    // Read after the first paint: the server render has no address bar.
    setEnded(new URLSearchParams(window.location.search).has("ended"));
  }, []);
  const supabase = createBrowserClient();

  async function handleGoogleSignIn() {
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
      eyebrow="Sign in"
      title="Welcome back."
      lead="Your profile, saved jobs and tailored résumés are where you left them."
    >
      <h2 className="text-[20px] font-semibold tracking-[-0.01em] text-[var(--ink)]">Sign in</h2>

      {ended && !error && (
        <div role="status" className="mt-md rounded-[6px] bg-[var(--mist)] p-md text-[14px] leading-[1.55] text-[var(--ink)]">
          Signed out on this device. An account can be signed in on {DEVICES_AT_A_TIME} devices at a time,
          and a newer sign-in ended this one.
        </div>
      )}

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

      <button onClick={handleGoogleSignIn} disabled={!agreed || loading} className={`${GOOGLE_BUTTON} mt-lg`}>
        <GoogleMark />
        {loading ? "Redirecting…" : "Continue with Google"}
      </button>

      <p className="mt-lg border-t border-[var(--line)] pt-md text-center text-[14px] text-[var(--slate)]">
        No account?{" "}
        <a href="/register" className={TEXT_LINK}>
          Register
        </a>
      </p>
    </AuthScreen>
  );
}
