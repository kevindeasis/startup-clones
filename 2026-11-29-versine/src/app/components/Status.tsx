import { STATUS_STYLE } from "../lib";

export function Status({ s }: { s: string }) {
  return <span className={`badge ${STATUS_STYLE[s] ?? "bg-slate-100"}`}>{s.replace("_", " ")}</span>;
}
