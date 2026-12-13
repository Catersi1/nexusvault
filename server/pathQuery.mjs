/**
 * Shortest-path Cypher for 1–15 hops. The hop count is an index into this list,
 * never a value pasted into the query.
 */
const HOP_QUERIES = Object.fromEntries(
  Array.from({ length: 15 }, (_, index) => {
    const hops = index + 1;
    return [
      hops,
      `
      MATCH (a:GraphNode), (b:GraphNode)
      WHERE toLower(a.name) CONTAINS toLower($from) AND toLower(b.name) CONTAINS toLower($to) AND a <> b
      WITH a, b LIMIT 12
      MATCH p = shortestPath((a)-[:GRAPH_REL*..${hops}]-(b))
      RETURN [x IN nodes(p) | {id: x.graphId, name: x.name, type: x.entityType}] AS nodePath,
             length(p) AS hops
      LIMIT 5
      `,
    ];
  })
);

export function pathQueryForHops(maxHops) {
  const requested = Number(maxHops);
  const hops = Number.isFinite(requested) ? Math.min(15, Math.max(1, Math.trunc(requested))) : 8;
  return HOP_QUERIES[hops];
}
