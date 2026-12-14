// The connector's tools. All are read-only.
import { getCatalog, getLexicon, fetchJson, SITE } from "./data.mjs";
import { fold, render } from "./text.mjs";

const LEVELS = ["A1", "A2", "B1", "B2", "C1"];
const clampInt = (v, lo, hi, dflt) => {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt;
};
const isGreek = (s) => /[Ͱ-Ͽἀ-῿]/.test(s);
// "B1+", "A2–C1", "Γ1" etc. -> does the doc's level range include the wanted level?
function levelMatches(docLevel, want) {
  if (!want) return true;
  const w = want.toUpperCase().replace("Γ", "C").replace("Β", "B").replace("Α", "A");
  const dl = String(docLevel || "").toUpperCase().replace(/Γ/g, "C").replace(/Β/g, "B").replace(/Α/g, "A");
  if (!dl) return false;
  const found = LEVELS.filter((l) => dl.includes(l));
  if (found.length >= 2 && /[–-]/.test(dl)) {
    const a = LEVELS.indexOf(found[0]), b = LEVELS.indexOf(found[found.length - 1]), x = LEVELS.indexOf(w);
    return x >= a && x <= b;
  }
  return found.includes(w) || dl.startsWith(w);
}

// ---------------------------------------------------------------- search
// Teaching material first when scores are close.
const SHELF_BOOST = { lessons: 3, theoria: 3, pos: 2, syntax: 2, cards: 2, "grammar-notes": 2 };
function search({ query, shelf, level, limit }) {
  const C = getCatalog();
  const q = fold(String(query || "")).trim();
  if (!q) throw new Error("query is required");
  limit = clampInt(limit, 1, 50, 10);
  const phrase = q.replace(/^"|"$/g, "");
  const terms = phrase.split(/\s+/).filter(Boolean);
  const hits = [];
  for (const d of C.docs) {
    if (shelf && d.shelf !== shelf) continue;
    if (level && !levelMatches(d.level, level)) continue;
    let score = 0, first = -1, ok = true;
    for (const t of terms) {
      const inTitle = d.ft.includes(t);
      const at = d.f.indexOf(t);
      if (!inTitle && at < 0) { ok = false; break; }
      if (inTitle) score += 10;
      if (at >= 0) {
        if (first < 0) first = at;
        let n = 0, i = at;
        while (i >= 0 && n < 20) { n++; i = d.f.indexOf(t, i + t.length); }
        score += 1 + Math.log2(n);
      }
    }
    if (!ok) continue;
    if (terms.length > 1) {
      if (d.ft.includes(phrase)) score += 15;
      const p = d.f.indexOf(phrase);
      if (p >= 0) { score += 8; first = p; }
    }
    score += SHELF_BOOST[d.shelf] || 0;
    hits.push({ d, score, first });
  }
  hits.sort((a, b) => b.score - a.score);
  const out = hits.slice(0, limit).map(({ d, first }) => {
    let snip = "";
    if (first >= 0) {
      const a = Math.max(0, first - 90), b = Math.min(d.t.length, first + 160);
      snip = (a > 0 ? "…" : "") + d.t.slice(a, b).replace(/\s+/g, " ").trim() + (b < d.t.length ? "…" : "");
    }
    return { id: d.id, title: d.title, shelf: d.shelf, level: d.level || undefined, snippet: snip || undefined };
  });
  return { query, total_matches: hits.length, results: out,
    hint: hits.length ? "Call fetch with an id to read the whole item." : "No match. Try fewer words, the Greek or English word alone, or lookup_word for dictionary words." };
}

// ---------------------------------------------------------------- fetch
async function fetchDoc({ id, offset, max_chars }) {
  const C = getCatalog();
  const d = C.byId.get(String(id || "").trim());
  if (!d) throw new Error(`No item with id "${id}". Use search or list_resources to find ids.`);
  const url = SITE + d.path;
  const sh = C.shelfById.get(d.shelf);
  const head = [`# ${d.title}`, d.el && d.el !== d.title ? d.el : "", `Shelf: ${sh?.title || d.shelf}`,
    d.level ? `Level: ${d.level}` : "", d.unit ? `Course unit: ${d.unit}` : "", `Source: ${url}`,
    d.credit ? d.credit : ""].filter(Boolean).join("\n");
  if (d.pdf) return `${head}\n\nThis is a PDF download: ${url}`;
  let j = await fetchJson(d.path);
  if (d.sub) {
    j = (j[d.sub.key] || []).find((x) => x.id === d.sub.id);
    if (!j) throw new Error(`Item ${d.sub.id} is no longer in ${d.path}`);
  }
  const body = render(j);
  offset = clampInt(offset, 0, 1e9, 0);
  max_chars = clampInt(max_chars, 2000, 100000, 40000);
  const part = body.slice(offset, offset + max_chars);
  const more = offset + max_chars < body.length
    ? `\n\n[Continues: ${body.length - offset - max_chars} more characters. Call fetch with id "${d.id}" and offset ${offset + max_chars}.]` : "";
  return `${head}\n\n${part}${more}`;
}

// ---------------------------------------------------------------- list_resources
function listResources({ shelf, level, offset, limit }) {
  const C = getCatalog();
  if (!shelf) {
    return {
      shelves: C.shelves.map((s) => ({ id: s.id, title: s.title, greek: s.el, items: s.count })),
      also: "lookup_word (dictionary with paradigms and collocations), get_vocabulary (words by frequency), practice_items (fill-in-the-blank drills with answers).",
      site: SITE, built: C.built,
    };
  }
  const sh = C.shelfById.get(shelf);
  if (!sh) throw new Error(`Unknown shelf "${shelf}". Call list_resources without a shelf to see them.`);
  offset = clampInt(offset, 0, 1e6, 0);
  limit = clampInt(limit, 1, 500, 100);
  const all = C.docs.filter((d) => d.shelf === shelf && levelMatches(d.level, level));
  return {
    shelf: { id: sh.id, title: sh.title, greek: sh.el, about: sh.intro || undefined, credit: sh.credit || undefined },
    total: all.length, offset,
    items: all.slice(offset, offset + limit).map((d) => ({ id: d.id, title: d.title, level: d.level || undefined, ...(d.pdf ? { url: SITE + d.path } : {}) })),
    next_offset: offset + limit < all.length ? offset + limit : undefined,
  };
}

// ---------------------------------------------------------------- dictionary
const alts = (s) => String(s || "").split("|").filter(Boolean).join(" / ") || "—";
const PERS = ["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"];
const TENSE = { pres: "present", impf: "imperfect", aor: "aorist (simple past)", dep: "perfective subjunctive stem (θα / να …)", impP: "imperative, perfective (sg / pl)", impI: "imperative, imperfective (sg / pl)" };

function nounTable(w, notes) {
  const f = w.f;
  const rows = ["nominative", "genitive", "accusative", "vocative"].map((c, i) => `${c}: ${alts(f[i])} | ${alts(f[i + 4])}`);
  return [`Declension (singular | plural), gender ${w.g}:`, ...rows, notes?.[w.m] ? `Pattern: ${notes[w.m]}` : ""].filter(Boolean).join("\n");
}
function adjTable(w, notes) {
  const f = w.f, c = ["nominative", "genitive", "accusative", "vocative"];
  const out = ["Declension (masculine / feminine / neuter):"];
  for (const [n, o] of [["singular", 0], ["plural", 12]])
    c.forEach((cs, i) => out.push(`${n} ${cs}: ${[0, 1, 2].map((g) => alts(f[o + i * 3 + g])).join(" / ")}`));
  if (notes?.[w.m]) out.push(`Pattern: ${notes[w.m]}`);
  return out.join("\n");
}
function verbTable(w) {
  const out = [`Conjugation (group ${w.grp || "?"}):`];
  for (const [vk, vn] of [["A", "Active"], ["P", "Passive / mediopassive"]]) {
    const V = w[vk];
    if (!V) continue;
    out.push(`${vn}:`);
    for (const t of ["pres", "impf", "aor", "dep"]) if (V[t]?.some(Boolean)) out.push(`  ${TENSE[t]}: ${V[t].map((x, i) => `${PERS[i]} ${alts(x)}`).join(", ")}`);
    for (const t of ["impP", "impI"]) if (V[t]?.some(Boolean)) out.push(`  ${TENSE[t]}: ${V[t].map(alts).join(" / ")}`);
    if (V.inf) out.push(`  perfect with έχω: έχω ${V.inf}`);
    if (V.ptc) out.push(`  participle: ${V.ptc}`);
    if (V.one_past) out.push("  This verb has one past tense only.");
  }
  return out.join("\n");
}
function describeLemma(L, lemma) {
  const es = L.byLemma.get(lemma) || [];
  const parts = [];
  for (const e of es) {
    parts.push(`## ${e.lemma}${e.translit ? ` (${e.translit})` : ""}: ${e.pos || ""}${e.slang ? ", colloquial" : ""}`);
    parts.push(`Meaning: ${e.gloss}`);
    const meta = [e.cefr_est && `level ≈ ${e.cefr_est}`, e.rank && `course rank ${e.rank}`, e.freq_rank && `frequency rank ${e.freq_rank}`, e.register, e.region && e.region !== "common" && e.region].filter(Boolean);
    if (meta.length) parts.push(meta.join(" · "));
    if (e.example?.el) parts.push(`Example: ${e.example.el} (${e.example.en})`);
  }
  if (!es.length) parts.push(`## ${lemma}`);
  const c = L.colloc[lemma];
  if (c) {
    if (c.collocations?.length) parts.push("Collocations:\n" + c.collocations.map((x) => `- ${x.el}: ${x.en}`).join("\n"));
    for (const k of ["synonyms", "antonyms", "family"]) if (c[k]?.length) parts.push(`${k[0].toUpperCase() + k.slice(1)}: ${c[k].join(", ")}`);
  }
  if (L.nounBy.has(lemma)) parts.push(nounTable(L.nounBy.get(lemma), L.nouns.notes));
  if (L.adjBy.has(lemma)) parts.push(adjTable(L.adjBy.get(lemma), L.adjs.notes));
  if (L.verbBy.has(lemma)) parts.push(verbTable(L.verbBy.get(lemma)));
  const pr = L.pronouns.find((t) => t.l.split(/,\s*/).includes(lemma));
  if (pr) parts.push(`Table (${pr.en}): ${pr.f.map(alts).join(", ")}${pr.note ? `\nNote: ${pr.note}` : ""}`);
  return parts.join("\n");
}

function lookupWord({ word, limit }) {
  const L = getLexicon();
  const w = String(word || "").trim();
  if (!w) throw new Error("word is required");
  limit = clampInt(limit, 1, 25, 8);
  if (isGreek(w)) {
    const lower = w.toLowerCase();
    let lemmas = [...(L.forms[lower] || [])];
    if (L.byLemma.has(lower) && !lemmas.includes(lower)) lemmas.unshift(lower);
    if (L.byLemma.has(w) && !lemmas.includes(w)) lemmas.unshift(w);
    let note = "";
    if (!lemmas.length) {
      lemmas = [...(L.folded.get(fold(w)) || [])];
      if (lemmas.length) note = "(matched without accents)";
    }
    if (!lemmas.length) {
      // phrase or partial: search lemmas and glosses containing it
      const f = fold(w);
      lemmas = [...new Set(L.entries.filter((e) => fold(e.lemma).includes(f)).sort((a, b) => (a.rank || 9e9) - (b.rank || 9e9)).map((e) => e.lemma))].slice(0, limit);
      if (lemmas.length) note = "(no exact form; dictionary words containing it)";
    }
    if (!lemmas.length) return `"${w}" is not in the dictionary (${L.entries.length} entries). Try another form, or search for texts that use it.`;
    const head = lemmas.length > 1 || note ? `"${w}" ${note} → ${lemmas.join(", ")}\n\n` : "";
    return head + lemmas.slice(0, limit).map((l) => describeLemma(L, l)).join("\n\n");
  }
  // English -> Greek: whole-word match in glosses, most frequent first
  const re = new RegExp(`(^|[^a-z])${w.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}([^a-z]|$)`);
  const found = L.entries.filter((e) => re.test(String(e.gloss).toLowerCase()))
    .sort((a, b) => {
      const ea = String(a.gloss).toLowerCase().startsWith(w.toLowerCase()) ? 0 : 1, eb = String(b.gloss).toLowerCase().startsWith(w.toLowerCase()) ? 0 : 1;
      return ea - eb || (a.rank || 9e9) - (b.rank || 9e9);
    });
  if (!found.length) return `No Greek word with "${w}" in its English meaning.`;
  const top = found.slice(0, limit);
  return `English "${w}": ${found.length} Greek words; the ${top.length} most useful:\n` +
    top.map((e) => `- ${e.lemma} (${e.pos}${e.cefr_est ? `, ${e.cefr_est}` : ""}${e.slang ? ", colloquial" : ""}): ${e.gloss}`).join("\n") +
    `\n\nCall lookup_word with a Greek word for its full entry, forms and collocations.`;
}

function getVocabulary({ from_rank, count, level, pos, with_examples }) {
  const L = getLexicon();
  from_rank = clampInt(from_rank, 1, 1e6, 1);
  count = clampInt(count, 1, 300, 50);
  let list = L.ranked.filter((e) => e.rank >= from_rank);
  if (level) list = list.filter((e) => (e.cefr_est || "").toUpperCase() === level.toUpperCase());
  if (pos) list = list.filter((e) => (e.pos || "").toLowerCase().startsWith(pos.toLowerCase()));
  const rows = list.slice(0, count);
  return {
    about: "The app's 19,414-word dictionary in course order (most frequent first; bands of 500 in the app's frequency course). Glosses and examples written for the app; frequency from OpenSubtitles 2018 (CC BY-SA 4.0).",
    words: rows.map((e) => ({ rank: e.rank, greek: e.lemma, pos: e.pos, english: e.gloss, level: e.cefr_est,
      ...(with_examples && e.example?.el ? { example: `${e.example.el} | ${e.example.en}` } : {}) })),
    next_from_rank: rows.length === count && list[count] ? list[count].rank : undefined,
  };
}

// Deterministic shuffle so a seed repeats the same set.
function rng(seed) {
  let s = (seed >>> 0) || 1;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
}
function practiceItems({ kind, level, lemma, count, seed }) {
  const L = getLexicon();
  const K = { verb: "v", noun: "n", adjective: "a" }[String(kind || "").toLowerCase()];
  count = clampInt(count, 1, 50, 10);
  let pool = L.context;
  if (K) pool = pool.filter((x) => x.k === K);
  if (level) pool = pool.filter((x) => x.lv === level.toUpperCase());
  if (lemma) pool = pool.filter((x) => x.l === lemma);
  if (!pool.length) return "No drill items match. Kinds: verb, noun, adjective; levels A1–C1.";
  const r = rng(seed ?? Date.now());
  const picked = [];
  const seen = new Set();
  while (picked.length < Math.min(count, pool.length)) {
    const i = Math.floor(r() * pool.length);
    if (!seen.has(i)) { seen.add(i); picked.push(pool[i]); }
  }
  return {
    instructions: "Fill the blank with the right form of the word in brackets. Answers are listed separately so you can quiz first.",
    items: picked.map((x, i) => ({ n: i + 1, sentence: x.s, word: x.l, english: x.en, level: x.lv })),
    answers: picked.map((x, i) => `${i + 1}. ${x.a}`),
  };
}

// ---------------------------------------------------------------- registry
const LEVEL_PROP = { type: "string", description: "CEFR level filter: A1, A2, B1, B2 or C1 (Γ1 = C1)." };
export const TOOLS = [
  {
    name: "search",
    title: "Search Greek learning resources",
    description: "Full-text search (Greek or English, accents optional) across every lesson, grammar guide and outline chapter, graded and bilingual reader chapter, B2 and C1 (Γ1) exam practice task, listening script, writing and speaking model, error-hunt and word-family unit in the Ellinika app. Returns ids, titles, levels and a snippet; read an item with fetch. Use quotes for an exact phrase.",
    inputSchema: { type: "object", properties: {
      query: { type: "string", description: "Words or a phrase, e.g. 'παθητική φωνή', 'genitive plural', 'Cavafy', 'job interview'." },
      shelf: { type: "string", description: "Optional shelf id from list_resources, e.g. lessons, exam, listening, theoria, istoria." },
      level: LEVEL_PROP,
      limit: { type: "integer", description: "Max results, 1–50 (default 10)." },
    }, required: ["query"] },
    run: search,
  },
  {
    name: "fetch",
    title: "Read one resource",
    description: "Read one item in full by its id (from search or list_resources): a lesson with its rules, tables and practice, a reader chapter with Greek text, English and notes, an exam task with questions and answer key, a listening script with questions, and so on. Long items come in parts: pass offset to continue.",
    inputSchema: { type: "object", properties: {
      id: { type: "string", description: "Item id, e.g. 'lessons/b1-aspect' or 'exam/b2-tasks-97/b2-p105-reading-1'." },
      offset: { type: "integer", description: "Character offset for long items (default 0)." },
      max_chars: { type: "integer", description: "Characters per part, 2,000–100,000 (default 40,000)." },
    }, required: ["id"] },
    run: fetchDoc,
  },
  {
    name: "list_resources",
    title: "Browse shelves and items",
    description: "Without a shelf: list every shelf (course lessons, grammar outline, part-of-speech guides, syntax, grammar cards, readers, exam sets, listening, writing workbook, dialects, textbook PDFs…) with item counts. With a shelf id: list its items (ids, titles, levels), paged.",
    inputSchema: { type: "object", properties: {
      shelf: { type: "string", description: "Shelf id; omit to list shelves." },
      level: LEVEL_PROP,
      offset: { type: "integer", description: "Paging offset (default 0)." },
      limit: { type: "integer", description: "Items per page, 1–500 (default 100)." },
    } },
    run: listResources,
  },
  {
    name: "lookup_word",
    title: "Greek dictionary lookup",
    description: "Look up a Greek word in any inflected form (accents optional) and get its dictionary entry: meaning, level, frequency rank, example sentence, collocations, synonyms, opposites, word family and full declension or conjugation tables. Give an English word instead to find Greek words with that meaning. Covers 19,414 words plus 927 colloquial and slang entries.",
    inputSchema: { type: "object", properties: {
      word: { type: "string", description: "A Greek form (e.g. 'γράφτηκε', 'των πόλεων' → use 'πόλεων') or an English word (e.g. 'proud')." },
      limit: { type: "integer", description: "Max entries, 1–25 (default 8)." },
    }, required: ["word"] },
    run: lookupWord,
  },
  {
    name: "get_vocabulary",
    title: "Vocabulary by frequency",
    description: "List dictionary words in frequency (course) order with English meanings: build word lists, flashcards or reading prep. Filter by level and part of speech; page with from_rank.",
    inputSchema: { type: "object", properties: {
      from_rank: { type: "integer", description: "Start at this course rank (default 1)." },
      count: { type: "integer", description: "How many words, 1–300 (default 50)." },
      level: LEVEL_PROP,
      pos: { type: "string", description: "Part of speech, e.g. noun, verb, adjective, adverb." },
      with_examples: { type: "boolean", description: "Include an example sentence with each word." },
    } },
    run: getVocabulary,
  },
  {
    name: "practice_items",
    title: "Fill-in-the-blank drills",
    description: "Random fill-in-the-blank sentences from the app's declension and conjugation drill books (18,673 items), each with the base word, English meaning and level, plus an answer key. Filter by kind (verb, noun, adjective), level or a specific word. Pass the same seed to repeat a set.",
    inputSchema: { type: "object", properties: {
      kind: { type: "string", enum: ["verb", "noun", "adjective"], description: "Which word class to drill." },
      level: LEVEL_PROP,
      lemma: { type: "string", description: "Only items for this dictionary word, e.g. 'πόλη'." },
      count: { type: "integer", description: "1–50 (default 10)." },
      seed: { type: "integer", description: "Optional number to make the selection repeatable." },
    } },
    run: practiceItems,
  },
];

export async function callTool(name, args) {
  const t = TOOLS.find((x) => x.name === name);
  if (!t) throw Object.assign(new Error(`Unknown tool ${name}`), { code: -32602 });
  const r = await t.run(args || {});
  return typeof r === "string" ? r : JSON.stringify(r, null, 1);
}
