# Contract

Layout:

- `content/`: lessons as JSON
- `web/`: React + Vite app
- `web/src/sims/`: simulations, run in the browser

There is no backend. `content/` is bundled at build time with `import.meta.glob`.
Run `python3 validate.py` to check content.

## Component kinds

client, dns, cdn, load-balancer, api-gateway, auth, rate-limiter, service, websocket, worker,
scheduler, cache, sql-db, nosql-db, object-storage, search-index, queue, stream, monitoring,
external, llm, embedding-model, model-server, vector-db, reranker, feature-store, guardrail

## Problem: `content/problems/<id>.json`

See `url-shortener.json` for a full example.

- `id` (matches filename), `title`, `track` ("software" | "ai"), `difficulty` ("easy" | "medium" | "hard"), `summary`
- `requirements`: `{functional: [text], nonFunctional: [text]}`
- `estimates`: `[{label, value, how}]`, back-of-envelope numbers and the arithmetic behind them
- `api`: `[{method, path, does}]`
- `dataModel`: `[{name, fields: [text], note}]`
- `nodes`: `[{id, kind, label, col, row, what, why, fails, alternatives: [{name, tradeoff}]}]`
  - `col` 0 to 6 (left to right), `row` 0 to 4. No two nodes share a cell.
- `edges`: `[{from, to, label}]`, at most one per pair of nodes
- `flows`: `[{id, title, steps: [{from, to, text}]}]`. Each step travels an existing edge, in either direction.
- `deepDives`: `[{title, body}]`
- `tradeoffs`: `[{choice, instead, because}]`
- `terms`: `[{term, meaning}]`, short definitions (ML terms especially)
- `practice`: `{prompt, hints: [text], distractors: [{id, kind, label, whyNot}], optionalNodes: [nodeId], acceptedEdges: [{from, to, note}]}`
- `sources`: `[{title, url}]`

## Building block: `content/blocks.json`

Array of `{id, title, group, summary, how, whenToUse: [text], pitfalls: [text], options: [{name, tradeoff}], kinds: [kind], simulation: simId | null, sources}`

`group`: "networking" | "compute" | "data" | "messaging" | "reliability" | "ai"

## Practice mode

The palette is the problem's nodes plus `distractors`, shuffled. The user drags pieces onto a canvas,
connects them, then checks the work or reveals the key. Graded by id in the browser:

- Pieces: placed, missing (ignoring `optionalNodes`), and wrong (distractors, shown with `whyNot`)
- Connections: direction is ignored. `edges` are expected, `acceptedEdges` are allowed but not required.
  Edges touching an unplaced optional node are not required.
- Position on the canvas never affects the grade.

## Simulations: `web/src/sims/<id>.js`

Each file exports `{id, title, summary, tryThis, params, actions, metrics, nodes, links, run}`. `run(params, events, random)`
is a generator that yields 120 frames:

`{nodes: {id: {state: "ok"|"warn"|"down", load: 0..1, text}}, links: {"from>to": count}, metrics: {id: number}, note: text|null}`

Runs are deterministic: same params, events, and seed give the same frames. To act mid-run (such as killing
a server), the player reruns with the event added and keeps playing from the current tick. Use the `random`
passed in, never `Math.random`.
