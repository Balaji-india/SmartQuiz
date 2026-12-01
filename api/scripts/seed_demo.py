"""Prepare the final stage demo (Review 2, PLAN "Final demo") through the running API (real LLM, real chain).

What it leaves behind (re-runs reuse accounts and documents):
  - demo learner (signup or login) and demo educator (role set with make_educator.py)
  - samples/sample.pdf ingested, registered on chain and co-signed by the educator
  - a warm-up attempt on the chapter (some MCQs wrong, one good and one vague short answer), so the stage quiz
    makes "two attempts" for the gap report, review mode has due facts and the grading queue may have a
    deferred answer
  - quiz 1 on the chapter (10 questions incl. 2 short answers): ready, committed, NOT started
  - samples/mastery_excerpt.txt (the chapter's "Access control: four steps" block) ingested, with short
    practice quizzes answered correctly until a concept is mastered. On the full chapter (482 facts, 450 concepts)
    no concept can reach "mastered" during a demo, because a correctly answered fact is retested only after all
    unused facts are used (SPEC 4). The badge itself is claimed on stage (step 12). The excerpt is NOT co-signed,
    so step 10 can co-sign it live.
The warm-up and mastery answers are chosen from the stored answer key (direct DB read, like a learner who studied):
these are real attempts through the API, nothing is written to the database by hand.

Run the API first (CHAIN_OPTIONAL=false for the demo). DATABASE_URL must point to the API's database. From api/:
  PYTHONUTF8=1 .venv/bin/python scripts/seed_demo.py [--api http://127.0.0.1:8000]
Passwords: --password / SMARTQUIZ_DEMO_PASSWORD (default "final-demo"), --educator-password /
SMARTQUIZ_EDUCATOR_PASSWORD (default "final-educator").
"""
import argparse
import json
import os
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

from sqlalchemy import select

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.db import SessionLocal  # noqa: E402
from app.models import Question  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
POLL_SEC = 3
VAGUE = "It is something to do with keeping things secure, I think."
MAX_MASTERY_ROUNDS = 6


class Api:
    def __init__(self, base: str):
        self.base, self.token = base.rstrip("/"), None

    def call(self, method: str, path: str, body=None, raw: bytes | None = None, content_type="application/json",
             ok=(200,)):
        data = raw if raw is not None else (json.dumps(body).encode() if body is not None else None)
        headers = {"Content-Type": content_type} if data is not None else {}
        if self.token:
            headers["Authorization"] = f"Bearer {self.token}"
        req = urllib.request.Request(self.base + path, data=data, method=method, headers=headers)
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            text = e.read().decode(errors="replace")[:300]
            if e.code in ok:
                return json.loads(text)
            raise SystemExit(f"{method} {path} → {e.code}: {text}") from None
        except urllib.error.URLError as e:
            raise SystemExit(f"Cannot reach the API at {self.base} ({e.reason}). Start it first.") from None

    def upload(self, path: Path):
        boundary = uuid.uuid4().hex
        body = (
            f"--{boundary}\r\nContent-Disposition: form-data; name=\"file\"; filename=\"{path.name}\"\r\n"
            f"Content-Type: application/octet-stream\r\n\r\n"
        ).encode() + path.read_bytes() + f"\r\n--{boundary}--\r\n".encode()
        return self.call("POST", "/documents", raw=body, content_type=f"multipart/form-data; boundary={boundary}")


def login_or_signup(base: str, email: str, password: str, name: str) -> Api:
    api = Api(base)
    res = api.call("POST", "/auth/signup", {"email": email, "password": password, "name": name}, ok=(409,))
    if "token" in res:
        print("signed up", email)
    else:
        res = api.call("POST", "/auth/login", {"email": email, "password": password})
        print("logged in", email)
    api.token = res["token"]
    return api


def ingest(api: Api, pdf: Path) -> tuple[dict, float]:
    t0 = time.time()
    doc = api.upload(pdf)
    while doc["status"] == "ingesting":
        time.sleep(POLL_SEC)
        doc = api.call("GET", f"/documents/{doc['id']}")
    if doc["status"] != "ready":
        raise SystemExit(f"ingestion of {pdf.name} {doc['status']}; see the API log")
    if doc["chain_status"] != "confirmed":
        print("registration is offline; retrying once")
        doc = api.call("POST", f"/documents/{doc['id']}/register")
    return doc, time.time() - t0


def make_quiz(api: Api, document_id: str, n: int, num_short: int, label: str) -> tuple[dict, float]:
    t0 = time.time()
    quiz = api.call("POST", "/quizzes", {"document_id": document_id, "num_questions": n, "time_limit_sec": 600,
                                         "num_short": num_short})
    last = None
    while True:
        p = api.call("GET", f"/quizzes/{quiz['id']}/progress")
        if p != last:
            print(f"  [{label}] {time.time() - t0:5.0f}s {p['stage']:<10} accepted {p['accepted']}/{p['target']} rejected {p['rejected']}")
            last = p
        if p["stage"] in ("done", "failed"):
            break
        time.sleep(POLL_SEC)
    quiz = api.call("GET", f"/quizzes/{quiz['id']}")
    if quiz["status"] != "ready":
        raise SystemExit(f"{label} quiz {quiz['id']} is {quiz['status']}; see the API log")
    return quiz, time.time() - t0


def answer_key(quiz_id: str) -> dict[int, Question]:
    with SessionLocal() as db:
        rows = db.scalars(select(Question).where(Question.quiz_id == uuid.UUID(quiz_id))).all()
        if not rows:
            raise SystemExit("No questions found in the database: DATABASE_URL must point to the API's database")
        return {q.position: q for q in rows}


def take(api: Api, quiz: dict, *, all_correct: bool) -> dict:
    """Start and submit. all_correct: every MCQ right, short answers = model answer. Otherwise every other MCQ
    wrong, the first short answer good and the second vague."""
    started = api.call("POST", f"/quizzes/{quiz['id']}/start")
    key = answer_key(quiz["id"])
    answers, shorts = [], 0
    for i, q in enumerate(started["questions"]):
        k = key[q["position"]]
        if q["qtype"] == "short":
            answers.append(k.model_answer if (all_correct or shorts == 0) else VAGUE)
            shorts += 1
        else:
            answers.append(k.answer_index if (all_correct or i % 2 == 0) else (k.answer_index + 1) % len(q["options"]))
    return api.call("POST", f"/quizzes/{quiz['id']}/attempts", {"answers": answers, "time_taken_sec": 240})


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--api", default="http://127.0.0.1:8000")
    ap.add_argument("--web", default="http://localhost:3000")
    ap.add_argument("--email", default="demo@example.com")
    ap.add_argument("--password", default=os.environ.get("SMARTQUIZ_DEMO_PASSWORD", "final-demo"))
    ap.add_argument("--educator-email", default="educator@example.com")
    ap.add_argument("--educator-password", default=os.environ.get("SMARTQUIZ_EDUCATOR_PASSWORD", "final-educator"))
    ap.add_argument("--pdf", default=str(ROOT / "samples" / "sample.pdf"))
    ap.add_argument("--excerpt", default=str(ROOT / "samples" / "mastery_excerpt.txt"))
    args = ap.parse_args()
    pdf, excerpt = Path(args.pdf), Path(args.excerpt)
    for p in (pdf, excerpt):
        if not p.exists():
            raise SystemExit(f"{p} not found")
    t_all = time.time()
    print("health:", Api(args.api).call("GET", "/health"))

    learner = login_or_signup(args.api, args.email, args.password, "Demo Learner")
    educator = login_or_signup(args.api, args.educator_email, args.educator_password, "Demo Educator")
    subprocess.run([sys.executable, str(Path(__file__).with_name("make_educator.py")), args.educator_email], check=True)
    educator_me = educator.call("GET", "/auth/me")

    # 1. the chapter, co-signed
    doc, ingest_sec = ingest(learner, pdf)
    cosign = next((d["cosign"] for d in educator.call("GET", "/educator/documents") if d["id"] == doc["id"]), None)
    if not cosign:
        cosign = educator.call("POST", f"/educator/documents/{doc['id']}/cosign")
    print("co-signed", doc["filename"])

    # 2. warm-up attempt (only once), then quiz 1 (ready, not started)
    quizzes = [q for q in learner_quizzes(doc["id"])]
    warm = None
    if not any(q["submitted"] for q in quizzes):
        wq, warm_sec = make_quiz(learner, doc["id"], 10, 2, "warm-up")
        warm = take(learner, wq, all_correct=False)
        print(f"warm-up attempt {warm['attempt_id']}: {warm['score']}/{warm['total']}, pending {warm['pending_review']}")
    quiz1 = next((q for q in quizzes if not q["started"] and q["status"] == "ready"), None)
    quiz_sec = None
    if quiz1 is None:
        quiz1, quiz_sec = make_quiz(learner, doc["id"], 10, 2, "quiz 1")
    else:
        quiz1 = learner.call("GET", f"/quizzes/{quiz1['id']}")

    # 3. excerpt: practice until a concept is mastered (badge claimed on stage)
    ex_doc, _ = ingest(learner, excerpt)
    mastered = []
    for rnd in range(1, MAX_MASTERY_ROUNDS + 1):
        mastery = learner.call("GET", f"/documents/{ex_doc['id']}/mastery")
        mastered = [c["concept"] for c in mastery["concepts"] if c["status"] == "mastered"]
        if mastered:
            break
        q, _ = make_quiz(learner, ex_doc["id"], min(4, ex_doc["fact_count"]), 0, f"mastery {rnd}")
        r = take(learner, q, all_correct=True)
        print(f"  mastery round {rnd}: {r['score']}/{r['total']}")
    else:
        mastery = learner.call("GET", f"/documents/{ex_doc['id']}/mastery")
        mastered = [c["concept"] for c in mastery["concepts"] if c["status"] == "mastered"]

    metrics = learner.call("GET", f"/metrics/{doc['id']}")
    queue = educator.call("GET", "/educator/grading")
    results = educator.call("GET", "/educator/results")

    print("\n=== SmartQuiz final demo ===")
    print(f"learner         {args.email}  (password from --password / SMARTQUIZ_DEMO_PASSWORD)")
    print(f"educator        {args.educator_email}  role {educator_me['role']}  (log in again if the header lacks Educator)")
    print(f"document        {doc['id']}  ({doc['filename']})")
    print(f"  sections/facts {doc['sections_count']} / {doc['fact_count']}  dropped {doc['facts_dropped']}  unfaithful {doc['facts_unfaithful']}")
    print(f"  fact root     {doc['fact_root']}")
    print(f"  registered    {doc['chain_status']}  {doc['explorer_url']}")
    print(f"  co-signed     {cosign.get('educator_address')}  {cosign.get('explorer_url') or cosign.get('cosign_tx')}")
    if warm:
        print(f"warm-up attempt {warm['attempt_id']}  score {warm['score']}/{warm['total']}  pending {warm['pending_review']}")
    print(f"quiz 1          {quiz1['id']}  status {quiz1['status']}  started {quiz1['started_at']} (must be None)")
    print(f"  quiz hash     {quiz1['quiz_hash']}")
    print(f"  committed     {quiz1['chain_status']}  {quiz1['explorer_url']}")
    print(f"  generation    {quiz1['generation']}")
    print(f"excerpt         {ex_doc['id']}  ({ex_doc['filename']}, {ex_doc['fact_count']} facts, NOT co-signed)")
    print(f"  mastered      {mastered or 'none yet: run the seed again'}")
    print(f"grading queue   {len(queue)} deferred answer(s)")
    print(f"to anchor       {results['unanchored']} final attempt(s), {results['pending_grading']} pending grading")
    timings = f"ingestion {ingest_sec:.0f}s"
    if quiz_sec is not None:
        timings += f", quiz 1 generation {quiz_sec:.0f}s"
    print(f"timings         {timings}, seed total {time.time() - t_all:.0f}s")
    print("web")
    print(f"  quiz 1        {args.web}/quiz/{quiz1['id']}")
    print(f"  document      {args.web}/documents/{doc['id']}")
    print(f"  mastery       {args.web}/documents/{doc['id']}/mastery")
    print(f"  excerpt       {args.web}/documents/{ex_doc['id']}/mastery")
    print(f"  educator      {args.web}/educator")
    print(f"  verify        {args.web}/verify?quiz={quiz1['id']}")
    print("MetricsOut (chapter):")
    print(json.dumps(metrics, indent=2))
    return 0 if quiz1["status"] == "ready" and quiz1["started_at"] is None and mastered else 1


def learner_quizzes(document_id: str) -> list[dict]:
    """This learner's quizzes on the document, newest first (no list endpoint, so read the DB)."""
    from app.models import Attempt, Quiz  # noqa: PLC0415

    with SessionLocal() as db:
        rows = db.scalars(
            select(Quiz).where(Quiz.document_id == uuid.UUID(document_id), Quiz.mode == "practice")
            .order_by(Quiz.created_at.desc())
        ).all()
        done = set(db.scalars(select(Attempt.quiz_id).where(Attempt.quiz_id.in_([q.id for q in rows]))).all())
        return [{"id": str(q.id), "status": q.status, "started": q.started_at is not None,
                 "submitted": q.id in done} for q in rows]


if __name__ == "__main__":
    sys.exit(main())
