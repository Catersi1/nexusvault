"""
Entity and relationship extraction using LLMGraphTransformer.
Defines allowed node/relationship types and converts documents to graph triples.
"""

from __future__ import annotations

import logging
from typing import Any

from langchain_core.documents import Document
from langchain_experimental.graph_transformers import LLMGraphTransformer

from llm_setup import get_llm

logger = logging.getLogger(__name__)

ALLOWED_NODE_TYPES = [
    "PERSON",
    "ORGANIZATION",
    "CONCEPT",
    "EVENT",
    "LOCATION",
]

ALLOWED_RELATIONSHIP_TYPES = [
    "CAUSES",
    "CONTRADICTS",
    "ENABLES",
    "SHARES_THEME_WITH",
    "LOCATED_IN",
    "WORKS_FOR",
    "FOLLOWS",
    "PRECEDES",
]


def build_transformer(
    base_url: str = "http://localhost:1234/v1",
    model_name: str = "qwen2.5-7b-instruct",
    temperature: float = 0.1,
    allowed_node_types: list[str] | None = None,
    allowed_relationship_types: list[str] | None = None,
    **llm_kwargs: Any,
) -> LLMGraphTransformer:
    """
    Build an LLMGraphTransformer with the given LLM and schema.

    Args:
        base_url: LM Studio API base URL.
        model_name: Model name.
        temperature: LLM temperature (0.1–0.2 recommended).
        allowed_node_types: Node labels; default ALLOWED_NODE_TYPES.
        allowed_relationship_types: Relationship types; default ALLOWED_RELATIONSHIP_TYPES.
        **llm_kwargs: Passed to get_llm().

    Returns:
        Configured LLMGraphTransformer.
    """
    llm = get_llm(base_url=base_url, model_name=model_name, temperature=temperature, **llm_kwargs)
    node_types = allowed_node_types or ALLOWED_NODE_TYPES
    rel_types = allowed_relationship_types or ALLOWED_RELATIONSHIP_TYPES
    transformer = LLMGraphTransformer(
        llm=llm,
        allowed_nodes=node_types,
        allowed_relationships=rel_types,
    )
    logger.info(
        "LLMGraphTransformer: nodes=%s relationships=%s",
        node_types,
        rel_types,
    )
    return transformer


def extract_graph_from_document(
    transformer: LLMGraphTransformer,
    doc: Document,
) -> Any:
    """
    Run the graph transformer on a single document.

    Args:
        transformer: LLMGraphTransformer instance.
        doc: LangChain Document (page_content, metadata).

    Returns:
        Graph document (nodes/relationships) from langchain_experimental.
    """
    result = transformer.convert([doc])
    if not result:
        return None
    return result[0] if isinstance(result, list) else result
