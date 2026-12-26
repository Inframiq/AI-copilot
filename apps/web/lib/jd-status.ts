import type { JDStatus } from "@career-copilot/types";

/** How far along each one is, in the order they are offered. */
export const STATUS_ORDER: JDStatus[] = ["not_applied", "applied", "interview", "final_round", "offer", "accepted", "rejected"];

/** What an application's status is called. */
export const STATUS_LABEL: Record<JDStatus, string> = {
  not_applied: "Not Applied",
  applied: "Applied",
  interview: "Interview",
  final_round: "Final Round",
  offer: "Offer",
  accepted: "Accepted",
  rejected: "Rejected",
};

/** The colour beside it. */
export const STATUS_DOT: Record<JDStatus, string> = {
  not_applied: "bg-outline-variant",
  applied: "bg-primary/50",
  interview: "bg-primary",
  final_round: "bg-primary",
  offer: "bg-success",
  accepted: "bg-success",
  rejected: "bg-error",
};
