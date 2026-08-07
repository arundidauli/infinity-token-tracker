<p align="center">
  <a href="https://claude.com/open-source-max"><img src="https://raw.githubusercontent.com/TODO/infinity-token-tracker/main/assets/open-source-recipient.png" alt="Codex and Claude for Open Source Recipient" width="720" /></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/TODO/infinity-token-tracker/main/assets/providers.png" alt="Infinity Token Tracker" width="420" />
</p>

<p align="center"><strong>See where your AI spend goes — locally, instantly.</strong></p>

<p align="center">
    <a href="https://www.npmjs.com/package/infinity-token-tracker"><img src="https://img.shields.io/npm/v/infinity-token-tracker.svg?color=F97316" alt="npm version" /></a>
    <a href="https://github.com/TODO/infinity-token-tracker/blob/main/LICENSE"><img src="https://img.shields.io/npm/l/infinity-token-tracker.svg?color=F97316" alt="license" /></a>
    <a href="https://github.com/TODO/infinity-token-tracker"><img src="https://img.shields.io/badge/node-%3E%3D22-F97316.svg" alt="node version" /></a>
</p>

---

**Infinity Token Tracker** is a free, open-source, local-first analytics tool that tracks token usage and costs from AI coding environments (Claude Code, Cursor, GitHub Copilot, Gemini, Grok, and more). It reads log files locally on your disk, meaning no credentials or API keys ever leave your machine.

---

## ⚡ Quick Start

Run it instantly without installing anything:

```bash
npx infinity-token-tracker
```

This launches the interactive terminal dashboard (TUI). Arrow keys change the period, and `q` quits.

---

## 📦 Installation

To make the `infinity` command permanently available:

### 1. Via NPM (Recommended)
```bash
npm install -g infinity-token-tracker
```
*(Requires Node.js 22.13+)*

### 2. Via Homebrew (macOS)
```bash
brew install infinity-token-tracker
```

### 3. Run directly with other package managers
```bash
# Using Bun
bunx infinity

# Using PNPM
pnpm dlx infinity
```

---

## 🚀 Usage Guide

Infinity Token Tracker offers four surfaces to monitor your AI spend:

### 1. Interactive Terminal Dashboard (TUI)
Run the bare command to inspect spend per project, model, and tool dynamically in your terminal:
```bash
infinity
```

### 2. Web Dashboard
Launch a local server and open the browser dashboard at `http://127.0.0.1:4747`:
```bash
infinity web
```

### 3. CLI Overview
Print a clean, copy-pasteable text summary of your spend:
```bash
infinity overview                                    # This month
infinity overview --from 2026-06-01 --to 2026-06-15  # Specific range
infinity overview --provider claude                  # Filter to one tool
```

### 4. Smart Optimization & Audits
Scan your log traces for token bloat, repetitive file loads, and find where you can reclaim budget:
```bash
infinity optimize             # Check last 30 days for waste patterns
infinity optimize --apply     # Apply automated context optimization rules
```

---

## 🖥️ Desktop Application (macOS, Windows & Linux)

For a fully-featured desktop experience containing timeline charts, context growth graphs, tool cost breakdown charts, and real-time alert widgets:

1. Clone this repository.
2. Install dependencies:
   ```bash
   cd app
   npm install
   ```
3. Run or package the application:
   ```bash
   # Run local dev environment
   npm run dev

   # Package executable for macOS
   npm run package
   ```

---

## 🛠️ Supported Tools & Providers

Infinity Token Tracker automatically auto-detects and extracts usage from **36+ integrations**, including:
* **Claude CLI** (Claude Code)
* **Cursor** (state.vscdb Global DB)
* **GitHub Copilot**
* **Cline / Roo-Code**
* **Devin**
* **Zed**
* *and many more...*

---

## 🔒 Privacy First

Everything runs on your computer. It reads local trace directories and session logs (e.g. `~/.claude/sessions/` or Cursor databases) and uses pricing data cached locally. **Your code, prompts, and tokens never touch third-party servers.**
