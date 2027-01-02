from io import BytesIO

from fastapi.testclient import TestClient
from reportlab.pdfgen import canvas

from app.main import app, store


def make_pdf() -> bytes:
    buffer = BytesIO()
    pdf = canvas.Canvas(buffer)
    pdf.drawString(72, 720, "Page one discusses library opening hours and membership cards.")
    pdf.showPage()
    pdf.drawString(72, 720, "The annual COUNTER report is generated on page two for librarians.")
    pdf.showPage()
    pdf.save()
    return buffer.getvalue()


def setup_function() -> None:
    store.chunks.clear()
    store.documents.clear()


def test_ask_cites_the_source_page() -> None:
    client = TestClient(app)
    upload = client.post(
        "/documents",
        files={"file": ("library.pdf", make_pdf(), "application/pdf")},
    )
    assert upload.status_code == 200
    assert upload.json()["pages"] == 2

    response = client.post("/ask", json={"question": "Where is the COUNTER report generated?"})
    assert response.status_code == 200
    payload = response.json()
    assert payload["citations"]
    assert payload["citations"][0]["page"] == 2
    assert "page 2" in payload["answer"]
    assert "COUNTER" in payload["answer"]


def test_reupload_does_not_duplicate_citations() -> None:
    client = TestClient(app)
    pdf = make_pdf()
    for _ in range(2):
        upload = client.post(
            "/documents",
            files={"file": ("library.pdf", pdf, "application/pdf")},
        )
        assert upload.status_code == 200

    response = client.post("/ask", json={"question": "Where is the COUNTER report generated?"})
    assert response.status_code == 200
    pages = [citation["page"] for citation in response.json()["citations"]]
    assert pages.count(2) == 1


def test_ask_requires_a_pdf() -> None:
    client = TestClient(app)
    response = client.post("/ask", json={"question": "What is on page two?"})
    assert response.status_code == 400
