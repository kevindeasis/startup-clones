export type PaymentStatus =
  | "sent" | "approval_required" | "declined" | "denied" | "claim_pending" | "claimed" | "failed";

export interface Assistant {
  id: number; name: string; token_hash: string; mode: "ask" | "auto";
  auto_cap_cents: number; created_at: number; revoked_at: number | null;
}
export interface Contact {
  id: number; name: string; handle: string | null; is_member: number; trusted: number;
  trusted_weekly_cap_cents: number | null; created_at: number;
}
export interface Payment {
  id: number; assistant_id: number | null; group_id: string | null; contact_id: number | null;
  direction: "out" | "in"; amount_cents: number; memo: string | null; reason: string | null;
  status: PaymentStatus; denial_reason: string | null; idempotency_key: string | null;
  claim_token: string | null; created_at: number; resolved_at: number | null;
}
export interface RequestRow {
  id: number; assistant_id: number | null; contact_id: number; amount_cents: number;
  memo: string | null; status: "open" | "paid" | "cancelled"; created_at: number;
}
