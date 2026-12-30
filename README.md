# Aurora Studio

**Aurora** is a cross-platform (macOS & Windows) browser studio for crafting custom worship backgrounds, vector/typography graphics, and **100% seamless Full HD → 4K looping videos** — inspired by **AltarLoops** and **Photoshop/Illustrator** layers.

No server uploads or heavy installers required: shaders run directly on your GPU via **WebGL2**, and video loops encode using hardware-accelerated **WebCodecs (H.264 `.mp4`)** right inside Chrome, Edge, Brave, Arc, or Safari.

---

## Features (v1)

- **7 Seamless GPU Motion Shaders** (periodic circular math so the last frame wraps cleanly into frame 0):
  - *Aurora Ribbons*, *Liquid Silk*, *Sanctuary Light Rays*, *Bokeh & Embers*, *Still Waves*, *Atmospheric Mist*, *Glass Caustics*
- **Photoshop / Illustrator-Style Hybrid Layers**:
  - Reorder, show/hide, lock, duplicate, delete, opacity, and blend modes (`Normal`, `Screen`, `Add`, `Overlay`, `Soft Light`, `Multiply`, `Color Dodge`, `Hard Light`, `Difference`)
  - Vector shapes (*Sanctuary Arch*, *Cross Motif*, *Halo Ring*, *Glow Orb*, *Rounded Frame*, *Diamond*, *Geometric Rays*, *Custom SVG Path*) with solid/linear/radial gradients, stroke, dash, glow & seamless motion
  - Bundled cross-platform typography (`Plus Jakarta Sans`, `Inter`, `Cormorant Garamond`, `Playfair Display`, `Cinzel`)
  - Image / Church logo import with filters (`blur`, `brightness`, `contrast`, `saturation`)
  - Direct on-canvas drag, corner resize, rotate (Shift for 15° snap), center snap guides, and arrow-key nudge
- **Worship-Ready Tooling**:
  - 8 one-click worship mood presets (*Selah Aurora*, *Sanctuary Dawn*, *Grace Liquid Silk*, *Still Waters*, *Pentecost Ember*, *Minimalist Sermon*, *Easter Morning*, *Night of Worship*)
  - **Lyric & Scripture Readability Overlay** with safe-area guides, rule-of-thirds grid, and live **WCAG contrast ratio** readout
  - **Anti-banding animated film grain**, radial vignette, center lyric dimmer & color grading
  - **Fullscreen Live Output** mode for secondary displays / OBS capture
- **Deterministic 1080p → 4K Export**:
  - **MP4 (H.264)** via `WebCodecs` + `mp4-muxer` (ready for ProPresenter, EasyWorship, MediaShout, OBS)
  - **WebM (VP9/VP8)** via `WebCodecs` + `webm-muxer` (plus `MediaRecorder` fallback)
  - **PNG / JPG** high-res still snapshots
  - Save / load **`.aurora.json`** project files + debounced local auto-save

---

## Requirements

- **Node.js 20.17+ or 22+ / 24 LTS** (see `.nvmrc`)
- Modern browser on macOS or Windows: **Chrome, Edge, Brave, Arc, or Safari 16.4+** (Chrome/Edge recommended for hardware H.264 `WebCodecs` 4K export)

---

## Local Development

```bash
nvm use        # uses Node 24 from .nvmrc
npm install
npm run dev
```

Open the local URL printed by Vite (default: `http://localhost:5173`).

### Production Build & Typecheck

```bash
npm run typecheck
npm run build
npm run preview
```

---

## Keyboard Shortcuts (Mac / Windows)

| Action | Shortcut |
| --- | --- |
| Play / Pause loop | `Space` |
| Undo / Redo | `Cmd/Ctrl + Z` / `Cmd/Ctrl + Shift + Z` |
| Duplicate layer | `Cmd/Ctrl + D` |
| Delete selected layer | `Delete` / `Backspace` |
| Save `.aurora.json` | `Cmd/Ctrl + S` |
| Nudge selected layer | Arrow keys (`Shift` for larger step) |
| Exit Live / Modal / Deselect | `Esc` |

---

## Git Branch Workflow

```bash
git add .
git commit -m "feat: initial Aurora Studio v1"
git push -u origin main

git checkout -b develop
git push -u origin develop
```

---

## Roadmap Ideas (v2)

- Drag-and-drop layer reordering in the stack
- Multi-keyframe timeline editor & audio-reactive / BPM-synced loops
- Custom font upload (`.ttf` / `.woff2`)
- Optional Tauri / Electron desktop wrapper (`.dmg` + `.exe`) with local FFmpeg ProRes export
