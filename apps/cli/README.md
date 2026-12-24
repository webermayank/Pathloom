# @pathloom/cli

**Local-first code intelligence CLI and interactive dependency graph explorer for TypeScript and JavaScript repositories.**

Pathloom scans your repository, parses symbols and relationships with Tree-sitter, indexes them locally into SQLite, builds a directed dependency graph, provides offline full-text search (FTS5), and launches a visual graph explorer in your browser—no account, cloud service, or LLM required.

---

## Requirements

- **Node.js `>=22.13.0`** (required for built-in `node:sqlite`)
- **Optional:** [Ollama](https://ollama.com/) for local embeddings (`nomic-embed-text`) or local chat explanations (`llama3.2`)

## Install

```bash
npm install -g @pathloom/cli
pathloom --version
```

## Quick Start

Run inside any TypeScript or JavaScript repository:

```bash
pathloom scan .
pathloom index .
pathloom dashboard .   # Opens http://127.0.0.1:4317
```

All core data is stored locally in `<repo>/.pathloom/` (add `.pathloom/` to your `.gitignore`).

## Commands

| Command                                                        | Description                                                   |
| -------------------------------------------------------------- | ------------------------------------------------------------- |
| `pathloom scan <path> [--max-file-size <mb>] [--json]`         | Discover source files while respecting `.gitignore`           |
| `pathloom parse <path> [--max-file-size <mb>] [--json]`        | Parse TS/TSX/JS files and extract symbols, imports, and calls |
| `pathloom index <path> [--force] [--json]`                     | Incrementally index into `.pathloom/index.sqlite`             |
| `pathloom graph build\|stats\|deps\|dependents\|cycles\|path`  | Inspect and traverse the directed dependency graph            |
| `pathloom search <query> [--limit] [--type] [--path] [--file]` | Offline SQLite FTS5 keyword search                            |
| `pathloom embeddings build\|rebuild\|stats <path>`             | Optional local Ollama + LanceDB vector indexing               |
| `pathloom semantic-search <query> [--limit] [--json]`          | Optional semantic search via local Ollama + LanceDB           |
| `pathloom dashboard [path] [--port <n>] [--no-open]`           | Launch the local Graph Explorer on `127.0.0.1`                |
| `pathloom ai setup\|status\|revoke-consent\|remove`            | Configure optional chat explanations (Ollama, OpenAI, Gemini) |

## Privacy & Optional AI

- **Core features** (`scan`, `parse`, `index`, `graph`, `search`, `dashboard`) run **100% offline** with no API keys.
- **Local Ollama** sends context only to `127.0.0.1:11434`.
- **Remote providers** (`openai`, `gemini`, non-loopback `openai-compatible`) receive data **only** when you click **Explain with AI** and confirm consent: the selected node's bounded source snippet (default `6,000` chars, with best-effort secret redaction) and up to 12 direct 1-hop relationship summaries per section. Best-effort redaction cannot guarantee complete secret removal.
- **Credential storage:** Windows uses Windows Credential Manager (stdin transfer) and Linux uses `secret-tool` when installed. Automatic macOS Keychain persistence is currently disabled to avoid exposing secrets in process arguments; set `PATHLOOM_AI_API_KEY` (or `GEMINI_API_KEY` for Gemini) on macOS.

## License

MIT
