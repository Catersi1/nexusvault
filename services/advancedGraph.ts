/** Neo4j bridge and Graph-library Neo4j source stay off unless the investigator turns this on. */
export const ADVANCED_GRAPH_KEY = 'nexus_advanced_graph';

export function isAdvancedGraphEnabled(): boolean {
  try {
    return localStorage.getItem(ADVANCED_GRAPH_KEY) === 'true';
  } catch {
    return false;
  }
}

export function setAdvancedGraphEnabled(on: boolean): void {
  try {
    localStorage.setItem(ADVANCED_GRAPH_KEY, on ? 'true' : 'false');
  } catch {
    /* ignore */
  }
}
