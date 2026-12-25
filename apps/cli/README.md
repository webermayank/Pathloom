
# Pathloom (`@pathloom/cli`)

**See how your TypeScript and JavaScript codebase connects—locally, before you change it.**

Pathloom indexes your repository with Tree-sitter and SQLite, builds a directed dependency graph, and opens an **interactive Graph Explorer** in your browser so you can trace imports, calls, and inheritance without cloud services, accounts, or mandatory AI.

- [GitHub Repository](https://github.com/webermayank/Pathloom)
- [Report an Issue](https://github.com/webermayank/Pathloom/issues)
- [Architecture Docs](https://github.com/webermayank/Pathloom/blob/main/docs/architecture.md)
- [Benchmarks](https://github.com/webermayank/Pathloom/blob/main/docs/benchmarks.md)

---

## Why Pathloom?

- **Interactive dependency tracing:** Start from a focused hub-file view, click any file or function, and expand callers, callees, dependencies, dependents, or inheritance **in place** without losing your zoom or pan.
- **Honest relationship tracking:** Resolved `IMPORTS`, `RE_EXPORTS`, `CALLS`, `EXTENDS`, and `IMPLEMENTS` edges are separated from unresolved/syntactic references—Pathloom never fabricates target symbols.
- **Local-first incremental indexing:** Source files are hashed with SHA-256 and stored in `<repo>/.pathloom/index.sqlite`. Only changed files are re-parsed on subsequent runs.
- **Fast offline search:** Query symbol names, file paths, comments, and source snippets using SQLite FTS5, with optional local semantic search via Ollama + LanceDB.
- **Optional AI explanations:** Core features work 100% offline. When you want a deeper explanation of a selected node, connect local Ollama, Google Gemini, OpenAI, or an OpenAI-compatible endpoint.

---

## Requirements

- **Node.js `>=22.13.0`** (required for built-in unflagged `node:sqlite`)
- **Supported source files:** `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`
- **Optional:** [Ollama](https://ollama.com/) for local embeddings (`nomic-embed-text`) or local chat explanations (`llama3.2`)


---

## Quick Start

Install globally and run inside any TypeScript or JavaScript repository:

```bash
npm install -g @pathloom/cli
pathloom index .
pathloom dashboard .
```


The Graph Explorer opens at `http://127.0.0.1:4317` (bound strictly to loopback).
Add `.pathloom/` to your repository's `.gitignore` to keep the local SQLite index out of version control.


### Local Project Install or `npx`

```bash
# Project-local dev dependency
npm install --save-dev @pathloom/cli
npx pathloom index .
npx pathloom dashboard .

# One-off without installing globally
npx @pathloom/cli --version
```

---


## Exploring a Function

| After running `pathloom index .` and `pathloom dashboard .`:   |

1. Press **`/`** in the Graph Explorer to jump to a file or function (for example, `createDashboardServer`).
2. Click the node to open the **Details** panel with its source preview, exported status, and source location (`Open in VS Code`).
3. Use **Explore In Place** to expand **Callers**, **Callees**, **Parent**, or **Inheritance** around the clicked node without resetting the canvas layout.
4. Click **Undo expand** to step back, or press **`Esc`** to clear selection.
5. Check the **Unresolved / Syntactic** section in the Details panel to see external calls, built-ins, or dynamic references that were intentionally left unresolved.

---

## CLI Reference

| Command                                                                                                                                  | Description                                                   |
| :--------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------ |
| `pathloom scan <path> [--max-file-size <mb>] [--json]`                                                                                   | Discover source files while respecting `.gitignore`           |
| `pathloom parse <path> [--max-file-size <mb>] [--json]`                                                                                  | Parse TS/TSX/JS files and extract symbols, imports, and calls |
| `pathloom index <path> [--force] [--max-file-size <mb>] [--json]`                                                                        | Incrementally index into `<repo>/.pathloom/index.sqlite`      |
| `pathloom graph build <path> [--json]`                                                                                                   | Build and validate the directed dependency graph              |
| `pathloom graph stats <path> [--json]`                                                                                                   | Show node, edge, component, and unresolved counts             |
| `pathloom graph deps <file> [--repo <path>] [--transitive] [--max-depth <n>] [--json]`                                                   | List outgoing dependencies for a file                         |
| `pathloom graph dependents <file> [--repo <path>] [--transitive] [--max-depth <n>] [--json]`                                             | List incoming dependents for a file                           |
| `pathloom graph cycles <path> [--json]`                                                                                                  | Detect directed import/call cycles                            |
| `pathloom graph path <source> <target> [--repo <path>] [--json]`                                                                         | Find the shortest directed path between two files             |
| `pathloom search <query> [--limit <1-100>] [--type <kind>] [--path <p>] [--file <f>] [--repo <path>] [--advanced] [--json]`              | Offline SQLite FTS5 keyword search                            |
| `pathloom embeddings build\|rebuild\|stats <path>`                                                                                       | Optional local Ollama + LanceDB vector indexing               |
| `pathloom semantic-search <query> [--limit <1-100>] [--type <kind>] [--path <p>] [--file <f>] [--repo <path>] [--model <name>] [--json]` | Optional semantic search via local Ollama + LanceDB           |
| `pathloom dashboard [path] [--port <0-65535>] [--no-open]`                                                                               | Launch the local Graph Explorer on `127.0.0.1`                |
| `pathloom ai setup\|status\|revoke-consent\|remove`                                                                                      | Configure optional chat explanations                          |

All inspection commands accept `--json` for machine-readable output.

---

## Optional AI Explanations

Core Pathloom requires no AI configuration. Explanations use a **chat/generation model**, kept strictly separate from semantic-search embeddings (`nomic-embed-text`).

```bash
pathloom ai setup          # Guided setup: Ollama, OpenAI, Google Gemini, or OpenAI-compatible
pathloom ai status --check # Verify reachability without running generation
pathloom ai revoke-consent # Revoke saved consent for remote providers
pathloom ai remove         # Remove saved config and stored OS credential
```

- **Ollama (local):** Defaults to `http://127.0.0.1:11434`. No API key required, no confirmation dialog, and code stays on loopback.
- **Google Gemini (remote):** Enter your key from Google AI Studio via hidden input. Pathloom checks `/models` automatically (without running generation) and selects an available fast model such as `gemini-flash-lite-latest`. Free-tier access and quota limits depend on Google's policies and your account/project eligibility.
- **OpenAI (remote):** Enter your API key via hidden input. Pathloom checks `/models` automatically and selects an available chat model such as `gpt-4o-mini`.
- **OpenAI-compatible endpoint:** Supply any custom HTTP/HTTPS base URL and model name.

### Environment Variable Overrides

```bash
PATHLOOM_AI_PROVIDER=ollama|openai|gemini|openai-compatible
PATHLOOM_AI_MODEL=<chat-model-name>
PATHLOOM_AI_BASE_URL=<endpoint-url>
PATHLOOM_AI_API_KEY=<secret>       # Remote providers (or GEMINI_API_KEY for Gemini)
PATHLOOM_AI_TIMEOUT_MS=45000       # Optional timeout in ms (min 1000)

# Separate semantic-search embedding settings
PATHLOOM_EMBEDDING_PROVIDER=ollama
PATHLOOM_EMBEDDING_MODEL=nomic-embed-text
PATHLOOM_OLLAMA_BASE_URL=http://127.0.0.1:11434
```

---

## Privacy, Security & Known Limitations

- **Core local processing:** `scan`, `parse`, `index`, `graph`, `search`, and `dashboard` run locally with no network calls.
- **Remote AI consent:** Before sending context to a remote provider (`openai`, `gemini`, or a non-loopback `openai-compatible` URL), the dashboard prompts you to **Send once**, **Remember & send**, or **Cancel**. Consent is enforced server-side and can be revoked anytime via the UI or `pathloom ai revoke-consent`.
- **Bounded context & best-effort redaction:** Remote requests send only the selected node's source snippet (default cap `6,000` characters) and up to `12` direct 1-hop relationship summaries per section (names, kinds, paths, lines). Best-effort secret redaction masks common key/token/private-key patterns before sending, but **cannot guarantee removal of all secrets**—always review sensitive files before using a remote provider.
- **Dashboard API hardening:** The server binds to `127.0.0.1`, validates loopback `Host` and `Origin` headers, and protects `POST /api/ai/*` routes with a per-server CSRF token.
- **Credential storage:** API keys are never written to plaintext config files. Windows uses Windows Credential Manager (stdin transfer) and Linux uses `secret-tool` when installed (stdin transfer). **Automatic macOS Keychain persistence is currently disabled** to avoid exposing secrets in process arguments; on macOS, set `PATHLOOM_AI_API_KEY` (or `GEMINI_API_KEY` for Gemini) in your shell environment.
- **Known limitations:**
  - Currently supports TypeScript and JavaScript only (`.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`).
  - Cross-package bare workspace imports, built-ins, and untyped receiver calls remain unresolved rather than guessed.
  - File renames are tracked as deletion plus addition during incremental indexing.
  - Global `~/.gitignore_global` and `.git/info/exclude` are not read.

---

## Benchmarks & Documentation

Measured on Pathloom itself (`165` source files, `4,144` symbols, `0` syntax errors, commit `9662ae4`, Node `v26.13.0`):

- Initial indexing: `1,476 ms` internal median (`3,506 ms` CLI wall-clock)
- Incremental indexing (no changes): `233 ms` internal median (`2,261 ms` wall-clock)
- Incremental indexing (1 file changed): `331 ms` internal median (`2,416 ms` wall-clock)
- Graph construction (`4,309` nodes, `5,105` edges): `93 ms` internal median
- FTS5 search (`942` documents): `11.8–14.6 ms` internal median

See [docs/benchmarks.md](https://github.com/webermayank/Pathloom/blob/main/docs/benchmarks.md) for methodology and limitations, [docs/architecture.md](https://github.com/webermayank/Pathloom/blob/main/docs/architecture.md) for internals, and the root [README](https://github.com/webermayank/Pathloom#readme) for contributor instructions.

---

## License

MIT
