"use client";

import { useEffect } from "react";
import { HangerArt } from "@/components/auth/WardrobeArt";

// Only fires when the ROOT layout itself throws — must render its own
// <html>/<body> since it replaces the root layout entirely while active.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#f5f5f5", color: "#000000", fontFamily: "Inter, system-ui, sans-serif" }}>
        <div
          style={{
            minHeight: "100vh",
            boxSizing: "border-box",
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            padding: "12vh 24px 48px",
            textAlign: "center",
            overflow: "hidden",
          }}
        >
          <div style={{ width: "240px" }}>
            <HangerArt art="crooked" />
          </div>
          <h1 style={{ margin: "40px 0 0", fontSize: "36px", fontWeight: 600, lineHeight: 1.1, letterSpacing: "-0.04em" }}>
            Something went wrong
          </h1>
          <p style={{ margin: "16px 0 32px", color: "#5c5c5c", lineHeight: 1.6 }}>
            The application failed to load. Please try again.
          </p>
          <button
            onClick={reset}
            style={{
              height: "56px",
              padding: "0 28px",
              borderRadius: "999px",
              background: "#2952ff",
              color: "#ffffff",
              fontSize: "15px",
              fontWeight: 600,
              border: "none",
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
