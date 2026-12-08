const API = "/api/v1";
const TOKEN_KEY = "contractiq_token";
const GUEST_KEY = "contractiq_guest_id";
let token = localStorage.getItem(TOKEN_KEY) || "";
let currentAnalysis = null;
let chatMessages = [];
let chatPending = false;
let historyItems = [];
const comparisonSelection = new Set();

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
const cleanPlainText = (value = "") => String(value).replace(/^\s{0,3}#{1,6}\s+/gm, "").replace(/\*\*(.*?)\*\*/g, "$1").replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1").replace(/^\s*(?:[-*]|\d+[.)])\s+/gm, "• ").replace(/\*+/g, "");
const headers = () => token ? { Authorization: `Bearer ${token}` } : {};

function uniqueRisks(risks = []) {
  const ranked = { critical: 5, severe: 4, high: 3, medium: 2, low: 1 };
  const unique = new Map();
  risks.forEach((risk) => {
    const category = String(risk.category || "Contract").trim().toLowerCase();
    const finding = String(risk.finding || "").toLowerCase();
    let issue = finding.replace(/[^a-z0-9]+/g, " ").trim().slice(0, 100);
    if (category === "payment terms") issue = /net\s*\d+|\d+\s+days/.test(finding) ? "payment-window" : "payment";
    if (category === "termination") issue = /immediate|without\s+notice|without\s+cause/.test(finding) ? "immediate-termination" : "notice";
    if (category === "liability") issue = /unlimited|uncapped|without\s+(?:a\s+)?cap/.test(finding) ? "uncapped" : /client|customer|counterparty/.test(finding) ? "client-cap" : "cap-or-indemnity";
    if (category === "intellectual property") issue = /pre[ -]?existing|background|tools|templates/.test(finding) ? "background-ip" : "ownership";
    const key = `${category}:${issue}`;
    const previous = unique.get(key);
    if (!previous || (ranked[String(risk.severity).toLowerCase()] || 0) > (ranked[String(previous.severity).toLowerCase()] || 0)) unique.set(key, risk);
  });
  return [...unique.values()].sort((a, b) => (ranked[String(b.severity).toLowerCase()] || 0) - (ranked[String(a.severity).toLowerCase()] || 0));
}

function riskWhy(risk) {
  const category = String(risk.category || "").toLowerCase();
  const finding = String(risk.finding || "").toLowerCase();
  if (category.includes("payment")) {
    if (/net\s*(?:45|60|75|90|120)|\b\d+\s+days\b/.test(finding)) return "A long payment window can strain cash flow while you deliver the work.";
    if (/withhold|set.?off|deduct/.test(finding)) return "Broad withholding or deduction rights can delay or reduce payment; ask for objective limits and a process to dispute deductions.";
    return "Unclear invoice triggers can delay payment; agree on a clear due date and what happens when an invoice is disputed.";
  }
  if (category.includes("termination")) {
    if (/immediate|without\s+notice/.test(finding)) return "Ending work without notice can abruptly affect income and leave little time to transition; request mutual notice and payment for completed work.";
    return "If notice duties differ between the parties, one side may have less flexibility; ask for a mutual notice period and a reasonable cure process.";
  }
  if (category.includes("liability") && /client|customer|counterparty/.test(finding)) return "A low cap on the client's liability may limit what you can recover if the client breaches the agreement.";
  if (category.includes("liability")) return "Uncapped exposure can exceed the fees earned under the contract.";
  if (category.includes("intellectual") || category === "ip") return "Broad ownership wording can transfer tools or materials you already had before this project.";
  return "Clarify the wording and agree on a balanced, measurable obligation before signing.";
}

function negotiationAsk(risk) {
  const category = String(risk.category || "Contract term");
  const lower = category.toLowerCase();
  if (lower.includes("payment")) return "Payment terms — Please set a clear payment due date and define how disputed invoices or deductions will be handled.";
  if (lower.includes("termination")) return "Termination — Please add mutual 30-day notice for termination without cause, with a reasonable cure period for remediable breaches.";
  if (lower.includes("liability")) return "Liability — Please agree a mutual liability cap proportionate to the contract value, with any exclusions stated clearly.";
  if (lower.includes("intellectual") || lower === "ip") return "Intellectual property — Please confirm project deliverables transfer as agreed while pre-existing tools, templates, and know-how remain with their original owner.";
  return `${category} — Please clarify this obligation and make the scope and remedy specific and balanced.`;
}

function negotiationDraft(risks) {
  if (!risks.length) return "No specific changes were generated from the current review. Confirm the commercial terms and scope before signing.";
  const asks = [...new Set(risks.map(negotiationAsk))];
  return `Subject: Proposed updates to the agreement\n\nDear [Client Name],\n\nThank you for sharing the agreement. I’m looking forward to working together. Could we discuss a few focused changes so the terms are clear and workable for both sides?\n\n${asks.map((ask) => `• ${ask}`).join("\n\n")}\n\nI’m happy to discuss wording that works for both parties.\n\nBest regards,\n[Your Name]`;
}

async function api(path, options = {}, retried = false) {
  const response = await fetch(`${API}${path}`, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  if (response.status === 204) return null;
  const responseText = await response.text();
  let data = {};
  try { data = responseText ? JSON.parse(responseText) : {}; } catch { /* Keep non-JSON responses for useful diagnostics below. */ }
  if (response.status === 401 && !retried && path !== "/auth/guest") {
    token = "";
    localStorage.removeItem(TOKEN_KEY);
    await createGuestSession();
    return api(path, options, true);
  }
  if (!response.ok) {
    const rawDetail = responseText.trim();
    const plainDetail = rawDetail && !rawDetail.startsWith("<") ? rawDetail.slice(0, 400) : "";
    const detail = data.detail || data.message || plainDetail;
    const error = new Error(response.status === 404 ? (detail || "This feature is not available on the connected API yet. Redeploy the Hugging Face Space from the latest GitHub commit, then refresh this page.") : (detail || `The API request to ${path} failed (${response.status} ${response.statusText || "error"}). Check the Hugging Face Space logs.`));
    error.status = response.status;
    throw error;
  }
  return data;
}

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  setTimeout(() => node.classList.remove("show"), 2700);
}

function setSession(user) {
  $("#user-label").textContent = user ? "Private guest workspace" : "Preparing private workspace…";
  $("#review-status").textContent = user ? "Your reviews are saved to this private guest workspace." : "Preparing your private workspace…";
  refreshCount();
}

async function refreshCount() {
  if (!token) { $("#history-count").textContent = "Loading…"; return; }
  try {
    historyItems = await api("/history");
    $("#history-count").textContent = `${historyItems.length}`;
    renderHistoryList();
  } catch { $("#history-count").textContent = "0"; }
}

async function createGuestSession() {
  let guestId = localStorage.getItem(GUEST_KEY);
  if (!guestId) {
    guestId = crypto.randomUUID();
    localStorage.setItem(GUEST_KEY, guestId);
  }
  const data = await api("/auth/guest", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ guest_id: guestId }) });
  token = data.access_token;
  localStorage.setItem(TOKEN_KEY, token);
  setSession(data.user);
}

async function ensureSession() {
  if (token) {
    try { const user = await api("/auth/me"); setSession(user); return; }
    catch { token = ""; localStorage.removeItem(TOKEN_KEY); }
  }
  await createGuestSession();
}

$("#contract-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  $("#file-label").textContent = file ? file.name : "Choose a file or drop it here";
  $("#file-status").textContent = file ? `✓ ${file.name} selected and ready to upload` : "";
  $("#file-status").classList.toggle("is-success", Boolean(file));
});
const dropzone = $(".dropzone");
dropzone.addEventListener("dragover", (event) => { event.preventDefault(); dropzone.style.borderColor = "#a7efc2"; });
dropzone.addEventListener("dragleave", () => { dropzone.style.borderColor = ""; });
dropzone.addEventListener("drop", (event) => {
  event.preventDefault(); dropzone.style.borderColor = "";
  const file = event.dataTransfer.files[0];
  if (!file) return;
  const transfer = new DataTransfer(); transfer.items.add(file); $("#contract-file").files = transfer.files;
  $("#file-label").textContent = file.name;
  $("#file-status").textContent = `✓ ${file.name} selected and ready to upload`;
  $("#file-status").classList.add("is-success");
});

$("#review-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const file = $("#contract-file").files[0];
  if (!file) return;
  const button = $("#analyze-button"); button.disabled = true; button.textContent = "Reviewing your contract…";
  $("#file-status").textContent = `↑ Uploading ${file.name}…`;
  $("#file-status").classList.remove("is-success", "is-error");
  $("#review-status").textContent = "Extracting clauses, checking your priorities and searching your library…";
  const body = new FormData(); body.append("file", file); body.append("user_explanation", $("#expectations").value.trim());
  try {
    const data = await api("/analyze", { method: "POST", body });
    currentAnalysis = { ...data.analysis, risks: uniqueRisks(data.analysis.risks || []) };
    renderAnalysis(currentAnalysis, file.name);
    await refreshCount();
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
    $("#file-status").textContent = `✓ ${file.name} uploaded and review saved`;
    $("#file-status").classList.add("is-success");
    $("#review-status").textContent = "Review saved to your clause library.";
  } catch (error) { $("#file-status").textContent = `Upload or review failed: ${error.message}`; $("#file-status").classList.add("is-error"); $("#review-status").textContent = error.message; }
  finally { button.disabled = false; button.innerHTML = 'Analyze contract <span>→</span>'; }
});

function renderAnalysis(analysis, filename) {
  chatMessages = [];
  chatPending = false;
  const result = $("#results"); result.classList.remove("hidden");
  const risks = uniqueRisks(analysis.risks || []);
  const topRisk = risks[0];
  const memories = analysis.memory_insights || [];
  const scenarios = analysis.outcome_simulation?.scenarios || [];
  const score = Number(analysis.score) || 0;
  const assessment = risks.length
    ? `${risks.length} distinct concern${risks.length === 1 ? "" : "s"} found. Start with ${topRisk.category.toLowerCase()} (${topRisk.severity.toLowerCase()}); then work through the remaining points below.`
    : "No major risks were identified by the current checks. Confirm the scope, payment, termination, and ownership terms still match your expectations.";
  result.innerHTML = `
    <div class="result-header"><div><p class="eyebrow">REVIEW COMPLETE · ${escapeHtml(filename)}</p><h2>${escapeHtml(analysis.outcome_simulation?.go_no_go_recommendation || "Your contract review")}</h2><p>${escapeHtml(analysis.contract_summary || "Your contract review is ready.")}</p></div><div class="score-wrap"><span class="score">${score}</span><small class="muted"> / 100</small><small class="score-caption">Contract score</small></div></div>
    <div class="result-grid">
      <article class="result-card assessment-card"><div class="card-heading"><div><p class="eyebrow">ASSESSMENT</p><h3>What needs attention</h3></div><span class="tag">${risks.length} distinct issue${risks.length === 1 ? "" : "s"}</span></div><p class="assessment-summary">${escapeHtml(assessment)}</p>${analysis.user_expectations ? `<p class="expectation-note"><b>Your priorities:</b> ${escapeHtml(analysis.user_expectations)}</p>` : ""}<div class="result-actions"><button id="report-button" class="button button-secondary">Download report</button><button id="new-review" class="button button-primary">Review another</button></div></article>
      <article class="result-card risk-card"><div class="card-heading"><div><p class="eyebrow">CLAUSE REVIEW</p><h3>Findings and why they matter</h3></div></div>${risks.length ? risks.map((risk) => `<div class="risk"><div class="risk-title"><strong>${escapeHtml(risk.category)}</strong><span class="severity ${escapeHtml(String(risk.severity).toLowerCase())}">${escapeHtml(risk.severity)}</span></div><p>${escapeHtml(risk.finding)}</p><p class="why-matters"><b>Why it matters:</b> ${escapeHtml(riskWhy(risk))}</p>${risk.expectation_check ? `<small>Priority match: ${escapeHtml(risk.expectation_check)}</small>` : ""}</div>`).join("") : '<p>No major risks were identified by the current checks.</p>'}</article>
      <article class="result-card negotiation-card"><div class="card-heading"><div><p class="eyebrow">READY TO ADAPT</p><h3>Negotiation draft</h3></div><button id="copy-draft" class="text-button" type="button">Copy draft</button></div><div id="negotiation-copy" class="negotiation-copy">${escapeHtml(negotiationDraft(risks))}</div></article>
      <article class="result-card insight-card"><div class="card-heading"><div><p class="eyebrow">YOUR CLAUSE MEMORY</p><h3>Related saved clauses</h3></div></div>${memories.length ? memories.map((item) => `<div class="risk"><strong>${escapeHtml(item.clause_type || "Related clause")} <span class="severity">${Number(item.similar_clauses_found ?? item.similar_cases_found) || 0} matches</span></strong><p>${escapeHtml(item.precedent_summary)}</p><p><b>Suggested change:</b> ${escapeHtml(item.recommended_modification)}</p></div>`).join("") : '<p>No similar clauses in your saved reviews yet. New reviews will build this private clause memory.</p>'}</article>
      <article class="result-card scenario-card"><div class="card-heading"><div><p class="eyebrow">LOOK AHEAD</p><h3>Outcome scenarios</h3></div></div>${scenarios.length ? scenarios.map((item) => `<div class="risk"><strong>${escapeHtml(item.scenario)} case <span class="severity">${Math.round((Number(item.dispute_probability) || 0) * 100)}% estimated chance</span></strong><p>${escapeHtml(item.key_trigger)} Prevention: ${escapeHtml(item.prevention)}</p></div>`).join("") : '<p>Scenario analysis is unavailable for this review.</p>'}</article>
      <article class="result-card chat-card"><div class="chat-heading"><div><p class="eyebrow">CONTRACTIQ ASSISTANT</p><h3>Ask about this contract</h3><p class="chat-subtitle">Answers use this review and its contract clauses.</p></div><button id="chat-clear" class="text-button" type="button">New chat</button></div><div id="chat-messages" class="chat-messages" role="log" aria-live="polite" aria-label="Conversation"><div class="chat-message assistant"><span class="chat-avatar">C</span><p>Hi! I’ve got this contract review ready. Ask about a specific clause, finding, or what to do next.</p></div></div><div id="chat-suggestions" class="chat-suggestions"><button type="button" data-chat-prompt="What should I negotiate first, and why?">What should I negotiate first?</button><button type="button" data-chat-prompt="Explain the highest priority finding in plain English.">Explain the top finding</button><button type="button" data-chat-prompt="What does this agreement say about payment timing?">Ask about payment</button></div><form id="chat-form" class="chat-composer"><label class="sr-only" for="chat-question">Ask a question about this contract</label><textarea id="chat-question" rows="1" placeholder="Ask anything about this contract…" maxlength="1200" required></textarea><button id="chat-send" class="chat-send" type="submit" aria-label="Send question">↑</button><small>ContractIQ can make mistakes. Verify important terms against the document.</small></form></article>
    </div>`;
  $("#new-review").addEventListener("click", () => { $("#review-form").reset(); $("#file-label").textContent = "Choose a file or drop it here"; $("#file-status").textContent = ""; result.classList.add("hidden"); $("#review").scrollIntoView({ behavior: "smooth" }); });
  $("#report-button").addEventListener("click", downloadReport);
  $("#copy-draft").addEventListener("click", async () => { try { await navigator.clipboard.writeText(negotiationDraft(risks)); toast("Negotiation draft copied."); } catch { toast("Could not copy the draft in this browser."); } });
  $("#chat-form").addEventListener("submit", askQuestion);
  $("#chat-clear").addEventListener("click", () => { chatMessages = []; chatPending = false; renderChatMessages(); $("#chat-question").focus(); });
  $("#chat-suggestions").addEventListener("click", (event) => {
    const prompt = event.target.closest("[data-chat-prompt]")?.dataset.chatPrompt;
    if (!prompt) return;
    $("#chat-question").value = prompt;
    $("#chat-form").requestSubmit();
  });
  $("#chat-question").addEventListener("keydown", (event) => {
    if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); $("#chat-form").requestSubmit(); }
  });
}

async function downloadReport() {
  const form = new FormData();
  form.append("score", currentAnalysis.score); form.append("risks", JSON.stringify(currentAnalysis.risks || []));
  form.append("explanation", cleanPlainText(currentAnalysis.explanation || "")); form.append("email", negotiationDraft(uniqueRisks(currentAnalysis.risks || [])));
  try {
    const response = await fetch(`${API}/download-report`, { method: "POST", headers: headers(), body: form });
    if (!response.ok) throw new Error("Could not create report.");
    const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a"); link.href = url; link.download = "contractiq-report.pdf"; link.click(); URL.revokeObjectURL(url);
  } catch (error) { toast(error.message); }
}

function renderChatMessages() {
  const transcript = $("#chat-messages");
  if (!transcript) return;
  const messages = chatMessages.map((message) => `<div class="chat-message ${message.role === "user" ? "user" : "assistant"}"><span class="chat-avatar">${message.role === "user" ? "You" : "C"}</span><p>${escapeHtml(cleanPlainText(message.content))}</p></div>`).join("");
  const typing = chatPending ? '<div class="chat-message assistant typing"><span class="chat-avatar">C</span><p><i></i><i></i><i></i><span class="sr-only">Thinking</span></p></div>' : "";
  transcript.innerHTML = `${messages}${typing}`;
  transcript.scrollTop = transcript.scrollHeight;
  $("#chat-suggestions")?.classList.toggle("hidden", chatMessages.length > 0);
}

async function askQuestion(event) {
  event?.preventDefault();
  const question = $("#chat-question").value.trim();
  if (!question || chatPending) return;
  if (!currentAnalysis) { toast("Open or complete a contract review before asking a follow-up."); return; }
  const previousMessages = chatMessages.slice(-10).map(({ role, content }) => ({ role, content }));
  chatMessages.push({ role: "user", content: question });
  $("#chat-question").value = "";
  chatPending = true;
  renderChatMessages();
  const button = $("#chat-send"); button.disabled = true;
  try {
    await ensureSession();
    const answer = await api("/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, history: previousMessages, analysis: currentAnalysis, user_explanation: currentAnalysis.user_expectations || $("#expectations").value }) });
    chatMessages.push({ role: "assistant", content: answer.answer || "I couldn't form an answer from the contract. Try asking about a specific clause." });
  } catch (error) {
    const hint = error.status === 404
      ? " The connected backend may not have the latest chat endpoint yet; deploy the latest backend files to Hugging Face."
      : " Check that the backend is available and try again.";
    chatMessages.push({ role: "assistant", content: `I couldn't reach the contract chat service. ${error.message}${hint}` });
  }
  finally { chatPending = false; button.disabled = false; renderChatMessages(); }
}

$("#search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = $("#search-query").value.trim();
  const results = $("#search-results");
  if (query.length < 2) return;
  const button = $("#search-form button"); button.disabled = true;
  results.innerHTML = '<div class="empty-state"><p>Searching saved clauses…</p></div>';
  try {
    await ensureSession();
    const data = await api(`/search?q=${encodeURIComponent(query)}`);
    results.innerHTML = data.results?.length ? data.results.map((item) => `<article class="search-result"><div class="result-top"><span class="tag">${escapeHtml(item.clause_type)}</span><span class="match">${escapeHtml(item.file_name)} · ${escapeHtml(item.risk_level)}</span></div><p>${escapeHtml(item.text)}</p><small>Recommendation: ${escapeHtml(item.recommendation)}</small></article>`).join("") : '<div class="empty-state"><span>⌕</span><p>No clauses matched this search. Try a phrase from one of your uploaded contracts.</p></div>';
  } catch (error) { results.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`; }
  finally { button.disabled = false; }
});

function renderHistoryList() {
  const query = $("#history-filter").value.trim().toLowerCase();
  const visible = historyItems.filter((item) => !query || String(item.file_name || "").toLowerCase().includes(query) || String(item.summary || "").toLowerCase().includes(query));
  const list = $("#history-list");
  if (!visible.length) {
    list.innerHTML = `<div class="empty-state compact"><span>${historyItems.length ? "⌕" : "◷"}</span><p>${historyItems.length ? "No reviews match that search." : "Your completed reviews will be saved here."}</p></div>`;
  } else {
    list.innerHTML = visible.map((item) => `<article class="history-item"><div class="history-item-main"><button class="history-open" type="button" data-id="${escapeHtml(item.id)}"><strong>${escapeHtml(item.file_name)}</strong><span>${escapeHtml(item.created_at ? new Date(item.created_at).toLocaleDateString() : "Saved review")}</span></button><label class="compare-check" title="Select for comparison"><input class="history-compare" type="checkbox" data-id="${escapeHtml(item.id)}" ${comparisonSelection.has(item.id) ? "checked" : ""}><span>Compare</span></label></div><div class="history-item-meta"><span class="history-score">${Number(item.score)}<small>/100</small></span><span class="history-summary">${escapeHtml(item.summary)}</span></div><button class="history-delete text-button" type="button" data-id="${escapeHtml(item.id)}">Delete review</button></article>`).join("");
  }
  const compareButton = $("#compare-button");
  compareButton.disabled = comparisonSelection.size !== 2;
  $("#compare-hint").textContent = comparisonSelection.size === 2 ? "Ready to compare your selected reviews." : `Select ${2 - comparisonSelection.size} more review${comparisonSelection.size === 1 ? "" : "s"} to compare.`;
  list.querySelectorAll(".history-open").forEach((button) => button.addEventListener("click", () => openSavedReview(button.dataset.id)));
  list.querySelectorAll(".history-compare").forEach((checkbox) => checkbox.addEventListener("change", () => {
    if (checkbox.checked && comparisonSelection.size >= 2) { checkbox.checked = false; toast("Choose two reviews at a time."); return; }
    if (checkbox.checked) comparisonSelection.add(checkbox.dataset.id); else comparisonSelection.delete(checkbox.dataset.id);
    renderHistoryList();
  }));
  list.querySelectorAll(".history-delete").forEach((button) => button.addEventListener("click", async () => {
    try {
      await api(`/history/${encodeURIComponent(button.dataset.id)}`, { method: "DELETE" });
      comparisonSelection.delete(button.dataset.id);
      await refreshCount();
      toast("Saved review deleted.");
    } catch (error) { toast(error.message); }
  }));
}

$("#history-filter").addEventListener("input", renderHistoryList);

async function openSavedReview(id) {
  try {
    const saved = await api(`/history/${encodeURIComponent(id)}`);
    currentAnalysis = { ...saved.analysis, risks: uniqueRisks(saved.analysis.risks || []) };
    if (saved.analysis.user_expectations) $("#expectations").value = saved.analysis.user_expectations;
    renderAnalysis(currentAnalysis, saved.file_name);
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) { toast(error.message); }
}

function reviewCategories(review) {
  return new Set(uniqueRisks(review.analysis.risks || []).map((risk) => String(risk.category || "Contract risk").trim()));
}

async function compareReviews() {
  const ids = [...comparisonSelection];
  if (ids.length !== 2) return;
  const panel = $("#compare-results");
  panel.classList.remove("hidden");
  panel.innerHTML = '<div class="empty-state compact"><p>Comparing saved reviews…</p></div>';
  try {
    const reviews = await Promise.all(ids.map((id) => api(`/history/${encodeURIComponent(id)}`)));
    reviews.sort((a, b) => new Date(a.created_at || 0) - new Date(b.created_at || 0));
    const [older, newer] = reviews;
    const oldRisk = reviewCategories(older);
    const newRisk = reviewCategories(newer);
    const added = [...newRisk].filter((item) => !oldRisk.has(item));
    const resolved = [...oldRisk].filter((item) => !newRisk.has(item));
    const scoreChange = Number(newer.analysis.score) - Number(older.analysis.score);
    const label = scoreChange > 0 ? `Score improved by ${scoreChange} points` : scoreChange < 0 ? `Score fell by ${Math.abs(scoreChange)} points` : "Score unchanged";
    panel.innerHTML = `<div class="compare-heading"><div><p class="eyebrow">CONTRACT CHANGE RADAR</p><h2>Review comparison</h2><p class="muted">${escapeHtml(older.file_name)} → ${escapeHtml(newer.file_name)}</p></div><button class="text-button" id="close-comparison" type="button">Close</button></div><div class="compare-score-row"><article class="compare-score"><span>Earlier review</span><strong>${Number(older.analysis.score)}<small>/100</small></strong><small>${escapeHtml(older.file_name)}</small></article><div class="score-change">${escapeHtml(label)}</div><article class="compare-score"><span>Later review</span><strong>${Number(newer.analysis.score)}<small>/100</small></strong><small>${escapeHtml(newer.file_name)}</small></article></div><div class="compare-findings"><article><h3>Newly flagged <span class="tag">${added.length}</span></h3><p>${added.length ? added.map(escapeHtml).join(" · ") : "No new risk categories."}</p></article><article><h3>No longer flagged <span class="tag">${resolved.length}</span></h3><p>${resolved.length ? resolved.map(escapeHtml).join(" · ") : "No risk categories were cleared."}</p></article><article><h3>Still flagged <span class="tag">${[...newRisk].filter((item) => oldRisk.has(item)).length}</span></h3><p>${[...newRisk].filter((item) => oldRisk.has(item)).length ? [...newRisk].filter((item) => oldRisk.has(item)).map(escapeHtml).join(" · ") : "No categories appear in both reviews."}</p></article></div>`;
    $("#close-comparison").addEventListener("click", () => panel.classList.add("hidden"));
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  } catch (error) { panel.innerHTML = `<div class="empty-state compact"><p>${escapeHtml(error.message)}</p></div>`; }
}

$("#compare-button").addEventListener("click", compareReviews);
async function initialize() {
  try { await ensureSession(); }
  catch (error) {
    $("#user-label").textContent = "Workspace unavailable";
    $("#review-status").textContent = `Could not start your private workspace: ${error.message}`;
    $("#history-count").textContent = "Unavailable";
  }
}
initialize();


