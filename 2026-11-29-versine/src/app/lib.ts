export const usd = (c: number) => `$${(c / 100).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const when = (ms: number) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
export const STATUS_STYLE: Record<string, string> = {
  sent: "bg-green-100 text-green-800", claimed: "bg-green-100 text-green-800", claim_pending: "bg-sky-100 text-sky-800",
  approval_required: "bg-amber-100 text-amber-800", declined: "bg-slate-200 text-slate-700", denied: "bg-red-100 text-red-800",
  failed: "bg-red-100 text-red-800", open: "bg-sky-100 text-sky-800", paid: "bg-green-100 text-green-800", cancelled: "bg-slate-200 text-slate-700",
};
