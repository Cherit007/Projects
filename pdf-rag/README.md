# PDF RAG Search

A small FastAPI app that ingests a PDF, embeds the page text, and answers questions with a citation to the source page.

## Run

```bash
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```

Open http://127.0.0.1:8000, upload a text PDF, and ask a question.

## API

- `POST /documents` uploads a PDF and stores page-aware chunks.
- `POST /ask` with `{"question":"..."}` returns an answer and citations that include the source page.

The first run downloads the `sentence-transformers/all-MiniLM-L6-v2` embedding model.
