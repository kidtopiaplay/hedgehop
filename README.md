# Hedgehop

Hop a little hedgehog across a toy-box world of wooden traffic, rivers and train tracks: one
tap, one row, as far as you dare. A first-party game for [kidtopiaplay.com](https://kidtopiaplay.com),
ages 5–10. TypeScript + Three.js + Vite, in eight languages. Zero asset files: every mesh is a
Three.js primitive, every texture is drawn on a canvas, and every sound is synthesized.

## Run it

```bash
npm install
npm run dev      # http://localhost:5191
npm run build    # type-check + production build + license/asset/network gate
npm test         # Vitest suite, including the crossability proof (500 seeds, rows 0–400)
npm run smoke    # after a build: plays dist/ in headless Chromium (keyboard, touch,
                 # the site's sandboxed iframe, every string blanked); screenshots in shots/
```

`?seed=<n>` fixes the mat for a run; `?blank=1` blanks every string to prove the game plays
without words.

## Layout

- `src/sim/` — no DOM: rows, the seeded generator (`gen.ts`, with the authored opening), the
  hop rules (`world.ts`) and the test-only autoplayer that proves every band is crossable.
- `src/render/` — the toy-box renderer: instanced meshes, procedural canvas textures.
- `src/audio/`, `src/ui/`, `src/i18n/` (en, es, de, pt, fr, no, ko, zh), `src/save.ts`.

Saves live in `localStorage` under `hedgehop:save` and `hedgehop:settings`; the language comes
from the site's `kidtopia:lang` (read-only), then the browser, then English.

## License

- Noncommercial use (personal, study, hobby, evaluation, noncommercial
  modifications and redistribution): free under
  [PolyForm Noncommercial 1.0.0](./LICENSE.md).
- **Any commercial use — anything that makes money, including ads,
  subscriptions, resale, SaaS hosting or revenue-supporting business use —
  requires a paid license.** See [COMMERCIAL-LICENSE.md](./COMMERCIAL-LICENSE.md).
- Third-party components keep their own licenses, see
  [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).

This is source-available, not OSI open source: you may download, read and
reuse it for free as long as you do not make money with it. Only the
licensor (© 2026 Aurelio Ochoa) may grant commercial rights.
