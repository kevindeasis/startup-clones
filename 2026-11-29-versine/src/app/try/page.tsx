import { Chat } from "../components/Chat";

export default function Try() {
  return (
    <div>
      <h1>Try it</h1>
      <p className="mb-3 text-sm text-slate-500">A built-in agent bound to the Demo assistant calls the same tools an external MCP client would. Payments that need approval show up on the Approvals page.</p>
      <Chat />
    </div>
  );
}
