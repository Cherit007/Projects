from io import BytesIO

from pypdf import PdfReader


def extract_pages(pdf_bytes: bytes) -> list[tuple[int, str]]:
    """Return 1-based page numbers and extracted text for each PDF page."""
    reader = PdfReader(BytesIO(pdf_bytes))
    if reader.is_encrypted:
        raise ValueError("Encrypted PDFs are not supported.")

    pages: list[tuple[int, str]] = []
    for index, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append((index, text))
    if not pages:
        raise ValueError("No extractable text was found in the PDF.")
    return pages


def chunk_pages(pages: list[tuple[int, str]], size: int = 500, overlap: int = 80) -> list[dict]:
    """Split page text into overlapping chunks and keep the source page number."""
    chunks: list[dict] = []
    for page_number, text in pages:
        normalized = " ".join(text.split())
        start = 0
        while start < len(normalized):
            end = min(len(normalized), start + size)
            piece = normalized[start:end].strip()
            if piece:
                chunks.append({"page": page_number, "text": piece})
            if end == len(normalized):
                break
            start = max(end - overlap, start + 1)
    return chunks
