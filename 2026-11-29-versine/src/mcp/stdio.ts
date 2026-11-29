import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { getDb } from "../core/db";
import { authenticate } from "../core/service";
import { buildServer } from "./tools";

const db = getDb();
const assistant = authenticate(db, process.env.VERSINE_ASSISTANT_TOKEN);
if (!assistant) {
  console.error("VERSINE_ASSISTANT_TOKEN is missing, invalid or revoked.");
  process.exit(1);
}
const server = buildServer(db, assistant);
await server.connect(new StdioServerTransport());
console.error(`versine MCP (stdio) ready for assistant "${assistant.name}"`);
