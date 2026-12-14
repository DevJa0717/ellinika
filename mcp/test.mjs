// Smoke test of every tool, in-process: `node test.mjs`
import { handle } from "./lib/mcp.mjs";
const call = async (method, params, id = 1) => {
  const r = await handle(new Request("http://x/mcp", { method: "POST", headers: { "content-type": "application/json", accept: "application/json, text/event-stream" }, body: JSON.stringify({ jsonrpc: "2.0", id, method, params }) }));
  return r.json();
};
const tool = async (name, args) => {
  const t0 = Date.now();
  const r = await call("tools/call", { name, arguments: args });
  const text = r.result?.content?.[0]?.text ?? JSON.stringify(r);
  console.log(`\n=== ${name} ${JSON.stringify(args)} (${Date.now() - t0} ms)${r.result?.isError ? " ERROR" : ""}\n${text.slice(0, Number(process.env.CHARS || 900))}`);
  if ((r.error || r.result?.isError) && args.id !== "nope") process.exitCode = 1;
  return r;
};
const init = await call("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "t", version: "0" } });
console.log(init.result.protocolVersion, init.result.serverInfo);
console.log((await call("tools/list", {})).result.tools.map((t) => t.name).join(", "));
await tool("list_resources", {});
await tool("list_resources", { shelf: "exam", level: "C1", limit: 3 });
await tool("search", { query: "παθητική φωνή", limit: 3 });
await tool("search", { query: "job interview", level: "B2", limit: 3 });
await tool("search", { query: "kavafis", limit: 3 });
await tool("fetch", { id: "lessons/b1-aspect", max_chars: 2000 });
await tool("fetch", { id: "exam/b2-tasks-97/b2-p105-reading-1", max_chars: 2500 });
await tool("lookup_word", { word: "γράφτηκε" });
await tool("lookup_word", { word: "πολεων" });
await tool("lookup_word", { word: "proud" });
await tool("get_vocabulary", { from_rank: 5000, count: 5, with_examples: true });
await tool("practice_items", { kind: "noun", level: "B2", count: 3, seed: 7 });
await tool("fetch", { id: "nope" });
