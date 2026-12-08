import json
import uuid
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.auth import get_current_active_user
from app.db import get_db
from app.models.user import ClauseChunk, ContractRecord, User
from app.schemas import (
    AnalysisResponse,
    AnalysisResult,
    CausalRiskItem,
    ChatRequest,
    ChatResponse,
    ClauseDebateItem,
    LegalVerdictItem,
    MemoryInsightItem,
    OutcomeSimulationItem,
    RiskItem,
)
from app.services.llm import llm_service
from app.services.logic import risk_engine
from app.services.ocr import ocr_service
from app.services.report_generator import generate_pdf_report
from app.core.config import settings
from app.services.retrieval import classify_clause, retrieve_memory, search_contracts, split_clauses

router = APIRouter()

ALLOWED_EXTENSIONS = {".pdf", ".png", ".jpg", ".jpeg", ".txt"}
MAX_UPLOAD_BYTES = 15 * 1024 * 1024


def _safe_upload_path(filename: str) -> Path:
    original = Path(filename or "contract.txt")
    suffix = original.suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail="Unsupported file type. Please upload PDF, PNG, JPG, JPEG, or TXT files.",
        )

    upload_dir = Path(settings.UPLOAD_FOLDER)
    upload_dir.mkdir(parents=True, exist_ok=True)
    return upload_dir / f"{uuid.uuid4().hex}{suffix}"


async def _save_upload(file: UploadFile, destination: Path) -> None:
    total = 0
    with open(destination, "wb") as buffer:
        while True:
            chunk = await file.read(1024 * 1024)
            if not chunk:
                break
            total += len(chunk)
            if total > MAX_UPLOAD_BYTES:
                raise HTTPException(status_code=413, detail="File is too large. Maximum upload size is 15 MB.")
            buffer.write(chunk)


@router.post("/analyze", response_model=AnalysisResponse)
async def analyze_contract(
    file: UploadFile = File(...),
    user_explanation: str = Form(...),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    file_path = _safe_upload_path(file.filename)

    try:
        await _save_upload(file, file_path)

        contract_text = ocr_service.process_file(str(file_path))
        if not contract_text or len(contract_text.strip()) < 40:
            raise HTTPException(
                status_code=400,
                detail="Could not extract enough text from the file. Try a text-based PDF or clearer scan.",
            )

        risk_data = risk_engine.analyze(contract_text, user_explanation)
        retrieved = retrieve_memory(db, current_user.id, f"{user_explanation}\n{contract_text[:3000]}", limit=4)
        memory_context = "\n\n".join(
            f"Saved clause ({item['clause_type']}, {item['risk_level']}, from {item['file_name']}): {item['text']}\nPrior suggestion: {item['recommendation']}"
            for item in retrieved
        )
        explanation = llm_service.generate_explanation(risk_data, user_explanation)
        negotiation_email = llm_service.generate_negotiation_email(risk_data)
        legal_verdicts = llm_service.generate_self_reflective_verdict(contract_text, user_explanation, risk_data)
        causal_analyses = llm_service.generate_causal_analyses(contract_text, risk_data)
        clause_debates = llm_service.generate_clause_debates(contract_text, risk_data)
        memory_insights = llm_service.generate_memory_insights(contract_text, risk_data, memory_context)
        for insight in memory_insights:
            insight["similar_clauses_found"] = len(retrieved)
        outcome_simulation = llm_service.generate_outcome_simulation(risk_data, contract_text)
        record_id = str(uuid.uuid4())

        analysis_result = AnalysisResult(
            contract_id=record_id,
            score=risk_data["score"],
            risks=[RiskItem(**r) for r in risk_data["risks"]],
            legal_verdicts=[LegalVerdictItem(**v) for v in legal_verdicts],
            causal_analyses=[CausalRiskItem(**item) for item in causal_analyses],
            clause_debates=[ClauseDebateItem(**item) for item in clause_debates],
            memory_insights=[MemoryInsightItem(**item) for item in memory_insights],
            outcome_simulation=OutcomeSimulationItem(**outcome_simulation),
            contract_summary=risk_data["contract_summary"],
            user_expectations=user_explanation,
            explanation=explanation,
            negotiation_email=negotiation_email,
        )

        record = ContractRecord(
            id=record_id,
            user_id=current_user.id,
            file_name=Path(file.filename or "contract").name[:255],
            score=analysis_result.score,
            summary=analysis_result.contract_summary,
            extracted_text=contract_text,
            analysis_json=analysis_result.model_dump_json(),
        )
        db.add(record)
        risks = analysis_result.risks
        for clause_text in split_clauses(contract_text):
            matched = next((risk for risk in risks if any(word in clause_text.lower() for word in risk.category.lower().split() if len(word) > 3)), None)
            db.add(ClauseChunk(
                contract_id=record_id,
                user_id=current_user.id,
                clause_type=classify_clause(clause_text),
                text=clause_text,
                risk_level=matched.severity if matched else "unflagged",
                recommendation=matched.finding if matched else "Compare this clause with your stated expectations before signing.",
            ))
        db.commit()
        return AnalysisResponse(analysis=analysis_result)
    finally:
        try:
            if file_path.exists():
                file_path.unlink()
        except OSError:
            pass


@router.post("/chat", response_model=ChatResponse)
async def chat_with_contract(
    payload: ChatRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    question = payload.question.strip()
    if not question:
        raise HTTPException(status_code=400, detail="Question is required.")

    retrieved = retrieve_memory(db, current_user.id, question, limit=4)
    analysis_context = payload.analysis.model_dump()
    analysis_context["retrieved_clauses"] = retrieved
    contract_record = None
    if payload.analysis.contract_id:
        contract_record = db.query(ContractRecord).filter(
            ContractRecord.id == payload.analysis.contract_id,
            ContractRecord.user_id == current_user.id,
        ).first()
    analysis_context["contract_text"] = contract_record.extracted_text if contract_record else ""
    answer = llm_service.answer_contract_question(
        question=question,
        analysis=analysis_context,
        user_explanation=payload.user_explanation or "",
        history=[turn.model_dump() for turn in payload.history[-10:]],
    )
    return ChatResponse(answer=answer)


@router.get("/history")
def list_analysis_history(current_user: User = Depends(get_current_active_user), db: Session = Depends(get_db)):
    records = db.query(ContractRecord).filter(ContractRecord.user_id == current_user.id).order_by(ContractRecord.created_at.desc()).limit(100).all()
    return [{"id": item.id, "file_name": item.file_name, "score": item.score, "summary": item.summary,
             "created_at": item.created_at.isoformat() if item.created_at else None} for item in records]


@router.get("/history/{record_id}")
def get_analysis_history(record_id: str, current_user: User = Depends(get_current_active_user), db: Session = Depends(get_db)):
    record = db.query(ContractRecord).filter(ContractRecord.id == record_id, ContractRecord.user_id == current_user.id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Saved analysis not found.")
    analysis = json.loads(record.analysis_json)
    analysis.setdefault("contract_id", record.id)
    return {"id": record.id, "file_name": record.file_name, "created_at": record.created_at.isoformat() if record.created_at else None,
            "analysis": analysis}


@router.delete("/history/{record_id}", status_code=204)
def delete_analysis_history(record_id: str, current_user: User = Depends(get_current_active_user), db: Session = Depends(get_db)):
    record = db.query(ContractRecord).filter(ContractRecord.id == record_id, ContractRecord.user_id == current_user.id).first()
    if not record:
        raise HTTPException(status_code=404, detail="Saved analysis not found.")
    db.query(ClauseChunk).filter(ClauseChunk.contract_id == record_id, ClauseChunk.user_id == current_user.id).delete(synchronize_session=False)
    db.delete(record)
    db.commit()
    return None


@router.get("/search")
def search_saved_contracts(q: str, limit: int = 12, current_user: User = Depends(get_current_active_user), db: Session = Depends(get_db)):
    query = q.strip()
    if len(query) < 2:
        raise HTTPException(status_code=400, detail="Search must be at least 2 characters.")
    return {"query": query, "results": search_contracts(db, current_user.id, query, max(1, min(limit, 30)))}


@router.post("/download-report")
async def download_report(
    score: int = Form(...),
    risks: str = Form(...),
    explanation: str = Form(...),
    email: str = Form(...),
    current_user: User = Depends(get_current_active_user),
):
    try:
        parsed_risks = json.loads(risks)
        if not isinstance(parsed_risks, list):
            raise ValueError("risks must be a list")
    except Exception as exc:
        raise HTTPException(status_code=400, detail="Invalid risks payload.") from exc

    pdf_path = generate_pdf_report(score, parsed_risks, explanation, email)
    return FileResponse(
        pdf_path,
        media_type="application/pdf",
        filename=Path(pdf_path).name,
    )


