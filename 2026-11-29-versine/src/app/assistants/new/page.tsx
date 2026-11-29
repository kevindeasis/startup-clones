import { NewAssistant } from "../../components/NewAssistant";

export default function NewAssistantPage() {
  return (
    <div>
      <h1>Connect an assistant</h1>
      <p className="mb-3 text-sm text-slate-500">Creates a bearer token (<code>vsk_...</code>) for an MCP client. The seeded Demo assistant uses a fixed local token, see the README.</p>
      <NewAssistant />
    </div>
  );
}
