import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { DB } from "../core/db";
import { runTool, TOOLS } from "../core/tools";
import type { Assistant } from "../core/types";

/** Build an MCP server exposing the 12 Versine tools, bound to one authenticated assistant. */
export function buildServer(db: DB, assistant: Assistant): McpServer {
  const server = new McpServer({ name: "versine-clone", version: "0.1.0" });
  for (const def of TOOLS) {
    server.registerTool(
      def.name,
      { description: def.description, inputSchema: def.schema.shape },
      async (args: unknown) => {
        const r = runTool(db, assistant, def.name, args);
        if (!r.ok) return { isError: true, content: [{ type: "text" as const, text: JSON.stringify({ error: r.error }) }] };
        return { content: [{ type: "text" as const, text: JSON.stringify(r.result) }] };
      },
    );
  }
  return server;
}
