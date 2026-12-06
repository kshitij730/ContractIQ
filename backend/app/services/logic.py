import re
from app.services.ml_service import ml_service


def _issue_key(risk: dict) -> tuple[str, str]:
    category = str(risk.get("category", "contract")).strip().lower()
    finding = str(risk.get("finding", "")).lower()
    if category == "payment terms":
        issue = "payment-window" if re.search(r"net\s*\d+|\d+\s+days", finding) else "payment"
    elif category == "termination":
        issue = "immediate-termination" if re.search(r"immediate|without\s+notice|without\s+cause", finding) else "notice"
    elif category == "liability":
        issue = "uncapped" if re.search(r"unlimited|uncapped|without\s+(?:a\s+)?cap", finding) else "cap-or-indemnity"
    elif category == "intellectual property":
        issue = "background-ip" if re.search(r"pre[ -]?existing|background|tools|templates", finding) else "ownership"
    else:
        issue = re.sub(r"[^a-z0-9]+", " ", finding)[:100]
    return category, issue


def consolidate_risks(risks: list[dict], one_per_category: bool = False) -> list[dict]:
    """Keep one strongest finding for each underlying issue."""
    severity_rank = {"critical": 5, "severe": 4, "high": 3, "medium": 2, "low": 1}
    consolidated = {}
    for risk in risks:
        key = (str(risk.get("category", "contract")).strip().lower(), "category") if one_per_category else _issue_key(risk)
        current = consolidated.get(key)
        score = severity_rank.get(str(risk.get("severity", "")).lower(), 0)
        current_score = severity_rank.get(str(current.get("severity", "")).lower(), 0) if current else -1
        try:
            confidence = float(risk.get("confidence") or 0)
        except (TypeError, ValueError):
            confidence = 0
        try:
            current_confidence = float(current.get("confidence") or 0) if current else -1
        except (TypeError, ValueError):
            current_confidence = 0
        if current is None or (score, confidence) > (current_score, current_confidence):
            consolidated[key] = risk
    return list(consolidated.values())

class RiskEngine:
    def analyze(self, contract_text: str, user_expectations: str):
        """
        Compare contract text with user expectations using a hybrid of rules and ML.
        """
        risks = []
        
        contract_lower = contract_text.lower()
        expectations_lower = user_expectations.lower()
        
        # 1. Deterministic Rule-Based Analysis (High Precision)
        
        # Payment Terms
        if re.search(r"net\s*90|payment.{0,80}90\s+days|90\s+days.{0,80}payment", contract_lower):
            risks.append({
                "category": "Payment Terms",
                "severity": "High",
                "finding": "Payment terms are Net 90, which is very long.",
                "expectation_check": "Mismatch" if ("net 15" in expectations_lower or "net 30" in expectations_lower) else "Concern"
            })
            
        # Termination
        if any("immediately" in clause and "without notice" in clause for clause in re.split(r"[.;\n]+", contract_lower)):
             risks.append({
                "category": "Termination",
                "severity": "Critical",
                "finding": "Client can terminate immediately without cause. You are not protected.",
                 "expectation_check": "Mismatch"
            })

        # Liability
        if re.search(r"unlimited.{0,30}liabilit|liabilit.{0,30}unlimited", contract_lower):
             risks.append({
                "category": "Liability",
                "severity": "Severe",
                "finding": "Your liability is unlimited. This is a major financial risk.",
                "expectation_check": "Mismatch"
            })

        # 2. ML-Based Semantic Analysis (High Recall)
        # This catch risks that don't match exact keywords but have 'risky' meaning
        semantic_risks = ml_service.analyze_clause_semantic(contract_text)
        
        for s_risk in semantic_risks:
            finding = str(s_risk.get("finding", "")).strip()
            category = str(s_risk.get("category", "")).lower()
            if len(finding) < 28 or (finding.isupper() and len(finding.split()) < 8):
                continue
            category_terms = {
                "payment terms": r"net\s*\d+|payment.{0,100}(?:\d+\s*days?|late|delay|withhold|only if|contingent|set.?off|not be paid)|invoice.{0,100}(?:\d+\s*days?|late|delay|withhold)|\d+\s*days?.{0,80}(?:payment|invoice)|withhold.{0,40}(?:payment|invoice)",
                "termination": r"terminat|cancel|notice|cure period|renew",
                "liability": r"liabilit|indemn|damages|losses|hold harmless|cap",
                "intellectual property": r"intellectual|work product|copyright|invention|ownership|\bown(?:s|ed)?\b|licen[cs]e|pre[ -]?existing",
            }
            if category == "payment terms" and re.search(r"terminat|cancel|notice|cure period", finding, re.IGNORECASE):
                category = "termination"
                s_risk["category"] = "Termination"
            trigger = category_terms.get(category)
            if not trigger or not re.search(trigger, finding, re.IGNORECASE):
                continue
            s_risk["expectation_check"] = "AI flagged · verify clause wording"
            risks.append(s_risk)

        risks = consolidate_risks(risks)
             
        # Score only the consolidated findings so duplicate detections do not
        # make an otherwise identical contract appear riskier.
        penalty = {"critical": 30, "severe": 25, "high": 15, "medium": 8, "low": 3}
        score = max(5, 100 - sum(penalty.get(str(risk.get("severity", "")).lower(), 8) for risk in risks))
        
        # Sort risks by severity
        severity_map = {"Critical": 4, "Severe": 3, "High": 2, "Medium": 1}
        risks.sort(key=lambda x: severity_map.get(x["severity"], 0), reverse=True)
        
        return {
            "score": score,
            "risks": risks,
            "contract_summary": contract_text[:200] + "..."
        }

risk_engine = RiskEngine()

