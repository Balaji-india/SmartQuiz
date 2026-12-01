"""P11: the Review 1 demo end to end through the API, on samples/sample.pdf, a local Hardhat chain and the
FAKE LLM (each sentence becomes a fact). CHAIN_OPTIONAL=false, as on stage. Skips without a chain node."""
import io

import pytest

from app.config import ROOT_DIR, get_settings
from tests.conftest import signup_headers

SAMPLE = ROOT_DIR / "samples" / "sample.pdf"


@pytest.mark.skipif(not SAMPLE.exists(), reason="samples/sample.pdf is missing")
def test_review1_demo_end_to_end(client, local_chain, monkeypatch):
    settings = get_settings()
    monkeypatch.setattr(settings, "chain_optional", False)
    monkeypatch.setattr(settings, "chat_min_sim", 0.69)
    headers = signup_headers(client, "demo@example.com")

    # 1. upload → textbook, root, registration
    created = client.post("/documents", files={"file": ("sample.pdf", io.BytesIO(SAMPLE.read_bytes()))}, headers=headers).json()
    doc = client.get(f"/documents/{created['id']}", headers=headers).json()
    assert doc["status"] == "ready" and doc["chain_status"] == "confirmed" and doc["fact_count"] > 100
    assert local_chain.get_document(doc["id"])[0] == doc["fact_root"]
    book = client.get(f"/documents/{doc['id']}/textbook", headers=headers).json()
    assert len(book["sections"]) >= 8

    # 2. quiz 1, committed before it can start
    quiz1 = client.post("/quizzes", json={"document_id": doc["id"]}, headers=headers).json()
    assert quiz1["status"] == "generating"
    quiz1 = client.get(f"/quizzes/{quiz1['id']}", headers=headers).json()
    assert quiz1["status"] == "ready" and quiz1["chain_status"] == "confirmed" and quiz1["generation"]["accepted"] == 10
    assert local_chain.get_quiz(quiz1["id"])[1] == quiz1["quiz_hash"]
    started = client.post(f"/quizzes/{quiz1['id']}/start", headers=headers).json()
    question_id = started["questions"][0]["id"]
    assert client.get(f"/verify/question/{question_id}").status_code == 409

    # 3. attempt → score, sources, weak concepts
    result = client.post(f"/quizzes/{quiz1['id']}/attempts", json={"answers": [0] * 10, "time_taken_sec": 120}, headers=headers).json()
    assert result["total"] == 10 and all(r["sources"] for r in result["results"])
    if result["score"] < 10:
        assert result["weak_concepts"]

    # quiz 2: zero repeated target facts
    quiz2 = client.post("/quizzes", json={"document_id": doc["id"]}, headers=headers).json()
    assert client.get(f"/quizzes/{quiz2['id']}", headers=headers).json()["status"] == "ready"
    metrics = client.get(f"/metrics/{doc['id']}", headers=headers).json()
    assert metrics["accepted"] == 20 and metrics["repeat_rate_between_quizzes"] == 0.0
    assert metrics["same_family_checker_used"] is False

    # 4. chat: in scope → cited, out of scope → abstain with 2 sections
    answer = client.post("/chat", json={"document_id": doc["id"], "message": "What does XDR stand for?"}, headers=headers).json()
    assert not answer["abstained"] and answer["citations"]
    abstain = client.post("/chat", json={"document_id": doc["id"], "message": "What is the capital of France?"}, headers=headers).json()
    assert abstain["abstained"] and len(abstain["nearest_sections"]) == 2

    # 5. verify question: true; one word edited → false
    proof = client.get(f"/verify/question/{question_id}").json()
    assert proof["chain_status"] == "confirmed" and all(f["verified_on_chain"] for f in proof["facts"])
    fact = proof["facts"][0]
    tampered = fact["text"].replace(fact["text"].split()[0], fact["text"].split()[0] + "x", 1)
    assert client.post("/verify/fact", json={"document_id": doc["id"], "idx": fact["idx"], "text": fact["text"]}).json()["verified_on_chain"] is True
    assert client.post("/verify/fact", json={"document_id": doc["id"], "idx": fact["idx"], "text": tampered}).json()["verified_on_chain"] is False

    # 6. verify quiz: recomputed hash matches the hash committed before the attempt
    quiz_check = client.get(f"/verify/quiz/{quiz1['id']}").json()
    assert quiz_check["match"] is True and quiz_check["onchain_hash"] == quiz1["quiz_hash"]


EXCERPT = ROOT_DIR / "samples" / "mastery_excerpt.txt"


def _upload(client, headers, path):
    created = client.post("/documents", files={"file": (path.name, io.BytesIO(path.read_bytes()))}, headers=headers).json()
    doc = client.get(f"/documents/{created['id']}", headers=headers).json()
    assert doc["status"] == "ready" and doc["chain_status"] == "confirmed"
    return doc


def _key(test_engine, quiz_id):
    import uuid

    from sqlalchemy import select
    from sqlalchemy.orm import Session

    from app.models import Question

    with Session(test_engine) as db:
        return db.scalars(select(Question).where(Question.quiz_id == uuid.UUID(quiz_id)).order_by(Question.position)).all()


def _take(client, headers, test_engine, body, answer):
    """Create, start and submit a quiz; answer(question) gives each answer from the stored key."""
    quiz = client.post("/quizzes", json=body, headers=headers).json()
    quiz = client.get(f"/quizzes/{quiz['id']}", headers=headers).json()
    assert quiz["status"] == "ready" and quiz["chain_status"] == "confirmed", quiz
    key = _key(test_engine, quiz["id"])
    client.post(f"/quizzes/{quiz['id']}/start", headers=headers)
    r = client.post(f"/quizzes/{quiz['id']}/attempts", json={"answers": [answer(q) for q in key], "time_taken_sec": 60}, headers=headers)
    assert r.status_code == 200, r.text
    return quiz, key, r.json()


@pytest.mark.skipif(not (SAMPLE.exists() and EXCERPT.exists()), reason="samples are missing")
def test_review2_demo_end_to_end(client, test_engine, local_chain, monkeypatch):
    """Final demo steps 7–12 (PLAN) on the chapter + the mastery excerpt, FAKE LLM, local chain, CHAIN_OPTIONAL=false."""
    from sqlalchemy import select, text
    from sqlalchemy.orm import Session

    from app.models import GenerationLog
    from scripts.make_educator import set_role

    settings = get_settings()
    monkeypatch.setattr(settings, "chain_optional", False)
    monkeypatch.setattr(settings, "custody_secret", "pytest-only custody secret")
    headers = signup_headers(client, "learner@example.com")
    edu = signup_headers(client, "educator@example.com")
    with Session(test_engine) as db:
        set_role(db, "educator@example.com", "educator")
    doc = _upload(client, headers, SAMPLE)

    # 7. Attempt 1 (8 MCQ + 2 short): odd MCQs wrong, one short answer right, one deferred.
    shorts = iter(["MODEL", "unsure, maybe something about this"])
    def mixed(q):
        if q.qtype == "short":
            s = next(shorts)
            return q.model_answer if s == "MODEL" else s
        return q.answer_index if q.position % 2 == 0 else (q.answer_index + 1) % 4
    quiz_a, key_a, res_a = _take(client, headers, test_engine, {"document_id": doc["id"], "num_short": 2}, mixed)
    with Session(test_engine) as db:
        gate2 = db.scalars(select(GenerationLog).where(GenerationLog.quiz_id == quiz_a["id"], GenerationLog.gate == "gate2")).all()
    assert gate2 and all(g.passed for g in gate2)  # Gate 2 ran on every MCQ
    wrong = [r for r in res_a["results"] if r["qtype"] == "mcq" and not r["correct"]]
    assert wrong and all(r["misconceptions"] and r["misconceptions"][0]["sources"] for r in wrong)
    short = [r for r in res_a["results"] if r["qtype"] == "short"]
    assert short[0]["grade"]["verdict"] == "correct" and short[0]["grade"]["fact_idxs"]  # graded with citations
    assert short[1]["grade"]["deferred"] is True and res_a["grading_status"] == "pending_review" and res_a["pending_review"] == 1
    metrics = client.get(f"/metrics/{doc['id']}", headers=headers).json()
    assert set(metrics["rejected_by_gate"]) == {"gate1", "gate2", "gate3"} and metrics["bloom_levels"]
    assert metrics["short_questions"] == 2 and metrics["deferred_grades"] == 1
    assert metrics["same_family_checker_used"] is False

    # 10a. The educator grades the deferred answer → the attempt becomes final.
    queue = client.get("/educator/grading", headers=edu).json()
    assert len(queue) == 1 and queue[0]["attempt_id"] == res_a["attempt_id"] and queue[0]["facts"]
    assert client.post(f"/educator/grading/{queue[0]['grade_id']}", json={"verdict": "partial"}, headers=edu).status_code == 200
    assert client.get(f"/attempts/{res_a['attempt_id']}", headers=headers).json()["grading_status"] == "final"

    # 8. Attempt 2 all wrong → gap report; revision notes cite facts sentence by sentence.
    _, key_b, res_b = _take(client, headers, test_engine, {"document_id": doc["id"]}, lambda q: (q.answer_index + 1) % 4)
    assert res_b["score"] == 0
    mastery = client.get(f"/documents/{doc['id']}/mastery", headers=headers).json()
    assert mastery["summary"]["weak"] > 0 and mastery["summary"]["untested"] > 0
    notes = client.post(f"/documents/{doc['id']}/revision", json={}, headers=headers).json()["notes"]
    assert notes and all(s["fact_idxs"] for n in notes for s in n["sentences"])

    # 9. Review mode: only facts answered wrong come back.
    with test_engine.begin() as conn:
        conn.execute(text("UPDATE review_cards SET due = due - make_interval(secs => 600)"))
    wrong_facts = {q.target_fact_idx for q in key_b} | {q.target_fact_idx for q in key_a if q.qtype == "mcq" and q.position % 2}
    assert client.get(f"/documents/{doc['id']}/review", headers=headers).json()["due_now"] > 0
    review = client.post("/quizzes", json={"document_id": doc["id"], "mode": "review"}, headers=headers).json()
    review = client.get(f"/quizzes/{review['id']}", headers=headers).json()
    assert review["mode"] == "review" and review["status"] == "ready" and review["chain_status"] == "confirmed"
    assert {q.target_fact_idx for q in _key(test_engine, review["id"])} <= wrong_facts
    # Review repeats wrong facts by design; the practice repeat rate stays 0 (R11 fix).
    assert client.get(f"/metrics/{doc['id']}", headers=headers).json()["repeat_rate_between_quizzes"] == 0.0

    # 10b. Co-sign → the Question tab shows it.
    cs = client.post(f"/educator/documents/{doc['id']}/cosign", headers=edu).json()
    vq = client.get(f"/verify/question/{res_a['results'][0]['question_id']}").json()
    assert vq["cosign"]["educator_address"] == cs["educator_address"] and vq["document_revoked"] is False

    # 11. Anchor → the Result tab: hash, proof, on-chain root, match.
    assert client.get("/educator/results", headers=edu).json()["unanchored"] == 2
    anchor = client.post("/educator/anchor", headers=edu).json()
    assert anchor["count"] == 2 and anchor["chain_status"] == "confirmed"
    va = client.get(f"/verify/attempt/{res_a['attempt_id']}").json()
    assert va["match"] is True and va["verified_on_chain"] is True and va["onchain_root"] == anchor["root"]
    assert va["attempt_hash"] == va["recomputed_hash"] and va["proof"]

    # 12. Badge on the excerpt: three correct rounds climb the ladder to mastered; custodial holder; revoke.
    ex = _upload(client, headers, EXCERPT)
    n = min(ex["fact_count"], 20)
    for _ in range(3):
        _take(client, headers, test_engine, {"document_id": ex["id"], "num_questions": n}, lambda q: q.answer_index)
    concepts = client.get(f"/documents/{ex['id']}/mastery", headers=headers).json()["concepts"]
    mastered = [c["concept"] for c in concepts if c["status"] == "mastered"]
    assert mastered
    badge = client.post("/badges", json={"document_id": ex["id"], "concept": mastered[0]}, headers=headers).json()
    assert badge["custodial"] is True and badge["chain_status"] == "confirmed"
    vb = client.get(f"/verify/badge/{badge['token_id']}").json()
    assert vb["match"] is True and vb["revoked"] is False and len(vb["evidence_attempts"]) == 3
    assert client.post(f"/educator/badges/{badge['id']}/revoke", json={"reason": "demo revoke"}, headers=edu).status_code == 200
    assert client.get(f"/verify/badge/{badge['token_id']}").json()["revoked"] is True
