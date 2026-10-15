# DD Terminal

> This repository also contains **[Ship Me](ship-me/README.md)**, a freight-auction app for Indonesia
> (Android + macOS + web), in `ship-me/`.

A Bloomberg-style desktop terminal starter: dockable, resizable panels and a live-updating
watchlist/chart/news feed driven by a simulated market-data stream.

**All market data is randomly generated** by a mock WebSocket feed running in the Electron
main process — there is no real data source wired up.

## Stack

- **Electron + electron-vite** — desktop shell, fast dev/build pipeline
- **React + TypeScript**
- **flexlayout-react** — dockable/resizable panel layout, persisted to `localStorage`
- **ag-grid-react** — the ticking watchlist grid, updated imperatively via `applyTransaction`
  (not React re-renders) so it stays smooth with many rows/high tick rates
- **lightweight-charts** — the candlestick chart, also updated imperatively
- **zustand** — client-side store; the reactive hook is used for low-frequency UI state
  (connection status, selected symbol, news), while high-frequency ticks bypass React
  entirely via `store.subscribe(selector, listener)`
- **ws** — mock feed server (`src/main/mockFeed.ts`), one WebSocket per renderer window

## Getting started

```bash
npm install
npm run dev
```

This launches Electron with hot reload. The main process starts a local mock feed on
`ws://127.0.0.1:17361` and the renderer connects to it automatically.

Other scripts:

```bash
npm run build      # type-check and produce production bundles in out/
npm run typecheck  # tsc --noEmit for both the node (main/preload) and web (renderer) projects
```

## Layout

- `src/renderer/src/layout/Workspace.tsx` defines the default panel arrangement
  (Watchlist / Chart / News) and saves changes to `localStorage` on every drag/resize. Use
  "Reset Layout" in the top-right to go back to the default.
- Add a new widget by writing a component under `src/renderer/src/widgets/`, registering it
  in the `factory` function in `Workspace.tsx`, and adding a `tab` node for it to
  `defaultLayout`.

## Wiring in a real data source

Replace `src/main/mockFeed.ts` with a client for your actual market-data provider (e.g. a
WebSocket or REST-polling adapter), keeping the same outgoing message shapes
(`snapshot` / `quote` / `bar` / `news`, defined in `src/shared/types.ts`) so the renderer
code doesn't need to change. For a real deployment, keep API keys in the main process only —
never expose them to the renderer.

## Packaging

This starter stops at `electron-vite build` (produces `out/`). To ship installers, add
[`electron-builder`](https://www.electron.build/) and a build config for your target
platforms.
