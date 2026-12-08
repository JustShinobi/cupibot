# CupiBot

[![CI](https://github.com/JustShinobi/cupibot/actions/workflows/ci.yml/badge.svg)](https://github.com/JustShinobi/cupibot/actions/workflows/ci.yml)
[![License: AGPL v3](https://img.shields.io/badge/License-AGPL%20v3-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-43-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

<p align="center">
  <strong>Language:</strong> <a href="README.md">Português (BR)</a> | <a href="README.es.md">Español</a> | English
</p>

<p align="center">
  <img src="desktop/renderer/public/branding/icon.png" alt="CupiBot" width="96" />
</p>

<p align="center">
  <strong>Precision desktop studio for AI-assisted Tinder automation (plus Bumble swipe) with local or cloud AI.</strong><br />
  Single-pass structured vision, human-in-the-loop Copilot queue, profile-to-chat memory, and verified self-updates.
</p>

---

## Overview

CupiBot is a desktop control center with full **English**, **Português (BR)**, and **Español** UI and prompt bundles:

- **Single-Pass Structured Vision**: evaluates gender, body gate, visual score (1–10), and photo hooks in one multimodal call (~66% lower token cost and latency).
- **Context-Aware Chat & Conversion Funnel**: remembers age, bio, and photo hooks captured during swipes, logs unknown personal questions (`UNKNOWN_Q`) for one-click training, captures both **Instagram** and **WhatsApp** contacts, and sends a natural closing confirmation instead of ghosting.
- **Copilot Mode (Approval Queue)**: queue AI-drafted replies in *Activity* so you can edit and approve before sending, or run autonomously with anti-ban human pacing presets.
- **Built-In AI Playground**: test profile scoring with sample photos/bios and preview Persona replies before running live sessions.
- **Verified Self-Update**: checks GitHub Releases, verifies `SHA-256` checksums and binary headers (`ELF`/`PE`/`DMG`), swaps the binary, and relaunches automatically.

### Supported AI Providers
1. **Ollama (Local & Private)**: runs 100% locally on your machine; CupiBot bootstraps Chromium and Ollama automatically.
2. **Google Gemini (Cloud API)**: dynamically lists models available on your Google AI Studio key with `thinkingLevel` control.
3. **OpenAI / Compatible (`v1`)**: works with OpenAI, OpenRouter, Groq, or local servers such as LM Studio.

---

## Installation

### Option A - Prebuilt Installer (Recommended)
Download the latest binary for your OS from [**Releases**](https://github.com/JustShinobi/cupibot/releases):
- **Windows**: Installer (`.exe`) or Portable (`-win-portable-x64.exe`)
- **macOS**: Apple Silicon (`-mac-arm64.dmg`) or Intel (`-mac-x64.dmg`)
- **Linux**: `AppImage` (`-linux-x86_64.AppImage`)

On macOS (unsigned community build), clear quarantine on first launch if Gatekeeper prompts:
```bash
xattr -cr /Applications/CupiBot.app
```

### Option B - From Source
```bash
git clone https://github.com/JustShinobi/cupibot.git
cd cupibot
npm run install:local
npm run desktop:dev
```

---

## Development & Verification

```bash
npm run setup              # create local .env and config/ai/{portugues,espanol,english} files
npm start                  # interactive CLI runner
npm run typecheck          # strict TypeScript check (core)
npm run typecheck:desktop  # strict TypeScript check (Electron + React)
npm test                   # Vitest unit & integration suite
npm run desktop:build      # build core + Electron bundle
```

---

## Responsible Use & License

CupiBot automates interactions on dating platforms. **Use at your own risk** — automated activity may violate platform terms of service. Distributed under the **[GNU AGPL v3](LICENSE)** license.
