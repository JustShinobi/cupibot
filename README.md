# CupiBot

[![CI](https://github.com/JustShinobi/cupibot/actions/workflows/ci.yml/badge.svg)](https://github.com/JustShinobi/cupibot/actions/workflows/ci.yml)
[![Licença: AGPL v3](https://img.shields.io/badge/Licen%C3%A7a-AGPL%20v3-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-43-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

<p align="center">
  <strong>Idioma:</strong> Português (BR) | <a href="README.es.md">Español</a> | <a href="README.en.md">English</a>
</p>

<p align="center">
  <img src="desktop/renderer/public/branding/icon.png" alt="CupiBot" width="96" />
</p>

<p align="center">
  <strong>Estúdio desktop de automação inteligente para Tinder (e swipe no Bumble) com IA local ou em nuvem.</strong><br />
   Visão em chamada única estruturada, Modo Copiloto com fila de aprovação, memória contextual de perfil e autoatualização.
</p>

---

## O que é o CupiBot?

O CupiBot é um aplicativo desktop multi-idioma (**Português BR**, **Español** e **English**, com sincronização automática de prompts) projetado para:

- **Swipes com critério (Single-Pass Vision)**: avalia gênero, tipo físico, nota visual (1–10) e detalhes da foto em uma única chamada multimodal (~66% menos custo e latência).
- **Conversas naturais com memória de perfil**: responde matches lembrando da idade, bio e detalhes visuais capturados no swipe, registra perguntas pessoais desconhecidas (`UNKNOWN_Q`) e envia mensagem natural de fechamento ao capturar **Instagram** ou **WhatsApp**.
- **Modo Copiloto (Human-in-the-Loop)**: revise, edite e aprove respostas sugeridas com 1 clique antes do envio, ou rode em piloto automático com perfis de cadência humana anti-ban.
- **Playground integrado ("Testar IA")**: simule avaliações de perfil com foto/bio e teste respostas da sua Persona antes de iniciar uma sessão real.
- **Self-Update verificado**: busca novas releases no GitHub, valida integridade `SHA-256` e cabeçalho binário (`ELF`/`PE`/`DMG`), substitui o executável e reabre automaticamente.

### Provedores de IA suportados
1. **Ollama (Local & Privado)**: 100% offline na sua máquina; o CupiBot instala e gerencia o servidor automaticamente.
2. **Google Gemini (Cloud API)**: descoberta dinâmica dos modelos habilitados na sua conta Google AI Studio + seletor de `thinkingLevel`.
3. **OpenAI / Compatível (`v1`)**: funciona com OpenAI, OpenRouter, Groq ou servidores locais como LM Studio.

---

## Instalação

### Opção A - Binário empacotado (Recomendado)
1. Acesse [**Releases**](https://github.com/JustShinobi/cupibot/releases) e baixe o pacote da sua plataforma:
   - **Windows**: Instalador (`.exe`) ou Portable (`-win-portable-x64.exe`)
   - **macOS**: Apple Silicon (`-mac-arm64.dmg`) ou Intel (`-mac-x64.dmg`)
   - **Linux**: `AppImage` (`-linux-x86_64.AppImage`)
2. No macOS sem assinatura Apple Developer paga, remova a quarentena na primeira abertura se necessário:
   ```bash
   xattr -cr /Applications/CupiBot.app
   ```

### Opção B - A partir do código-fonte
```bash
git clone https://github.com/JustShinobi/cupibot.git
cd cupibot
npm run install:local
npm run desktop:dev
```

---

## Áreas do aplicativo (4 superfícies)

1. **Central de Comando**: checklist de prontidão (Chromium, IA e autenticação verificada), modos de operação (*Swipe com IA*, *Swipe + Pausas de Chat*, *Responder Conversas*, *Sincronizar & Analisar*), telemetria ao vivo e terminal de execução.
2. **Persona & Filtros**: editores visuais estruturados (nota mínima, traços preferidos, dealbreakers, nomes excluídos, persona, openers, contexto pessoal) + aba **Testar IA** (simulador de perfil e conversa).
3. **Atividade & Dados**: relatório estratégico em Markdown, leitor de conversas, **Fila Copiloto**, perguntas pendentes (`UNKNOWN_Q`), contatos capturados (**Instagram & WhatsApp**) e histórico de unmatches.
4. **Motor IA & Ajustes**: escolha de provedor (Gemini, OpenAI/Compatível ou Ollama), idioma dos prompts (`auto`, `portugues`, `espanol`, `english`), presets de cadência anti-ban (*Conservador*, *Natural*, *Rápido*) e central de atualização automática.

---

## Desenvolvimento e Verificação

```bash
npm run setup              # provisiona .env e configs locais (portugues, espanol, english)
npm start                  # menu interativo via CLI
npm run typecheck          # verificação estrita de tipos (core)
npm run typecheck:desktop  # verificação estrita de tipos (Electron + React)
npm test                   # suíte de testes Vitest
npm run desktop:build      # build completo core + Electron
npm run desktop:dist       # empacotamento via electron-builder
```

---

## Uso responsável e Licença

O CupiBot automatiza interações em plataformas de relacionamento. **Use por sua própria conta e risco** — contas que utilizam automação podem sofrer restrições pelas plataformas. Distribuído sob a licença **[GNU AGPL v3](LICENSE)**.
