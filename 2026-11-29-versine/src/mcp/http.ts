import http from "node:http";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { getDb } from "../core/db";
import { authenticate } from "../core/service";
import { buildServer } from "./tools";

const db = getDb();
const port = Number(process.env.VERSINE_MCP_PORT || 8788);

function send(res: http.ServerResponse, status: number, body: unknown) {
  res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
}

async function readJson(req: http.IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  const raw = Buffer.concat(chunks).toString("utf8");
  return raw ? JSON.parse(raw) : undefined;
}

const httpServer = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://localhost");
  if (url.pathname === "/health") return send(res, 200, { ok: true });
  if (url.pathname !== "/mcp") return send(res, 404, { error: "not found; MCP endpoint is /mcp" });

  const m = /^Bearer\s+(.+)$/i.exec(req.headers.authorization ?? "");
  const assistant = authenticate(db, m?.[1]);
  if (!assistant) {
    res.setHeader("WWW-Authenticate", 'Bearer realm="versine-clone"');
    return send(res, 401, { jsonrpc: "2.0", error: { code: -32001, message: "Missing or invalid bearer token" }, id: null });
  }
  if (req.method !== "POST") {
    return send(res, 405, { jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed (stateless server: POST only)" }, id: null });
  }
  try {
    const body = await readJson(req);
    // Stateless mode: one server + transport per request.
    const server = buildServer(db, assistant);
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    res.on("close", () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, body);
  } catch (e) {
    if (!res.headersSent) send(res, 500, { jsonrpc: "2.0", error: { code: -32603, message: e instanceof Error ? e.message : "internal error" }, id: null });
  }
});

httpServer.listen(port, () => console.log(`versine MCP (Streamable HTTP) listening on http://localhost:${port}/mcp`));
