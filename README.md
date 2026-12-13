# BiteLog

BiteLog is a personal nutrition diary for the web, designed for logging meals on a phone and reviewing them on a larger screen.

## Prototype v1

Open [Prototype v1](docs/design/bitelog-ios27-prototype.html) directly in a browser. Try logging a saved food, changing the day type, or going back a day in the diary. The prototype starts with sample meals and stores changes in the browser. The `prototype-v1` Git tag records the approved snapshot.

The [original concept](docs/design/bitelog-ui-prototype.html) is also available for reference.

## Local development

Use Node.js 22.13 or later in the 22.x line, or Node.js 24 or later. The repository pins pnpm 10.34.10.

```sh
corepack pnpm install --frozen-lockfile
corepack pnpm dev
```

Open `http://localhost:3000`. The Next.js application lives in `web/`. Run `corepack pnpm lint`, `corepack pnpm typecheck`, or `corepack pnpm build` from the repository root.

## Project docs

- [Web MVP design](docs/superpowers/specs/2026-12-13-bitelog-web-design.md)
- [Implementation plan](docs/superpowers/plans/2026-12-13-bitelog-web.md)
