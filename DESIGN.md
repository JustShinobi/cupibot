# DESIGN.md - CupiBot Desktop

> Living design system contract for CupiBot Desktop (`desktop/renderer`).
> Read order: CSS tokens in `desktop/renderer/src/styles.css` -> this file -> skill defaults.

## 1. Product truth
- **Users:** Desktop users automating Tinder and Bumble profile filtering, chat replies, and conversation analytics with local AI (Ollama) or cloud AI (Google Gemini).
- **Purpose:** Control, configure, and monitor AI-assisted dating app sessions from a local desktop control center without touching raw JSON or `.env` files.
- **Constraints:** Offline-capable Electron app (`minWidth: 960`, `minHeight: 640`), full i18n (`pt-BR`, `es`, `en`), WCAG AA contrast (`>= 4.5:1`), Dark-first with Light theme toggle, zero external CDN font calls.
- **Success means:** Start or stop a session and read live logs on the first viewport (`1280x860` and `1920x1080`) without scrolling past one-time setup cards; edit filters, persona, and AI settings via structured controls.
- **Real content available:** Transparent emblem `desktop/renderer/public/branding/icon.png`, live IPC session telemetry, real `.env` and `config/ai/*.json` schemas.

## 2. Design Read and surface types
Reading this as: Desktop automation studio for dating-app power users, an `operate` surface with a high-contrast precision desktop language, on React 19 + Electron.

| Surface | Type (`persuade` / `operate` / `read` / `showcase`) | V | M | D |
|---|---|---|---|---|
| Command Center, Preferences, Activity, Settings | operate | 3 | 2 | 7 |

## 3. Visual direction and project bans
- **Direction:** Dark-first layered graphite surfaces (with clean slate Light toggle), solid 1px borders, self-hosted `Figtree` + `JetBrains Mono`, tabular numerals, split-pane command layout, dark terminal log console.
- **Project bans:** No opaque white raster banners with hardcoded Spanish slogans (`banner1.png`, `banner2.png`, `main.png`), no pastel cyan backgrounds or polka-dot overlays, no `backdrop-filter` glassmorphism, no 3-stop cyan-pink gradients or `background-clip: text`, no `font-weight: 800`, no raw editable `.env` variable keys.
- **Documented exceptions:** Terminal log console (`color-scheme: dark`) remains dark in both themes to preserve log severity legibility.

## 4. Color tokens

```design-tokens
fonts: Figtree, JetBrains Mono
colors: #0C0F14, #121720, #161C27, #1D2533, #263142, #F1F5F9, #94A3B8, #F6F7F9, #EEF1F6, #FFFFFF, #F1F4F9, #DCE2EC, #0F172A, #475569, #E11D48, #BE123C, #FB7185, #F43F5E, #10B981, #047857, #F59E0B, #B45309, #EF4444, #DC2626, #B91C1C
radii: 0, 6px, 10px, 14px, 9999px
```

| Token | Dark | Light | Job |
|---|---|---|---|
| `--color-bg` | `#0C0F14` | `#F6F7F9` | app canvas |
| `--color-sidebar` | `#121720` | `#EEF1F6` | navigation rail |
| `--color-surface` | `#161C27` | `#FFFFFF` | primary panels |
| `--color-surface-muted` | `#1D2533` | `#F1F4F9` | inputs, secondary controls |
| `--color-border` | `#263142` | `#DCE2EC` | 1px structural hairlines |
| `--color-fg` | `#F1F5F9` | `#0F172A` | primary ink |
| `--color-muted` | `#94A3B8` | `#475569` | secondary labels (`>= 4.5:1`) |
| `--color-accent` | `#E11D48` | `#E11D48` | primary CTA and active fill (`>= 4.5:1` with `#FFFFFF`) |
| `--color-accent-hover` | `#BE123C` | `#BE123C` | primary CTA hover (`>= 6.3:1` with `#FFFFFF`) |
| `--color-accent-text` | `#FB7185` | `#BE123C` | accent links, icons, and highlighted metrics (`>= 5.6:1`) |
| `--color-success` | `#10B981` | `#047857` | success status ink (`>= 4.8:1`) |
| `--color-warning` | `#F59E0B` | `#B45309` | warning status ink (`>= 4.6:1`) |
| `--color-danger` | `#F87171` / `#EF4444` | `#B91C1C` | error status ink; danger button fill `#DC2626` |

## 5. Typography
- **UI & Headings:** `Figtree` (`400`, `500`, `600`, `700`), self-hosted WOFF2.
- **Logs, Keys & Metrics:** `JetBrains Mono` (`400`, `500`, `600`), self-hosted WOFF2, `font-variant-numeric: tabular-nums`.
- **Scale:** `11px / 12px / 13px / 14px / 15px / 17px / 20px / 22px` fixed desktop scale (no fluid `clamp()` headings).

## 6. Spacing and layout
- **Scale:** `4 · 8 · 12 · 16 · 20 · 24 · 32px`.
- **Shell:** `236px` sticky scrollable sidebar + flexible main workspace (`max-width: 1520px` wide / `1120px` form pages), 2-column split-pane on Command Center above `1120px`.

## 7. Components
- **Radius by role:** inner pills/tags `6px` · inputs/buttons `10px` · panels `14px` · status dots `9999px`.
- **Elevation:** 1px hairline border on panels; subtle offset shadow only on floating sticky save bar.
- **Buttons:** primary = solid `--color-accent` fill; secondary = `--color-surface-muted` with 1px `--color-border`; danger = solid `#EF4444` / tinted danger surface.

## 8. Motion
- `150ms` ease transitions on interactive controls (`background-color`, `border-color`, `color`, `opacity`); `prefers-reduced-motion: reduce` disables animations.

## 9. Imagery and content
- **Imagery:** Crisp transparent gear-heart icon (`icon.png`) + uniform `1.75px` vector icons (`Icons.tsx`).
- **Voice:** Direct operational verbs (`Start session`, `Save changes`, `Connect`), zero developer plumbing in navigation labels.

## 10. Do / Don't
| Do | Don't |
|---|---|
| Show structured switches, sliders, tags, and Q&A editors | Force users to edit raw JSON arrays or `.env` variable names |
| Keep live logs visible alongside controls on wide viewports | Redirect away from logs when a session finishes |

## 11. Decision log
### 2026-12-08 - Precision Desktop Studio Rework
- **Context:** Complete UI/UX rework of CupiBot Desktop (`operate` surface).
- **Decision:** Replaced pastel cyan glassmorphism and 6 developer-centric routes with a Dark-first (`#0C0F14` + Light toggle) 4-area workspace, offline `Figtree` + `JetBrains Mono` fonts, structured visual editors, interactive runtime Q&A, and `pt-BR / es / en` i18n.
- **Why:** Prior UI wasted 40% of 1080p width, buried primary execution below 540px of static banners/login cards, had unreadable active-tab hover contrast, and exposed raw JSON/`.env` strings.
- **Do not:** Reintroduce `banner1.png`/`banner2.png`, `backdrop-filter`, `gradient-text`, `font-weight: 800`, or forced `/summary` redirects.
- **Surfaces:** operate
