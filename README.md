<div align="center">
  <img src="assets/icon.svg" alt="OutboxAgents (Dabot) Logo" width="112" height="112" />
  <h1>OutboxAgents (Dabot)</h1>
  <p>
    <strong>Autonomous AI Teammates Desktop OS — Build, Orchestrate &amp; Run Your AI Company</strong>
  </p>
  <p>
    <em>Multi-Company Workspaces · Dual-Protocol ASP/1.0 &amp; ACP/1.0 · Sandboxed Bot Computer · Live Voice Standups · Bilingual EN / AR (RTL)</em>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Electron-36-47848F?style=for-the-badge&logo=electron&logoColor=white" alt="Electron 36" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/TypeScript-5.8-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript 5.8" />
    <img src="https://img.shields.io/badge/Express-5-000000?style=for-the-badge&logo=express&logoColor=white" alt="Express 5" />
    <img src="https://img.shields.io/badge/SQLite-WAL-003B57?style=for-the-badge&logo=sqlite&logoColor=white" alt="SQLite WAL" />
    <img src="https://img.shields.io/badge/Tests-24%2F24%20Passing-10B981?style=for-the-badge" alt="Tests 24/24 Passing" />
  </p>
</div>

---

## ✨ Project Preview

<p align="center">
  <img src="docs/screenshots/agent-chat-acp.jpg" alt="OutboxAgents — Autonomous Agent Chat & ACP CLI Browser Automation" width="100%" />
</p>

> **Autonomous Agent Execution in Action** — *Chief of Staff* running through the **ASP User CLI Bridge** (`dsh` / ACP), streaming live reasoning (`Thought for 1.9s`), executing `browser_open` steps in real time, and requesting human-in-the-loop confirmation before publishing.

<br />

<p align="center">
  <img src="docs/screenshots/standup-meeting.jpg" alt="OutboxAgents — Live Daily Standup Meeting with 8 AI Teammates" width="100%" />
</p>

> **Live Daily Standups & Voice Meetings** — Meet with your entire AI company (*Chief of Staff*, *Backend Architect*, *Frontend Developer*, *Growth Hacker*, *Outbound Strategist*, *Sales Outbound*, *Data Visualization Engineer*, *Support Bot*) in real time with live transcripts, neural TTS voices, and automatic **Shared Brain** memory sync.

---

## 🚀 Key Capabilities

| Capability | Description |
| :--- | :--- |
| **🏢 Multi-Company Isolation** | Spin up independent companies (`NovaLabs`, `racore.xyz`, etc.) with isolated bots, war-room channels, tasks, CRM pipelines, and encrypted vaults. |
| **🧠 Shared Brain & Memory** | Documents, standup transcripts, meeting action items, and bot learnings automatically flow into a unified company Brain. |
| **🔌 Dual-Protocol ASP/1.0 & ACP/1.0** | Connect local CLIs (`dsh`, Codex, Cursor, Antigravity, Ollama, DeepSeek Harness), external HTTP/WS endpoints, and IDE bridges out of the box. |
| **🖥️ Sandboxed Bot Computer & Ego-Lite** | Every bot gets an isolated workspace with file explorer, terminal, and live Playwright/Ego-Lite browser control. |
| **🛡️ Human-in-the-Loop Reviewer Gate** | Risky actions (downloads, purchases, external sends, CLI executions) pause cleanly for instant **Approve / Discard** confirmation. |
| **📋 Tasks, CRM & Automations** | Full kanban/list task board with bot auto-execution, CRM contacts & deals pipeline, and event-driven automation triggers. |
| **🎙️ Standups, Meetings & Voice Calls** | Two-way bot voice calls, browser meeting listening (Zoom / Google Meet / Teams), and scheduled daily standups with Arabic & English TTS. |
| **🧩 200+ Agency Skills & Composio Hub** | Pre-built specialist templates, 1,000+ forecasted prompts, custom MCP plugins, and Composio v3.1 executive toolkits. |
| **🔐 Local Encrypted Vault** | AES-encrypted local credential & session storage with per-bot access control and full audit logging. |
| **🌐 Native Bilingual UI (EN / AR)** | Instant switching between English (LTR) and Arabic (RTL) with Cairo & Inter typography and Light/Dark themes. |

---

## 🏗️ Scalable Modular Architecture

OutboxAgents is structured around clean domain boundaries so new engines, API modules, and UI views can be added without coupling:

```mermaid
flowchart LR
  subgraph Frontend["Frontend (React 19 + Tailwind v4)"]
    AppCtx["AppContext (State & Actions)"]
    WS["useRealtimeEvents (WebSocket)"]
    Shell["AppShell + Dual-Pane Sidebar"]
    Views["MainViewOutlet (Declarative View Registry)"]
    AppCtx --> Shell --> Views
    WS --> AppCtx
  end

  subgraph Backend["Backend (Express 5 + Node SQLite)"]
    Container["AppContainer (DI Wiring)"]
    Bus["EventBus (WS Broadcast + Pub/Sub)"]
    Router["API Gateway (/api)"]
    ModSys["system"]
    ModWs["workspace"]
    ModCrm["tasksCrm"]
    ModCap["botCapabilities"]
    ModRun["runtime"]
    ModInt["integrations"]
    DB["DabotDatabase + schema.ts"]

    Container --> Bus
    Container --> Router
    Router --> ModSys & ModWs & ModCrm & ModCap & ModRun & ModInt
    ModSys & ModWs & ModCrm & ModCap & ModRun & ModInt --> DB
  end

  subgraph Engines["Autonomous Engines & Protocols"]
    Orch["BotOrchestrator"]
    ACP["ACP / ASP CLI & IDE Bridge"]
    Comp["BotComputer & Ego-Lite"]
    Standup["Standup & Meeting Engine"]
    Brain["Shared Brain & Vault"]
  end

  Frontend <-->|REST + WebSocket| Backend
  Container --> Engines
  Bus <-->|Live Deltas & Steps| WS
```

---

## ⚡ Quick Start

### Prerequisites
- **Node.js 22+** (uses built-in `node:sqlite`)
- **npm 10+**

### Installation & Development

```bash
# 1. Install dependencies
npm install

# 2. Start backend + Vite + Electron in development mode
npm run dev
```

### Build & Verify

```bash
# Typecheck frontend, server, and electron
npm run typecheck

# Production build (dist/, dist-server/, dist-electron/)
npm run build

# Launch production Electron desktop app
npm start

# Run full-stack integration & protocol test suite
npm test
```

---

## 📁 Project Structure

```text
ostart/
├── assets/                  # Orbital Neural Core SVG, PNG, ICO & tray icons
├── docs/screenshots/        # Live application screenshots
├── electron/                # Electron main process & preload bridge
├── public/                  # Web favicon
├── server/
│   ├── asp/                 # ASP/1.0 & ACP/1.0 protocol, CLI & IDE discovery
│   ├── core/                # EventBus & AppContainer (DI)
│   ├── data/                # 200+ agency skills & 1,000+ prompts catalog
│   ├── db/                  # SQLite schema, migrations, database & seed
│   ├── engine/              # Orchestrator, Computer, Brain, Standup, TTS, Vault
│   ├── integrations/        # Composio v3.1 executive hub
│   └── routes/modules/      # 6 domain API routers (system, workspace, tasksCrm, ...)
├── src/
│   ├── app/                 # AppShell & declarative MainViewOutlet registry
│   ├── components/          # Dual-pane Sidebar, TitleBar, ChatStage, Views & Modals
│   ├── hooks/               # useRealtimeEvents WebSocket hook
│   ├── i18n/                # English & Arabic translations
│   ├── lib/                 # Typed API & WebSocket client
│   └── state/               # Centralized AppContext
└── tests/                   # 24 full-stack, ACP, group-chat & agency-skills tests
```

---

## 🧪 Test Coverage

All **24 tests across 4 suites** pass (`npm test`):
- **Dabot Full-Stack**: Clean onboarding, multi-company isolation, encrypted vault, ASP/1.0 CLI bridge, Reviewer gate, Bot Computer, WebSocket streaming, Voice Calls, and permission classification.
- **ACP Client (stdio JSON-RPC)**: Thinking + text streaming, permission routing, grouped model lists, Electron CLI shims, and fast provider error handling.
- **Group Chat Roundtable**: Proactive multi-agent collaboration, `@mention` routing, and isolated member context.
- **OutboxAgents Catalog**: 200+ agency skills, auto-built war room onboarding, and 1,000 forecasted prompts.

---

<div align="center">
  <strong>Built with ❤️ as Open Source — OutboxAgents (Dabot)</strong>
</div>
