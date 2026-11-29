"use client";
import { useChat } from "@ai-sdk/react";
import { DefaultChatTransport } from "ai";
import { useEffect, useState } from "react";

const EXAMPLES = ["Pay Maya $10 for coffee", "Pay Sam $30 for tickets", "What's my balance?", "Ask Alex for $12 for lunch", "Pay Zed $5 for a bet"];

export function Chat() {
  const { messages, sendMessage, status } = useChat({ transport: new DefaultChatTransport({ api: "/api/chat" }) });
  const [input, setInput] = useState("");
  const [info, setInfo] = useState<{ mock: boolean; model: string } | null>(null);
  useEffect(() => { fetch("/api/chat").then((r) => r.json()).then(setInfo).catch(() => {}); }, []);
  const send = (t: string) => { if (t.trim()) { sendMessage({ text: t }); setInput(""); } };
  return (
    <div>
      <div className="mb-3 flex items-center gap-2 text-sm">
        {info?.mock ? <span className="badge bg-amber-100 text-amber-800" data-testid="mock-badge">Mock mode</span> : info && <span className="badge bg-green-100 text-green-800">Live: {info.model}</span>}
        <span className="text-slate-500">{info?.mock ? "No ANTHROPIC_API_KEY set: a deterministic parser calls the same tools." : "Claude calls the same tools as an MCP client."}</span>
      </div>
      <div className="card mb-3 min-h-48 space-y-2 text-sm">
        {messages.length === 0 && <p className="text-slate-400">Try one of the examples below.</p>}
        {messages.map((m) => (
          <div key={m.id} className={m.role === "user" ? "text-right" : ""}>
            <span className={`inline-block max-w-[85%] whitespace-pre-wrap rounded-lg px-3 py-1.5 ${m.role === "user" ? "bg-slate-900 text-white" : "bg-slate-100"}`}>
              {m.parts.map((p, i) => (p.type === "text" ? <span key={i}>{p.text}</span> : p.type.startsWith("tool-") ? <em key={i} className="block text-xs text-slate-500">[{p.type.replace("tool-", "tool: ")}]</em> : null))}
            </span>
          </div>
        ))}
        {status === "submitted" && <p className="text-slate-400">...</p>}
      </div>
      <div className="mb-2 flex flex-wrap gap-2">
        {EXAMPLES.map((e) => <button key={e} className="btn-ghost" onClick={() => send(e)}>{e}</button>)}
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); send(input); }}>
        <input className="input flex-1" value={input} onChange={(e) => setInput(e.target.value)} placeholder="Pay Maya $24 for dinner" />
        <button className="btn" disabled={status !== "ready" && status !== "error"}>Send</button>
      </form>
    </div>
  );
}
