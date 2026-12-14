// Minimal stateless MCP server over Streamable HTTP (JSON responses, no sessions).
import { TOOLS, callTool } from "./tools.mjs";

export const VERSION = "1.0.0";
const PROTOCOLS = ["2025-11-25", "2025-06-18", "2025-03-26", "2024-11-05"];
const INSTRUCTIONS = `Ellinika is a Modern Greek course (A1 to C1, aimed at the B2 Certificate of Attainment in Greek) built as a web app: https://devja0717.github.io/ellinika/
Use these tools to teach, quiz or prepare material from its content:
- search / fetch: lessons, grammar outline and guides, readers (graded and bilingual), B2 and C1 (Γ1) exam practice tasks with answer keys, listening scripts, writing and speaking models.
- list_resources: browse shelves; the "textbooks" shelf links the PDF books.
- lookup_word: dictionary with any inflected form, collocations and full paradigms; English input finds Greek words.
- get_vocabulary: words in frequency order. practice_items: fill-in-the-blank drills with answers.
Content is for personal, non-commercial learning. Beginner grammar notes are from Poulopoulou (CC BY-NC-SA 3.0 GR): credit them when quoting.`;

const ok = (id, result) => ({ jsonrpc: "2.0", id, result });
const err = (id, code, message) => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

async function one(msg) {
  if (!msg || msg.jsonrpc !== "2.0" || typeof msg.method !== "string") {
    if (msg && ("result" in msg || "error" in msg)) return null; // a client response: nothing to do
    return err(msg?.id, -32600, "Invalid request");
  }
  const { id, method, params } = msg;
  const isNote = id === undefined || id === null;
  if (isNote) return null; // notifications/initialized, cancelled, …
  switch (method) {
    case "initialize": {
      const v = PROTOCOLS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOLS[0];
      return ok(id, { protocolVersion: v, capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "ellinika", title: "Ellinika: Greek learning resources", version: VERSION }, instructions: INSTRUCTIONS });
    }
    case "ping": return ok(id, {});
    case "tools/list":
      return ok(id, { tools: TOOLS.map(({ run, ...t }) => ({ ...t, annotations: { readOnlyHint: true, openWorldHint: false, title: t.title } })) });
    case "tools/call": {
      try {
        const text = await callTool(params?.name, params?.arguments);
        return ok(id, { content: [{ type: "text", text }] });
      } catch (e) {
        if (e.code === -32602) return err(id, -32602, e.message);
        return ok(id, { content: [{ type: "text", text: `Error: ${e.message}` }], isError: true });
      }
    }
    case "resources/list": return ok(id, { resources: [] });
    case "resources/templates/list": return ok(id, { resourceTemplates: [] });
    case "prompts/list": return ok(id, { prompts: [] });
    default: return err(id, -32601, `Method not found: ${method}`);
  }
}

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "GET, POST, DELETE, OPTIONS",
  "access-control-allow-headers": "content-type, accept, authorization, mcp-session-id, mcp-protocol-version, last-event-id",
  "access-control-expose-headers": "mcp-session-id, mcp-protocol-version",
};
const json = (body, status = 200) => new Response(body === null ? null : JSON.stringify(body), {
  status, headers: { ...CORS, ...(body === null ? {} : { "content-type": "application/json; charset=utf-8" }) } });

// Web-standard handler: Request -> Response.
export async function handle(request) {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method === "GET") {
    const accept = request.headers.get("accept") || "";
    if (accept.includes("text/event-stream")) return new Response("This server does not open SSE streams.", { status: 405, headers: { ...CORS, allow: "POST" } });
    return json({ name: "ellinika", version: VERSION, mcp_endpoint: "POST /mcp", tools: TOOLS.map((t) => t.name) });
  }
  if (request.method === "DELETE") return new Response(null, { status: 405, headers: { ...CORS, allow: "POST" } });
  if (request.method !== "POST") return new Response(null, { status: 405, headers: CORS });
  let body;
  try { body = await request.json(); } catch { return json(err(null, -32700, "Parse error"), 400); }
  if (Array.isArray(body)) {
    const out = (await Promise.all(body.map(one))).filter(Boolean);
    return out.length ? json(out) : json(null, 202);
  }
  const r = await one(body);
  return r ? json(r) : json(null, 202);
}
