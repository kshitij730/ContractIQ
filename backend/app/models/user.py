from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.sql import func

from app.db import Base


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, index=True)
    full_name = Column(String(120), nullable=False)
    email = Column(String(255), unique=True, index=True, nullable=False)
    company = Column(String(160), nullable=True)
    hashed_password = Column(String(255), nullable=False)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ContractRecord(Base):
    __tablename__ = "contract_records"

    id = Column(String(36), primary_key=True, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    file_name = Column(String(255), nullable=False)
    score = Column(Integer, nullable=False)
    summary = Column(Text, nullable=False)
    extracted_text = Column(Text, nullable=False)
    analysis_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class ClauseChunk(Base):
    __tablename__ = "clause_chunks"

    id = Column(Integer, primary_key=True, index=True)
    contract_id = Column(String(36), ForeignKey("contract_records.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    clause_type = Column(String(80), nullable=False, default="general")
    text = Column(Text, nullable=False)
    risk_level = Column(String(40), nullable=False, default="unknown")
    recommendation = Column(Text, nullable=True)
