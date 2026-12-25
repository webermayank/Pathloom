# Pathloom Benchmarks

Measured benchmark results for Pathloom's CLI (`@pathloom/cli@0.1.0`, built from commit `9662ae4`).
All timings were collected against an **isolated temporary copy** of the Pathloom repository (`196` tracked files copied via `git ls-files` into `%TEMP%`) so existing source files and `.pathloom/` indexes were never modified.

> **Repository scope:** Only the Pathloom repository itself was benchmarked because no additional supported repositories were accessed outside the workspace.

---

## Environment

| Property              | Value                                                         |
| :-------------------- | :------------------------------------------------------------ |
| **CLI package**       | `@pathloom/cli@0.1.0` (`apps/cli/dist/index.js`)              |
| **Repository commit** | `9662ae4c49f9b62ff2d3978513f7f00ccb58a893` (`9662ae4`)        |
| **Timestamp (UTC)**   | `2026-12-25T14:57:43.778Z`                                    |
| **Node.js**           | `v26.13.0`                                                    |
| **OS / Arch**         | `win32 10.0.26300` (`x64`)                                    |
| **CPU**               | `AMD Ryzen 5 5500U with Radeon Graphics` (`12` logical cores) |
| **RAM**               | `15.33 GB`                                                    |

---

## Repository & Graph Metrics

Collected from `parse --json`, `index --json`, and `graph stats --json`:

| Metric                                                                      | Measured Value |
| :-------------------------------------------------------------------------- | -------------: |
| Tracked files copied to temp repo                                           |          `196` |
| Supported source files discovered (`.ts`/`.tsx`/`.js`/`.jsx`/`.mjs`/`.cjs`) |          `165` |
| Files parsed (initial index / parse)                                        |          `165` |
| Files with syntax errors / diagnostics                                      |            `0` |
| Symbols extracted & persisted                                               |        `4,144` |
| Functions & methods (parse summary)                                         |          `471` |
| Classes & interfaces (parse summary)                                        |          `223` |
| File nodes                                                                  |          `165` |
| Total graph nodes (`file` + `symbol`)                                       |        `4,309` |
| Total persisted references (`calls` + inheritance)                          |        `6,329` |
| FTS5 search documents persisted                                             |          `942` |
| Connected components                                                        |           `10` |
| Unresolved imports (parse summary)                                          |            `2` |
| Unresolved / syntactic relationships (graph)                                |        `5,680` |

### Graph Edges (Containment vs. Dependency Edges)

| Category                        | Edge Type                |       Count |
| :------------------------------ | :----------------------- | ----------: |
| **Structural containment**      | `CONTAINS`               | **`4,144`** |
| **Dependency / semantic edges** | `IMPORTS`                |       `279` |
|                                 | `RE_EXPORTS`             |        `87` |
|                                 | `CALLS`                  |       `583` |
|                                 | `EXTENDS`                |         `7` |
|                                 | `IMPLEMENTS`             |         `5` |
| **Dependency edges subtotal**   | _(excluding `CONTAINS`)_ |   **`961`** |
| **All resolved graph edges**    | _(including `CONTAINS`)_ | **`5,105`** |

---

## Timing Results (Medians)

Wall-clock time is measured in the parent harness around `spawnSync(node, [cliEntry, ...args])` using `performance.now()`. Internal time is the self-reported `durationMs` / `buildDurationMs` emitted by `--json` after the CLI has booted and loaded modules.

### CLI Startup Baseline

| Operation                         | Iterations |            Median |           Min |           Max |
| :-------------------------------- | ---------: | ----------------: | ------------: | ------------: |
| `pathloom --version` (wall-clock) |          5 | **`1,952.98 ms`** | `1,946.70 ms` | `2,028.22 ms` |

### Indexing & Graph Construction

| Operation                                                        | Iterations |               Internal Median (Min–Max) |         CLI Wall-Clock Median (Min–Max) |
| :--------------------------------------------------------------- | ---------: | --------------------------------------: | --------------------------------------: |
| **Initial indexing** (`165` new, `165` parsed)                   |          5 | **`1,476.08 ms`** (`1,416.94–1,585.99`) | **`3,505.86 ms`** (`3,398.17–3,628.38`) |
| **Incremental — no changes** (`165` unchanged, `0` parsed)       |          5 |       **`233.45 ms`** (`205.57–245.69`) | **`2,261.23 ms`** (`2,227.55–2,278.34`) |
| **Incremental — 1 file changed** (`1` parsed, `164` unchanged)\* |          5 |       **`331.35 ms`** (`313.29–348.73`) | **`2,416.49 ms`** (`2,374.95–2,609.26`) |
| **Graph construction** (`graph stats --json`, `4,309` nodes)     |          5 |         **`92.65 ms`** (`87.24–104.67`) | **`2,178.92 ms`** (`2,161.48–2,347.44`) |

\* Modified file: `packages/core/src/graph/graph-builder.ts` (appended a single comment line inside the temporary copy only).

- Internal **incremental (no changes)** is **6.3× faster** than initial indexing (`233.45 ms` vs. `1,476.08 ms`).
- Internal **incremental (1 file changed)** is **4.5× faster** than initial indexing (`331.35 ms` vs. `1,476.08 ms`).
- Cold **CLI startup (`~1.95 s`)** dominates wall-clock runtime on short commands because the CLI eagerly loads workspace dependencies before dispatching the command.

### Keyword Search Latency (SQLite FTS5)

| Query                     | Hits | Iterations |      Internal Median (Min–Max) |         CLI Wall-Clock Median (Min–Max) |
| :------------------------ | ---: | ---------: | -----------------------------: | --------------------------------------: |
| `"createDashboardServer"` |    6 |         10 |  **`11.77 ms`** (`8.67–21.36`) | **`2,064.71 ms`** (`1,935.42–2,414.21`) |
| `"authentication"`        |   13 |         10 | **`13.15 ms`** (`10.19–17.45`) | **`2,031.58 ms`** (`2,016.84–2,077.69`) |
| `"dependency graph"`      |   19 |         10 | **`14.63 ms`** (`12.14–20.63`) | **`2,028.12 ms`** (`1,893.11–2,309.01`) |

_(Parse-only single-pass reference: `parse --json` reported `1,164.29 ms` internal / `3,181.18 ms` wall-clock with `0` syntax errors and `0` diagnostics.)_

---

## Measurement Method & Reproduction

1. Build the CLI from the repo root:
   ```powershell
   pnpm build
   ```
2. Run each command against an **isolated temporary copy** of the tracked files (`git ls-files`) so `.pathloom/` and source files in the real checkout are untouched:
   ```powershell
   # Startup baseline
   node apps/cli/dist/index.js --version

   # Parse summary (for syntax error / diagnostic counts)
   node apps/cli/dist/index.js parse "<temp-repo>" --json

   # Initial index (delete <temp-repo>\.pathloom before each iteration)
   node apps/cli/dist/index.js index "<temp-repo>" --json

   # Incremental index (no changes)
   node apps/cli/dist/index.js index "<temp-repo>" --json

   # Incremental index (after appending a comment to packages/core/src/graph/graph-builder.ts)
   node apps/cli/dist/index.js index "<temp-repo>" --json

   # Graph build & stats
   node apps/cli/dist/index.js graph stats "<temp-repo>" --json

   # FTS5 keyword search (repeat per query)
   node apps/cli/dist/index.js search "createDashboardServer" --repo "<temp-repo>" --json
   node apps/cli/dist/index.js search "authentication" --repo "<temp-repo>" --json
   node apps/cli/dist/index.js search "dependency graph" --repo "<temp-repo>" --json
   ```
3. Take the **median** across `5` iterations for startup, indexing, and graph build, and `10` iterations per search query.

---

## Limitations of Each Metric

- **Single small-to-medium repository:** Pathloom itself has `165` source files (`4,144` symbols). Results do **not** extrapolate linearly to very large monorepos (10k+ files).
- **CLI startup overhead (`~1.95 s`):** Measured on Windows with Node `v26.13.0` and an unpacked workspace tree (`node_modules/`). Global npm installs, antivirus real-time scanning on Windows, and SSD/OS file caching affect cold process spawn time.
- **Internal `index` time vs. OS page cache:** Repeated runs in the same directory benefit from warm OS filesystem caches for the 165 source files and SQLite pages.
- **Single-file change test:** Appending a comment to `graph-builder.ts` exercises SHA-256 change detection, re-parsing, and atomic SQLite replacement for 1 file, not a large multi-file refactor or structural delete/rename.
- **Unresolved relationships (`5,680`):** Reflects calls/references to Node built-ins, external packages, or untyped receivers that Pathloom intentionally refuses to fabricate as resolved edges.
- **Search latency:** FTS5 queries ran on `942` search documents inside a single warm SQLite file; latency will grow with corpus size and complex `--advanced` FTS5 queries.
- **Not measured here:** Semantic search (Ollama + LanceDB) and optional remote AI explanation latency depend on external models/hardware/networks and were intentionally excluded.
