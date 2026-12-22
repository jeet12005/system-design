const same = ([a, b], [c, d]) => (a === c && b === d) || (a === d && b === c)

export function grade(problem, placed, connections) {
  const { distractors, optionalNodes, acceptedEdges } = problem.practice
  const has = (id) => placed.includes(id)
  const ids = problem.nodes.map((n) => n.id)
  const expected = problem.edges.map((e) => [e.from, e.to])

  const required = expected.filter((pair) => !pair.some((id) => optionalNodes.includes(id) && !has(id)))
  const missingEdges = required.filter((pair) => !connections.some((c) => same(c, pair)))
  const edges = connections.map((c) => {
    if (expected.some((pair) => same(c, pair))) return { status: 'right' }
    const accepted = acceptedEdges.find((e) => same(c, [e.from, e.to]))
    return accepted ? { status: 'accepted', note: accepted.note } : { status: 'wrong' }
  })

  const result = {
    right: ids.filter(has),
    missing: ids.filter((id) => !has(id) && !optionalNodes.includes(id)),
    wrong: distractors.filter((d) => has(d.id)),
    edges,
    missingEdges,
    requiredEdges: required.length,
  }
  result.solved =
    !result.missing.length && !result.wrong.length && !missingEdges.length && edges.every((e) => e.status !== 'wrong')
  return result
}
