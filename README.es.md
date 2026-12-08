# CupiBot

[![CI](https://github.com/KevinAndrey96/cupibot/actions/workflows/ci.yml/badge.svg)](https://github.com/KevinAndrey96/cupibot/actions/workflows/ci.yml)
[![Licencia: AGPL v3](https://img.shields.io/badge/Licencia-AGPL%20v3-blue.svg)](LICENSE)
[![Electron](https://img.shields.io/badge/Electron-43-47848F?logo=electron&logoColor=white)](https://www.electronjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)](https://react.dev/)
[![Vitest](https://img.shields.io/badge/Tests-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev/)

<p align="center">
  <strong>Idioma:</strong> <a href="README.md">Português (BR)</a> | Español
</p>

<p align="center">
  <img src="desktop/renderer/public/branding/banner1.png" alt="CupiBot - Tu match inteligente" width="720" />
</p>

<p align="center">
  <strong>Automatización inteligente para Tinder y Bumble con IA local (Ollama) o API externa (Google Gemini).</strong><br />
  Filtra perfiles con visión artificial, responde conversaciones y genera informes estratégicos desde tu computadora.
</p>

<p align="center">
  Si CupiBot te resulta útil, <a href="https://github.com/KevinAndrey96/cupibot">deja una estrella en GitHub</a> - no cuesta nada y ayuda a que más gente lo descubra.
</p>

---

## ¿Qué es CupiBot?

CupiBot es una aplicación de escritorio (con selector de idioma **Português BR** / **Español** en la barra lateral) que te ayuda a:

- **Swipear con criterio** - la IA analiza fotos y perfil antes de dar like o pass.
- **Chatear por ti** - responde matches con un tono personalizado según tus prompts.
- **Combinar ambos** - swipes con pausas automáticas para atender conversaciones.
- **Analizar tu historial** - sincroniza chats y genera un informe con recomendaciones.

Tú eliges cómo ejecutar la IA:
- **Local con Ollama (por defecto)** - todo corre en tu máquina sin enviar fotos ni chats a la nube. CupiBot instala y gestiona Ollama por ti.
- **API externa con Google Gemini** - carga dinámicamente los modelos disponibles en tu cuenta de Google (incluyendo las familias Gemini 4 y Gemini 3) y te permite elegir el modelo y el `thinkingLevel`, sin descargar modelos pesados ni requerir GPU local.

---

## Vista previa

### Ejecutar una sesión

Elige un modo, revisa que Chromium y el proveedor de IA (Ollama o Gemini) estén listos, y pulsa **Ejecutar**. Los logs aparecen en tiempo real mientras corre la sesión.

<p align="center">
  <img src="desktop/renderer/public/branding/screenshot1.png" alt="Pantalla Ejecutar - modos y estado del sistema" width="800" />
</p>

### Resumen al terminar

Al finalizar (o detener) una sesión, ves métricas claras: swipes, likes, passes, matches, mensajes enviados y desglose de filtros aplicados.

<p align="center">
  <img src="desktop/renderer/public/branding/screenshot2.png" alt="Pantalla Resumen - estadísticas de la sesión" width="800" />
</p>

### Setup inicial

Desde **Setup** preparas todo en un solo lugar: copiar configs de ejemplo, instalar dependencias y verificar que el entorno esté listo.

<p align="center">
  <img src="desktop/renderer/public/branding/screenshot3.png" alt="Pantalla Setup - configuración inicial" width="800" />
</p>

---

## Descargar e instalar

### Requisitos

- **macOS** o **Windows** (la app de escritorio es la forma recomendada de usar CupiBot; también corre desde código fuente en Linux)
- Cuenta activa en **Tinder** y/o **Bumble**
- Conexión a internet (la primera vez para descargar Chromium y, si usas Gemini, durante las sesiones)

### Opción A - Instalador (recomendado)

1. Ve a [**Releases**](https://github.com/KevinAndrey96/cupibot/releases) del repositorio.
2. Descarga el instalador de la última versión para **macOS** (`.dmg`) o **Windows** (`.exe`).
3. Instala y abre CupiBot.

#### macOS: "CupiBot is damaged and can't be opened"

Eso **no significa que el archivo esté corrupto**. macOS bloquea apps descargadas de internet que aún no tienen certificado de Apple Developer. Prueba en este orden:

**Opción 1: clic derecho**
1. Arrastra CupiBot a Aplicaciones desde el `.dmg`.
2. Clic derecho en **CupiBot** -> **Abrir** -> **Abrir** (no uses doble clic la primera vez).

**Opción 2: terminal** (quita la cuarentena de macOS)

```bash
xattr -cr /Applications/CupiBot.app
```

> También puedes descargar builds recientes desde la pestaña [**Actions**](https://github.com/KevinAndrey96/cupibot/actions) (artefactos `cupibot-mac` / `cupibot-win`), pero Releases es la forma más cómoda para usuarios finales.

### Opción B - Desde el código fuente

```bash
git clone https://github.com/KevinAndrey96/cupibot.git
cd cupibot
npm run install:local
npm run desktop:dev
```

`install:local` instala dependencias de Node, prepara Chromium para Playwright y crea tus archivos de configuración locales a partir de los ejemplos.

---

## Primeros pasos

Sigue este orden la primera vez que abras CupiBot:

### 1. Elegir el Proveedor de IA (Ollama Local o Google Gemini)

Ve a la pestaña **Variables .env**:

- **Para usar Google Gemini (API externa, sin descargar modelos locales)**:
  1. Selecciona **Google Gemini (API Externa)** (`AI_PROVIDER=gemini`).
  2. Genera tu clave en [Google AI Studio](https://aistudio.google.com/apikey) y pégala en `GEMINI_API_KEY`.
  3. La app cargará automáticamente desde la API de Google los modelos compatibles con tu cuenta (o pulsa **Cargar modelos**).
  4. Elige en los selectores el **Modelo de visión / swipe** (`GEMINI_SWIPE_MODEL`), el **Modelo de chat / análisis** (`GEMINI_CHAT_MODEL`) y el **Nivel de razonamiento** (`GEMINI_THINKING_LEVEL`: por defecto, `minimal`, `low`, `medium`, `high` o `xhigh`, según soporte el modelo) y pulsa **Guardar cambios**.
- **Para usar Ollama Local (100% offline)**:
  1. Mantén **Ollama (Local)** (`AI_PROVIDER=ollama`).
  2. En la pestaña **Setup**, pulsa **Instalar dependencias** para asegurar que Chromium y Ollama estén listos.

### 2. Iniciar sesión en Tinder / Bumble

1. En **Ejecutar**, elige **Tinder** o **Bumble** en la tarjeta de login y pulsa **Iniciar sesión**.
2. Cuando se abra Chromium, inicia sesión manualmente en tu cuenta.
3. Pulsa **Listo** en la aplicación. La sesión queda guardada localmente para los siguientes arranques.

### 3. Personaliza tus gustos y prompts

Antes de una sesión larga, revisa **Gustos / prompts** (archivos locales en `config/ai/`):

| Archivo | Para qué sirve |
|---------|----------------|
| `beauty-filter.json` | Tus preferencias visuales (scoring de fotos) |
| `gender-filter.json` | Filtros de género y tipo de cuerpo |
| `excluded-names.json` | Nombres a rechazar automáticamente |
| `{AI_LANGUAGE}/chat.json` | Persona, tono, Instagram y reglas de conversación |
| `{AI_LANGUAGE}/openers.json` | Mensajes de apertura al hacer match |
| `{AI_LANGUAGE}/personal-context.json` | Respuestas sobre ti (edad, ciudad, trabajo, hobbies) |
| `{AI_LANGUAGE}/analysis.json` | Prompt del informe de análisis |

Los archivos `.json` reales y el `.env` **no se suben al repositorio** - son privados y solo existen en tu máquina.

---

## Modos de ejecución

| Modo | Qué hace | Cuándo usarlo |
|------|----------|---------------|
| **Swipe Tinder** | Swipes con filtro de IA en Tinder | Sesiones de like/pass automatizadas |
| **Chat Tinder** | Responde conversaciones existentes | Mantener chats activos con tus matches |
| **Swipe Bumble** | Swipes con filtro de IA en Bumble | Igual que Tinder, en Bumble |
| **Swipe + Chat** | Swipes con pausas periódicas (`CHAT_BREAK_INTERVAL`) para chatear | Combinar prospección y conversación en una sola sesión |
| **Análisis** | Sincroniza chats y genera informe en Markdown | Revisar patrones, tasa de respuesta, unmatches y conversión a Instagram |

---

## Variables principales (`.env`)

| Variable | Descripción | Valor por defecto |
|----------|-------------|-------------------|
| `UI_LANGUAGE` | Idioma de la interfaz y mensajes (`pt-BR` o `es`) | `pt-BR` |
| `AI_PROVIDER` | Proveedor de IA (`ollama` local o `gemini` externo) | `ollama` |
| `GEMINI_API_KEY` | Clave de API de Google Gemini (obligatoria si `AI_PROVIDER=gemini`) | *(vacío)* |
| `GEMINI_SWIPE_MODEL` | Modelo multimodal Gemini elegido de la lista de la API | *(elegido por el usuario)* |
| `GEMINI_CHAT_MODEL` | Modelo Gemini de chat/análisis elegido de la lista de la API | *(elegido por el usuario)* |
| `GEMINI_THINKING_LEVEL` | Nivel de razonamiento (`default`, `minimal`, `low`, `medium`, `high`, `xhigh`) | `default` |
| `OLLAMA_URL` | URL del servidor Ollama local | `http://127.0.0.1:11434` |
| `SWIPE_MODEL` | Modelo de visión en Ollama | `llava:7b` |
| `CHAT_MODEL` | Modelo de texto en Ollama | `qwen2.5:7b` |
| `HEADLESS` | `false` muestra el navegador; `true` lo oculta | `false` |
| `BEAUTY_MIN_SCORE` | Puntaje mínimo (1-10) para dar like | `8` |
| `CHAT_DRY_RUN` | `true` genera mensajes sin enviarlos (modo prueba) | `false` |

> **Privacidad**: Con `AI_PROVIDER=ollama`, el 100% de las fotos y mensajes permanecen en tu computadora. Con `AI_PROVIDER=gemini`, las capturas de perfil y el contexto de conversación se envían directamente a la API de Google Gemini usando tu propia `GEMINI_API_KEY` (enviada por cabecera HTTP segura y guardada únicamente en tu `.env` local).

---

## Guía rápida de la interfaz

- **Selector `PT-BR | ES` y Sonido**: En la barra lateral puedes alternar al instante entre Portugués (BR) y Español, además de activar o silenciar sonidos.
- **Ejecutar**: Login inicial del navegador, estado de Chromium y del proveedor de IA, elección de modo, progreso en cada swipe y logs en vivo.
- **Resumen**: Métricas de la última sesión y desglose de filtros.
- **Variables .env**: Selector rápido entre Ollama y Gemini (con clave enmascarada) y edición validada de variables.
- **Gustos / prompts**: Editor JSON integrado con validación automática.
- **Datos**: Conversaciones, Instagrams recolectados, unmatches, preguntas pendientes e informe de análisis.

---

## Uso por terminal (CLI) y Desarrollo

```bash
npm run setup              # copiar .env y configs ejemplo
npm start                  # menú interactivo en terminal

npm run typecheck          # verificar tipos (core)
npm run typecheck:desktop  # verificar tipos (desktop Electron + React)
npm test                   # tests unitarios (Vitest)
npm run test:coverage      # cobertura
npm run desktop:build      # build de core + app Electron
npm run desktop:dist       # generar instalador Mac/Windows en release/
```

---

## Uso responsable y Licencia

CupiBot automatiza interacciones en Tinder y Bumble. **Úsalo bajo tu propia responsabilidad** - las apps de citas pueden restringir o suspender cuentas que utilicen automatización. El software se ofrece sin garantía de ningún tipo.

Distribuido gratis bajo licencia **[GNU AGPL v3](LICENSE)**. Si te ha sido útil, **[deja una estrella en el repositorio](https://github.com/KevinAndrey96/cupibot)**.
