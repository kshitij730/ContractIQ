from datetime import datetime
from pydantic import BaseModel, Field, field_validator
from typing import List, Literal, Optional

class RiskItem(BaseModel):
    category: str
    severity: str
    finding: str
    expectation_check: str
    confidence: Optional[float] = None

class LegalVerdictItem(BaseModel):
    clause: str
    risk_type: str
    severity: str
    causal_chain: str
    confidence: float
    recommendation: str

class CausalRiskItem(BaseModel):
    clause: str
    cause: str
    mechanism: str
    consequence: str
    legal_basis: str
    severity: str
    likelihood: float
    impact: float

class ClauseDebateItem(BaseModel):
    clause: str
    agent_a_argument: str
    agent_b_argument: str
    agreed_risks: List[str]
    disputed_interpretations: List[str]
    risk_score: int
    verdict: str
    negotiation_leverage: str

class MemoryInsightItem(BaseModel):
    clause: str
    clause_type: str
    similar_clauses_found: int
    precedent_summary: str
    historical_risk_level: str
    winning_party_in_disputes: str
    recommended_modification: str

class OutcomeScenarioItem(BaseModel):
    scenario: str
    dispute_probability: float
    estimated_financial_exposure_INR: int
    time_to_resolution_months: int
    key_trigger: str
    prevention: str

class OutcomeSimulationItem(BaseModel):
    overall_risk_score: int
    go_no_go_recommendation: str
    highest_priority_clause_to_fix: str
    scenarios: List[OutcomeScenarioItem]

class AnalysisResult(BaseModel):
    contract_id: Optional[str] = None
    score: int
    risks: List[RiskItem]
    legal_verdicts: List[LegalVerdictItem] = Field(default_factory=list)
    causal_analyses: List[CausalRiskItem] = Field(default_factory=list)
    clause_debates: List[ClauseDebateItem] = Field(default_factory=list)
    memory_insights: List[MemoryInsightItem] = Field(default_factory=list)
    outcome_simulation: Optional[OutcomeSimulationItem] = None
    contract_summary: str
    user_expectations: Optional[str] = None
    explanation: Optional[str] = None
    negotiation_email: Optional[str] = None

class AnalysisResponse(BaseModel):
    analysis: AnalysisResult

class ChatTurn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=3000)

class ChatRequest(BaseModel):
    question: str
    analysis: AnalysisResult
    user_explanation: Optional[str] = None
    history: List[ChatTurn] = Field(default_factory=list, max_length=12)

class ChatResponse(BaseModel):
    answer: str

class GuestSessionRequest(BaseModel):
    guest_id: str = Field(min_length=36, max_length=36)

    @field_validator("guest_id")
    @classmethod
    def validate_guest_id(cls, value: str) -> str:
        from uuid import UUID

        return str(UUID(value))

class UserProfile(BaseModel):
    id: int
    full_name: str
    email: str
    company: Optional[str] = None
    is_active: bool
    created_at: Optional[datetime] = None

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserProfile

class GuestSessionResponse(TokenResponse):
    guest_id: str


