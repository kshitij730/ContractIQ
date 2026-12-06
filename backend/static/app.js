const API = "/api/v1";
const TOKEN_KEY = "contractiq_token";
let token = localStorage.getItem(TOKEN_KEY) || "";
let currentAnalysis = null;
let authMode = "login";

const $ = (selector) => document.querySelector(selector);
const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
const headers = () => token ? { Authorization: `Bearer ${token}` } : {};

async function api(path, options = {}) {
  const response = await fetch(`${API}${path}`, { ...options, headers: { ...headers(), ...(options.headers || {}) } });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.detail || "Something went wrong. Please try again.");
  return data;
}

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("show");
  setTimeout(() => node.classList.remove("show"), 2700);
}

function setSession(user) {
  $("#user-label").textContent = user?.full_name || user?.email || "Guest mode";
  $("#auth-toggle").classList.toggle("hidden", Boolean(user));
  $("#logout-button").classList.toggle("hidden", !user);
  $("#review-status").textContent = user ? "Your reviews are saved to your private library." : "Sign in to save reviews and search your clause library.";
  refreshCount();
}

async function refreshCount() {
  if (!token) { $("#history-count").textContent = "Sign in to save"; return; }
  try { const items = await api("/history"); $("#history-count").textContent = `${items.length} saved`; }
  catch { $("#history-count").textContent = "0 saved"; }
}

function openAuth(mode = "login") {
  authMode = mode;
  const signup = mode === "signup";
  $("#auth-panel").classList.remove("hidden");
  $("#auth-title").textContent = signup ? "Create your account" : "Sign in to ContractIQ";
  $("#auth-submit").textContent = signup ? "Create account" : "Sign in";
  $("#name-wrap").classList.toggle("hidden", !signup);
  $("#mode-toggle").textContent = signup ? "Already have an account? Sign in" : "Create an account";
  $("#auth-password").autocomplete = signup ? "new-password" : "current-password";
  $("#auth-error").textContent = "";
  $("#auth-panel").scrollIntoView({ behavior: "smooth", block: "center" });
}

$("#auth-toggle").addEventListener("click", () => openAuth("login"));
$("#mode-toggle").addEventListener("click", () => openAuth(authMode === "login" ? "signup" : "login"));
$("#logout-button").addEventListener("click", () => { token = ""; localStorage.removeItem(TOKEN_KEY); setSession(null); toast("You’re signed out."); });
$("#auth-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const submit = $("#auth-submit");
  submit.disabled = true;
  $("#auth-error").textContent = "";
  const payload = { email: $("#auth-email").value.trim(), password: $("#auth-password").value };
  if (authMode === "signup") { payload.full_name = $("#auth-name").value.trim(); }
  try {
    const data = await api(`/auth/${authMode === "signup" ? "signup" : "login"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    token = data.access_token;
    localStorage.setItem(TOKEN_KEY, token);
    $("#auth-panel").classList.add("hidden");
    $("#auth-form").reset();
    setSession(data.user);
    toast("Your workspace is ready.");
  } catch (error) { $("#auth-error").textContent = error.message; }
  finally { submit.disabled = false; }
});

$("#contract-file").addEventListener("change", (event) => {
  const file = event.target.files[0];
  $("#file-label").textContent = file ? file.name : "Choose a file or drop it here";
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
});

$("#review-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (!token) { openAuth("login"); $("#auth-error").textContent = "Sign in to analyze and save this contract."; return; }
  const file = $("#contract-file").files[0];
  if (!file) return;
  const button = $("#analyze-button"); button.disabled = true; button.textContent = "Reviewing your contract…";
  $("#review-status").textContent = "Extracting clauses, checking your priorities and searching your library…";
  const body = new FormData(); body.append("file", file); body.append("user_explanation", $("#expectations").value.trim());
  try {
    const data = await api("/analyze", { method: "POST", body });
    currentAnalysis = data.analysis;
    renderAnalysis(data.analysis, file.name);
    await refreshCount();
    $("#results").scrollIntoView({ behavior: "smooth", block: "start" });
    $("#review-status").textContent = "Review saved to your clause library.";
  } catch (error) { $("#review-status").textContent = error.message; }
  finally { button.disabled = false; button.innerHTML = 'Analyze contract <span>→</span>'; }
});

function renderAnalysis(analysis, filename) {
  const result = $("#results"); result.classList.remove("hidden");
  const risks = analysis.risks || [];
  const memories = analysis.memory_insights || [];
  const scenarios = analysis.outcome_simulation?.scenarios || [];
  result.innerHTML = `
    <div class="result-header"><div><p class="eyebrow">REVIEW COMPLETE · ${escapeHtml(filename)}</p><h2>${escapeHtml(analysis.outcome_simulation?.go_no_go_recommendation || "Contract review")}</h2><p>${escapeHtml(analysis.contract_summary || "Your contract review is ready.")}</p></div><div><span class="score">${Number(analysis.score) || 0}</span><small class="muted"> / 100</small></div></div>
    <div class="result-grid">
      <article class="result-card"><h3>Risk findings <span class="muted">· ${risks.length}</span></h3>${risks.length ? risks.map((risk) => `<div class="risk"><strong>${escapeHtml(risk.category)} <span class="severity ${escapeHtml(String(risk.severity).toLowerCase())}">${escapeHtml(risk.severity)}</span></strong><p>${escapeHtml(risk.finding)}</p><p><b>Expectation:</b> ${escapeHtml(risk.expectation_check)}</p></div>`).join("") : '<p>No major risks were identified in this review.</p>'}</article>
      <article class="result-card"><h3>Assessment & next step</h3><p>${escapeHtml(analysis.explanation || "Review the findings and confirm the contract matches your priorities.")}</p><p><b>Highest priority:</b> ${escapeHtml(analysis.outcome_simulation?.highest_priority_clause_to_fix || "Review the flagged clauses.")}</p><div class="result-actions"><button id="report-button" class="button button-secondary">Download report</button><button id="new-review" class="button button-primary">New review</button></div></article>
      <article class="result-card"><h3>Similar clauses from your library</h3>${memories.length ? memories.map((item) => `<div class="risk"><strong>${escapeHtml(item.clause_type || "Related clause")} <span class="severity">${Number(item.similar_clauses_found ?? item.similar_cases_found) || 0} matches</span></strong><p>${escapeHtml(item.precedent_summary)}</p><p><b>Suggested change:</b> ${escapeHtml(item.recommended_modification)}</p></div>`).join("") : '<p>No similar clauses in your saved library yet. Future reviews will build this private memory.</p>'}</article>
      <article class="result-card"><h3>Outcome scenarios</h3>${scenarios.length ? scenarios.map((item) => `<div class="risk"><strong>${escapeHtml(item.scenario)} case <span class="severity">${Math.round((Number(item.dispute_probability) || 0) * 100)}% dispute chance</span></strong><p>${escapeHtml(item.key_trigger)} Prevention: ${escapeHtml(item.prevention)}</p></div>`).join("") : '<p>Scenario analysis is unavailable for this review.</p>'}</article>
      <article class="result-card"><h3>Ask about this contract</h3><p id="chat-answer" class="chat-answer">Ask a follow-up using your saved review and related clauses.</p><div class="chat-row"><input id="chat-question" placeholder="What should I negotiate first?" maxlength="600"><button id="chat-send" class="button button-dark">Ask</button></div></article>
      <article class="result-card"><h3>Negotiation draft</h3><p>${escapeHtml(analysis.negotiation_email || "No negotiation draft was generated.")}</p></article>
    </div>`;
  $("#new-review").addEventListener("click", () => { result.classList.add("hidden"); $("#review").scrollIntoView({ behavior: "smooth" }); });
  $("#report-button").addEventListener("click", downloadReport);
  $("#chat-send").addEventListener("click", askQuestion);
  $("#chat-question").addEventListener("keydown", (event) => { if (event.key === "Enter") askQuestion(); });
}

async function downloadReport() {
  const form = new FormData();
  form.append("score", currentAnalysis.score); form.append("risks", JSON.stringify(currentAnalysis.risks || []));
  form.append("explanation", currentAnalysis.explanation || ""); form.append("email", $("#user-label").textContent);
  try {
    const response = await fetch(`${API}/download-report`, { method: "POST", headers: headers(), body: form });
    if (!response.ok) throw new Error("Could not create report.");
    const url = URL.createObjectURL(await response.blob()); const link = document.createElement("a"); link.href = url; link.download = "contractiq-report.pdf"; link.click(); URL.revokeObjectURL(url);
  } catch (error) { toast(error.message); }
}

async function askQuestion() {
  const question = $("#chat-question").value.trim(); if (!question || !currentAnalysis) return;
  const output = $("#chat-answer"); output.textContent = "Looking through your review and clause library…";
  try { const answer = await api("/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ question, analysis: currentAnalysis, user_explanation: $("#expectations").value }) }); output.textContent = answer.answer; }
  catch (error) { output.textContent = error.message; }
}

$("#search-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const query = $("#search-query").value.trim();
  const results = $("#search-results");
  if (!token) { results.innerHTML = '<div class="empty-state"><p>Sign in to search your private contract library.</p></div>'; openAuth("login"); return; }
  results.innerHTML = '<div class="empty-state"><p>Searching saved clauses…</p></div>';
  try {
    const data = await api(`/search?q=${encodeURIComponent(query)}`);
    results.innerHTML = data.results.length ? data.results.map((item) => `<article class="search-result"><div class="result-top"><span class="tag">${escapeHtml(item.clause_type)}</span><span class="match">${escapeHtml(item.file_name)} · ${escapeHtml(item.risk_level)}</span></div><p>${escapeHtml(item.text)}</p><small>Recommendation: ${escapeHtml(item.recommendation)}</small></article>`).join("") : '<div class="empty-state"><span>⌕</span><p>No saved clauses matched. Try a broader phrase, or analyze another contract first.</p></div>';
  } catch (error) { results.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`; }
});

async function showHistory() {
  $("#library").scrollIntoView({ behavior: "smooth", block: "center" });
  if (!token) { openAuth("login"); return; }
  const results = $("#search-results"); results.innerHTML = '<div class="empty-state"><p>Loading saved reviews…</p></div>';
  try {
    const items = await api("/history");
    results.innerHTML = items.length ? items.map((item) => `<article class="search-result history-entry"><div class="result-top"><button class="text-button load-history" data-id="${escapeHtml(item.id)}">${escapeHtml(item.file_name)}</button><span class="match">Score ${item.score}/100</span></div><p>${escapeHtml(item.summary)}</p><small>${item.created_at ? new Date(item.created_at).toLocaleString() : "Saved review"} · <button class="text-button delete-history" data-id="${escapeHtml(item.id)}">Delete</button></small></article>`).join("") : '<div class="empty-state"><p>Your saved reviews will appear here.</p></div>';
    results.querySelectorAll(".load-history").forEach((button) => button.addEventListener("click", async () => {
      try { const saved = await api(`/history/${encodeURIComponent(button.dataset.id)}`); currentAnalysis = saved.analysis; renderAnalysis(saved.analysis, saved.file_name); $("#results").scrollIntoView({ behavior: "smooth" }); }
      catch (error) { toast(error.message); }
    }));
    results.querySelectorAll(".delete-history").forEach((button) => button.addEventListener("click", async () => {
      try { await api(`/history/${encodeURIComponent(button.dataset.id)}`, { method: "DELETE" }); await showHistory(); await refreshCount(); toast("Saved review deleted."); }
      catch (error) { toast(error.message); }
    }));
  } catch (error) { results.innerHTML = `<div class="empty-state"><p>${escapeHtml(error.message)}</p></div>`; }
}

$("#history-button").addEventListener("click", showHistory);
async function initialize() {
  if (!token) { setSession(null); return; }
  try { const user = await api("/auth/me"); setSession(user); }
  catch { token = ""; localStorage.removeItem(TOKEN_KEY); setSession(null); }
}
initialize();
