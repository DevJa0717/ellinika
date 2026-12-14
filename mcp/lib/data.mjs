// Loads the generated catalog and dictionary once per server instance, and fetches
// full documents from the live GitHub Pages site on demand.
import fs from "node:fs";
import zlib from "node:zlib";
import { fold } from "./text.mjs";

export const SITE = (process.env.ELLINIKA_SITE || "https://devja0717.github.io/ellinika/").replace(/\/?$/, "/");

const GEN = new URL("../generated/", import.meta.url);
const load = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL(name, GEN))).toString("utf8"));

let catalog = null;
export function getCatalog() {
  if (catalog) return catalog;
  const c = load("catalog.json.gz");
  c.byId = new Map();
  for (const d of c.docs) {
    d.f = fold(d.t);
    d.ft = fold(`${d.title} ${d.el || ""}`);
    c.byId.set(d.id, d);
  }
  c.shelfById = new Map(c.shelves.map((s) => [s.id, s]));
  return (catalog = c);
}

let lexicon = null;
export function getLexicon() {
  if (lexicon) return lexicon;
  const L = load("lexicon.json.gz");
  L.byLemma = new Map();
  for (const e of L.entries) {
    if (!L.byLemma.has(e.lemma)) L.byLemma.set(e.lemma, []);
    L.byLemma.get(e.lemma).push(e);
  }
  // accent-insensitive: folded form -> lemmas
  L.folded = new Map();
  const put = (k, lemmas) => {
    const f = fold(k);
    let s = L.folded.get(f);
    if (!s) L.folded.set(f, (s = new Set()));
    for (const l of lemmas) s.add(l);
  };
  for (const [form, lemmas] of Object.entries(L.forms)) put(form, lemmas);
  for (const l of L.byLemma.keys()) put(l, [l]);
  const idx = (arr) => new Map(arr.map((w) => [w.l, w]));
  L.nounBy = idx(L.nouns.words);
  L.verbBy = idx(L.verbs);
  L.adjBy = idx(L.adjs.words);
  L.ranked = L.entries.filter((e) => e.rank).sort((a, b) => a.rank - b.rank);
  return (lexicon = L);
}

// Small in-memory cache of fetched JSON files.
const cache = new Map();
export async function fetchJson(p) {
  if (cache.has(p)) return cache.get(p);
  const r = await fetch(SITE + p.split("/").map(encodeURIComponent).join("/"), {
    headers: { "user-agent": "ellinika-mcp" },
  });
  if (!r.ok) throw new Error(`Could not load ${p} from the site (HTTP ${r.status})`);
  const j = await r.json();
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  cache.set(p, j);
  return j;
}
