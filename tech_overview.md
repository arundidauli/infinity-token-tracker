# Infinity Token Tracker: Technical Overview & Architecture

This document outlines the technology stack, core features, and architectural design of the **Infinity Token Tracker** so that you can understand how it works under the hood and share it with others.

---

## 🛠️ Technology Stack

Infinity Token Tracker is built using modern, fast, and lightweight open-source technologies:

### 1. Core CLI & Engine
* **Language**: TypeScript (compiled into ESM JavaScript via `tsup`).
* **Runtime**: Node.js (v22.13+).
* **CLI Library**: `commander` (for handling arguments, commands, and subcommands).
* **Networking**: `undici` (a high-performance HTTP client for fetching daily pricing snap-updates).
* **Validation**: `zod` (for safe runtime schema validation).

### 2. Desktop Application
* **Shell**: **Electron** (spawns the CLI and aggregates operations, exposing typed IPC channels `infinity:*` via preloads).
* **UI Library**: **React 19** & **Vite**.
* **Styling**: **Tailwind CSS v4** (for rapid, modern utility-first layout design).
* **Data Visualization**: **Recharts** (for interactive timeline area charts, pie charts, and project bar charts).
* **Micro-Animations**: **GSAP (GreenSock)** (for smooth KPI count-up metrics animations).
* **Icons**: **Lucide React** (for modern line icons).

### 3. Native macOS Helper
* **Swift**: Builds a native macOS Menubar application (`mac/`) that sits in the menu bar and queries the local cache dynamically for instant display.

---

## ⚙️ How It Works (Under the Hood)

Unlike other monitoring tools, **Infinity Token Tracker requires no proxies, wrappers, or API keys.** It operates directly on your local system:

```
[ Your AI Editors / CLIs ]
          │ (writes local logs / databases)
          ▼
[ Log Files & SQLite DBs ]
          │ (Cursor, Claude CLI, Copilot)
          ▼
[ Infinity Parser Engine ]  <───> [ LiteLLM Pricing JSON ]
          │ (Incremental Scan & Lock)
          ▼
[ local-cache-v7.json ]
          │ (Instant Reads)
          ├───────────────────────────┐
          ▼                           ▼
[ React Desktop GUI ]       [ Terminal TUI ]
```

### 1. Session Discovery
Each supported tool has a plugin inside `src/providers/` (e.g. Claude, Cursor, Cline, Copilot) implementing a standard `Provider` interface. 
* On command, the parser probes your machine's default application directories (such as `~/.claude/sessions/` or Cursor's `globalStorage/state.vscdb` SQLite database) to find active logs.

### 2. Incremental Caching
To ensure instant load times without re-reading gigabytes of logs every time you open the app:
* The engine stores parsed session summaries in a local cache file: `~/.cache/infinity/session-cache-v7.json`.
* Before parsing, it compares file modification times (`mtime`) and file sizes against the cache. It only parses new or updated session files.
* A cross-process lock mechanism (`src/cache-refresh-lock.ts`) prevents concurrent write conflicts if the CLI, desktop app, and menubar app refresh at the same time.

### 3. Pricing Engine
* Pricing rates are resolved using a bundled daily snapshot database derived from **LiteLLM** (`src/data/litellm-snapshot.json` and `pricing-fallback.json`).
* It factors in input, output, and context cache read/write rates to calculate standard costs.
* Custom user overrides can be configured inside `~/.config/infinity/config.json`.

### 4. Smart Insights (Rule-Based)
The application evaluates the parsed logs against local heuristics:
* **Repeated Prompts**: Flags when the exact same prompt is sent multiple times.
* **Large File Uploads**: Identifies when large source files are repeatedly loaded into context.
* **Expensive Model Warning**: Calculates potential savings if you were to route the same prompts to a cheaper, equivalent model.
* **Budget Tracking**: Evaluates plan quotas and sends warnings when you are approaching your monthly AI budget.

---

## 🔒 Security & Privacy First

1. **Zero External Transfers**: Your prompts, responses, source code, and API keys are **never** uploaded to any external server. Everything is stored and computed locally.
2. **Read-Only**: The parser reads log files and databases without modifying your active conversations or workspace environments.
