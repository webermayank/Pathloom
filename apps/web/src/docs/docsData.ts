export type DocStatus = 'Implemented' | 'Optional' | 'Planned' | 'Partially planned';

export interface DocTable {
  readonly headers: readonly string[];
  readonly rows: ReadonlyArray<readonly string[]>;
}

export interface DocSection {
  readonly heading: string;
  readonly badge?: DocStatus;
  readonly body?: readonly string[];
  readonly code?: string;
  readonly bullets?: readonly string[];
  readonly table?: DocTable;
  readonly note?: string;
  readonly warning?: string;
}

export interface DocPageData {
  readonly slug: string;
  readonly title: string;
  readonly group: 'Start' | 'Using Pathloom' | 'Reference' | 'Contributors';
  readonly summary: string;
  readonly status?: DocStatus;
  readonly sections: readonly DocSection[];
}

export const DOC_PAGES: readonly DocPageData[] = [
  {
    slug: 'overview',
    title: 'Overview',
    group: 'Start',
    summary: 'What Pathloom does, what works locally today without AI, and what is still planned.',
    status: 'Implemented',
    sections: [
      {
        heading: 'What Pathloom does',
        body: [
          'Pathloom is an open-source, local-first codebase intelligence tool for TypeScript and JavaScript repositories. It scans your source files, extracts symbols and relationships with Tree-sitter, stores them in a local SQLite database inside your repository, and lets you search or explore dependencies visually.',
          'Core Pathloom works completely offline with no LLM, no API keys, and no Pathloom account.',
        ],
      },
      {
        heading: 'What is implemented today',
        badge: 'Implemented',
        body: [],
        bullets: [
          'Repository scanner respecting root and nested .gitignore files and credential exclusions',
          'Tree-sitter parser (WASM) for .ts, .tsx, .js, .jsx, .mjs, and .cjs files',
          'Incremental SQLite indexing (<repo>/.pathloom/index.sqlite) keyed by SHA-256 hashes',
          'Directed dependency graph engine (BFS/DFS, direct & transitive deps/dependents, cycle detection, shortest path)',
          'Offline SQLite FTS5 keyword search with type, path, and filename filters',
          'Local interactive graph explorer dashboard bound to 127.0.0.1 with optional Explain with AI',
          'Optional local Ollama embedding generation and LanceDB semantic search',
        ],
      },
      {
        heading: 'What is not implemented yet',
        badge: 'Planned',
        body: [],
        bullets: [
          'Public npm package release (currently private inside the monorepo)',
          'Hybrid search combining FTS5 and vector similarity via Reciprocal Rank Fusion',
          'Repository Q&A, change-impact analysis, and hosted accounts/billing',
        ],
      },
    ],
  },
  {
    slug: 'installation',
    title: 'Installation',
    group: 'Start',
    summary:
      'Verified package status, Node.js runtime requirements, and how to test Pathloom on another repository today.',
    status: 'Partially planned',
    sections: [
      {
        heading: 'Public npm status: not published yet',
        warning:
          '@pathloom/cli (v0.1.0) is currently marked "private": true inside the monorepo and is not published to npm. Do not run npm install -g pathloom or npx pathloom yet—those commands are not available.',
        body: ['Verified blockers before external npm/npx installation can be supported:'],
        bullets: [
          '@pathloom/cli, @pathloom/core, @pathloom/shared, and @pathloom/dashboard all have "private": true',
          '@pathloom/cli depends on "@pathloom/core": "workspace:*" and "@pathloom/shared": "workspace:*" (must be published or bundled)',
          'apps/dashboard/dist static assets are not yet packaged inside @pathloom/cli',
          'Root package.json engines.node lists >=20.0.0, while node:sqlite (DatabaseSync) requires Node.js >=22.5 (unflagged in 22.13+)',
        ],
      },
      {
        heading: 'Prerequisites',
        body: [
          'Check your Node.js version before running Pathloom. End users do not need pnpm once a standalone package is published; pnpm is only required today when building from the source checkout.',
        ],
        table: {
          headers: ['Platform', 'Check Node.js', 'Requirement'],
          rows: [
            [
              'Windows (PowerShell)',
              'node --version',
              'Node.js 22.13+ recommended (for unflagged node:sqlite)',
            ],
            [
              'macOS / Linux',
              'node --version',
              'Node.js 22.13+ recommended (for unflagged node:sqlite)',
            ],
            [
              'Optional (Semantic Search)',
              'ollama list',
              'Local Ollama service with nomic-embed-text',
            ],
          ],
        },
      },
      {
        heading: 'Executable & bin mapping (verified in source)',
        body: [
          'In apps/cli/package.json, both executable names point to the built CLI entry point:',
        ],
        table: {
          headers: ['Executable', 'Target', 'Status'],
          rows: [
            ['pathloom', './dist/index.js', 'Defined in apps/cli/package.json (private)'],
            ['Pathloom', './dist/index.js', 'Defined in apps/cli/package.json (private)'],
          ],
        },
      },
      {
        heading: 'Testing on your own repository today (source checkout)',
        body: [
          'Until @pathloom/cli is published, see the Contributing guide to build the repository once and invoke the built CLI from inside your target repository:',
        ],
        code: `# Windows (PowerShell) — run inside YOUR repository
node "C:\\path\\to\\pathLoom\\apps\\cli\\dist\\index.js" --version

# macOS / Linux — run inside YOUR repository
node "/path/to/pathLoom/apps/cli/dist/index.js" --version`,
        note: 'Expected result: Pathloom v0.1.0. Always wrap paths containing spaces in double quotes.',
      },
    ],
  },
  {
    slug: 'quick-start',
    title: 'Quick Start',
    group: 'Start',
    summary: 'Scan, index, and open the graph explorer on your own repository.',
    status: 'Implemented',
    sections: [
      {
        heading: 'Before you begin',
        body: [
          'Open a terminal inside the root directory of the repository you want to analyze. All examples below use pathloom (assuming it is linked or aliased to apps/cli/dist/index.js until npm publishing is live).',
        ],
      },
      {
        heading: '1. Scan your repository',
        body: ['Verify which source files Pathloom discovers while respecting .gitignore:'],
        code: `pathloom scan .`,
        note: 'Expected result: prints repository root, discovered file count, total bytes scanned, skipped/ignored counts, warnings, and duration.',
      },
      {
        heading: '2. Index into local SQLite',
        body: [
          'Parse supported files with Tree-sitter and save files, symbols, imports, exports, references, and FTS5 search documents to .pathloom/index.sqlite:',
        ],
        code: `pathloom index .`,
        note: 'Expected result: prints "Index mode: Initial (schema v3)" on the first run and "Incremental" on later runs, skipping files whose SHA-256 hash has not changed.',
      },
      {
        heading: '3. Launch the graph explorer',
        body: ['Start the local server and open the interactive graph explorer in your browser:'],
        code: `pathloom dashboard .`,
        note: 'Expected result: prints "Pathloom Graph Explorer running at http://127.0.0.1:4317". Press Ctrl+C to stop.',
      },
      {
        heading: 'If this fails',
        body: [
          'If pathloom is not recognized, see Troubleshooting for PATH/alias setup. If dashboard reports no database found, run pathloom index . in the same repository first.',
        ],
      },
    ],
  },
  {
    slug: 'cli',
    title: 'CLI Reference',
    group: 'Reference',
    summary: 'Every implemented Commander.js command, option, example, and JSON piping pattern.',
    status: 'Implemented',
    sections: [
      {
        heading: 'Global commands',
        table: {
          headers: ['Command', 'Description', 'Requires index?'],
          rows: [
            ['pathloom --version (-V)', 'Print Pathloom v0.1.0', 'No'],
            ['pathloom --help (-h)', 'Display usage and available commands', 'No'],
          ],
        },
      },
      {
        heading: 'Scanning, parsing & indexing',
        table: {
          headers: ['Command & Options', 'Default', 'Requires index?'],
          rows: [
            ['pathloom scan <path> [--max-file-size <mb>] [--json]', '10 MB', 'No'],
            ['pathloom parse <path> [--max-file-size <mb>] [--json]', '10 MB', 'No'],
            [
              'pathloom index <path> [--force] [--max-file-size <mb>] [--json]',
              '10 MB, incremental',
              'No (creates it)',
            ],
          ],
        },
        code: `pathloom scan .
pathloom index "C:\\Users\\you\\my project" --force`,
      },
      {
        heading: 'Dependency graph commands',
        table: {
          headers: ['Command & Options', 'Description', 'Requires index?'],
          rows: [
            ['pathloom graph build <path> [--json]', 'Build and validate graph from SQLite', 'Yes'],
            [
              'pathloom graph stats <path> [--json]',
              'Show node, edge, component, and unresolved counts',
              'Yes',
            ],
            [
              'pathloom graph deps <file> [--repo <path>] [--transitive] [--max-depth <n>] [--json]',
              'List outgoing file dependencies',
              'Yes',
            ],
            [
              'pathloom graph dependents <file> [--repo <path>] [--transitive] [--max-depth <n>] [--json]',
              'List incoming file dependents',
              'Yes',
            ],
            ['pathloom graph cycles <path> [--json]', 'Detect directed import/call cycles', 'Yes'],
            [
              'pathloom graph path <source> <target> [--repo <path>] [--json]',
              'Shortest directed path between two files',
              'Yes',
            ],
          ],
        },
        code: `pathloom graph stats .
pathloom graph deps src/index.ts --transitive --max-depth 2
pathloom graph cycles .`,
      },
      {
        heading: 'Search, embeddings & dashboard',
        table: {
          headers: ['Command & Options', 'Description', 'Requires index?'],
          rows: [
            [
              'pathloom search <query> [--limit <1-100>] [--type <kind>] [--path <p>] [--file <f>] [--repo <path>] [--advanced] [--json]',
              'Offline SQLite FTS5 keyword search',
              'Yes',
            ],
            [
              'pathloom embeddings build <path> [--batch-size <1-128>] [--model <name>] [--json]',
              'Incrementally build local Ollama vectors',
              'Yes (+ Ollama)',
            ],
            [
              'pathloom embeddings rebuild <path> [--batch-size <1-128>] [--model <name>] [--json]',
              'Drop and rebuild all vectors',
              'Yes (+ Ollama)',
            ],
            [
              'pathloom embeddings stats <path> [--json]',
              'Inspect LanceDB vector index status',
              'Yes',
            ],
            [
              'pathloom semantic-search <query> [--limit <1-100>] [--type <kind>] [--path <p>] [--file <f>] [--repo <path>] [--model <name>] [--json]',
              'Semantic vector search via LanceDB + Ollama',
              'Yes (+ vectors)',
            ],
            [
              'pathloom ai setup',
              'Interactively configure Ollama, OpenAI, Google Gemini, or OpenAI-compatible chat provider',
              'No',
            ],
            [
              'pathloom ai status [--check] [--json]',
              'Inspect configured AI provider and readiness without exposing secrets',
              'No',
            ],
            [
              'pathloom ai revoke-consent',
              'Revoke saved consent for sending code context to remote AI providers',
              'No',
            ],
            [
              'pathloom ai remove [--yes]',
              'Remove user-level AI config and stored credential (never deletes repo index)',
              'No',
            ],
            [
              'pathloom dashboard [path] [--port <0-65535>] [--no-open]',
              'Serve local Graph Explorer on 127.0.0.1',
              'Yes',
            ],
          ],
        },
      },
      {
        heading: 'Clean JSON output in PowerShell and POSIX shells',
        body: [
          'Always invoke the built CLI directly (or use -s when wrapping with pnpm) so lifecycle banners do not pollute stdout:',
        ],
        code: `# Windows PowerShell
pathloom search "createUser" --json | ConvertFrom-Json
pathloom graph stats . --json | Out-File -FilePath stats.json -Encoding utf8

# macOS / Linux (POSIX)
pathloom search "createUser" --json > search.json`,
      },
    ],
  },
  {
    slug: 'index-and-data',
    title: 'Index & Local Data',
    group: 'Using Pathloom',
    summary:
      'What files get indexed, how .gitignore and exclusions work, where data is stored, and how to back up or delete it.',
    status: 'Implemented',
    sections: [
      {
        heading: 'Supported extensions & default exclusions',
        bullets: [
          'Supported extensions (default): .ts, .tsx, .js, .jsx, .mjs, .cjs',
          'Default excluded directories: node_modules/, .git/, .next/, dist/, build/, coverage/, vendor/, .turbo/, .pathloom/',
          'Excluded files: .env, .env.*, *.pem, *.key, *.p12, *.pfx, *.log, *.tmp, *.temp, *.swp, *.swo, *.tsbuildinfo, *.min.*, *.map, and binary files (NUL byte in first 8 KB)',
          'Respects root and nested .gitignore files via the ignore library; .git/ and .pathloom/ are always excluded',
        ],
      },
      {
        heading: 'Where local data is stored',
        table: {
          headers: ['Path', 'Contents', 'Created by'],
          rows: [
            [
              '<repo>/.pathloom/index.sqlite',
              'SQLite database (files, symbols, imports, exports, references, diagnostics, FTS5 search docs)',
              'pathloom index',
            ],
            [
              '<repo>/.pathloom/vectors/',
              'LanceDB local vector embeddings',
              'pathloom embeddings build (optional)',
            ],
          ],
        },
        note: 'Core Pathloom never modifies your source files and never uploads repository data anywhere. Add .pathloom/ to your repository .gitignore to avoid committing local indexes.',
      },
      {
        heading: 'Incremental indexing, --force, and renames',
        bullets: [
          'Change detection uses SHA-256 content hashes (not timestamps alone).',
          'Unchanged files are skipped; modified files are re-parsed and replaced atomically in SQLite; deleted files cascade-delete dependent records.',
          '--force re-parses all supported files without deleting the database or bypassing schema migrations.',
          'File renames are currently tracked as deletion plus addition.',
        ],
      },
      {
        heading: 'Backing up or removing the index',
        warning:
          'Deleting .pathloom/ removes the entire local SQLite index and any LanceDB vector embeddings inside it. You will need to re-run pathloom index . (and pathloom embeddings build . if using semantic search) to recreate them.',
        code: `# Windows (PowerShell)
Remove-Item -Recurse -Force .pathloom

# macOS / Linux
rm -rf .pathloom`,
      },
    ],
  },
  {
    slug: 'graph-explorer',
    title: 'Graph Explorer',
    group: 'Using Pathloom',
    summary:
      'Start the local visual explorer, navigate neighborhoods in place, filter relationships, and inspect source code.',
    status: 'Implemented',
    sections: [
      {
        heading: 'Launching & configuring the port',
        body: [
          'The server binds strictly to 127.0.0.1 (loopback only). Use --port to avoid conflicts and --no-open to prevent automatic browser launch:',
        ],
        code: `pathloom dashboard .
pathloom dashboard . --port 4400 --no-open`,
      },
      {
        heading: 'Key interactions',
        bullets: [
          'Focused / All view: opens on the 16 most-connected hub files so labels stay readable; toggle to All whenever needed.',
          'In-place expansion: click a file or symbol and use Explore In Place (Symbols, Dependencies, Dependents, Callers, Callees, Parent, Inheritance) to expand around the clicked node without losing your zoom or pan.',
          'Undo expand: step back to the previous graph snapshot.',
          'Navigation: two-finger trackpad scroll pans freely; pinch-to-zoom (or Ctrl+wheel) zooms toward the pointer.',
          'Shortcuts: press / to focus jump-to-node search and Esc to clear selection or close panels.',
          'Filters & layout: toggle relationship types from the Relationships dropdown, switch Hierarchical / Force-directed / Circular layouts, or toggle Comfortable / Compact node density.',
        ],
      },
      {
        heading: 'Resolved vs unresolved relationships',
        body: [
          'Solid arrows represent resolved imports, re-exports, containment, and deterministically resolved calls/heritage. Unresolved syntactic references (e.g., built-ins, external packages, untyped receivers) are styled with dashed lines and listed separately in the Details panel—Pathloom never fabricates resolved targets.',
        ],
      },
    ],
  },
  {
    slug: 'search',
    title: 'Search',
    group: 'Using Pathloom',
    summary:
      'Offline keyword search with SQLite FTS5 and optional local semantic search with Ollama and LanceDB.',
    status: 'Implemented',
    sections: [
      {
        heading: 'Keyword search (SQLite FTS5)',
        badge: 'Implemented',
        body: [
          'Matches symbol names, file paths, comments, and source snippets offline inside .pathloom/index.sqlite using the unicode61 tokenizer (preserving underscores as identifier characters).',
        ],
        code: `pathloom search "buildRepositoryGraph"
pathloom search "session validation" --limit 10
pathloom search "Database" --type class --path packages/core
pathloom search "config" --file "*.ts"
pathloom search "auth AND token" --advanced`,
        note: 'If a query returns no results, check spelling, try a shorter prefix, widen --type/--path/--file filters, or confirm the repository was indexed recently.',
      },
      {
        heading: 'Semantic search (Ollama + LanceDB)',
        badge: 'Optional',
        body: [
          'Semantic search is optional and requires running Ollama locally and building the vector index with a separate command:',
        ],
        code: `ollama pull nomic-embed-text
pathloom embeddings build .
pathloom semantic-search "database connection pooling" --limit 5`,
        note: 'Switching PATHLOOM_EMBEDDING_MODEL triggers a model-mismatch error until you run pathloom embeddings rebuild .',
      },
    ],
  },
  {
    slug: 'ai-and-privacy',
    title: 'AI & Privacy',
    group: 'Using Pathloom',
    summary:
      'Exactly what runs locally, what optional AI providers exist today, and what data leaves your machine.',
    status: 'Partially planned',
    sections: [
      {
        heading: 'Data flow by mode',
        table: {
          headers: ['Mode', 'Status', 'Data leaving your machine'],
          rows: [
            [
              'Core local (scan, parse, index, graph, search, dashboard)',
              'Implemented',
              'None — 100% offline',
            ],
            [
              'Local Ollama embeddings & semantic search',
              'Optional',
              'None — sent only to 127.0.0.1:11434 by default',
            ],
            [
              'Local Ollama chat explanations (pathloom ai setup)',
              'Optional',
              'None — sent only to 127.0.0.1:11434 by default',
            ],
            [
              'OpenAI / Google Gemini / OpenAI-compatible explanations',
              'Optional',
              'Only when you click Explain with AI and confirm remote consent: selected node snippet (up to 6,000 chars, best-effort secret redaction applied) and up to 12 direct 1-hop relationship summaries per section (names, kinds, paths, lines). Never the whole repository.',
            ],
            [
              'Pathloom-hosted AI credits, login & billing',
              'Planned',
              'Not available yet; no hosted inference or billing exists',
            ],
          ],
        },
        warning:
          'When using a remote provider (OpenAI, Google Gemini, or a non-loopback OpenAI-compatible URL), selected source code leaves your machine. Best-effort secret redaction cannot guarantee removal of all secrets—review sensitive files before sending.',
      },
      {
        heading: 'Configuring chat explanations (separate from embeddings)',
        badge: 'Optional',
        body: [
          'Embeddings (e.g. nomic-embed-text) produce vectors for semantic search. Graph explanations require a chat/generation model (e.g. llama3.2 or gpt-4o-mini). Configure them independently:',
        ],
        code: `pathloom ai setup
pathloom ai status --check
pathloom ai remove`,
        note: 'Non-secret settings are saved at the user level (%APPDATA%\\Pathloom\\ai-config.json on Windows, ~/.config/pathloom/ai-config.json on macOS/Linux). API keys are never written to plaintext files. Windows uses Windows Credential Manager (via advapi32.dll, stdin transfer) and Linux uses secret-tool when installed (stdin transfer). Automatic macOS Keychain persistence is currently disabled to avoid exposing secrets in process arguments—on macOS, set PATHLOOM_AI_API_KEY (or GEMINI_API_KEY for Gemini) in your shell environment.',
      },
      {
        heading: 'Google Gemini setup',
        badge: 'Optional',
        body: [
          'Create a Gemini API key in Google AI Studio (https://aistudio.google.com/apikey), then run pathloom ai setup and choose option 3 (Google Gemini).',
          'Free-tier availability, rate limits, and quota restrictions depend on Google’s current policies and your account/project eligibility. Usage is not guaranteed to be free.',
        ],
        code: `# Interactive setup (recommended — input is hidden and stored in OS credential store)
pathloom ai setup

# Optional Windows PowerShell environment-variable fallback (current session only)
$env:PATHLOOM_AI_PROVIDER="gemini"
$env:PATHLOOM_AI_MODEL="gemini-flash-lite-latest"
$env:PATHLOOM_AI_API_KEY="your-key-here"  # or $env:GEMINI_API_KEY`,
        note: 'Pathloom calls the native Gemini REST API with the x-goog-api-key header (never in URL query parameters). Only the selected symbol snippet and direct graph relationships are sent to Google when you click Explain with AI.',
      },
      {
        heading: 'Environment variables',
        badge: 'Optional',
        code: `# Optional chat/explanation provider overrides
PATHLOOM_AI_PROVIDER=ollama|openai|gemini|openai-compatible
PATHLOOM_AI_MODEL=gemini-flash-lite-latest
PATHLOOM_AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta
PATHLOOM_AI_API_KEY=   # remote providers only (or GEMINI_API_KEY for Gemini); never pass as a CLI flag

# Separate optional embedding provider (semantic search)
PATHLOOM_EMBEDDING_PROVIDER=ollama
PATHLOOM_EMBEDDING_MODEL=nomic-embed-text
PATHLOOM_OLLAMA_BASE_URL=http://127.0.0.1:11434`,
      },
    ],
  },
  {
    slug: 'troubleshooting',
    title: 'Troubleshooting',
    group: 'Reference',
    summary: 'Symptom → likely cause → how to check → fix guide for common errors and edge cases.',
    status: 'Implemented',
    sections: [
      {
        heading: 'Common issues & recovery',
        table: {
          headers: ['Symptom', 'Likely cause', 'How to check', 'Fix'],
          rows: [
            [
              'pathloom is not recognized',
              'Package not yet published to npm or dist/index.js not in PATH',
              'node --version and locate apps/cli/dist/index.js',
              'Invoke node "<path>\\apps\\cli\\dist\\index.js" until npm publishing is live',
            ],
            [
              'node:sqlite error / unknown module',
              'Node.js older than 22.5 (or unflagged 22.13)',
              'node --version',
              'Upgrade to Node.js 22.13+ LTS (or Node 24+)',
            ],
            [
              '0 source files discovered',
              'Wrong working directory, .gitignore rule, or unsupported file extension',
              'Run pathloom scan . --json and inspect skipped/root',
              'Run inside the repo root containing .ts/.tsx/.js/.jsx/.mjs/.cjs files',
            ],
            [
              'No index / database not found',
              'Repository has not been indexed yet',
              'Check if .pathloom/index.sqlite exists',
              'Run pathloom index . before graph, search, or dashboard',
            ],
            [
              'Invalid path / spaces error on Windows',
              'Unquoted path with spaces or wrong relative path',
              'Verify folder exists with Test-Path',
              'Wrap the path in double quotes, e.g. pathloom index "C:\\My Repo"',
            ],
            [
              'Permission-denied, unreadable, or oversized file warnings',
              'OS file lock, permissions, or file > 10 MB',
              'Review warnings in scan/index output',
              'Close locking apps or pass --max-file-size <mb> if intentionally larger',
            ],
            [
              'Parser syntax diagnostics',
              'Malformed syntax or unsupported grammar construct',
              'Inspect diagnostics reported by parse/index',
              'Fix the syntax error; other files still index normally',
            ],
            [
              'SQLite database locked or corrupt',
              'Concurrent index run or interrupted write',
              'Check for another running pathloom process',
              'Stop the other process and re-run pathloom index .; only delete .pathloom/ if corruption persists',
            ],
            [
              'Dashboard port in use (EADDRINUSE)',
              'Another process or dashboard is already on 4317',
              'Open http://127.0.0.1:4317 or check port usage',
              'Stop the existing server or pass --port 4400',
            ],
            [
              'HTTP 500 in Vite dashboard dev mode',
              'Vite (5173) started without backend API (4317)',
              'Verify backend is listening on 127.0.0.1:4317',
              'Use pathloom dashboard . (single-command mode) or start the backend with --no-open',
            ],
            [
              'Search returns no results or invalid FTS syntax',
              'Query punctuation or strict filter mismatch',
              'Re-run without --advanced or filters',
              'Quote phrases, remove special FTS operators, or re-run pathloom index .',
            ],
            [
              'Ollama unreachable / model mismatch',
              'Ollama stopped, model missing, or model changed',
              'Run ollama list and pathloom embeddings stats .',
              'Start Ollama, pull nomic-embed-text, and run pathloom embeddings rebuild . if model changed',
            ],
          ],
        },
        warning:
          'Avoid deleting .pathloom/ as a first step. First stop concurrent runs and retry pathloom index . (or --force). Delete .pathloom/ only when rebuilding from a corrupt database.',
      },
    ],
  },
  {
    slug: 'limitations',
    title: 'Known Limitations',
    group: 'Reference',
    summary: 'Verified architectural limitations separated from planned capabilities.',
    status: 'Implemented',
    sections: [
      {
        heading: 'Current limitations',
        bullets: [
          'Cross-package bare workspace imports are classified as external rather than resolved across sibling packages.',
          'Built-ins, external package calls, and untyped receiver calls remain syntactic/unresolved to avoid fabricating graph targets.',
          'File renames are treated as deletion plus addition during incremental indexing.',
          'Global ~/.gitignore_global and .git/info/exclude files outside the repository tree are not read.',
          'Semantic retrieval quality depends on the local Ollama embedding model and hardware.',
          'Public npm installation and dashboard asset bundling inside @pathloom/cli are not complete yet.',
        ],
      },
      {
        heading: 'Planned work (not available yet)',
        badge: 'Planned',
        bullets: [
          'Hybrid FTS5 + LanceDB search using Reciprocal Rank Fusion',
          'Change-impact analysis and repository Q&A',
          'Optional Pathloom-hosted AI accounts and credit billing',
        ],
      },
    ],
  },
  {
    slug: 'contributing',
    title: 'Contributing',
    group: 'Contributors',
    summary:
      'Monorepo development instructions for Pathloom contributors (not required for end users).',
    status: 'Implemented',
    sections: [
      {
        heading: 'Monorepo setup',
        body: ['These commands are only for working on Pathloom itself:'],
        code: `pnpm install
pnpm build
pnpm dev -- --version`,
      },
      {
        heading: 'Workspace scripts',
        table: {
          headers: ['Script', 'Purpose'],
          rows: [
            ['pnpm dev -- <cmd>', 'Run CLI directly from TypeScript source via tsx'],
            [
              'pnpm -s dev -- <cmd> --json',
              'Run CLI silently without pnpm headers for JSON piping',
            ],
            ['pnpm build', 'Build all workspace packages'],
            ['pnpm test', 'Run Vitest unit and integration tests'],
            ['pnpm lint', 'Run ESLint across the repository'],
            ['pnpm typecheck', 'Run strict TypeScript type checks'],
            ['pnpm format', 'Format repository files with Prettier'],
          ],
        },
      },
      {
        heading: 'Running the dashboard & website from source',
        code: `# Built dashboard + API on http://127.0.0.1:4317
pnpm dev -- index .
pnpm dev -- dashboard .

# Public website on http://127.0.0.1:5174
pnpm --filter @pathloom/web dev`,
      },
    ],
  },
];

const SLUG_ALIASES: Readonly<Record<string, string>> = {
  'getting-started': 'quick-start',
  'ai-setup': 'ai-and-privacy',
};

export function findDocPage(slug: string): DocPageData | undefined {
  const canonical = SLUG_ALIASES[slug] ?? slug;
  return DOC_PAGES.find((page) => page.slug === canonical);
}
