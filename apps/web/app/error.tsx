"use client";

import { useEffect } from "react";
import { LostPage } from "@/components/ui/LostPage";

export default function ErrorBoundary({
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
    <LostPage
      art="crooked"
      title="Something went wrong"
      text="An unexpected error occurred. You can try again, or head back to your dashboard."
      onRetry={reset}
    />
  );
}
