"use client";
import { useState } from "react";

export function NewAssistant() {
  const [name, setName] = useState("Claude Desktop");
  const [mode, setMode] = useState("ask");
  const [cap, setCap] = useState("20");
  const [token, setToken] = useState("");
  const [err, setErr] = useState("");
  async function create() {
    setErr("");
    const r = await fetch("/api/assistants", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, mode, auto_cap_cents: Math.round(parseFloat(cap || "0") * 100) }) });
    const j = await r.json();
    if (!r.ok) return setErr(j.error ?? "failed");
    setToken(j.token);
  }
  const http = JSON.stringify({ mcpServers: { versine: { type: "http", url: "http://localhost:8788/mcp", headers: { Authorization: `Bearer ${token}` } } } }, null, 2);
  const stdio = JSON.stringify({ mcpServers: { versine: { command: "npx", args: ["tsx", "src/mcp/stdio.ts"], cwd: "/ABSOLUTE/PATH/TO/2026-11-29-versine", env: { VERSINE_ASSISTANT_TOKEN: token } } } }, null, 2);
  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-end gap-3">
        <label className="text-sm">Name<br /><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="text-sm">Mode<br />
          <select className="input" value={mode} onChange={(e) => setMode(e.target.value)}><option value="ask">ask</option><option value="auto">auto</option></select>
        </label>
        {mode === "auto" && <label className="text-sm">Auto-approve cap $<br /><input className="input w-24" value={cap} onChange={(e) => setCap(e.target.value)} /></label>}
        <button className="btn" onClick={create} disabled={!name.trim() || !!token}>Create assistant</button>
        {err && <span className="text-sm text-red-600">{err}</span>}
      </div>
      {token && (
        <div className="card space-y-3">
          <p className="text-sm font-medium text-amber-700">Copy this token now. It is shown only once.</p>
          <pre className="overflow-x-auto rounded bg-slate-100 p-2 text-xs">{token}</pre>
          <h2>Streamable HTTP (Claude Code / Desktop)</h2>
          <p className="text-xs text-slate-500">Start the server with <code>npm run mcp:http</code>. Claude Code: <code>claude mcp add --transport http versine http://localhost:8788/mcp --header "Authorization: Bearer {token.slice(0, 8)}..."</code></p>
          <pre className="overflow-x-auto rounded bg-slate-100 p-2 text-xs">{http}</pre>
          <h2>stdio</h2>
          <pre className="overflow-x-auto rounded bg-slate-100 p-2 text-xs">{stdio}</pre>
        </div>
      )}
    </div>
  );
}
