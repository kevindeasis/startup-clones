"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";

export function PayRequestButton({ id }: { id: number }) {
  const [pin, setPin] = useState("");
  const [err, setErr] = useState("");
  const router = useRouter();
  async function pay() {
    const r = await fetch(`/api/requests/${id}/pay`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin }) });
    if (!r.ok) return setErr((await r.json()).error ?? "failed");
    router.refresh();
  }
  return (
    <span className="inline-flex items-center gap-2">
      <input className="input w-20" placeholder="PIN" type="password" value={pin} onChange={(e) => setPin(e.target.value)} />
      <button className="btn" onClick={pay}>Pay</button>
      {err && <span className="text-xs text-red-600">{err}</span>}
    </span>
  );
}
