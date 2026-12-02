"""SPEC 9.12: GET /attempts (dashboard history) and GET /documents/{id}/source (original file)."""
import io
import uuid

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.models import Attempt, Question
from app.routers import documents
from tests.conftest import signup_headers
from tests.quiz_helpers import NOTES, make_quiz, ready_document


def _submit(client, headers, test_engine, quiz_id, correct: bool):
    client.post(f"/quizzes/{quiz_id}/start", headers=headers)
    with Session(test_engine) as db:
        qs = db.scalars(select(Question).where(Question.quiz_id == uuid.UUID(quiz_id)).order_by(Question.position)).all()
    answers = [q.answer_index if correct else (q.answer_index + 1) % 4 for q in qs]
    r = client.post(f"/quizzes/{quiz_id}/attempts", json={"answers": answers, "time_taken_sec": 30}, headers=headers)
    assert r.status_code == 200, r.text
    return r.json()


def test_attempts_list_is_mine_newest_first(client, test_engine):
    headers, doc_id = ready_document(client)
    first = _submit(client, headers, test_engine, make_quiz(client, headers, doc_id, n=3)["id"], correct=False)
    second_quiz = make_quiz(client, headers, doc_id, n=3)["id"]
    second = _submit(client, headers, test_engine, second_quiz, correct=True)

    rows = client.get("/attempts", headers=headers).json()
    assert [r["attempt_id"] for r in rows] == [second["attempt_id"], first["attempt_id"]]
    top = rows[0]
    assert top["quiz_id"] == second_quiz and top["document_id"] == doc_id and top["filename"] == "notes.txt"
    assert top["mode"] == "practice" and top["score"] == top["total"] == 3 and top["time_taken_sec"] == 30
    assert top["grading_status"] == "final" and top["anchored"] is False
    assert rows[1]["score"] == 0

    assert len(client.get("/attempts?limit=1", headers=headers).json()) == 1
    assert client.get("/attempts?limit=0", headers=headers).status_code == 422

    other = signup_headers(client, "other@b.com")
    assert client.get("/attempts", headers=other).json() == []
    assert client.get("/attempts").status_code == 401


def test_attempts_list_marks_anchored(client, test_engine):
    headers, doc_id = ready_document(client)
    result = _submit(client, headers, test_engine, make_quiz(client, headers, doc_id, n=3)["id"], correct=True)
    with Session(test_engine) as db:
        # A batch row is not needed to test the flag; the column only needs to be non-null.
        from app.models import ResultBatch
        batch = ResultBatch(batch_id="0x" + "11" * 32, root="0x" + "22" * 32, count=1)
        db.add(batch)
        db.flush()
        db.execute(update(Attempt).where(Attempt.id == uuid.UUID(result["attempt_id"])).values(batch_id=batch.id))
        db.commit()
    assert client.get("/attempts", headers=headers).json()[0]["anchored"] is True


def test_source_returns_the_uploaded_file_to_its_owner_only(client):
    headers, doc_id = ready_document(client)
    r = client.get(f"/documents/{doc_id}/source", headers=headers)
    assert r.status_code == 200
    assert r.content == NOTES.encode("utf-8")
    assert r.headers["content-type"].startswith("text/plain")

    other = signup_headers(client, "other@b.com")
    assert client.get(f"/documents/{doc_id}/source", headers=other).status_code == 404
    assert client.get(f"/documents/{doc_id}/source").status_code == 401


def test_source_missing_file_is_404_and_reupload_restores_it(client):
    headers, doc_id = ready_document(client)
    for f in documents.UPLOAD_DIR.iterdir():
        f.unlink()
    r = client.get(f"/documents/{doc_id}/source", headers=headers)
    assert r.status_code == 404 and "upload it again" in r.json()["detail"]

    again = client.post("/documents", files={"file": ("notes.txt", io.BytesIO(NOTES.encode("utf-8")))}, headers=headers)
    assert again.json()["id"] == doc_id  # same document, not a new ingestion
    assert client.get(f"/documents/{doc_id}/source", headers=headers).content == NOTES.encode("utf-8")
