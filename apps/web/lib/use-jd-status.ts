"use client";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import type { JDStatus, JobDescription } from "@career-copilot/types";
import { apiClient } from "@/lib/api-client";

/** Where a job stands, set from JD Analyzer or Analytics: shown at once
 * everywhere the list is, and put back if it can't be saved. */
export function useJdStatus() {
  const queryClient = useQueryClient();
  const [statusError, setStatusError] = useState<string | null>(null);

  /** Whether it was saved. */
  async function changeStatus(id: string, status: JDStatus): Promise<boolean> {
    setStatusError(null);
    // A list already on its way back would put the old status over this one.
    await queryClient.cancelQueries({ queryKey: ["jds"] });
    queryClient.setQueryData<JobDescription[]>(["jds"], (list) =>
      list?.map((j) => (j.id === id ? { ...j, status } : j))
    );
    try {
      await apiClient.updateJdStatus(id, status);
    } catch (err) {
      console.error("Failed to update JD status:", err);
      setStatusError("The status wasn't saved. Try again.");
      void queryClient.invalidateQueries({ queryKey: ["jds"] });
      return false;
    }
    void queryClient.invalidateQueries({ queryKey: ["jd", id] });
    return true;
  }

  return { changeStatus, statusError, clearStatusError: () => setStatusError(null) };
}
