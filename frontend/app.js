/**
 * app.js — ArchAI System Design Generator (v2)
 * Full interactive frontend for the 5-agent FastAPI backend.
 */

'use strict';

// ─── Config ───────────────────────────────────────────────────────────────────
const API_BASE = window.location.origin;

const PIPELINE_STEPS = [
  { id: 'planner',      label: 'Planner Agent',      pct: 20 },
  { id: 'architecture', label: 'Architecture Agent',  pct: 40 },
  { id: 'database',     label: 'Database Agent',      pct: 60 },
  { id: 'scaling',      label: 'Scaling Agent',       pct: 80 },
  { id: 'critic',       label: 'Critic Agent',        pct: 100 },
];

const COMPONENT_ICONS = {
  gateway: '🚪', api: '🔌', load: '⚖️', balancer: '⚖️',
  cache: '⚡', cdn: '🌐', queue: '📨', kafka: '📨', rabbitmq: '📨',
  auth: '🔐', user: '👤', video: '🎬', stream: '📺',
  database: '🗄️', mongo: '🍃', redis: '🔴', postgres: '🐘', mysql: '🐬',
  service: '⚙️', worker: '🔧', notification: '🔔', search: '🔍',
  storage: '💾', s3: '☁️', file: '📁', media: '🎥',
  payment: '💳', order: '📦', delivery: '🚚', driver: '🚗',
  default: '🔷'
};

// ─── DOM Refs ────────────────────────────────────────────────────────────────
const form           = document.getElementById('design-form');
const promptInput    = document.getElementById('prompt-input');
const charCounter    = document.getElementById('char-counter');
const submitBtn      = document.getElementById('submit-btn');
const progressSec    = document.getElementById('progress-section');
const progressBar    = document.getElementById('progress-bar');
const progressTrack  = document.getElementById('progress-track');
const progressSub    = document.getElementById('progress-subtitle');
const progressTimerLabel = document.getElementById('progress-timer-label');
const errorSec       = document.getElementById('error-section');
const errorBody      = document.getElementById('error-body');
const errorRetry     = document.getElementById('error-retry');
const errorDismiss   = document.getElementById('error-dismiss');
const resultsSec     = document.getElementById('results-section');
const tabs           = document.querySelectorAll('.tab');
const pipelineAgents = document.querySelectorAll('.pipeline-agent');
const toastContainer = document.getElementById('toast-container');
const themeToggle    = document.getElementById('theme-toggle');
const healthDot      = document.getElementById('health-dot');
const historySearch  = document.getElementById('history-search');

// ─── State ───────────────────────────────────────────────────────────────────
let lastResponse = null;
let stepTimer    = null;
let timerInterval = null;
let timerSeconds  = 0;
let historyData   = [];
let currentTheme  = localStorage.getItem('archai-theme') || 'dark';

// Diagram state
let diagramZoom   = 1;
const ZOOM_MIN    = 0.25;
const ZOOM_MAX    = 4.0;
const ZOOM_STEP   = 0.2;
let fsZoom        = 1;  // fullscreen zoom


// ─── Mermaid Init ────────────────────────────────────────────────────────────
mermaid.initialize({
  startOnLoad: false,
  theme: 'dark',
  themeVariables: {
    primaryColor: '#1a1f35',
    primaryTextColor: '#e8eaf6',
    primaryBorderColor: '#6378ff',
    lineColor: '#6378ff',
    secondaryColor: '#161b2d',
    tertiaryColor: '#10141f',
    edgeLabelBackground: '#10141f',
    titleColor: '#6378ff',
    clusterBkg: '#131826',
  },
  flowchart: { curve: 'basis', padding: 20, useMaxWidth: true },
});

// ─── Theme ───────────────────────────────────────────────────────────────────
function applyTheme(theme) {
  currentTheme = theme;
  document.documentElement.setAttribute('data-theme', theme);
  document.getElementById('theme-toggle').querySelector('.theme-icon').textContent =
    theme === 'dark' ? '🌙' : '☀️';
  localStorage.setItem('archai-theme', theme);

  // Re-init mermaid for light vs dark
  mermaid.initialize({
    startOnLoad: false,
    theme: theme === 'dark' ? 'dark' : 'default',
    flowchart: { curve: 'basis', padding: 20, useMaxWidth: true },
  });
}

applyTheme(currentTheme);

themeToggle.addEventListener('click', () => {
  applyTheme(currentTheme === 'dark' ? 'light' : 'dark');
  if (lastResponse?.mermaid_diagram) renderMermaid(lastResponse.mermaid_diagram);
});

// ─── Health Check ─────────────────────────────────────────────────────────────
async function checkHealth() {
  try {
    const res = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(5000) });
    const data = await res.json();
    if (res.ok) {
      healthDot.className = 'health-dot ok';
      healthDot.title = `Backend ✓ | DB: ${data.mongodb} | Model: ${data.model}`;
    } else {
      healthDot.className = 'health-dot fail';
      healthDot.title = 'Backend unhealthy';
    }
  } catch {
    healthDot.className = 'health-dot fail';
    healthDot.title = 'Cannot reach backend';
  }
}
checkHealth();
setInterval(checkHealth, 30000);

// ─── Toast Notifications ──────────────────────────────────────────────────────
function showToast(message, type = 'info', duration = 3000) {
  const icons = { success: '✅', error: '❌', info: '💡', warning: '⚠️' };
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.innerHTML = `<span>${icons[type] || '💡'}</span><span>${message}</span>`;
  toastContainer.appendChild(toast);
  setTimeout(() => toast.remove(), duration);
}

// ─── Character Counter ─────────────────────────────────────────────────────────
promptInput.addEventListener('input', () => {
  const len = promptInput.value.length;
  charCounter.textContent = `${len}/500`;
  charCounter.classList.toggle('warn', len > 400);
});

// ─── Quick Chips ──────────────────────────────────────────────────────────────
document.querySelectorAll('.quick-chip').forEach(chip => {
  chip.addEventListener('click', () => {
    promptInput.value = chip.dataset.prompt;
    charCounter.textContent = `${chip.dataset.prompt.length}/500`;
    promptInput.focus();
  });
});

// ─── Form Submit ──────────────────────────────────────────────────────────────
form.addEventListener('submit', async (e) => {
  e.preventDefault();
  const prompt = promptInput.value.trim();
  if (!prompt) {
    showToast('Please enter a system to design', 'warning');
    return;
  }
  const mode = document.querySelector('input[name="mode"]:checked')?.value || 'standard';
  showProgress();
  try {
    const response = await runDesignPipeline(prompt, mode);
    lastResponse = response;
    showResults(response);
    showToast('Design generated successfully!', 'success');
  } catch (err) {
    showError(err.message || 'Unknown error. Check that the backend is running.');
    showToast('Pipeline failed — see error below', 'error');
  }
});

// ─── API Call ────────────────────────────────────────────────────────────────
async function runDesignPipeline(prompt, mode) {
  animateProgressSteps();
  const res = await fetch(`${API_BASE}/design`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ prompt, mode }),
  });
  clearTimeout(stepTimer);
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `HTTP ${res.status}: ${res.statusText}`);
  }
  return res.json();
}

// ─── Progress Animation ───────────────────────────────────────────────────────
function animateProgressSteps() {
  let current = 0;
  function tick() {
    if (current >= PIPELINE_STEPS.length) return;
    const step = PIPELINE_STEPS[current];

    if (current > 0) {
      const prev = PIPELINE_STEPS[current - 1];
      markStepDone(prev.id);
    }

    markStepActive(step.id);
    progressBar.style.width = `${step.pct}%`;
    progressTrack.setAttribute('aria-valuenow', step.pct);
    progressSub.textContent = `${step.label} is processing…`;
    current++;
    if (current < PIPELINE_STEPS.length) stepTimer = setTimeout(tick, 5500);
  }
  tick();
}

function markStepActive(id) {
  const stepEl  = document.getElementById(`step-${id}`);
  const agentEl = document.getElementById(`agent-${id}`);
  if (stepEl)  { stepEl.classList.remove('done'); stepEl.classList.add('active'); stepEl.querySelector('.step-status').textContent = 'Running…'; }
  if (agentEl) { agentEl.classList.remove('done'); agentEl.classList.add('active'); }
}

function markStepDone(id) {
  const stepEl  = document.getElementById(`step-${id}`);
  const agentEl = document.getElementById(`agent-${id}`);
  if (stepEl)  { stepEl.classList.remove('active'); stepEl.classList.add('done'); stepEl.querySelector('.step-status').textContent = '✓ Done'; }
  if (agentEl) { agentEl.classList.remove('active'); agentEl.classList.add('done'); }
}

function finalizeProgress() {
  PIPELINE_STEPS.forEach(s => markStepDone(s.id));
  progressBar.style.width = '100%';
  progressTrack.setAttribute('aria-valuenow', 100);
  progressSub.textContent = 'All agents complete ✓';
}

// ─── Timer ───────────────────────────────────────────────────────────────────
function startTimer() {
  timerSeconds = 0;
  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    timerSeconds++;
    progressTimerLabel.textContent = `${timerSeconds}s`;
  }, 1000);
}

function stopTimer() {
  clearInterval(timerInterval);
}

// ─── UI State ─────────────────────────────────────────────────────────────────
function showProgress() {
  setSubmitLoading(true);
  hide(errorSec); hide(resultsSec); show(progressSec);
  progressBar.style.width = '0%';
  progressTrack.setAttribute('aria-valuenow', 0);
  progressTimerLabel.textContent = '0s';
  PIPELINE_STEPS.forEach(s => {
    const el = document.getElementById(`step-${s.id}`);
    if (el) { el.classList.remove('active', 'done'); el.querySelector('.step-status').textContent = 'Waiting'; }
  });
  pipelineAgents.forEach(a => a.classList.remove('active', 'done'));
  startTimer();
}

function showResults(data) {
  finalizeProgress();
  stopTimer();
  setTimeout(() => {
    hide(progressSec);
    setSubmitLoading(false);
    populateResults(data);
    show(resultsSec);
    resultsSec.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, 700);
}

function showError(msg) {
  clearTimeout(stepTimer); stopTimer();
  hide(progressSec);
  setSubmitLoading(false);
  errorBody.textContent = msg;
  show(errorSec);
  errorSec.scrollIntoView({ behavior: 'smooth' });
}

function setSubmitLoading(loading) {
  submitBtn.disabled = loading;
  submitBtn.classList.toggle('loading', loading);
}

function show(el) { if (el) el.hidden = false; }
function hide(el) { if (el) el.hidden = true; }

// ─── Retry / Dismiss ─────────────────────────────────────────────────────────
errorRetry?.addEventListener('click', () => { hide(errorSec); form.requestSubmit(); });
errorDismiss?.addEventListener('click', () => hide(errorSec));

// ─── Populate results ─────────────────────────────────────────────────────────
function populateResults(data) {
  // Title bar
  document.getElementById('results-title').textContent = data.title || 'System Design';
  document.getElementById('meta-prompt').textContent = `"${data.prompt}"`;
  document.getElementById('badge-mode').textContent  = `Mode: ${data.mode}`;
  document.getElementById('badge-model').textContent = `🤖 ${data.metadata?.model || 'N/A'}`;
  document.getElementById('badge-time').textContent  = `⏱ ${data.metadata?.total_latency_seconds}s`;

  // MongoDB badge
  const badgeMongo = document.getElementById('badge-mongo');
  if (data.mongo_id) {
    badgeMongo.textContent = `📦 Saved: …${data.mongo_id.slice(-6)}`;
    badgeMongo.hidden = false;
    badgeMongo.title = `Full ID: ${data.mongo_id} (click to copy)`;
    badgeMongo.onclick = () => {
      navigator.clipboard.writeText(data.mongo_id);
      const orig = badgeMongo.textContent;
      badgeMongo.textContent = '✓ Copied!';
      setTimeout(() => (badgeMongo.textContent = orig), 1500);
    };
  } else {
    badgeMongo.hidden = true;
  }

  // ── Plan Tab: Component Cards ─────────────────────────────────
  const components = data.architecture?.components || [];
  const planGrid = document.getElementById('plan-content');
  planGrid.innerHTML = '';
  if (components.length) {
    components.forEach((c, i) => {
      const icon = getComponentIcon(c.name);
      const card = document.createElement('div');
      card.className = 'component-card';
      card.style.animationDelay = `${i * 0.05}s`;
      card.innerHTML = `
        <div class="component-icon">${icon}</div>
        <div class="component-name">${escHtml(c.name)}</div>
        <div class="component-desc">${escHtml(c.description)}</div>
      `;
      planGrid.appendChild(card);
    });
  } else {
    planGrid.innerHTML = '<p class="empty-state">No components generated.</p>';
  }

  // ── Architecture Tab ──────────────────────────────────────────
  const archMd = data.architecture?.overview
    ? `## Architecture Overview\n\n${data.architecture.overview}`
    : '*No architecture generated.*';
  setMarkdown('architecture-content', archMd);

  // ── Database Tab ──────────────────────────────────────────────
  const db = data.database || {};
  const collections = db.tables_or_collections || [];
  const dbTypeBadge = document.getElementById('db-type-badge');
  dbTypeBadge.textContent = db.type || 'Database';

  const dbGrid = document.getElementById('database-content');
  dbGrid.innerHTML = '';
  if (collections.length) {
    collections.forEach((col, i) => {
      const card = document.createElement('details');
      card.className = 'schema-card';
      card.open = i < 3; // auto-open first 3
      card.style.animationDelay = `${i * 0.05}s`;

      const fields = col.fields || [];
      const fieldHTML = fields.map(f => {
        let cls = 'field-tag';
        if (f.toUpperCase().includes('INDEX') || f.toUpperCase().includes('PARTITION')) cls += ' index';
        if (f.toUpperCase().includes('PRIMARY') || f.toUpperCase().includes('_ID') || f.toUpperCase().includes('UUID')) cls += ' pk';
        return `<span class="${cls}">${escHtml(f)}</span>`;
      }).join('');

      card.innerHTML = `
        <summary class="schema-header">
          <span class="schema-icon">🗃️</span>
          <span class="schema-name">${escHtml(col.name)}</span>
          <span style="font-size:11px;color:var(--text-faint)">${fields.length} fields</span>
          <span class="schema-toggle">›</span>
        </summary>
        <div class="schema-fields">${fieldHTML || '<span class="field-tag">No fields specified</span>'}</div>
      `;
      dbGrid.appendChild(card);
    });
  } else {
    dbGrid.innerHTML = '<p class="empty-state">No database schema generated.</p>';
  }

  // ── Scaling Tab ───────────────────────────────────────────────
  const methods = data.scaling?.methods || [];
  const scalingGrid = document.getElementById('scaling-content');
  scalingGrid.innerHTML = '';
  if (methods.length) {
    methods.forEach((m, i) => {
      const item = document.createElement('div');
      item.className = 'scaling-item';
      item.style.animationDelay = `${i * 0.04}s`;
      item.innerHTML = `
        <span class="scaling-num">${String(i + 1).padStart(2, '0')}</span>
        <span class="scaling-text">${escHtml(m)}</span>
      `;
      scalingGrid.appendChild(item);
    });
  } else {
    scalingGrid.innerHTML = '<p class="empty-state">No scaling methods generated.</p>';
  }

  // ── Review Tab ────────────────────────────────────────────────
  const tradeoffs   = data.tradeoffs   || [];
  const improvements = data.improvements || [];
  const reviewEl = document.getElementById('review-content');
  reviewEl.innerHTML = `
    <div class="review-columns">
      <div class="review-card">
        <div class="review-card-header tradeoffs">⚠️ Trade-offs (${tradeoffs.length})</div>
        <ul class="review-list">
          ${tradeoffs.length
            ? tradeoffs.map((t, i) => `
                <li class="review-item" style="animation-delay:${i*0.05}s">
                  <span class="review-bullet warn">⚡</span>
                  <span>${escHtml(t)}</span>
                </li>`).join('')
            : '<li class="review-item"><span class="review-bullet warn">—</span><span style="color:var(--text-faint)">None provided</span></li>'}
        </ul>
      </div>
      <div class="review-card">
        <div class="review-card-header improvements">✅ Improvements (${improvements.length})</div>
        <ul class="review-list">
          ${improvements.length
            ? improvements.map((m, i) => `
                <li class="review-item" style="animation-delay:${i*0.05}s">
                  <span class="review-bullet ok">🚀</span>
                  <span>${escHtml(m)}</span>
                </li>`).join('')
            : '<li class="review-item"><span class="review-bullet ok">—</span><span style="color:var(--text-faint)">None provided</span></li>'}
        </ul>
      </div>
    </div>
  `;

  // ── Diagram Tab ───────────────────────────────────────────────
  if (data.mermaid_diagram) {
    document.getElementById('diagram-raw').textContent = data.mermaid_diagram;
    renderMermaid(data.mermaid_diagram);
  } else {
    document.getElementById('diagram-container').innerHTML =
      '<p style="color:var(--text-muted);text-align:center">No diagram generated.</p>';
  }

  switchTab('plan');
}

// ─── Helper: Get Component Icon ───────────────────────────────────────────────
function getComponentIcon(name) {
  const lower = (name || '').toLowerCase();
  for (const [key, icon] of Object.entries(COMPONENT_ICONS)) {
    if (lower.includes(key)) return icon;
  }
  return COMPONENT_ICONS.default;
}

// ─── Helper: Markdown ─────────────────────────────────────────────────────────
function setMarkdown(targetId, mdText) {
  const el = document.getElementById(targetId);
  if (!el) return;
  el.innerHTML = marked.parse(mdText);
  el.className = el.className.includes('markdown-body') ? el.className : el.className + ' markdown-body';
}

// ─── Helper: Escape HTML ──────────────────────────────────────────────────────
function escHtml(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

// ─── Mermaid Render ───────────────────────────────────────────────────────────
async function renderMermaid(code) {
  const container = document.getElementById('diagram-container');
  const inner     = document.getElementById('diagram-inner');
  const mermaidEl = document.getElementById('mermaid-diagram');
  if (!container || !mermaidEl) return;

  // Reset zoom when re-rendering
  diagramZoom = 1;
  updateZoomLabel();

  // Restore structure if it was replaced
  if (!inner || !container.contains(inner)) {
    container.innerHTML = '<div class="diagram-inner" id="diagram-inner"><div class="mermaid" id="mermaid-diagram"></div></div>';
  }

  const innerEl   = document.getElementById('diagram-inner');
  const mermaidDiv = document.getElementById('mermaid-diagram');

  const t0 = performance.now();
  try {
    mermaidDiv.removeAttribute('data-processed');
    mermaidDiv.textContent = code;
    await mermaid.run({ nodes: [mermaidDiv] });

    const elapsed = Math.round(performance.now() - t0);
    updateDiagramInfoBar(code, elapsed);

    // Update source badge
    const lineCount = code.trim().split('\n').length;
    const badge = document.getElementById('source-line-count');
    if (badge) badge.textContent = `${lineCount} lines`;

    // Show the prominent download bar now that a diagram is rendered
    const downloadBar = document.getElementById('diagram-download-bar');
    if (downloadBar) downloadBar.hidden = false;



  } catch (err) {
    container.innerHTML = `
      <div style="text-align:center;color:var(--text-muted);padding:40px 20px">
        <div style="font-size:32px;margin-bottom:12px">⚠️</div>
        <p style="font-weight:600;margin-bottom:8px">Diagram render failed</p>
        <p style="font-size:13px;margin-bottom:16px">${escHtml(err.message || 'Unknown render error')}</p>
        <a href="https://mermaid.live" target="_blank"
           style="color:var(--accent);font-size:13px;font-weight:600">
          Open in Mermaid Live Editor ↗
        </a>
      </div>`;
  }
}

// ─── Diagram Info Bar ─────────────────────────────────────────────────────────
function updateDiagramInfoBar(code, elapsedMs) {
  const infoBar    = document.getElementById('diagram-info-bar');
  const nodeCount  = document.getElementById('diagram-node-count');
  const edgeCount  = document.getElementById('diagram-edge-count');
  const renderTime = document.getElementById('diagram-render-time');
  const diagramType = document.getElementById('diagram-type');

  if (!infoBar) return;

  // Count nodes: lines with [] or () or {} shapes
  const nodes = (code.match(/\b\w+[\[({>]/g) || []).length;
  // Count edges: lines with --> or ---
  const edges = (code.match(/--[->]/g) || []).length;
  // Detect type
  const type = code.trim().startsWith('graph') ? 'Flowchart'
             : code.trim().startsWith('sequenceDiagram') ? 'Sequence Diagram'
             : code.trim().startsWith('classDiagram') ? 'Class Diagram'
             : 'Mermaid Diagram';

  if (nodeCount)  nodeCount.textContent  = `${nodes} nodes`;
  if (edgeCount)  edgeCount.textContent  = `${edges} connections`;
  if (renderTime) renderTime.textContent = `rendered in ${elapsedMs}ms`;
  if (diagramType) diagramType.textContent = type;

  infoBar.hidden = false;
}

// ─── Zoom Controls ────────────────────────────────────────────────────────────
function setDiagramZoom(level) {
  diagramZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, level));
  const inner = document.getElementById('diagram-inner');
  if (inner) inner.style.transform = `scale(${diagramZoom})`;
  updateZoomLabel();
}

function updateZoomLabel() {
  const label = document.getElementById('zoom-level');
  if (label) label.textContent = `${Math.round(diagramZoom * 100)}%`;
}

document.getElementById('zoom-in-btn')?.addEventListener('click', () =>
  setDiagramZoom(diagramZoom + ZOOM_STEP));
document.getElementById('zoom-out-btn')?.addEventListener('click', () =>
  setDiagramZoom(diagramZoom - ZOOM_STEP));
document.getElementById('zoom-reset-btn')?.addEventListener('click', () =>
  setDiagramZoom(1));

// Mouse-wheel zoom on diagram container
document.getElementById('diagram-container')?.addEventListener('wheel', (e) => {
  if (e.ctrlKey || e.metaKey) {
    e.preventDefault();
    setDiagramZoom(diagramZoom + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP));
  }
}, { passive: false });

// ─── Refresh Button ───────────────────────────────────────────────────────────
document.getElementById('refresh-diagram-btn')?.addEventListener('click', () => {
  if (lastResponse?.mermaid_diagram) {
    renderMermaid(lastResponse.mermaid_diagram);
    showToast('Diagram re-rendered', 'info', 1500);
  }
});

// ─── SVG Export ───────────────────────────────────────────────────────────────
/**
 * Exports the rendered Mermaid SVG as a standalone .svg file.
 * Inlines the dark-theme CSS so it looks correct when opened in a browser or Figma.
 */
function exportDiagramSVG() {
  const svgEl = document.querySelector('#diagram-container svg');
  if (!svgEl) { showToast('No diagram rendered yet — switch to the Diagram tab first', 'warning'); return; }

  const btn = document.getElementById('export-svg-btn');

  try {
    // Clone so we don't mutate the live DOM
    const clone = svgEl.cloneNode(true);
    const bbox  = svgEl.getBoundingClientRect();

    // Ensure proper SVG namespace
    clone.setAttribute('xmlns',       'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.setAttribute('width',       bbox.width  || 900);
    clone.setAttribute('height',      bbox.height || 600);

    // Inject stand-alone CSS so the file looks right when opened externally
    const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    styleEl.textContent = getDiagramInlineStyles();
    clone.insertBefore(styleEl, clone.firstChild);

    // Serialize and download
    const svgStr = new XMLSerializer().serializeToString(clone);
    const blob   = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    downloadBlob(blob, `${getExportFilename()}.svg`);

    showToast('SVG exported successfully!', 'success');
    flashExportBtn(btn, '✓ SVG Saved!');
  } catch (err) {
    showToast(`SVG export failed: ${err.message}`, 'error');
  }
}

// ─── PNG Export ───────────────────────────────────────────────────────────────
/**
 * Renders the SVG onto an HTML Canvas at 2× pixel density for a crisp PNG.
 * Background is filled with the dark card colour so it matches the UI.
 */
async function exportDiagramPNG(scale = 2) {
  const svgEl = document.querySelector('#diagram-container svg');
  if (!svgEl) { showToast('No diagram rendered yet — switch to the Diagram tab first', 'warning'); return; }

  const btn = document.getElementById('export-png-btn');
  btn.disabled = true;
  flashExportBtn(btn, '⏳ Generating…');

  try {
    const bbox   = svgEl.getBoundingClientRect();
    const width  = Math.max(bbox.width,  600);
    const height = Math.max(bbox.height, 400);

    // Clone + add inline styles + namespace
    const clone = svgEl.cloneNode(true);
    clone.setAttribute('xmlns',       'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.setAttribute('width',  width);
    clone.setAttribute('height', height);

    const styleEl = document.createElementNS('http://www.w3.org/2000/svg', 'style');
    styleEl.textContent = getDiagramInlineStyles();
    clone.insertBefore(styleEl, clone.firstChild);

    // Serialize the SVG to a data URL
    const svgStr  = new XMLSerializer().serializeToString(clone);
    const svgBlob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
    const svgUrl  = URL.createObjectURL(svgBlob);

    // Draw SVG into Canvas
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width  = width  * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext('2d');

      // Dark background — matches --bg-card
      ctx.fillStyle = currentTheme === 'dark' ? '#0d1120' : '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Scale up for high-DPI
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(pngBlob => {
        downloadBlob(pngBlob, `${getExportFilename()}.png`);
        URL.revokeObjectURL(svgUrl);
        showToast(`PNG exported at ${scale}× resolution (${canvas.width}×${canvas.height}px)`, 'success');
        btn.disabled = false;
        flashExportBtn(btn, '✓ PNG Saved!');
      }, 'image/png');
    };
    img.onerror = () => {
      URL.revokeObjectURL(svgUrl);
      showToast('PNG export failed — try SVG instead', 'error');
      btn.disabled = false;
      flashExportBtn(btn, '🖼️ PNG');
    };
    img.src = svgUrl;

  } catch (err) {
    showToast(`PNG export failed: ${err.message}`, 'error');
    btn.disabled = false;
  }
}

// ─── PDF Export ───────────────────────────────────────────────────────────────
/**
 * Opens a new browser tab with a print-ready HTML page containing:
 *  - Full design title and prompt
 *  - The rendered SVG diagram (embedded inline)
 *  - Metadata: model, mode, latency, date
 *  - Mermaid source code block
 * The browser's native Print → "Save as PDF" produces the final PDF.
 */
function exportDiagramPDF() {
  const svgEl = document.querySelector('#diagram-container svg');
  if (!svgEl) { showToast('No diagram rendered yet — switch to the Diagram tab first', 'warning'); return; }

  const d     = lastResponse || {};
  const title = d.title || 'Architecture Diagram';
  const svgStr = new XMLSerializer().serializeToString(svgEl);
  const mermaidSrc = (d.mermaid_diagram || '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const date   = new Date().toLocaleDateString('en-US', { year:'numeric', month:'long', day:'numeric' });
  const comps  = (d.architecture?.components || []).map(c => `<li><strong>${c.name}</strong>: ${c.description}</li>`).join('');
  const methods = (d.scaling?.methods || []).slice(0,6).map(m => `<li>${m}</li>`).join('');

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>${title} — Architecture Diagram</title>
  <style>
    @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=JetBrains+Mono:wght@400;500&display=swap');
    *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: 'Inter', system-ui, sans-serif;
      font-size: 12px; line-height: 1.65;
      color: #1a1d2e; background: #fff;
      padding: 0;
    }
    /* ── Cover Header ── */
    .cover {
      padding: 32px 40px 24px;
      background: linear-gradient(135deg, #0d1120, #1a1f35);
      color: #fff;
    }
    .cover-eyebrow {
      font-size: 10px; font-weight: 700; letter-spacing: 2px;
      text-transform: uppercase; color: #6378ff; margin-bottom: 10px;
    }
    .cover-title {
      font-size: 28px; font-weight: 800; letter-spacing: -0.5px;
      margin-bottom: 8px;
    }
    .cover-prompt {
      font-size: 13px; color: rgba(255,255,255,0.55); font-style: italic;
      margin-bottom: 20px;
    }
    .cover-meta {
      display: flex; gap: 20px; flex-wrap: wrap;
    }
    .meta-chip {
      font-size: 11px; font-weight: 600;
      background: rgba(99,120,255,0.15); color: #a0b0ff;
      border: 1px solid rgba(99,120,255,0.25);
      padding: 3px 12px; border-radius: 20px;
    }
    /* ── Diagram Section ── */
    .section { padding: 28px 40px; }
    .section-title {
      font-size: 15px; font-weight: 700; color: #1a1d2e;
      margin-bottom: 16px; padding-bottom: 10px;
      border-bottom: 2px solid #e8eaf6;
    }
    .diagram-wrap {
      background: #f5f7ff; border: 1px solid #dde0f5;
      border-radius: 12px; padding: 24px;
      text-align: center; overflow: hidden;
    }
    .diagram-wrap svg {
      max-width: 100%; height: auto;
      /* Force light SVG colours */
      filter: invert(1) hue-rotate(180deg);
    }
    /* ── Info Grid ── */
    .info-grid {
      display: grid; grid-template-columns: 1fr 1fr;
      gap: 20px; margin-top: 0;
    }
    .info-card {
      background: #f9faff; border: 1px solid #e4e7f8;
      border-radius: 10px; padding: 16px;
    }
    .info-card-title {
      font-size: 11px; font-weight: 700; letter-spacing: 1px;
      text-transform: uppercase; color: #6378ff; margin-bottom: 10px;
    }
    .info-card ul { padding-left: 16px; }
    .info-card li { font-size: 12px; color: #444; margin-bottom: 5px; }
    /* ── Source Block ── */
    .source-block {
      background: #1a1d2e; border-radius: 8px;
      padding: 16px 20px; overflow: auto;
    }
    .source-block pre {
      font-family: 'JetBrains Mono', monospace;
      font-size: 11px; color: #a0e0d8; white-space: pre; line-height: 1.6;
    }
    /* ── Footer ── */
    .pdf-footer {
      padding: 14px 40px;
      border-top: 1px solid #e8eaf6;
      display: flex; align-items: center; justify-content: space-between;
      font-size: 10px; color: #9aa3bc;
    }
    /* ── Print ── */
    @media print {
      body { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .cover { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .no-print { display: none !important; }
      .section { page-break-inside: avoid; }
    }
  </style>
</head>
<body>

  <!-- Print button (hidden when printing) -->
  <div class="no-print" style="padding:10px 40px;background:#f0f2fc;border-bottom:1px solid #dde0f5;display:flex;align-items:center;justify-content:space-between">
    <span style="font-size:13px;color:#5a627a">📄 Print or save as PDF using your browser's print dialog</span>
    <button onclick="window.print()" style="padding:8px 20px;background:#6378ff;color:#fff;border:none;border-radius:8px;font-weight:700;cursor:pointer;font-size:13px">
      🖨️ Print / Save as PDF
    </button>
  </div>

  <!-- Cover -->
  <div class="cover">
    <div class="cover-eyebrow">ArchAI — System Design Generator</div>
    <div class="cover-title">${escHtmlPdf(title)}</div>
    <div class="cover-prompt">"${escHtmlPdf(d.prompt || '')}"</div>
    <div class="cover-meta">
      <span class="meta-chip">Mode: ${escHtmlPdf(d.mode || 'standard')}</span>
      <span class="meta-chip">Model: ${escHtmlPdf(d.metadata?.model || 'N/A')}</span>
      <span class="meta-chip">Latency: ${d.metadata?.total_latency_seconds || '—'}s</span>
      <span class="meta-chip">Generated: ${date}</span>
    </div>
  </div>

  <!-- Diagram -->
  <div class="section">
    <div class="section-title">📊 Architecture Diagram</div>
    <div class="diagram-wrap">${svgStr}</div>
  </div>

  <!-- Info Grid -->
  ${(comps || methods) ? `
  <div class="section" style="padding-top:0">
    <div class="section-title">📋 Design Summary</div>
    <div class="info-grid">
      ${comps ? `<div class="info-card"><div class="info-card-title">System Components</div><ul>${comps}</ul></div>` : ''}
      ${methods ? `<div class="info-card"><div class="info-card-title">Scaling Strategy (Top 6)</div><ul>${methods}</ul></div>` : ''}
    </div>
  </div>` : ''}

  <!-- Mermaid Source -->
  ${mermaidSrc ? `
  <div class="section">
    <div class="section-title">💻 Mermaid Source Code</div>
    <div class="source-block"><pre>${mermaidSrc}</pre></div>
  </div>` : ''}

  <!-- Footer -->
  <div class="pdf-footer">
    <span>Generated by <strong>ArchAI</strong> — AI System Design Generator</span>
    <span>${date}</span>
  </div>

  <script>
    // Auto-open print dialog
    window.addEventListener('load', () => setTimeout(() => window.print(), 600));
  </script>
</body>
</html>`;

  const win = window.open('', '_blank');
  if (!win) {
    showToast('Popup blocked — allow popups for this site and try again', 'warning');
    return;
  }
  win.document.write(html);
  win.document.close();
  win.focus();
  showToast('Print-ready PDF page opened — use "Save as PDF" in the print dialog', 'info', 4000);
}

// Helper for PDF HTML escaping (separate from SVG escaping)
function escHtmlPdf(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    .replace(/"/g,'&quot;').replace(/'/g,'&#039;');
}

// ─── Inline SVG Styles (for standalone SVG / PNG export) ─────────────────────
/**
 * Returns CSS that makes the exported SVG look correct in dark mode
 * when opened as a standalone file (browser/Figma/etc).
 */
function getDiagramInlineStyles() {
  const dark = currentTheme === 'dark';
  return `
    :root {
      --bg: ${dark ? '#0d1120' : '#ffffff'};
      --text: ${dark ? '#e8eaf6' : '#1a1d2e'};
      --border: ${dark ? 'rgba(99,120,255,0.2)' : 'rgba(80,100,220,0.2)'};
    }
    rect, polygon { fill: ${dark ? '#131826' : '#f5f7ff'}; }
    .node rect, .node polygon, .node circle, .node ellipse {
      fill: ${dark ? '#1a2035' : '#eef0fb'} !important;
      stroke: ${dark ? '#6378ff' : '#8090ee'} !important;
    }
    .edgePath .path { stroke: ${dark ? '#6378ff' : '#6378ff'} !important; }
    text { fill: ${dark ? '#e8eaf6' : '#1a1d2e'} !important; font-family: Inter, system-ui, sans-serif; }
    .label { color: ${dark ? '#e8eaf6' : '#1a1d2e'}; }
    .cluster rect { fill: ${dark ? '#0d1120' : '#f0f2fc'} !important; stroke: ${dark ? 'rgba(99,120,255,0.25)' : 'rgba(80,100,220,0.25)'} !important; }
  `;
}

// ─── Filename Helper ──────────────────────────────────────────────────────────
function getExportFilename() {
  const title = lastResponse?.title || 'architecture-diagram';
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

// ─── Download Helper ──────────────────────────────────────────────────────────
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ─── Flash Button Helper ──────────────────────────────────────────────────────
function flashExportBtn(btn, msg) {
  if (!btn) return;
  const originalHTML = btn.innerHTML;
  btn.innerHTML = `<span>${msg}</span>`;
  btn.disabled = true;
  setTimeout(() => {
    btn.innerHTML = originalHTML;
    btn.disabled = false;
  }, 2200);
}

// ─── Wire Export Buttons ──────────────────────────────────────────────────────
document.getElementById('export-svg-btn')?.addEventListener('click', exportDiagramSVG);
document.getElementById('export-png-btn')?.addEventListener('click', () => exportDiagramPNG(2));
document.getElementById('export-pdf-btn')?.addEventListener('click', exportDiagramPDF);

// ─── Fullscreen Diagram ───────────────────────────────────────────────────────
/**
 * Clones the rendered SVG into a fullscreen overlay with its own zoom controls.
 * Keyboard: Esc = close, +/- = zoom, 0 = reset.
 */
function openDiagramFullscreen() {
  const svgEl = document.querySelector('#diagram-container svg');
  if (!svgEl) { showToast('No diagram to view — render one first', 'warning'); return; }

  fsZoom = 1;
  const title = lastResponse?.title || 'Architecture Diagram';
  const clonedSVG = svgEl.cloneNode(true);
  clonedSVG.style.maxWidth  = '100%';
  clonedSVG.style.maxHeight = '80vh';
  clonedSVG.style.height    = 'auto';

  const overlay = document.createElement('div');
  overlay.id        = 'diagram-fullscreen-overlay';
  overlay.className = 'diagram-fullscreen-overlay';
  overlay.innerHTML = `
    <div class="fs-toolbar">
      <div class="fs-title">
        <span>📊 ${escHtml(title)}</span>
        <span class="fs-title-badge">Architecture Diagram</span>
      </div>
      <div class="fs-controls">
        <button class="fs-btn" id="fs-zoom-out">− Zoom Out</button>
        <span class="fs-zoom-info" id="fs-zoom-label">100%</span>
        <button class="fs-btn" id="fs-zoom-in">+ Zoom In</button>
        <button class="fs-btn" id="fs-zoom-reset">⊙ Reset</button>
        <button class="fs-btn" id="fs-export-svg" title="Export this view as SVG">📐 SVG</button>
        <button class="fs-btn" id="fs-export-png" title="Export as PNG">🖼️ PNG</button>
        <button class="fs-close-btn" id="fs-close" title="Close (Esc)">✕</button>
      </div>
    </div>
    <div class="fs-canvas" id="fs-canvas">
      <div class="fs-inner" id="fs-inner"></div>
    </div>
    <div class="fs-footer">
      <span class="fs-hint">
        <kbd>Esc</kbd> Close &nbsp; <kbd>+</kbd> Zoom In &nbsp; <kbd>−</kbd> Zoom Out &nbsp; <kbd>0</kbd> Reset &nbsp; <kbd>Ctrl+Scroll</kbd> Wheel Zoom
      </span>
      <span class="fs-zoom-info" id="fs-zoom-label-2">100%</span>
    </div>
  `;

  document.body.appendChild(overlay);
  document.getElementById('fs-inner').appendChild(clonedSVG);
  document.body.style.overflow = 'hidden';

  function setFsZoom(level) {
    fsZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, level));
    const inner = document.getElementById('fs-inner');
    if (inner) inner.style.transform = `scale(${fsZoom})`;
    const pct = `${Math.round(fsZoom * 100)}%`;
    const l1 = document.getElementById('fs-zoom-label');
    const l2 = document.getElementById('fs-zoom-label-2');
    if (l1) l1.textContent = pct;
    if (l2) l2.textContent = pct;
  }

  function closeFs() {
    overlay.style.animation = 'fsIn 0.15s ease reverse';
    setTimeout(() => {
      overlay.remove();
      document.body.style.overflow = '';
      document.removeEventListener('keydown', fsKeyHandler);
    }, 150);
  }

  function fsKeyHandler(e) {
    if (e.key === 'Escape')       closeFs();
    if (e.key === '+'  || e.key === '=') setFsZoom(fsZoom + ZOOM_STEP);
    if (e.key === '-')            setFsZoom(fsZoom - ZOOM_STEP);
    if (e.key === '0')            setFsZoom(1);
  }

  document.getElementById('fs-close')?.addEventListener('click', closeFs);
  document.getElementById('fs-zoom-in')?.addEventListener('click', () => setFsZoom(fsZoom + ZOOM_STEP));
  document.getElementById('fs-zoom-out')?.addEventListener('click', () => setFsZoom(fsZoom - ZOOM_STEP));
  document.getElementById('fs-zoom-reset')?.addEventListener('click', () => setFsZoom(1));
  document.getElementById('fs-export-svg')?.addEventListener('click', exportDiagramSVG);
  document.getElementById('fs-export-png')?.addEventListener('click', () => exportDiagramPNG(2));

  // Click outside canvas closes
  document.getElementById('fs-canvas')?.addEventListener('click', (e) => {
    if (e.target.id === 'fs-canvas') closeFs();
  });

  // Wheel zoom in fullscreen
  document.getElementById('fs-canvas')?.addEventListener('wheel', (e) => {
    e.preventDefault();
    setFsZoom(fsZoom + (e.deltaY < 0 ? ZOOM_STEP : -ZOOM_STEP));
  }, { passive: false });

  document.addEventListener('keydown', fsKeyHandler);
}

document.getElementById('fullscreen-diagram-btn')?.addEventListener('click', openDiagramFullscreen);

// ─── Tabs ────────────────────────────────────────────────────────────────────
tabs.forEach(tab => tab.addEventListener('click', () => switchTab(tab.dataset.tab)));

function switchTab(name) {
  tabs.forEach(t => {
    const active = t.dataset.tab === name;
    t.classList.toggle('active', active);
    t.setAttribute('aria-selected', active);
  });
  document.querySelectorAll('.tab-panel').forEach(panel => {
    const active = panel.id === `panel-${name}`;
    panel.classList.toggle('active', active);
    panel.hidden = !active;
    if (active && name === 'diagram' && lastResponse?.mermaid_diagram) {
      renderMermaid(lastResponse.mermaid_diagram);
    }
    if (active && name === 'history') loadHistory();
  });
}

// ─── History ──────────────────────────────────────────────────────────────────
async function loadHistory() {
  const historyList = document.getElementById('history-list');
  if (!historyList) return;
  historyList.innerHTML = '<p class="empty-state">Loading…</p>';
  try {
    const res = await fetch(`${API_BASE}/designs?limit=50`);
    const data = await res.json();
    historyData = data.designs || [];
    renderHistory(historyData);
  } catch (e) {
    historyList.innerHTML = `<p class="empty-state" style="color:var(--danger)">Failed to load: ${e.message}</p>`;
  }
}

function renderHistory(designs) {
  const historyList = document.getElementById('history-list');
  if (!designs.length) {
    historyList.innerHTML = '<p class="empty-state">No designs saved yet. Generate one first!</p>';
    return;
  }
  historyList.innerHTML = '';
  designs.forEach((d, i) => {
    const item = document.createElement('div');
    item.className = 'history-item';
    item.style.animationDelay = `${i * 0.04}s`;
    item.setAttribute('role', 'listitem');
    item.innerHTML = `
      <div class="history-title">${escHtml(d.title || d.prompt)}</div>
      <div class="history-meta">
        <span class="history-tag">${escHtml(d.mode || 'standard')}</span>
        <span class="history-tag">${formatDate(d.created_at)}</span>
        <span class="history-id">${d._id}</span>
      </div>
    `;
    item.addEventListener('click', () => loadDesignById(d._id));
    historyList.appendChild(item);
  });
}

// History search filter
historySearch?.addEventListener('input', () => {
  const q = historySearch.value.toLowerCase();
  const filtered = historyData.filter(d =>
    (d.title || d.prompt || '').toLowerCase().includes(q)
    || (d.mode || '').toLowerCase().includes(q)
  );
  renderHistory(filtered);
});

async function loadDesignById(id) {
  showToast('Loading saved design…', 'info');
  try {
    const res = await fetch(`${API_BASE}/designs/${id}`);
    if (!res.ok) throw new Error('Design not found');
    const data = await res.json();
    lastResponse = data;
    showResults(data);
    show(resultsSec);
    resultsSec.scrollIntoView({ behavior: 'smooth' });
    showToast('Design loaded from history', 'success');
  } catch (e) {
    showToast(`Failed to load: ${e.message}`, 'error');
  }
}

function formatDate(iso) {
  if (!iso) return 'Unknown date';
  try { return new Date(iso).toLocaleString(); }
  catch { return iso; }
}

// ─── Copy Buttons ────────────────────────────────────────────────────────────
document.querySelectorAll('.copy-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    const target = document.getElementById(btn.dataset.target);
    if (!target) return;
    const text = target.innerText || target.textContent;
    navigator.clipboard.writeText(text).then(() => {
      const orig = btn.textContent;
      btn.textContent = '✓ Copied!';
      showToast('Copied to clipboard', 'success', 1500);
      setTimeout(() => (btn.textContent = orig), 1800);
    }).catch(() => showToast('Copy failed — check clipboard permissions', 'error'));
  });
});

// ─── Copy JSON ───────────────────────────────────────────────────────────────
document.getElementById('copy-json-btn')?.addEventListener('click', () => {
  if (!lastResponse) return;
  navigator.clipboard.writeText(JSON.stringify(lastResponse, null, 2)).then(() => {
    const btn = document.getElementById('copy-json-btn');
    btn.textContent = '✓ Copied!';
    showToast('Full JSON copied to clipboard', 'success');
    setTimeout(() => (btn.textContent = '📋 JSON'), 1800);
  });
});

// ─── Export Markdown ─────────────────────────────────────────────────────────
document.getElementById('export-md-btn')?.addEventListener('click', () => {
  if (!lastResponse) return;
  const d = lastResponse;
  const components = (d.architecture?.components || [])
    .map(c => `- **${c.name}**: ${c.description}`).join('\n');
  const collections = (d.database?.tables_or_collections || [])
    .map(c => `### ${c.name}\n${(c.fields || []).map(f => `- \`${f}\``).join('\n')}`).join('\n\n');
  const methods = (d.scaling?.methods || []).map((m, i) => `${i+1}. ${m}`).join('\n');
  const tradeoffs = (d.tradeoffs || []).map(t => `- ⚡ ${t}`).join('\n');
  const improvements = (d.improvements || []).map(i => `- 🚀 ${i}`).join('\n');

  const md = `# ${d.title}

> Generated by ArchAI | Mode: ${d.mode} | Model: ${d.metadata?.model || 'N/A'} | Latency: ${d.metadata?.total_latency_seconds}s

## System Components

${components}

## Architecture Overview

${d.architecture?.overview || 'N/A'}

## Database Schema

**Type:** ${d.database?.type || 'N/A'}

${collections}

## Scaling Strategy

${methods}

## Trade-offs

${tradeoffs}

## Future Improvements

${improvements}

${d.mermaid_diagram ? `## Architecture Diagram\n\n\`\`\`mermaid\n${d.mermaid_diagram}\n\`\`\`` : ''}
`;

  const blob = new Blob([md], { type: 'text/markdown' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `${(d.title || 'system-design').replace(/\s+/g, '-').toLowerCase()}.md`;
  a.click();
  showToast('Markdown exported!', 'success');
});

// ─── New Design / Reset ───────────────────────────────────────────────────────
document.getElementById('new-design-btn')?.addEventListener('click', () => {
  hide(resultsSec);
  promptInput.value = '';
  charCounter.textContent = '0/500';
  promptInput.focus();
  window.scrollTo({ top: 0, behavior: 'smooth' });
});

// ─── Keyboard shortcut ────────────────────────────────────────────────────────
document.addEventListener('keydown', (e) => {
  // Ctrl/Cmd + Enter to submit
  if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
    if (!submitBtn.disabled) form.requestSubmit();
  }
  // Escape to dismiss error
  if (e.key === 'Escape') hide(errorSec);
});

// ─── Expose loadHistory globally (called from HTML onclick) ───────────────────
window.loadHistory = loadHistory;

// ═══════════════════════════════════════════════════════════════════════════════
// 📥 DOWNLOAD AS IMAGE — Primary Export Button Engine
// ═══════════════════════════════════════════════════════════════════════════════

/**
 * captureAndDownloadImage()
 * ─────────────────────────
 * Captures the rendered Mermaid diagram as a high-resolution PNG.
 *
 * Strategy (in order of reliability):
 *  1. html2canvas  — screenshots the actual rendered DOM element (most faithful).
 *     Works even when SVG has complex CSS, foreignObject, emoji, etc.
 *  2. SVG → Canvas — serializes SVG and draws it on a canvas (fallback).
 *     Faster but may miss some CSS-dependent styles.
 *
 * The final PNG is stamped with a slim watermark bar:
 *   "ArchAI · <design title> · <date>"
 * which mimics the professional reference-image look.
 */
async function captureAndDownloadImage() {
  const diagramContainer = document.getElementById('diagram-container');
  const svgEl = diagramContainer?.querySelector('svg');

  if (!svgEl) {
    showToast('No diagram rendered — switch to the Diagram tab first', 'warning');
    return;
  }

  const btn = document.getElementById('download-image-btn');
  const origHTML = btn?.innerHTML;

  // ── Loading state ──────────────────────────────────────────────────────
  if (btn) {
    btn.disabled = true;
    btn.classList.add('loading');
    btn.innerHTML = `
      <span class="di-btn-icon">
        <svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.5">
          <circle cx="12" cy="12" r="10" stroke-opacity=".3"/>
          <path d="M12 2a10 10 0 0 1 10 10" stroke-linecap="round">
            <animateTransform attributeName="transform" type="rotate" from="0 12 12" to="360 12 12" dur="0.8s" repeatCount="indefinite"/>
          </path>
        </svg>
      </span>
      <span class="di-btn-text">Capturing diagram…</span>
      <span class="di-btn-badge">PNG · 2×</span>
    `;
  }

  try {
    const title    = lastResponse?.title || 'Architecture Diagram';
    const filename = getExportFilename();
    const scale    = 2; // 2× retina

    // ── Method 1: html2canvas (most reliable, full DOM screenshot) ─────
    if (typeof html2canvas !== 'undefined') {
      const canvas = await html2canvas(diagramContainer, {
        backgroundColor: currentTheme === 'dark' ? '#0d1120' : '#ffffff',
        scale,
        useCORS: true,
        allowTaint: false,
        logging: false,
        removeContainer: true,
        foreignObjectRendering: false,
        ignoreElements: (el) =>
          el.id === 'diagram-download-bar' ||
          el.id === 'diagram-info-bar' ||
          el.classList?.contains('zoom-group'),
      });

      // ── Stamp watermark bar ───────────────────────────────────────────
      const stamped = stampWatermark(canvas, title);

      stamped.toBlob((blob) => {
        downloadBlob(blob, `${filename}.png`);
        showToast(`Image saved: ${filename}.png (${stamped.width}×${stamped.height}px)`, 'success', 3500);
        resetDownloadBtn(btn, origHTML);
      }, 'image/png');

    } else {
      // ── Method 2: SVG → Canvas fallback ──────────────────────────────
      await exportDiagramPNG(scale);
      resetDownloadBtn(btn, origHTML);
    }

  } catch (err) {
    console.error('Image capture error:', err);
    showToast(`Capture failed: ${err.message}. Trying SVG fallback…`, 'warning');
    // Try SVG fallback
    try {
      await exportDiagramPNG(2);
    } catch (e2) {
      showToast(`Export failed entirely: ${e2.message}`, 'error');
    }
    resetDownloadBtn(btn, origHTML);
  }
}

/**
 * stampWatermark(canvas, title)
 * ─────────────────────────────
 * Adds a slim professional footer bar to the exported image:
 *   [ArchAI logo text]  [design title]  [date]
 * This matches the look of real system-design reference images.
 */
function stampWatermark(srcCanvas, title) {
  const barH    = 36 * (srcCanvas.width / 800 > 1 ? srcCanvas.width / 800 : 1);
  const padded  = document.createElement('canvas');
  padded.width  = srcCanvas.width;
  padded.height = srcCanvas.height + barH;

  const ctx = padded.getContext('2d');

  // Draw the diagram
  ctx.drawImage(srcCanvas, 0, 0);

  // Footer bar
  const isDark = currentTheme === 'dark';
  ctx.fillStyle = isDark ? '#0d1120' : '#f0f2fc';
  ctx.fillRect(0, srcCanvas.height, srcCanvas.width, barH);

  // Thin top border on the footer
  ctx.strokeStyle = isDark ? 'rgba(99,120,255,0.35)' : 'rgba(80,100,220,0.2)';
  ctx.lineWidth   = 1;
  ctx.beginPath();
  ctx.moveTo(0, srcCanvas.height);
  ctx.lineTo(srcCanvas.width, srcCanvas.height);
  ctx.stroke();

  // Scale font with canvas width (so 2× scale stays readable)
  const fs = Math.max(11, Math.round(srcCanvas.width / 80));
  ctx.font         = `600 ${fs}px Inter, system-ui, sans-serif`;
  ctx.textBaseline = 'middle';
  const midY       = srcCanvas.height + barH / 2;

  // Left — ArchAI brand
  ctx.fillStyle = isDark ? '#6378ff' : '#5566ee';
  ctx.fillText('ArchAI', 16 * (srcCanvas.width / 800), midY);

  // Centre — Design title (clamped)
  const maxTitleLen = 60;
  const displayTitle = title.length > maxTitleLen
    ? title.slice(0, maxTitleLen) + '…' : title;
  ctx.fillStyle   = isDark ? '#e8eaf6' : '#1a1d2e';
  ctx.textAlign   = 'center';
  ctx.fillText(displayTitle, srcCanvas.width / 2, midY);

  // Right — Date
  const dateStr = new Date().toLocaleDateString('en-US', {
    year: 'numeric', month: 'short', day: 'numeric',
  });
  ctx.textAlign   = 'right';
  ctx.fillStyle   = isDark ? '#8892b0' : '#6a7390';
  ctx.fillText(dateStr, srcCanvas.width - 16 * (srcCanvas.width / 800), midY);

  ctx.textAlign = 'left'; // reset
  return padded;
}

/** Resets the download button back to its original state. */
function resetDownloadBtn(btn, origHTML) {
  if (!btn) return;
  btn.disabled = false;
  btn.classList.remove('loading');
  if (origHTML) btn.innerHTML = origHTML;
}

// ─── Copy Diagram to Clipboard ────────────────────────────────────────────────
/**
 * Captures the diagram as a PNG and copies it directly to the clipboard.
 * Requires browser Clipboard API support (Chrome 76+, Edge 79+, Firefox 127+).
 */
async function copyDiagramToClipboard() {
  const pill = document.getElementById('copy-link-pill');
  const svgEl = document.querySelector('#diagram-container svg');

  if (!svgEl) {
    showToast('No diagram rendered yet', 'warning');
    return;
  }

  const origText = pill?.textContent;
  if (pill) pill.textContent = '⏳ Copying…';

  try {
    let blob;

    if (typeof html2canvas !== 'undefined') {
      const container = document.getElementById('diagram-container');
      const canvas    = await html2canvas(container, {
        backgroundColor: currentTheme === 'dark' ? '#0d1120' : '#ffffff',
        scale: 2, useCORS: true, logging: false,
        ignoreElements: (el) => el.id === 'diagram-download-bar' || el.id === 'diagram-info-bar',
      });
      blob = await new Promise(r => canvas.toBlob(r, 'image/png'));
    } else {
      // Fallback: serialize SVG
      const svgStr = new XMLSerializer().serializeToString(svgEl);
      blob = new Blob([svgStr], { type: 'image/svg+xml' });
    }

    await navigator.clipboard.write([
      new ClipboardItem({ [blob.type]: blob }),
    ]);

    if (pill) {
      pill.textContent = '✓ Copied!';
      pill.classList.add('pill-success');
      setTimeout(() => {
        pill.textContent = origText;
        pill.classList.remove('pill-success');
      }, 2000);
    }
    showToast('Diagram image copied to clipboard!', 'success');
  } catch (err) {
    if (pill) pill.textContent = origText;
    if (err.name === 'NotAllowedError') {
      showToast('Clipboard access denied — try downloading instead', 'warning');
    } else {
      showToast(`Copy failed: ${err.message}`, 'error');
    }
  }
}

// ─── Wire Download Bar Buttons ────────────────────────────────────────────────
document.getElementById('download-image-btn')?.addEventListener('click', captureAndDownloadImage);
document.getElementById('download-svg-pill')?.addEventListener('click', exportDiagramSVG);
document.getElementById('download-pdf-pill')?.addEventListener('click', exportDiagramPDF);
document.getElementById('copy-link-pill')?.addEventListener('click', copyDiagramToClipboard);

// ─── Also wire existing toolbar export buttons (may not be in DOM until render) ──
// These are defined in the new diagram toolbar section so use event delegation:
document.addEventListener('click', (e) => {
  const id = e.target.closest('[id]')?.id;
  if (id === 'export-svg-btn') exportDiagramSVG();
  if (id === 'export-png-btn') captureAndDownloadImage(); // use html2canvas for PNG too
  if (id === 'export-pdf-btn') exportDiagramPDF();
});

// Expose for fullscreen overlay buttons
window.exportDiagramSVG  = exportDiagramSVG;
window.exportDiagramPDF  = exportDiagramPDF;
window.captureAndDownloadImage = captureAndDownloadImage;

