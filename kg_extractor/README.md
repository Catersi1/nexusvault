# Knowledge Graph Extractor

Optional side tool. The Documind Nexus app keeps its graph in the browser (`services/GraphService.ts`). This Python package is not on that path. Use it when you want a batch extract (LM Studio) written to JSON, which the Graph library can open. Neo4j here is also optional.

A fully local, privacy-focused tool for discovering connections, patterns, entities, and relationships in text documents using a local LLM (LM Studio). No cloud APIs—everything runs offline.

## Features

- **Local LLM**: Connects to LM Studio's OpenAI-compatible API (`http://localhost:1234/v1`)
- **Entity & relationship extraction**: Uses `LLMGraphTransformer` to build knowledge-graph triples from text
- **Batch processing**: Process one or many `.txt` / `.md` / `.pdf` files from a folder (PDF via PyMuPDF, local only)
- **Chunking**: Long documents are split with `RecursiveCharacterTextSplitter` (~4000 tokens)
- **Output**: JSON, console summary, CSV (spreadsheet-style), and optional Neo4j
- **Searchable storage**: SQLite database for querying extracted nodes and relationships (library-style)
- **PDF support**: Extract text from PDFs locally with PyMuPDF (no cloud)
- **Clustering**: Group related entities by connectivity (NetworkX connected components, local)
- **Visualization**: Export graph to PNG using NetworkX + matplotlib (local, headless)

## Quick Setup

### 1. LM Studio

1. Download and install [LM Studio](https://lmstudio.ai/).
2. Open LM Studio and download an instruct model (e.g. **Qwen2.5-7B-Instruct** or any similar).
3. Start the local server: **Develop** → **Local Server** → **Start Server** (default port **1234**).
4. Ensure the model is loaded and the server shows "Running".

### 2. Python environment

```bash
cd kg_extractor
python -m venv venv
source venv/bin/activate   # Windows: venv\Scripts\activate
pip install -r requirements.txt
```

### 3. (Optional) Neo4j

To persist the graph in Neo4j:

1. Install [Neo4j Desktop](https://neo4j.com/download/) or run Neo4j in Docker.
2. Create a database and start it. Default bolt URL: `bolt://localhost:7687`.
3. Uncomment `langchain-neo4j` in `requirements.txt` and install. Use `--neo4j` when running the script.

### 4. Run the extractor

**Minimal run (in-memory graph, console + JSON output):**

```bash
python main.py --input_folder ./input_texts
```

**With output files:**

```bash
python main.py --input_folder ./texts --output_json ./out/graph.json --output_csv ./out/entities.csv
```

**With searchable SQLite library:**

```bash
python main.py --input_folder ./texts --output_json ./out/graph.json --library_db ./out/kg_library.db
```

**Optional Neo4j:**

```bash
python main.py --input_folder ./texts --output_json ./out/graph.json --neo4j
```

**With clustering and graph visualization (all local):**

```bash
python main.py --input_folder ./texts --output_json ./out/graph.json --output_clusters ./out/clusters.json --output_viz ./out/graph.png
```

**Including PDFs (place .pdf files in the same folder):**

```bash
python main.py --input_folder ./documents --output_json ./out/graph.json --output_viz ./out/graph.png
```

## Project structure

| File              | Purpose                                                |
|-------------------|--------------------------------------------------------|
| `main.py`         | Entry point, CLI (argparse), orchestration             |
| `llm_setup.py`    | ChatOpenAI client for LM Studio (base_url, temperature)|
| `extractor.py`    | LLMGraphTransformer, allowed node/relationship types  |
| `graph_handler.py`| In-memory graph, CSV/SQLite/Neo4j, clustering, viz    |
| `utils.py`        | File loading (.txt/.md/.pdf), chunking                 |
| `requirements.txt`| Python dependencies                                   |

## Allowed schema

- **Nodes**: `PERSON`, `ORGANIZATION`, `CONCEPT`, `EVENT`, `LOCATION`
- **Relationships**: `CAUSES`, `CONTRADICTS`, `ENABLES`, `SHARES_THEME_WITH`, `LOCATED_IN`, `WORKS_FOR`, `FOLLOWS`, `PRECEDES`

## Command-line options

- `--input_folder`    Path to folder containing `.txt` / `.md` / `.pdf` files (default: `./input_texts`)
- `--model_name`      Model name in LM Studio (default: matches common Qwen/Llama names)
- `--output_json`     Write extracted graph to JSON file
- `--output_csv`      Write nodes/edges to CSV (Google Sheets compatible)
- `--library_db`       SQLite DB path for searchable library storage
- `--output_clusters` Write relation clusters (connected components) to JSON (local)
- `--output_viz`       Write graph visualization to PNG (NetworkX + matplotlib, local)
- `--neo4j`           Enable Neo4j export (requires running Neo4j at bolt://localhost:7687)
- `--base_url`        LM Studio API base URL (default: http://localhost:1234/v1)
- `--temperature`     LLM temperature 0.1–0.2 recommended (default: 0.1)
- `--chunk_size`      Max characters per chunk for long docs (default: 4000)
- `--verbose`         Enable debug logging

## Searchable library (SQLite)

When you pass `--library_db path/to/kg_library.db`, the tool:

- Creates tables for **nodes** (id, type, name, source_file) and **relationships** (source, target, type, source_file).
- Inserts all extracted entities and relations so you can query them (e.g. "all PERSON nodes", "all WORKS_FOR relations").
- You can search this DB from your app's "Library" tab or any SQL client.

Example query:

```sql
SELECT * FROM nodes WHERE type = 'PERSON';
SELECT * FROM relationships WHERE type = 'WORKS_FOR';
```

**Using from the Documind Nexus Library tab:** Point the app at the same `--library_db` path (or import the CSV exports) to search and browse extracted entities and relationships in a spreadsheet-style view.

## PDF support (local)

Place `.pdf` files in `--input_folder`. Text is extracted with [PyMuPDF](https://pymupdf.readthedocs.io/) on your machine; nothing is sent to the cloud. Install with `pip install pymupdf` (included in `requirements.txt`).

## Clustering (local)

`--output_clusters path.json` writes a JSON file with **clusters** of related entities. Each cluster is a connected component in the extracted graph (nodes that are reachable from each other via relationships). Uses NetworkX only; no external services.

## Visualization (local)

`--output_viz path.png` renders the knowledge graph to a PNG using NetworkX and matplotlib. Runs headless (Agg backend), so no display is required. Useful for reports or quick inspection.

## License

Use as part of the Documind Nexus project.
