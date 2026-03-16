"""
File loading and text chunking utilities.
Loads .txt, .md, and .pdf from a folder; chunks long texts with RecursiveCharacterTextSplitter.
PDF extraction is done locally via PyMuPDF (no cloud).
"""

from __future__ import annotations

import logging
from pathlib import Path
from typing import Iterator

from langchain_text_splitters import RecursiveCharacterTextSplitter

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = (".txt", ".md", ".pdf")
DEFAULT_CHUNK_SIZE = 4000
DEFAULT_CHUNK_OVERLAP = 200


def read_pdf(path: Path) -> str:
    """
    Extract text from a PDF file using PyMuPDF (local only, no cloud).

    Args:
        path: Path to the PDF file.

    Returns:
        Concatenated text from all pages.
    """
    try:
        import fitz  # PyMuPDF
    except ImportError:
        logger.warning("PyMuPDF not installed; pip install pymupdf to support PDFs")
        return ""
    text_parts: list[str] = []
    try:
        doc = fitz.open(path)
        for page in doc:
            text_parts.append(page.get_text())
        doc.close()
    except Exception as e:
        logger.warning("Failed to read PDF %s: %s", path, e)
        return ""
    return "\n\n".join(text_parts).strip()


def read_file(path: Path) -> str:
    """Read file contents as UTF-8 text; use PyMuPDF for .pdf (local extraction)."""
    suffix = path.suffix.lower()
    if suffix == ".pdf":
        return read_pdf(path)
    return path.read_text(encoding="utf-8", errors="replace")


def collect_files(input_folder: str | Path) -> list[Path]:
    """
    Collect all .txt, .md, and .pdf files from a folder (non-recursive).

    Args:
        input_folder: Path to directory.

    Returns:
        Sorted list of Paths. Raises FileNotFoundError if folder does not exist.
    """
    folder = Path(input_folder)
    if not folder.is_dir():
        raise FileNotFoundError(f"Input folder not found: {folder}")
    files = [p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in ALLOWED_EXTENSIONS]
    files.sort(key=lambda p: p.name)
    logger.info("Collected %d files from %s", len(files), folder)
    return files


def chunk_text(
    text: str,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> list[str]:
    """
    Split long text into overlapping chunks for LLM processing.

    Args:
        text: Raw document text.
        chunk_size: Approximate max characters per chunk (~tokens for many models).
        chunk_overlap: Overlap between chunks to preserve context.

    Returns:
        List of chunk strings (single element if text is short).
    """
    if not text.strip():
        return []
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        length_function=len,
        separators=["\n\n", "\n", ". ", " ", ""],
    )
    chunks = splitter.split_text(text.strip())
    logger.debug("Split text into %d chunks (chunk_size=%d)", len(chunks), chunk_size)
    return chunks


def load_and_chunk_files(
    input_folder: str | Path,
    chunk_size: int = DEFAULT_CHUNK_SIZE,
    chunk_overlap: int = DEFAULT_CHUNK_OVERLAP,
) -> Iterator[tuple[Path, str]]:
    """
    Yield (file_path, chunk) for every chunk of every .txt/.md/.pdf file in the folder.

    Args:
        input_folder: Directory containing text files.
        chunk_size: Max characters per chunk.
        chunk_overlap: Overlap between chunks.

    Yields:
        (path, chunk_text) for each chunk.
    """
    for path in collect_files(input_folder):
        try:
            raw = read_file(path)
        except OSError as e:
            logger.warning("Skip %s: %s", path, e)
            continue
        chunks = chunk_text(raw, chunk_size=chunk_size, chunk_overlap=chunk_overlap)
        if not chunks:
            continue
        for chunk in chunks:
            yield path, chunk
