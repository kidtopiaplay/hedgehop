# Third-Party Notices for Hedgehop

Hedgehop's own code is licensed under PolyForm Noncommercial 1.0.0
(see `LICENSE.md`). The dependencies below keep their own licenses.

## Runtime dependency

- [three](https://threejs.org/) 0.185.1 — MIT License, Copyright © 2010–2026 three.js authors.
  Includes the `RoundedBoxGeometry` and `BufferGeometryUtils` addons, same license.

## Build / dev dependencies (not shipped to players)

- [TypeScript](https://www.typescriptlang.org/) — Apache-2.0
- [Vite](https://vite.dev/) — MIT
- [Vitest](https://vitest.dev/) — MIT
- [Playwright](https://playwright.dev/) — Apache-2.0 (smoke harness only)
- [@types/three](https://github.com/DefinitelyTyped/DefinitelyTyped) — MIT

Run `npm run check:licenses` to re-verify that every installed dependency
carries a recognised free/open-source license, that no asset file can reach a
player, and that `dist/` contains no live external URL loads.
