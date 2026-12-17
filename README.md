<p align="center">
  <img src="assets/logo.svg" alt="GGFlow" width="88" />
</p>

<h1 align="center">GGFlow</h1>

<p align="center">
  <strong>Google Flow Studio, Batch Queue, Flow Music &amp; Agent Automation Plugin for Antigravity</strong><br />
  面向 Antigravity 的 Google Flow 独立创作台：连续排队出图与视频、Flow Music 编曲台、Agent 自动化调用与本地分层/剪辑工作流。
</p>

<p align="center">
  <a href="#quick-install">Quick Install</a> &middot;
  <a href="#highlights">Highlights</a> &middot;
  <a href="#agent-automation">Agent Automation</a> &middot;
  <a href="docs/FLOW_QUICKSTART.md">Mac Quickstart</a> &middot;
  <a href="#acknowledgments">Acknowledgments</a>
</p>

---

## Highlights

- **Dedicated Google Flow Queue Workspace**: Top-level `Google Flow` workspace with continuous single/batch prompt queueing, model selectors (`Nano Banana 3`, `Nano Banana 2.1`, `Nano Banana Pro`, `Omni 1.2 Flash`, `Veo 3.1 - Lite`), live progress tracking, and 1-click original download & recovery.
- **Resilient Chrome Native Connection (macOS)**:
  - Works directly with regular Google Chrome via macOS Accessibility — no browser extension or API key needed for Google Flow membership credits.
  - **New Flow Agent UI compatible**: Automatically detects Google Flow's new heading-less layout and `"Use new Flow Agent"` (`使用新的 Flow 智能体`) composer, switching to Classic settings when quoting/submitting so model selection and credit verification stay accurate.
  - **Smart window & background tab discovery**: Automatically locates open Google Flow project windows or background Chrome tabs without requiring Flow to be Chrome's frontmost window.
  - Filters transient Chrome popup bubbles (`AXUnknown`) and preserves account/credit verification in the topbar pill.
- **Agent Automation (`flow_credits_generate`)**: Budget-capped MCP tool allowing Antigravity agents to connect to your signed-in Chrome Flow project, verify exact credit quotes against `maxCredits` (default `0`), submit, and import verified originals directly into your local project.
- **Flow Music Producer Studio & Video Cinema Monitor**: Split-screen Flow Music studio (Lyria 4 / Flow Music direct session + local audio track rack) and inline Video Studio queue without interrupting modal popups.
- **Local Creative Suite**: RGBA layer extraction, 2.5D parallax, layered SVG editor, multi-track video timeline, Reference Library (up to 14 ingredients), and open Flow Packs workflow plaza.
- **Pearl Light & Matte Graphite Dark Theme**: Clean dual-theme studio UI with topbar account/credits status and non-intrusive top-right notifications.

---

## Quick Install

### Prerequisites

- **Antigravity App 2.34.0+**
- **Node.js 20+**
- **Google Chrome** (signed in to [Google Flow](https://flow.google.com/))
- **macOS Accessibility permission** granted to Antigravity (`System Settings → Privacy & Security → Accessibility`)
- Optional for local compositing / export: `ffmpeg` (`brew install ffmpeg`) and Python 3 + `pillow` (`pip3 install -U pillow`)

### Install from source

```bash
git clone https://github.com/AgentBuff/ggflow.git
cd ggflow
npm install
npm run build
bash ./install.sh
```

Verify installation:

```bash
bash ./install.sh --status
```

This installs the self-contained plugin into:

```text
~/.gemini/config/plugins/ggflow
```

Reload or restart Antigravity, then open **Plugins → GGFlow** from the sidebar.

> If you previously installed `craft-flow`, disable or remove it in Antigravity's Plugins Manager to avoid duplicate MCP tools.

---

## Agent Automation

GGFlow exposes `flow_credits_generate` on the `ggflow_studio` MCP server so agents can generate images or videos using your Google Flow membership credits with an explicit credit ceiling:

- `prompt` (required): generation prompt
- `mode`: `"image"` (default) or `"video"`
- `maxCredits`: hard credit cap per call (defaults to `0` = free generations only; pass e.g. `24` when paid video credits are approved)
- `quoteOnly`: set `true` to check account balance and exact credit cost without submitting

---

## Development & Tests

```bash
npm run build   # Builds dist/server.cjs, dist/app.html, dist/workflows, dist/plaza
npm test        # Runs full unit & integration test suite
```

---

## Acknowledgments

GGFlow is an independently maintained fork and evolution originally based on [ZSeven-W/craft-flow](https://github.com/ZSeven-W/craft-flow), released under the [MIT License](LICENSE).
