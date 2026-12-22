import json
import sys
from pathlib import Path

CONTENT = Path(__file__).resolve().parent / "content"
KINDS = set("""client dns cdn load-balancer api-gateway auth rate-limiter service websocket worker scheduler
cache sql-db nosql-db object-storage search-index queue stream monitoring external llm embedding-model
model-server vector-db reranker feature-store guardrail""".split())
SIMS = set("""load-balancer rate-limiter cache queue consistent-hashing replication circuit-breaker
llm-batching""".split())
GROUPS = {"networking", "compute", "data", "messaging", "reliability", "ai"}
PROBLEM_KEYS = """title track difficulty summary requirements estimates api dataModel nodes edges flows
deepDives tradeoffs terms practice sources""".split()
BLOCK_KEYS = "id title group summary how whenToUse pitfalls options kinds simulation sources".split()


def check_problem(p, stem):
    yield from (f"missing {k}" for k in PROBLEM_KEYS if k not in p)
    if p["id"] != stem:
        yield "id does not match filename"
    if p["track"] not in {"software", "ai"} or p["difficulty"] not in {"easy", "medium", "hard"}:
        yield "bad track or difficulty"
    ids = [n["id"] for n in p["nodes"]]
    extras = [d["id"] for d in p["practice"]["distractors"]]
    if len(set(ids + extras)) != len(ids + extras):
        yield "duplicate node or distractor id"
    cells = [(n["col"], n["row"]) for n in p["nodes"]]
    if len(set(cells)) != len(cells):
        yield "two nodes share a cell"
    for n in p["nodes"]:
        if not (0 <= n["col"] <= 6 and 0 <= n["row"] <= 4):
            yield f"{n['id']} is off the grid"
        if not all(n.get(k) for k in ("label", "what", "why", "fails", "alternatives")):
            yield f"{n['id']} has an empty field"
    for n in p["nodes"] + p["practice"]["distractors"]:
        if n["kind"] not in KINDS:
            yield f"unknown kind {n['kind']}"
    pairs = [frozenset((e["from"], e["to"])) for e in p["edges"]]
    if len(set(pairs)) != len(pairs):
        yield "duplicate edge"
    for e in p["edges"] + p["practice"]["acceptedEdges"]:
        if not {e["from"], e["to"]} <= set(ids):
            yield f"edge to unknown node: {e['from']} > {e['to']}"
    yield from (f"{i} has no edges" for i in ids if not any(i in pair for pair in pairs))
    for f in p["flows"]:
        for s in f["steps"]:
            if frozenset((s["from"], s["to"])) not in pairs:
                yield f"flow {f['id']} uses missing edge {s['from']} > {s['to']}"
    yield from (f"unknown optional node {i}" for i in p["practice"]["optionalNodes"] if i not in ids)


def check_block(b):
    yield from (f"missing {k}" for k in BLOCK_KEYS if k not in b)
    if b["group"] not in GROUPS:
        yield "bad group"
    if b["simulation"] and b["simulation"] not in SIMS:
        yield "unknown simulation"
    yield from (f"unknown kind {k}" for k in b["kinds"] if k not in KINDS)


errors = []
problems = sorted((CONTENT / "problems").glob("*.json"))
for path in problems:
    text = path.read_text()
    errors += [f"{path.name}: {e}" for e in check_problem(json.loads(text), path.stem)]
    if "\u2014" in text:
        errors.append(f"{path.name}: contains an em dash")
blocks_path = CONTENT / "blocks.json"
if blocks_path.exists():
    text = blocks_path.read_text()
    for b in json.loads(text):
        errors += [f"blocks.json {b.get('id')}: {e}" for e in check_block(b)]
    if "\u2014" in text:
        errors.append("blocks.json: contains an em dash")
print("\n".join(errors) or f"OK: {len(problems)} problems")
sys.exit(bool(errors))
