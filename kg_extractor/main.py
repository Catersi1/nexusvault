"""
Entry point for the Knowledge Graph Extractor.
Parses CLI args, loads files, runs extraction, and writes JSON/CSV/SQLite/Neo4j.
"""

from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

from langchain_core.documents import Document

from extractor import build_transformer, extract_graph_from_document
from graph_handler import GraphHandler
from utils import load_and_chunk_files

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger(__name__)


def parse_args() -> argparse.Namespace:
    """Parse command-line arguments."""
    p = argparse.ArgumentParser(
        description="Extract entities and relationships from text files using a local LLM (LM Studio).",
    )
    p.add_argument(
        "--input_folder",
        type=str,
        default="./input_texts",
        help="Folder containing .txt / .md / .pdf files",
    )
    p.add_argument(
        "--model_name",
        type=str,
        default="qwen2.5-7b-instruct",
        help="Model name as loaded in LM Studio",
    )
    p.add_argument(
        "--output_json",
        type=str,
        default="",
        help="Write extracted graph to this JSON file",
    )
    p.add_argument(
        "--output_csv",
        type=str,
        default="",
        help="Write nodes to this CSV (optional; relationships go to same dir with _relationships suffix)",
    )
    p.add_argument(
        "--library_db",
        type=str,
        default="",
        help="SQLite path for searchable library storage",
    )
    p.add_argument(
        "--neo4j",
        action="store_true",
        help="Export to Neo4j at bolt://localhost:7687",
    )
    p.add_argument(
        "--base_url",
        type=str,
        default="http://localhost:1234/v1",
        help="LM Studio OpenAI-compatible API base URL",
    )
    p.add_argument(
        "--temperature",
        type=float,
        default=0.1,
        help="LLM temperature (0.1–0.2 recommended)",
    )
    p.add_argument(
        "--chunk_size",
        type=int,
        default=4000,
        help="Max characters per chunk for long documents",
    )
    p.add_argument(
        "--chunk_overlap",
        type=int,
        default=200,
        help="Overlap between chunks",
    )
    p.add_argument(
        "--output_viz",
        type=str,
        default="",
        help="Save graph visualization to this PNG path (uses NetworkX + matplotlib, local)",
    )
    p.add_argument(
        "--output_clusters",
        type=str,
        default="",
        help="Save relation clusters (connected components) to this JSON path (local)",
    )
    p.add_argument(
        "--verbose",
        action="store_true",
        help="Enable debug logging",
    )
    return p.parse_args()


def main() -> int:
    """Run extraction pipeline and write outputs."""
    args = parse_args()
    if args.verbose:
        logging.getLogger().setLevel(logging.DEBUG)

    input_folder = Path(args.input_folder)
    if not input_folder.is_dir():
        logger.error("Input folder not found: %s", input_folder)
        return 1

    try:
        transformer = build_transformer(
            base_url=args.base_url,
            model_name=args.model_name,
            temperature=args.temperature,
        )
    except Exception as e:
        logger.exception("Failed to initialize LLM (is LM Studio running?): %s", e)
        return 1

    graph = GraphHandler()
    chunk_count = 0
    try:
        for file_path, chunk in load_and_chunk_files(
            input_folder,
            chunk_size=args.chunk_size,
            chunk_overlap=args.chunk_overlap,
        ):
            doc = Document(page_content=chunk, metadata={"source": str(file_path)})
            try:
                graph_doc = extract_graph_from_document(transformer, doc)
                if graph_doc:
                    graph.add_graph_doc(graph_doc, source_file=file_path.name)
                chunk_count += 1
            except Exception as e:
                logger.warning("Extraction failed for chunk from %s: %s", file_path.name, e)
    except FileNotFoundError as e:
        logger.error("%s", e)
        return 1

    logger.info("Extraction complete: %d chunks, %d nodes, %d relationships", chunk_count, len(graph.nodes), len(graph.relationships))

    if not graph.nodes and not graph.relationships:
        logger.warning("No entities or relationships extracted. Check input texts and LLM.")

    # Console summary
    if graph.nodes:
        print("\n--- Nodes (sample) ---")
        for n in graph.nodes[:20]:
            print(f"  [{n.get('type')}] {n.get('name')}")
        if len(graph.nodes) > 20:
            print(f"  ... and {len(graph.nodes) - 20} more")
    if graph.relationships:
        print("\n--- Relationships (sample) ---")
        for r in graph.relationships[:20]:
            print(f"  {r.get('source')} --[{r.get('type')}]--> {r.get('target')}")
        if len(graph.relationships) > 20:
            print(f"  ... and {len(graph.relationships) - 20} more")

    # Outputs
    if args.output_json:
        graph.save_json(args.output_json)
    if args.output_csv:
        csv_path = Path(args.output_csv)
        rel_path = csv_path.parent / (csv_path.stem + "_relationships" + csv_path.suffix)
        graph.save_csv(csv_path, rel_path)
    if args.library_db:
        graph.save_library_db(args.library_db)
    if args.neo4j:
        try:
            graph.save_neo4j()
        except ImportError as e:
            logger.error("Neo4j export skipped: %s", e)
            return 1
        except Exception as e:
            logger.exception("Neo4j export failed: %s", e)
            return 1

    if args.output_clusters and (graph.nodes or graph.relationships):
        try:
            graph.save_clusters_json(args.output_clusters)
        except ImportError as e:
            logger.warning("Clustering skipped (install networkx): %s", e)
        except Exception as e:
            logger.warning("Clustering failed: %s", e)

    if args.output_viz and (graph.nodes or graph.relationships):
        try:
            graph.save_visualization(args.output_viz)
        except ImportError as e:
            logger.warning("Visualization skipped (install networkx matplotlib): %s", e)
        except Exception as e:
            logger.warning("Visualization failed: %s", e)

    return 0


if __name__ == "__main__":
    sys.exit(main())
