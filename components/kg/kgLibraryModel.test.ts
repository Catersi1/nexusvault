import { describe, expect, it } from 'vitest';
import { fileGraphToKg, neo4jExportToKg, pickNeo4jTableWithData } from './kgLibraryModel';

describe('graph library conversions', () => {
  it('keeps kg_extractor columns and drops document ids from a file graph', () => {
    const graph = fileGraphToKg({
      nodes: [{ id: 'a', name: 'Ada', type: 'Person', source_file: 'notes.txt', docIds: ['should-drop'] }],
      relationships: [{ source: 'a', target: 'b', type: 'knows', source_file: 'notes.txt', evidence: 'drop me' }],
    });
    expect(graph.nodes[0]).toEqual({ id: 'a', name: 'Ada', type: 'Person', source_file: 'notes.txt' });
    expect(graph.relationships[0]).toEqual({ source: 'a', target: 'b', type: 'knows', source_file: 'notes.txt' });
  });

  it('turns a Neo4j export into rows and joins document ids', () => {
    const graph = neo4jExportToKg(
      [{ id: 'n1', name: 'Harbor', type: 'Org', docIds: ['d1', 'd2'] }],
      [{ source: 'n1', target: 'n2', type: 'funds', evidence: 'ledger' }]
    );
    expect(graph.nodes[0].source_file).toBe('d1, d2');
    expect(graph.relationships[0].evidence).toBe('ledger');
  });

  it('opens the first Neo4j tab that has rows, preferring the canvas graph', () => {
    expect(pickNeo4jTableWithData([{ id: 'n' }], [], { documents: [{ docId: 'd' }] } as never)).toBe('graph_nodes');
    expect(pickNeo4jTableWithData([], [{ source: 'a', target: 'b' }], null)).toBe('graph_rels');
    expect(pickNeo4jTableWithData([], [], { documents: [{ docId: 'd' }] } as never)).toBe('vault_docs');
    expect(pickNeo4jTableWithData([], [], null)).toBe('graph_nodes');
  });
});
