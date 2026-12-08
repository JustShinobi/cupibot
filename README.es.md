# CupiBot

[![CI](https://github.com/JustShinobi/cupibot/actions/workflows/ci.yml/badge.svg)](https://github.com/JustShinobi/cupibot/actions/workflows/ci.yml)
[![Licencia: AGPL v3](https://img.shields.io/badge/Licencia-AGPL%20v3-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-43-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

<p align="center">
  <strong>Idioma:</strong> <a href="README.md">Português (BR)</a> | Español | <a href="README.en.md">English</a>
</p>

<p align="center">
  <img src="desktop/renderer/public/branding/icon.png" alt="CupiBot" width="96" />
</p>

<p align="center">
  <strong>Estudio de escritorio para automatización inteligente en Tinder (y swipe en Bumble) con IA local o en la nube.</strong><br />
  Visión estructurada en una sola llamada, Modo Copiloto con cola de aprobación, memoria de perfil y autoactualización.
</p>

---

## ¿Qué es CupiBot?

CupiBot es una aplicación de escritorio multiidioma (**Português BR**, **Español** y **English**, con sincronización automática de prompts) diseñada para:

- **Swipear con criterio (Single-Pass Vision)**: evalúa género, físico, puntaje visual (1–10) y detalles de la foto en una única llamada multimodal (~66% menos costo y latencia).
- **Conversaciones naturales con memoria de perfil**: responde recordando edad, bio y detalles visuales del swipe, registra preguntas desconocidas (`UNKNOWN_Q`) y envía un mensaje natural de cierre al obtener **Instagram** o **WhatsApp**.
- **Modo Copiloto (Human-in-the-Loop)**: revisa, edita y aprueba borradores con un clic antes de enviarlos, o usa el modo autónomo con perfiles de cadencia humana anti-ban.
- **Playground integrado ("Probar IA")**: simula evaluaciones de perfil con foto/bio y prueba respuestas de tu Persona antes de operar en vivo.
- **Autoactualización verificada**: descarga nuevas versiones desde GitHub Releases validando `SHA-256` y firma binaria (`ELF`/`PE`/`DMG`), reemplaza el ejecutable y reabre la app.

### Proveedores de IA compatibles
1. **Ollama (Local y Privado)**: 100% offline en tu equipo; CupiBot instala y gestiona el servidor automáticamente.
2. **Google Gemini (Cloud API)**: descubrimiento dinámico de modelos en tu cuenta de Google AI Studio y selector de `thinkingLevel`.
3. **OpenAI / Compatible (`v1`)**: compatible con OpenAI, OpenRouter, Groq o servidores locales como LM Studio.

---

## Instalación

### Opción A - Instalador empaquetado (Recomendado)
1. Descarga el paquete para tu sistema desde [**Releases**](https://github.com/JustShinobi/cupibot/releases):
   - **Windows**: Instalador (`.exe`) o Portable (`-win-portable-x64.exe`)
   - **macOS**: Apple Silicon (`-mac-arm64.dmg`) o Intel (`-mac-x64.dmg`)
   - **Linux**: `AppImage` (`-linux-x86_64.AppImage`)
2. En macOS sin certificado de pago de Apple Developer, elimina la cuarentena si aparece advertencia:
   ```bash
   xattr -cr /Applications/CupiBot.app
   ```

### Opción B - Desde el código fuente
```bash
git clone https://github.com/JustShinobi/cupibot.git
cd cupibot
npm run install:local
npm run desktop:dev
```

---

## Áreas de la aplicación

1. **Centro de Mando**: estado real de Chromium, IA y sesión autenticada, modos de operación, telemetría en vivo y terminal de logs.
2. **Persona y Filtros**: editores visuales estructurados (puntaje mínimo, rasgos preferidos, dealbreakers, nombres excluidos, persona, openers, contexto personal) + pestaña **Probar IA**.
3. **Actividad y Datos**: informe estratégico en Markdown, visor de chats, **Cola Copiloto**, preguntas pendientes (`UNKNOWN_Q`), contactos (**Instagram y WhatsApp**) y unmatches.
4. **Motor IA y Ajustes**: selección de proveedor, idioma de prompts (`auto`, `portugues`, `espanol`, `english`), perfiles de cadencia anti-ban (*Conservador*, *Natural*, *Rápido*) y actualizaciones.

---

## Desarrollo y Verificación

```bash
npm run setup              # crea .env y configs locales (portugues, espanol, english)
npm start                  # menú interactivo CLI
npm run typecheck          # verificación de tipos (core)
npm run typecheck:desktop  # verificación de tipos (Electron + React)
npm test                   # suite de pruebas Vitest
npm run desktop:build      # compilación core + Electron
```

---

## Uso responsable y Licencia

CupiBot automatiza interacciones en aplicaciones de citas. **Úsalo bajo tu propia responsabilidad**. Distribuido bajo licencia **[GNU AGPL v3](LICENSE)**.
