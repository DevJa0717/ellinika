// Builds the connector's search catalog and dictionary from the repository.
// Run from mcp/: `node build/build-index.mjs` (Vercel runs it as the build step).
// Reads ../library, ../lessons, ../data and ../downloads; writes generated/*.json.gz.
//
// Left out on purpose: data/grammar files extracted from Holton et al. "Greek: An
// Essential Grammar" and from other uploaded books (copyrighted), data/c1 raw sources,
// and Devon's uploaded book scans (not in the repo at all). Poulopoulou's CC BY-NC-SA
// grammar notes are included and credited.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { strings } from "../lib/text.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(process.env.ELLINIKA_ROOT || path.join(HERE, "..", ".."));
const OUT = path.join(HERE, "..", "generated");
const rd = (p) => JSON.parse(fs.readFileSync(path.join(ROOT, p), "utf8"));
const ex = (p) => fs.existsSync(path.join(ROOT, p));
const ls = (p) => fs.readdirSync(path.join(ROOT, p)).filter((f) => f.endsWith(".json")).sort((a, b) => a.localeCompare(b, "en", { numeric: true }));

const docs = [];
const shelves = {};
const POULOPOULOU =
  "Source: Poulopoulou, Modern Greek: Grammar Notes for Absolute Beginners (A1-A2), ΣΕΑΒ/Kallipos 2015, licensed CC BY-NC-SA 3.0 GR. Non-commercial use only; share alike.";

function shelf(id, el, title, extra = {}) {
  shelves[id] ??= { id, el, title, count: 0, ...extra };
  return shelves[id];
}
function add(d, body) {
  d.t = strings(body).join("\n").replace(/[ \t]+/g, " ");
  docs.push(d);
  shelves[d.shelf].count++;
}
const levelOf = (o) => o?.level || o?.span || o?.lv || o?.cefr || "";

// ---- library shelves --------------------------------------------------------
const idx = rd("library/index.json").shelves;
const meta = Object.fromEntries(idx.map((s) => [s.id, s]));
const SKIP_SHELVES = new Set(["drills", "lexi"]); // served by lookup_word / get_vocabulary / practice_items
for (const dir of fs.readdirSync(path.join(ROOT, "library")).sort()) {
  if (!fs.statSync(path.join(ROOT, "library", dir)).isDirectory() || SKIP_SHELVES.has(dir)) continue;
  const m = meta[dir] || {};
  let sindex = null;
  if (ex(`library/${dir}/index.json`)) sindex = rd(`library/${dir}/index.json`);
  const sh = shelf(dir, m.el || sindex?.el || dir, m.title || sindex?.title || dir, {
    intro: sindex?.intro_en || "",
  });
  // per-chapter titles/levels from the shelf index, when it has one
  const known = {};
  for (const it of sindex?.items || []) if (it.file || it.id) known[(it.file || it.id + ".json").split("/").pop()] = it;
  for (const f of ls(`library/${dir}`)) {
    if (f === "index.json" || f === "gloss.json") continue;
    const p = `library/${dir}/${f}`;
    const j = rd(p);
    const base = f.replace(/\.json$/, "");
    if (dir === "exam" && Array.isArray(j.tasks)) {
      const lv = base.startsWith("c1") ? "C1" : "B2";
      const set = (j.description || "").match(/set (\d+)/i)?.[1] || base.split("-").pop();
      for (const t of j.tasks) {
        const paper = (t.paper || "").split("—").pop().trim();
        add({ id: `exam/${base}/${t.id}`, shelf: dir, path: p, sub: { key: "tasks", id: t.id },
          title: `${lv === "C1" ? "Γ1" : "Β2"} practice set ${set}: ${t.title || t.id}${paper ? ` (${paper})` : ""}`,
          level: lv }, t);
      }
      continue;
    }
    if (dir === "listening" && Array.isArray(j.items)) {
      for (const it of j.items)
        add({ id: `listening/${base}/${it.id}`, shelf: dir, path: p, sub: { key: "items", id: it.id },
          title: `${it.title}${it.title_en ? ` (${it.title_en})` : ""}`, level: it.level || "", type: it.type || "" }, it);
      continue;
    }
    const k = known[f] || {};
    const title = j.title || k.title || j.el || base;
    add({ id: `${dir}/${base}`, shelf: dir, path: p, title, el: j.el || k.el || "",
      level: levelOf(j) || levelOf(k) }, j);
  }
}

// ---- lessons ------------------------------------------------------------------
const course = rd("lessons/course.json");
shelf("lessons", "Μαθήματα", "Course lessons A1–C1 plus colloquial Greek: rules, tables, examples and practice sets", { intro: course.intro });
const inCourse = {};
for (const u of course.units)
  for (const l of u.lessons) if (l.file) inCourse[l.file] = { unit: `${u.label}: ${u.title}`, ...l };
for (const f of ls("lessons")) {
  if (f === "course.json" || f === "videos.json") continue;
  const j = rd(`lessons/${f}`);
  const c = inCourse[f] || {};
  const lv = (c.unit || "").match(/^(A1|A2|B1|B2|C1|Colloquial)/)?.[1] || (f.match(/^(a1|a2|b1|b2|c1)-/)?.[1] || "").toUpperCase();
  add({ id: `lessons/${f.replace(/\.json$/, "")}`, shelf: "lessons", path: `lessons/${f}`,
    title: j.title || c.title || f, el: j.el || c.el || "", level: lv, unit: c.unit || "" }, j);
}

// ---- Poulopoulou grammar notes (CC BY-NC-SA), never the Holton extractions ------
shelf("grammar-notes", "Σημειώσεις γραμματικής", "Beginner grammar notes from Poulopoulou (CC BY-NC-SA 3.0 GR): present groups, aorist and future, pronouns, noun dependents", { credit: POULOPOULOU });
for (const f of ls("data/grammar")) {
  const j = rd(`data/grammar/${f}`);
  if (!/Poulopoulou/.test(String(j.source || "")) || !/CC BY-NC-SA/.test(String(j.source))) continue;
  const base = f.replace(/\.json$/, "");
  add({ id: `grammar-notes/${base}`, shelf: "grammar-notes", path: `data/grammar/${f}`,
    title: `Grammar notes: ${base.replace(/-/g, " ")}`, level: "A1–A2", credit: POULOPOULOU }, j);
}

// ---- textbook PDFs -----------------------------------------------------------
shelf("textbooks", "Βιβλία PDF", "Companion textbooks and readers as PDF downloads (A1–C1 textbooks, readers, workbooks, word books)");
const html = fs.readFileSync(path.join(ROOT, "downloads/textbook/index.html"), "utf8");
for (const m of html.matchAll(/<a href="([^"]+\.pdf)">([\s\S]*?)<\/a>/g)) {
  const label = m[2].replace(/<small>/g, " · ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  const d = { id: `textbooks/${m[1].replace(/\.pdf$/, "")}`, shelf: "textbooks", path: `downloads/textbook/${m[1]}`,
    title: `${m[1].replace(/^Ellinika-|\.pdf$/g, "").replace(/-/g, " ")}: ${label}`, level: "", pdf: true };
  if (!docs.some((x) => x.id === d.id)) add(d, label);
}

// ---- dictionary ---------------------------------------------------------------
const core = [...rd("data/lexicon/core-1000.json"), ...rd("data/lexicon/core-3000.json")];
const colloc = rd("data/lexicon/collocations.json").entries;
const forms = rd("data/lexicon/forms-index.json").forms;
const D = (n) => rd(`library/drills/${n}.json`);
const nouns = D("nouns"), verbs = D("verbs"), adjs = D("adjectives"), pron = D("pronouns"), context = D("context");
const slang = ex("data/colloquial/colloquial-lexicon.json") ? rd("data/colloquial/colloquial-lexicon.json") : [];
const pick = (o, ks) => Object.fromEntries(ks.filter((k) => o[k] !== undefined && o[k] !== "").map((k) => [k, o[k]]));
const entries = core.map((e) => pick(e, ["lemma", "translit", "pos", "form_key", "gloss", "example", "cefr_est", "freq_rank", "rank"]));
for (const e of slang) entries.push({ ...pick(e, ["lemma", "translit", "pos", "gloss", "example", "cefr_est", "register", "region"]), slang: true });
const lexicon = {
  entries,
  colloc,
  forms,
  nouns: { notes: nouns.notes, words: nouns.words },
  verbs: verbs.words,
  adjs: { notes: adjs.notes, words: adjs.words },
  pronouns: pron.tables,
  context: context.items,
  credits: {
    frequency: "OpenSubtitles 2018 frequency list (hermitdave/FrequencyWords, CC BY-SA 4.0)",
    paradigms: nouns.source,
  },
};

// ---- write ------------------------------------------------------------------
fs.mkdirSync(OUT, { recursive: true });
let git = "";
try { git = fs.readFileSync(path.join(ROOT, ".git/HEAD"), "utf8").trim(); } catch {}
const catalog = { built: new Date().toISOString(), git, shelves: Object.values(shelves), docs };
const gz = (o) => zlib.gzipSync(Buffer.from(JSON.stringify(o)), { level: 9 });
const c = gz(catalog), l = gz(lexicon);
fs.writeFileSync(path.join(OUT, "catalog.json.gz"), c);
fs.writeFileSync(path.join(OUT, "lexicon.json.gz"), l);
console.log(`catalog: ${docs.length} documents on ${Object.keys(shelves).length} shelves, ${(c.length / 1e6).toFixed(1)} MB gz`);
console.log(`lexicon: ${entries.length} entries, ${(l.length / 1e6).toFixed(1)} MB gz`);
