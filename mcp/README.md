# Ellinika connector (MCP server)

A read-only [Model Context Protocol](https://modelcontextprotocol.io) server that lets any Claude project use this course's content as a custom connector.

## Tools

| Tool | What it does |
|---|---|
| `search` | Full-text search (Greek or English, accents optional) over lessons, grammar outline and guides, readers, B2/C1 exam tasks, listening scripts, writing models and more (about 7,300 items). |
| `fetch` | Read one item in full by id; long items come in parts. |
| `list_resources` | List shelves, or the items on one shelf. The `textbooks` shelf links the PDFs. |
| `lookup_word` | Dictionary: any inflected form → entry, example, collocations, synonyms and full paradigms. English input finds Greek words. |
| `get_vocabulary` | Words in frequency (course) order, filterable by level and part of speech. |
| `practice_items` | Random fill-in-the-blank drills with an answer key. |

## How it works

- `build/build-index.mjs` reads `../library`, `../lessons`, `../data` and `../downloads/textbook/index.html` and writes `generated/catalog.json.gz` (search index) and `generated/lexicon.json.gz` (dictionary, paradigms, drills). Vercel runs it on every deploy, so the connector follows the repo.
- `fetch` reads the full item from the live site, https://devja0717.github.io/ellinika/.
- `lib/mcp.mjs` speaks MCP over Streamable HTTP (stateless JSON responses, no sessions, no auth). `api/mcp.js` is the Vercel function; `/mcp` is routed to it.

Left out on purpose: the `data/grammar` files extracted from Holton et al. and other uploaded books (copyrighted), and the raw `data/c1` sources. Poulopoulou's grammar notes are included with their CC BY-NC-SA 3.0 GR credit.

## Hosting (Vercel, free Hobby plan)

1. vercel.com → Sign up / Log in with GitHub (the account that owns `DevJa0717/ellinika`).
2. Add New → Project → Import `ellinika`.
3. Root Directory: `mcp` (tap Edit). Framework preset: Other. Leave the rest. Deploy.
4. The connector URL is `https://<project>.vercel.app/mcp`. Every push to `main` redeploys.

## Add it to Claude

claude.ai → Settings → Connectors → Add custom connector → name `Ellinika`, URL `https://<project>.vercel.app/mcp` → Add. Then in a chat or project, enable it from the tools menu.

## Local test

```
npm run build && npm test      # builds the index and calls every tool
npm run dev                    # http://localhost:8787/mcp
```
