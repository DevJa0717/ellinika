// Text helpers shared by the build script and the server.

// Lowercase, strip accents and diaeresis, final sigma -> sigma.
export function norm(s) {
  return String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/ς/g, "σ")
    .replace(/\s+/g, " ")
    .trim();
}

// Keys that are app plumbing, image credits or tap-lookup tables, not content.
const SKIP = new Set([
  "gloss", "image", "image_ideas", "credit", "license", "source_url", "source_title",
  "cover", "markers", "accept", "lex", "set", "voice", "rights", "file", "img",
  "audio", "pictures", "related_files", "lookup", "id",
]);

// Every string in a JSON value, for the search index.
export function strings(v, out = []) {
  if (typeof v === "string") out.push(v);
  else if (Array.isArray(v)) v.forEach((x) => strings(x, out));
  else if (v && typeof v === "object")
    for (const [k, x] of Object.entries(v)) if (!SKIP.has(k)) strings(x, out);
  return out;
}

const isPrim = (x) => x === null || ["string", "number", "boolean"].includes(typeof x);

// Render JSON content as indented, YAML-like plain text: readable and compact.
export function render(v, ind = "") {
  if (isPrim(v)) return String(v ?? "");
  const lines = [];
  const pad = (s, p) => String(s).replace(/\n/g, "\n" + p);
  if (Array.isArray(v)) {
    if (v.every(isPrim)) return v.filter((x) => x !== "" && x !== null).join(" | ");
    for (const x of v) {
      if (isPrim(x)) { lines.push(`${ind}- ${pad(x, ind + "  ")}`); continue; }
      const r = render(x, ind + "  ");
      lines.push(`${ind}-` + (r.startsWith(ind + "  ") ? " " + r.slice(ind.length + 2) : "\n" + r));
    }
    return lines.join("\n");
  }
  for (const [k, x] of Object.entries(v)) {
    if (SKIP.has(k) || x === "" || x === null || x === false) continue;
    if (Array.isArray(x) && !x.length) continue;
    if (typeof x === "object" && x && !Array.isArray(x) && !Object.keys(x).length) continue;
    if (isPrim(x) || (Array.isArray(x) && x.every(isPrim)))
      lines.push(`${ind}${k}: ${pad(render(x), ind + "  ")}`);
    else lines.push(`${ind}${k}:\n${render(x, ind + "  ")}`);
  }
  return lines.join("\n");
}

// Length-preserving fold (one char in, one char out), so a match position in the
// folded text is the same position in the original text, for snippets.
const FOLD = new Map();
export function fold(s) {
  return String(s ?? "").toLowerCase().replace(/[^\x00-\x7f]/g, (c) => {
    let r = FOLD.get(c);
    if (r === undefined) {
      r = c.normalize("NFD")[0] || c;
      if (r === "ς") r = "σ";
      FOLD.set(c, r);
    }
    return r;
  });
}
