/** What a change to an account, or an admin's action, is called on Admin. */
const LABELS: Record<string, string> = {
  joined: "Joined",
  premium_bought: "Bought Premium",
  premium_renewed: "Renewed Premium",
  premium_ended: "Premium ended",
  payment_refunded: "Payment refunded",
  premium_paused: "Paused: payment dispute",
  premium_resumed: "Dispute settled",
  // Done by an admin.
  premium_given: "Upgraded by admin",
  premium_removed: "Downgraded by admin",
  premium_extended: "Extended by admin",
  credits_refilled: "Credits refilled",
};

const LOG_LABELS: Record<string, string> = {
  premium_given: "Upgraded to Premium",
  premium_removed: "Downgraded to Free",
  premium_extended: "Extended Premium",
  credits_refilled: "Refilled credits",
  refund_closed: "Closed a refund due",
  refund_reopened: "Reopened a refund due",
  support_answered: "Replied to support request",
  support_closed: "Closed support request",
  support_reopened: "Reopened support request",
  deletion_completed: "Completed deletion request",
  deletion_declined: "Declined deletion request",
  deletion_reopened: "Reopened deletion request",
  coupon_created: "Created coupon",
  coupon_changed: "Changed coupon",
  coupon_deleted: "Deleted coupon",
};

export const changeLabel = (change: string) => LABELS[change] ?? change;
export const logLabel = (action: string) => LOG_LABELS[action] ?? action;

/** "Today, 4:10 pm", "Yesterday, 4:10 pm" or "20 Dec 2026, 4:10 pm". */
export function changedAt(at: string): string {
  const when = new Date(at);
  const today = new Date();
  const yesterday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - 1);
  const time = when.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" });
  const day =
    when.toDateString() === today.toDateString()
      ? "Today"
      : when.toDateString() === yesterday.toDateString()
        ? "Yesterday"
        : when.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
  return `${day}, ${time}`;
}
