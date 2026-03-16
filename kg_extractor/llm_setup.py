"""
LLM client initialization for local LM Studio (OpenAI-compatible API).
Uses langchain_openai.ChatOpenAI with base_url pointing to http://localhost:1234/v1.
"""

from __future__ import annotations

import logging
from typing import Any

from langchain_openai import ChatOpenAI

logger = logging.getLogger(__name__)

DEFAULT_BASE_URL = "http://localhost:1234/v1"
DEFAULT_MODEL = "qwen2.5-7b-instruct"  # or whatever is loaded in LM Studio
DEFAULT_TEMPERATURE = 0.1


def get_llm(
    base_url: str = DEFAULT_BASE_URL,
    model_name: str = DEFAULT_MODEL,
    temperature: float = DEFAULT_TEMPERATURE,
    api_key: str = "not-needed",
    **kwargs: Any,
) -> ChatOpenAI:
    """
    Build a ChatOpenAI client for a local LM Studio server.

    Args:
        base_url: OpenAI-compatible API base (e.g. http://localhost:1234/v1).
        model_name: Model name as shown in LM Studio.
        temperature: 0.1–0.2 recommended for factual extraction.
        api_key: Dummy key for local server (LM Studio often ignores it).
        **kwargs: Passed to ChatOpenAI.

    Returns:
        Configured ChatOpenAI instance.
    """
    logger.info(
        "Initializing LLM: base_url=%s model=%s temperature=%s",
        base_url,
        model_name,
        temperature,
    )
    return ChatOpenAI(
        base_url=base_url,
        model=model_name,
        temperature=temperature,
        api_key=api_key,
        **kwargs,
    )
