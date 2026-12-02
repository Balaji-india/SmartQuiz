"""GET /attempts (SPEC 9.12): my recent attempts for the dashboard.
GET /attempts/{attempt_id} (SPEC 9.1): reload a submitted result after a refresh. Owner only."""
import uuid
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.db import get_db
from app.models import Attempt, Document, Quiz, User
from app.routers.quizzes import AttemptResult, attempt_result

router = APIRouter(prefix="/attempts", tags=["attempts"])


class AttemptSummaryOut(BaseModel):
    attempt_id: uuid.UUID
    quiz_id: uuid.UUID
    document_id: uuid.UUID
    filename: str
    mode: str  # practice / review
    score: int
    total: int
    time_taken_sec: int
    grading_status: str  # final / pending_review
    anchored: bool  # in a result batch on chain
    created_at: datetime


@router.get("", response_model=list[AttemptSummaryOut])
def list_attempts(
    limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db), user: User = Depends(get_current_user)
) -> list[AttemptSummaryOut]:
    rows = db.execute(
        select(Attempt, Quiz, Document)
        .join(Quiz, Quiz.id == Attempt.quiz_id)
        .join(Document, Document.id == Quiz.document_id)
        .where(Attempt.user_id == user.id)
        .order_by(Attempt.created_at.desc())
        .limit(limit)
    ).all()
    return [
        AttemptSummaryOut(
            attempt_id=a.id, quiz_id=q.id, document_id=d.id, filename=d.filename, mode=q.mode, score=a.score,
            total=a.total, time_taken_sec=a.time_taken_sec, grading_status=a.grading_status,
            anchored=a.batch_id is not None, created_at=a.created_at,
        )
        for a, q, d in rows
    ]


@router.get("/{attempt_id}", response_model=AttemptResult)
def get_attempt(attempt_id: uuid.UUID, db: Session = Depends(get_db), user: User = Depends(get_current_user)) -> AttemptResult:
    attempt = db.get(Attempt, attempt_id)
    # The same 404 for another user's attempt, so its existence is not revealed.
    if attempt is None or attempt.user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Attempt not found")
    return attempt_result(db, attempt)
