"""
In-memory graph storage, CSV/JSON export, optional Neo4j persistence,
local clustering (NetworkX), and graph visualization (matplotlib).
"""

from __future__ import annotations

import json
import logging
import sqlite3
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

try:
    import networkx as nx
except ImportError:
    nx = None  # type: ignore[assignment]

NEO4J_URI = "bolt://localhost:7687"


def _normalize_node(node: Any) -> dict[str, Any]:
    """Convert a graph node to a canonical dict: id, type, name, [properties]."""
    if isinstance(node, dict):
        n = dict(node)
    else:
        n = {"id": getattr(node, "id", str(node)), "type": "", "name": ""}
        if hasattr(node, "type"):
            n["type"] = getattr(node.type, "upper", lambda: str(node.type))() or ""
        if hasattr(node, "properties"):
            props = node.properties or {}
            n["name"] = (props.get("name") or props.get("id") or n.get("id", "")) if isinstance(props, dict) else str(props)
        else:
            n["name"] = n.get("name", n.get("id", ""))
    return {"id": str(n.get("id", n.get("name", ""))), "type": str(n.get("type", "")), "name": str(n.get("name", n.get("id", "")))}


def _normalize_relationship(rel: Any) -> dict[str, Any]:
    """Convert a graph relationship to source, target, type."""
    if isinstance(rel, dict):
        return {"source": str(rel.get("source", rel.get("source_id", ""))), "target": str(rel.get("target", rel.get("target_id", ""))), "type": str(rel.get("type", ""))}
    src = getattr(rel, "source", None) or getattr(rel, "source_id", None)
    tgt = getattr(rel, "target", None) or getattr(rel, "target_id", None)
    if hasattr(rel, "properties") and isinstance(rel.properties, dict):
        src = rel.properties.get("source", src)
        tgt = rel.properties.get("target", tgt)
    rel_type = getattr(rel, "type", None) or (rel.properties.get("type") if getattr(rel, "properties", None) and isinstance(rel.properties, dict) else "")
    return {"source": str(src or ""), "target": str(tgt or ""), "type": str(rel_type or "")}


def graph_doc_to_lists(graph_doc: Any) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """
    Extract flat lists of nodes and relationships from a LangChain graph document.

    Handles both dict-like and object-like graph outputs.
    """
    nodes: list[dict[str, Any]] = []
    relationships: list[dict[str, Any]] = []
    if graph_doc is None:
        return nodes, relationships
    raw_nodes = getattr(graph_doc, "nodes", None) or (graph_doc.get("nodes") if isinstance(graph_doc, dict) else [])
    raw_rels = getattr(graph_doc, "relationships", None) or (graph_doc.get("relationships") if isinstance(graph_doc, dict) else [])
    for n in raw_nodes or []:
        nodes.append(_normalize_node(n))
    for r in raw_rels or []:
        relationships.append(_normalize_relationship(r))
    return nodes, relationships


class GraphHandler:
    """In-memory graph with optional CSV, JSON, SQLite, and Neo4j export."""

    def __init__(self, source_file: str = "") -> None:
        self.source_file = source_file
        self.nodes: list[dict[str, Any]] = []
        self.relationships: list[dict[str, Any]] = []

    def add_graph_doc(self, graph_doc: Any, source_file: str = "") -> None:
        """Merge nodes and relationships from a graph document into this handler."""
        src = source_file or self.source_file
        nlist, rlist = graph_doc_to_lists(graph_doc)
        for n in nlist:
            n["source_file"] = src
            self.nodes.append(n)
        for r in rlist:
            r["source_file"] = src
            self.relationships.append(r)

    def merge(self, other: GraphHandler) -> None:
        """Merge another GraphHandler's nodes and relationships into this one."""
        self.nodes.extend(other.nodes)
        self.relationships.extend(other.relationships)

    def to_dict(self) -> dict[str, Any]:
        """Return a JSON-serializable graph (nodes, relationships)."""
        return {"nodes": self.nodes, "relationships": self.relationships}

    def save_json(self, path: str | Path) -> None:
        """Write graph to a JSON file."""
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(self.to_dict(), indent=2), encoding="utf-8")
        logger.info("Saved JSON graph to %s", path)

    def save_csv(self, nodes_path: str | Path, relationships_path: str | Path | None = None) -> None:
        """Write nodes and relationships to CSV files (Google Sheets compatible)."""
        import csv
        nodes_path = Path(nodes_path)
        nodes_path.parent.mkdir(parents=True, exist_ok=True)
        with open(nodes_path, "w", newline="", encoding="utf-8") as f:
            w = csv.DictWriter(f, fieldnames=["id", "type", "name", "source_file"], extrasaction="ignore")
            w.writeheader()
            w.writerows(self.nodes)
        logger.info("Saved nodes CSV to %s", nodes_path)
        if relationships_path is not None:
            relationships_path = Path(relationships_path)
            relationships_path.parent.mkdir(parents=True, exist_ok=True)
            with open(relationships_path, "w", newline="", encoding="utf-8") as f:
                w = csv.DictWriter(f, fieldnames=["source", "target", "type", "source_file"], extrasaction="ignore")
                w.writeheader()
                w.writerows(self.relationships)
            logger.info("Saved relationships CSV to %s", relationships_path)

    def save_library_db(self, db_path: str | Path) -> None:
        """
        Create or append to a SQLite database (searchable library).
        Tables: nodes (id, type, name, source_file), relationships (source, target, type, source_file).
        """
        db_path = Path(db_path)
        db_path.parent.mkdir(parents=True, exist_ok=True)
        conn = sqlite3.connect(str(db_path))
        try:
            conn.execute(
                """CREATE TABLE IF NOT EXISTS nodes (
                    id TEXT, type TEXT, name TEXT, source_file TEXT
                )"""
            )
            conn.execute(
                """CREATE TABLE IF NOT EXISTS relationships (
                    source TEXT, target TEXT, type TEXT, source_file TEXT
                )"""
            )
            conn.execute("CREATE INDEX IF NOT EXISTS idx_nodes_type ON nodes(type)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_nodes_name ON nodes(name)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_rels_type ON relationships(type)")
            for n in self.nodes:
                conn.execute(
                    "INSERT INTO nodes (id, type, name, source_file) VALUES (?, ?, ?, ?)",
                    (n.get("id"), n.get("type"), n.get("name"), n.get("source_file", "")),
                )
            for r in self.relationships:
                conn.execute(
                    "INSERT INTO relationships (source, target, type, source_file) VALUES (?, ?, ?, ?)",
                    (r.get("source"), r.get("target"), r.get("type"), r.get("source_file", "")),
                )
            conn.commit()
            logger.info("Saved library DB to %s (%d nodes, %d relationships)", db_path, len(self.nodes), len(self.relationships))
        finally:
            conn.close()

    def save_neo4j(self, uri: str = NEO4J_URI) -> None:
        """
        Push nodes and relationships to a local Neo4j instance.
        Requires: pip install langchain-neo4j (and Neo4j running at uri).
        """
        try:
            from langchain_neo4j import Neo4jGraph
        except ImportError:
            raise ImportError("Neo4j support requires: pip install langchain-neo4j") from None
        graph = Neo4jGraph(url=uri)
        for n in self.nodes:
            node_id = (n.get("name") or n.get("id")).replace('"', '\\"')
            label = (n.get("type") or "Entity").replace(" ", "_")
            graph.query(f'MERGE (a:{label} {{name: "{node_id}"}})')
        for r in self.relationships:
            src, tgt, rel_type = r.get("source", ""), r.get("target", ""), (r.get("type") or "RELATES_TO").replace(" ", "_")
            graph.query(
                f'MATCH (a {{name: "{src.replace(chr(34), "")}"}}) MATCH (b {{name: "{tgt.replace(chr(34), "")}"}}) MERGE (a)-[r:{rel_type}]->(b)'
            )
        logger.info("Saved graph to Neo4j at %s", uri)

    def to_networkx(self) -> "nx.DiGraph":
        """Build a NetworkX DiGraph from nodes and relationships (local, no cloud)."""
        if nx is None:
            raise ImportError("Clustering/visualization requires: pip install networkx") from None
        G = nx.DiGraph()
        for n in self.nodes:
            node_id = n.get("id") or n.get("name") or ""
            if node_id:
                G.add_node(node_id, type=n.get("type", ""), name=n.get("name", node_id))
        for r in self.relationships:
            src, tgt = r.get("source"), r.get("target")
            if src and tgt:
                G.add_edge(src, tgt, type=r.get("type", ""))
        return G

    def get_clusters(self) -> list[dict[str, Any]]:
        """
        Cluster nodes by connectivity (weakly connected components).
        Uses only NetworkX locally; no external services.
        """
        if nx is None:
            raise ImportError("Clustering requires: pip install networkx") from None
        G = self.to_networkx()
        # Use undirected view so we get connected components (any path between nodes).
        undirected = G.to_undirected()
        components = list(nx.connected_components(undirected))
        clusters = []
        for i, comp in enumerate(components):
            clusters.append({"cluster_id": i, "size": len(comp), "node_ids": sorted(comp)})
        clusters.sort(key=lambda c: -c["size"])
        logger.info("Found %d clusters (connected components)", len(clusters))
        return clusters

    def save_clusters_json(self, path: str | Path) -> None:
        """Write cluster list to JSON for inspection or downstream use."""
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        clusters = self.get_clusters()
        path.write_text(json.dumps({"clusters": clusters}, indent=2), encoding="utf-8")
        logger.info("Saved %d clusters to %s", len(clusters), path)

    def save_visualization(
        self,
        path: str | Path,
        figsize: tuple[int, int] = (14, 10),
        node_size: int = 800,
        font_size: int = 8,
        layout: str = "spring",
    ) -> None:
        """
        Render the graph to a PNG file using NetworkX + matplotlib (local only).
        Uses Agg backend so it runs headless (no display required).
        """
        if nx is None:
            raise ImportError("Visualization requires: pip install networkx matplotlib") from None
        try:
            import matplotlib
            matplotlib.use("Agg")
            import matplotlib.pyplot as plt
        except ImportError as e:
            raise ImportError("Visualization requires: pip install matplotlib") from e
        G = self.to_networkx()
        if G.number_of_nodes() == 0:
            logger.warning("No nodes to visualize")
            return
        path = Path(path)
        path.parent.mkdir(parents=True, exist_ok=True)
        fig, ax = plt.subplots(figsize=figsize)
        if layout == "spring":
            pos = nx.spring_layout(G, k=1.5, iterations=50, seed=42)
        elif layout == "kamada_kawai":
            pos = nx.kamada_kawai_layout(G)
        else:
            pos = nx.spring_layout(G, seed=42)
        # Draw edges then nodes so nodes appear on top.
        nx.draw_networkx_edges(G, pos, ax=ax, edge_color="gray", arrows=True, arrowsize=12)
        nx.draw_networkx_nodes(G, pos, ax=ax, node_size=node_size, node_color="lightblue", alpha=0.9)
        labels = {n: G.nodes[n].get("name", n) for n in G}
        nx.draw_networkx_labels(G, pos, labels, ax=ax, font_size=font_size)
        ax.axis("off")
        plt.tight_layout()
        plt.savefig(path, dpi=150, bbox_inches="tight")
        plt.close()
        logger.info("Saved graph visualization to %s", path)
