from pathlib import Path
from uuid import uuid4

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from app.embeddings import embed_texts
from app.ingest import chunk_pages, extract_pages
from app.store import DocumentStore, StoredChunk

app = FastAPI(title="PDF RAG Search")
store = DocumentStore()
STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


class AskRequest(BaseModel):
    question: str = Field(min_length=3)


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/health")
def health() -> dict:
    return {"status": "ok", "documents": len(store.documents), "chunks": len(store.chunks)}


@app.post("/documents")
async def upload_document(file: UploadFile = File(...)) -> dict:
    filename = file.filename or "upload.pdf"
    if not filename.lower().endswith(".pdf"):
        raise HTTPException(status_code=400, detail="Upload a PDF file.")

    pdf_bytes = await file.read()
    try:
        pages = extract_pages(pdf_bytes)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    pieces = chunk_pages(pages)
    vectors = embed_texts([piece["text"] for piece in pieces])
    document_id = uuid4().hex
    chunks = [
        StoredChunk(
            document_id=document_id,
            filename=filename,
            page=piece["page"],
            text=piece["text"],
            embedding=vectors[index],
        )
        for index, piece in enumerate(pieces)
    ]
    store.add_document(document_id, filename, chunks)
    return {
        "document_id": document_id,
        "filename": filename,
        "pages": len(pages),
        "chunks": len(chunks),
    }


@app.post("/ask")
def ask(payload: AskRequest) -> dict:
    if not store.chunks:
        raise HTTPException(status_code=400, detail="Upload a PDF before asking a question.")

    query = embed_texts([payload.question.strip()])[0]
    matches = store.search(query, limit=3)
    best_chunk, best_score = matches[0]
    if best_score < 0.25:
        return {
            "answer": "The uploaded PDFs do not contain a clear answer to that question.",
            "citations": [],
        }

    citations = []
    seen = set()
    for chunk, score in matches:
        if score < 0.25:
            continue
        key = (chunk.filename, chunk.page, chunk.text)
        if key in seen:
            continue
        seen.add(key)
        citations.append(
            {
                "filename": chunk.filename,
                "page": chunk.page,
                "snippet": chunk.text,
                "score": round(score, 3),
            }
        )
    answer = (
        f"{best_chunk.text} "
        f"(Source: {best_chunk.filename}, page {best_chunk.page})"
    )
    return {"answer": answer, "citations": citations}
