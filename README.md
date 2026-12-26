# Pathloom

**Local-first code intelligence CLI and interactive dependency graph explorer for TypeScript and JavaScript repositories.**

Pathloom indexes your codebase locally into SQLite, parses symbols and relationships with Tree-sitter, builds a directed dependency graph, provides offline full-text keyword search (FTS5), and launches a visual graph explorer in your browser—no account, cloud service, or LLM required.

Optional integrations add local semantic search (Ollama + LanceDB) and graph-aware **Explain with AI** inside the dashboard using local Ollama or your own API key (OpenAI, Google Gemini, or any OpenAI-compatible endpoint).

For more detailed documentation visit - [Pathloom](https://pathloom-two.vercel.app/).

---

## Requirements

- **Node.js `>=22.13.0`** (required for built-in `node:sqlite`)
- **Optional:** [Ollama](https://ollama.com/) for local embeddings (`nomic-embed-text`) or local chat explanations (`llama3.2`)

---

## Install

```bash
npm install -g @pathloom/cli
```

Verify installation:

```bash
pathloom --version
pathloom --help
```

---

## Quick Start

Run inside any TypeScript or JavaScript repository:

```bash
# 1. Scan discovered source files (respects .gitignore)
pathloom scan .

# 2. Parse and incrementally index into .pathloom/index.sqlite
pathloom index .

# 3. Launch the interactive graph explorer at http://127.0.0.1:4317
pathloom dashboard .
```

All core index data stays inside `<repo>/.pathloom/` (add `.pathloom/` to your repository's `.gitignore`).

---

## CLI Reference

### Scan, Parse & Index

```bash
pathloom scan <path> [--max-file-size <mb>] [--json]
pathloom parse <path> [--max-file-size <mb>] [--json]
pathloom index <path> [--force] [--max-file-size <mb>] [--json]
```

- **Supported extensions:** `.ts`, `.tsx`, `.js`, `.jsx`, `.mjs`, `.cjs`
- **Incremental indexing:** Uses SHA-256 content hashes so unchanged files are skipped on re-index.
- **Ignore rules:** Respects root and nested `.gitignore` files and skips `node_modules/`, `.git/`, `dist/`, `build/`, `.next/`, `coverage/`, `.pathloom/`, `.env*`, and binary files.

### Dependency Graph

```bash
pathloom graph build <path> [--json]
pathloom graph stats <path> [--json]
pathloom graph deps <file> [--repo <path>] [--transitive] [--max-depth <n>] [--json]
pathloom graph dependents <file> [--repo <path>] [--transitive] [--max-depth <n>] [--json]
pathloom graph cycles <path> [--json]
pathloom graph path <source> <target> [--repo <path>] [--json]
```

Resolved imports, re-exports, and containment edges are tracked separately from unresolved/syntactic references—Pathloom never fabricates targets.

### Keyword Search (Offline SQLite FTS5)

```bash
pathloom search "createDashboardServer"
pathloom search "session validation" --limit 10
pathloom search "Database" --type class --path packages/core
pathloom search "config" --file "*.ts"
pathloom search "auth AND token" --advanced --json
```

### Semantic Search (Optional — Local Ollama + LanceDB)

```bash
ollama pull nomic-embed-text
pathloom embeddings build .
pathloom embeddings stats .
pathloom semantic-search "database connection pooling" --limit 5
pathloom embeddings rebuild .
```

Vector embeddings are stored locally at `<repo>/.pathloom/vectors/`.

### Graph Explorer Dashboard

```bash
pathloom dashboard .
pathloom dashboard . --port 4400 --no-open
```

Binds strictly to `127.0.0.1` with loopback `Host`/`Origin` validation and a per-server CSRF token on `/api/ai/*` endpoints.

### Optional AI Explanations

```bash
pathloom ai setup            # Interactive setup (Ollama, OpenAI, Google Gemini, OpenAI-compatible)
pathloom ai status [--check] # Inspect config & readiness without exposing secrets
pathloom ai revoke-consent   # Revoke saved consent for remote providers
pathloom ai remove           # Remove saved config and OS credential
```

- **Local Ollama:** Data stays on `127.0.0.1:11434`.
- **Remote providers:** Only when you click **Explain with AI** and confirm consent, Pathloom sends the selected node's bounded source snippet (default `6,000` chars, best-effort secret redaction applied) and up to 12 direct 1-hop graph summaries per section—never the entire repository. Best-effort redaction cannot guarantee complete secret removal; review sensitive code before sending.
- **Credential storage:** Non-secret settings live in `%APPDATA%\Pathloom\ai-config.json` (Windows) or `~/.config/pathloom/ai-config.json` (macOS/Linux). Windows stores API keys in Windows Credential Manager (stdin transfer) and Linux uses `secret-tool` when installed. Automatic macOS Keychain persistence is currently disabled to avoid exposing secrets in process arguments; on macOS, set `PATHLOOM_AI_API_KEY` (or `GEMINI_API_KEY` for Gemini).

---

<!-- ## Environment Variables

| Variable                   | Purpose                                                             |
| -------------------------- | ------------------------------------------------------------------- |
| `PATHLOOM_AI_PROVIDER`     | `ollama`, `openai`, `gemini`, or `openai-compatible`                |
| `PATHLOOM_AI_MODEL`        | Chat/generation model name                                          |
| `PATHLOOM_AI_BASE_URL`     | Custom endpoint URL                                                 |
| `PATHLOOM_AI_API_KEY`      | API key override for remote providers (never pass as a CLI flag)    |
| `GEMINI_API_KEY`           | Alternative API key env var when provider is `gemini`               |
| `PATHLOOM_AI_TIMEOUT_MS`   | Request timeout in milliseconds (default `45000`)                   |
| `PATHLOOM_EMBEDDING_MODEL` | Embedding model for semantic search (default `nomic-embed-text`)    |
| `PATHLOOM_OLLAMA_BASE_URL` | Ollama server URL for embeddings (default `http://127.0.0.1:11434`) |

---

## Development (Monorepo)

```bash
pnpm install
pnpm build
pnpm test
pnpm lint
pnpm typecheck
pnpm format:check
```

### Repository Structure

```text
pathloom/
├── apps/
│   ├── cli/          # @pathloom/cli — CLI & local Fastify server
│   ├── dashboard/    # @pathloom/dashboard — React + React Flow graph explorer
│   └── web/          # @pathloom/web — Public documentation & site
├── packages/
│   ├── core/         # @pathloom/core — Scanner, parser, SQLite, graph, search, AI
│   └── shared/       # @pathloom/shared — Shared types, errors, constants, logger
└── docs/             # Architecture notes
``` -->

---

## License

MIT
