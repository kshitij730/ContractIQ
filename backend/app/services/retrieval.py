"""Small, dependency-light BM25 retriever for a user's saved contract clauses."""

import math
import re
from collections import Counter

from sqlalchemy.orm import Session

from app.models.user import ClauseChunk, ContractRecord

TOKEN_RE = re.compile(r"[a-z0-9]{2,}")
CLAUSE_LABELS = {
    "payment": ("payment", "invoice", "fee", "compensation", "net ", "late fee"),
    "termination": ("terminat", "cancel", "notice period", "breach"),
    "liability": ("liabilit", "indemn", "damages", "limitation of"),
    "intellectual property": ("intellectual property", "copyright", "ownership", "work product", "license"),
    "confidentiality": ("confidential", "non-disclosure", "proprietary information"),
    "dispute resolution": ("arbitration", "jurisdiction", "dispute", "governing law"),
}


def tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall((text or "").lower())


def classify_clause(text: str) -> str:
    lower = text.lower()
    for label, cues in CLAUSE_LABELS.items():
        if any(cue in lower for cue in cues):
            return label
    return "general"


def split_clauses(text: str, max_chars: int = 1400) -> list[str]:
    paragraphs = [part.strip() for part in re.split(r"\n\s*\n|(?<=[.;])\s+(?=[A-Z0-9])", text) if part.strip()]
    chunks: list[str] = []
    buffer = ""
    for paragraph in paragraphs:
        if len(paragraph) > max_chars:
            if buffer:
                chunks.append(buffer)
                buffer = ""
            chunks.extend(paragraph[i:i + max_chars] for i in range(0, len(paragraph), max_chars))
        elif not buffer:
            buffer = paragraph
        elif len(buffer) + len(paragraph) + 1 <= max_chars:
            buffer += " " + paragraph
        else:
            chunks.append(buffer)
            buffer = paragraph
    if buffer:
        chunks.append(buffer)
    return [chunk for chunk in chunks if len(tokenize(chunk)) >= 3]


def _rank(query: str, documents: list[str]) -> list[tuple[float, int]]:
    query_terms = set(tokenize(query))
    if not query_terms or not documents:
        return []
    tokenized = [tokenize(document) for document in documents]
    avg_len = sum(map(len, tokenized)) / len(tokenized) or 1
    doc_freq = Counter(term for terms in tokenized for term in set(terms))
    scored = []
    for index, terms in enumerate(tokenized):
        frequencies = Counter(terms)
        score = 0.0
        for term in query_terms:
            frequency = frequencies[term]
            if not frequency:
                continue
            inverse = math.log(1 + (len(documents) - doc_freq[term] + 0.5) / (doc_freq[term] + 0.5))
            denominator = frequency + 1.2 * (0.25 + 0.75 * len(terms) / avg_len)
            score += inverse * frequency * 2.2 / denominator
        if score > 0:
            scored.append((score, index))
    return sorted(scored, reverse=True)


def retrieve_memory(db: Session, user_id: int, query: str, limit: int = 4, exclude_contract_id: str | None = None) -> list[dict]:
    records = db.query(ClauseChunk, ContractRecord).join(ContractRecord, ClauseChunk.contract_id == ContractRecord.id).filter(
        ClauseChunk.user_id == user_id
    ).all()
    records = [(chunk, contract) for chunk, contract in records if contract.id != exclude_contract_id]
    ranked = _rank(query, [chunk.text for chunk, _ in records])
    return [
        {
            "text": records[index][0].text,
            "clause_type": records[index][0].clause_type,
            "risk_level": records[index][0].risk_level,
            "recommendation": records[index][0].recommendation or "",
            "file_name": records[index][1].file_name,
            "score": round(score, 4),
        }
        for score, index in ranked[:limit]
    ]


def search_contracts(db: Session, user_id: int, query: str, limit: int = 12) -> list[dict]:
    records = db.query(ClauseChunk, ContractRecord).join(ContractRecord, ClauseChunk.contract_id == ContractRecord.id).filter(
        ClauseChunk.user_id == user_id
    ).all()
    ranked = _rank(query, [f"{chunk.clause_type} {chunk.text} {contract.file_name}" for chunk, contract in records])
    return [
        {
            "contract_id": records[index][1].id,
            "file_name": records[index][1].file_name,
            "score": records[index][1].score,
            "created_at": records[index][1].created_at.isoformat() if records[index][1].created_at else None,
            "clause_type": records[index][0].clause_type,
            "risk_level": records[index][0].risk_level,
            "text": records[index][0].text,
            "recommendation": records[index][0].recommendation or "",
            "relevance": round(score, 4),
        }
        for score, index in ranked[:limit]
    ]
