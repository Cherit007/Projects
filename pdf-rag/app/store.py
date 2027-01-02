from dataclasses import dataclass, field

import numpy as np


@dataclass
class StoredChunk:
    document_id: str
    filename: str
    page: int
    text: str
    embedding: np.ndarray


@dataclass
class DocumentStore:
    chunks: list[StoredChunk] = field(default_factory=list)
    documents: dict[str, str] = field(default_factory=dict)

    def add_document(self, document_id: str, filename: str, chunks: list[StoredChunk]) -> None:
        stale_ids = [doc_id for doc_id, name in self.documents.items() if name == filename]
        for doc_id in stale_ids:
            self.documents.pop(doc_id, None)
        if stale_ids:
            self.chunks = [chunk for chunk in self.chunks if chunk.document_id not in stale_ids]
        self.documents[document_id] = filename
        self.chunks.extend(chunks)

    def search(self, query_embedding: np.ndarray, limit: int = 3) -> list[tuple[StoredChunk, float]]:
        if not self.chunks:
            return []
        matrix = np.vstack([chunk.embedding for chunk in self.chunks])
        scores = matrix @ query_embedding
        order = np.argsort(scores)[::-1][:limit]
        return [(self.chunks[int(index)], float(scores[int(index)])) for index in order]
