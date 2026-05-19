// ── RDKit molecule visualizer ─────────────────────────────────────────────────
let RDKitModule = null;
initRDKit().catch(() => {});

async function initRDKit() {
  if (window.initRDKitModule) {
    RDKitModule = await window.initRDKitModule();
  }
}

function renderMolecule(smiles) {
  const wrap = document.getElementById('molCanvasWrap');
  wrap.innerHTML = '';
  wrap.classList.add('loading');

  // skip demo placeholder
  if (!smiles || smiles.startsWith('[Demo]') || smiles.startsWith('Demo')) {
    wrap.innerHTML = '<div style="font-family:var(--font-mono);font-size:11px;color:var(--text3);padding:20px;text-align:center;">Connect Flask for<br/>live structure render</div>';
    wrap.classList.remove('loading');
    return;
  }

  if (!RDKitModule) {
    // retry once after 2s
    setTimeout(() => renderMolecule(smiles), 2000);
    return;
  }

  try {
    const mol = RDKitModule.get_mol(smiles);
    if (!mol) throw new Error('invalid');

    // get molecule properties
    const details = JSON.parse(mol.get_descriptors());
    document.getElementById('molFormula').textContent  = details.formula          || '—';
    document.getElementById('molWeight').textContent   = details.amw              ? details.amw.toFixed(2) + ' g/mol' : '—';
    document.getElementById('molAtoms').textContent    = details.NumHeavyAtoms    || '—';
    document.getElementById('molRings').textContent    = details.RingCount        || '0';
    document.getElementById('molHBD').textContent      = details.NumHBD           || '0';
    document.getElementById('molHBA').textContent      = details.NumHBA           || '0';

    // render SVG — dark themed
    const drawDetails = JSON.stringify({
      width: 220, height: 220,
      bondLineWidth: 1.5,
      backgroundColour: [0.05, 0.1, 0.18, 1],
      atomColourPalette: {
        0:  [0.78, 0.87, 0.96],
        6:  [0.78, 0.87, 0.96],
        7:  [0.0,  0.83, 1.0],
        8:  [1.0,  0.3,  0.42],
        16: [1.0,  0.7,  0.0],
        17: [0.0,  1.0,  0.53],
        9:  [0.0,  1.0,  0.53],
        15: [1.0,  0.7,  0.0],
      }
    });

    const svg = mol.get_svg_with_highlights(drawDetails);
    wrap.innerHTML = svg;
    wrap.classList.remove('loading');
    mol.delete();

  } catch(e) {
    wrap.innerHTML = '<div style="font-family:var(--font-mono);font-size:11px;color:var(--text3);padding:20px;text-align:center;">Could not render<br/>structure</div>';
    wrap.classList.remove('loading');
  }
}

function copySmiles() {
  const smiles = document.getElementById('molSmilesDisplay').textContent;
  if (!smiles || smiles === '—') return;
  navigator.clipboard.writeText(smiles).then(() => {
    const btn = document.getElementById('copyBtn');
    btn.textContent = 'Copied!';
    btn.classList.add('copied');
    setTimeout(() => { btn.textContent = 'Copy'; btn.classList.remove('copied'); }, 2000);
  });
}

// ── Download PDF Report — clean single page ──────────────────────────────────
let lastResult = null;

function downloadReport() {
  if (!lastResult) return;
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const W = 210, M = 20, col = W - M * 2;
  let y = 20;
  const now = new Date();

  // ── color helpers ─────────────────────────────────────────────────────────
  const black = () => doc.setTextColor(20, 20, 20);
  const gray  = () => doc.setTextColor(110, 110, 110);
  const dgray = () => doc.setTextColor(60, 60, 60);
  const red   = () => doc.setTextColor(180, 30, 50);
  const green = () => doc.setTextColor(0, 140, 70);
  const amber = () => doc.setTextColor(180, 110, 0);
  const line  = (ly) => { doc.setDrawColor(220,220,220); doc.setLineWidth(0.25); doc.line(M, ly, W-M, ly); };

  // ── HEADER ────────────────────────────────────────────────────────────────
  doc.setFillColor(245, 248, 252); doc.rect(0, 0, W, 34, 'F');
  doc.setFillColor(0, 140, 70);   doc.rect(0, 0, W, 3, 'F');

  doc.setFont('helvetica','bold'); doc.setFontSize(20);
  black(); doc.text('DeepTox', M, 17);
  doc.setFont('helvetica','normal'); doc.setFontSize(8.5);
  gray(); doc.text('Hybrid AI Toxicity Prediction Report', M, 24);

  const dateStr = now.toLocaleDateString('en-IN',{day:'2-digit',month:'short',year:'numeric'})
                + '  ' + now.toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'});
  gray(); doc.setFontSize(7.5);
  doc.text('Generated: ' + dateStr, W-M, 24, {align:'right'});

  const risk = (lastResult.overall_risk || 'unknown').toLowerCase();
  if      (risk==='high') red();
  else if (risk==='safe') green();
  else                    amber();
  doc.setFont('helvetica','bold'); doc.setFontSize(10);
  doc.text(risk.toUpperCase()+' RISK', W-M, 15, {align:'right'});

  y = 42;

  // ── DRUG NAME + SMILES ────────────────────────────────────────────────────
  doc.setFont('helvetica','bold'); doc.setFontSize(15);
  black(); doc.text(lastResult.name || '—', M, y); y += 5;
  doc.setFont('helvetica','normal'); doc.setFontSize(7.5);
  gray();
  const sm = doc.splitTextToSize('SMILES: '+(lastResult.smiles||'—'), col);
  doc.text(sm, M, y); y += sm.length * 3.8 + 5;
  line(y); y += 6;

  // ── section head helper ───────────────────────────────────────────────────
  function sHead(title, sub) {
    doc.setFont('helvetica','bold'); doc.setFontSize(10);
    black(); doc.text(title, M, y);
    if (sub) { doc.setFont('helvetica','normal'); doc.setFontSize(7.5); gray(); doc.text(sub, W-M, y, {align:'right'}); }
    y += 4; line(y); y += 4;
  }

  // ── CLINICAL RECORDS — short bullet per organ ─────────────────────────────
  sHead('Clinical Records', 'UniTox · FDA');

  const clinical = lastResult.clinical || {};
  if (!clinical.found) {
    doc.setFont('helvetica','italic'); doc.setFontSize(8.5);
    gray(); doc.text('Not found in UniTox. AI prediction is the sole data source.', M, y);
    y += 8;
  } else {
    (clinical.organs || []).forEach(org => {
      // bullet + organ name
      doc.setFont('helvetica','bold'); doc.setFontSize(8.5);
      black(); doc.text('• ' + org.name, M, y);

      // status label
      if      (org.rating==='toxic')   red();
      else if (org.rating==='safe')    green();
      else                             gray();
      doc.setFont('helvetica','bold'); doc.setFontSize(8.5);
      doc.text(org.rating.toUpperCase(), M+38, y);

      // short reason — first sentence only, max 90 chars
      if (org.reasoning && !org.reasoning.startsWith('[Demo]') && org.reasoning !== 'No details available.') {
        const firstSentence = org.reasoning.split(/[.!?]/)[0].trim().slice(0, 90) + '.';
        doc.setFont('helvetica','normal'); doc.setFontSize(7.5);
        dgray(); doc.text(firstSentence, M+58, y);
      }
      y += 6;
    });
  }
  y += 3; line(y); y += 6;

  // ── AI PREDICTIONS — top 6 only ───────────────────────────────────────────
  sHead('AI Risk Predictions (Top 6)', 'Tox21 · Random Forest');

  const top6 = (lastResult.ai_risks || []).slice(0, 6);
  top6.forEach(r => {
    const pct = r.risk_pct ?? 0;
    doc.setFont('helvetica','normal'); doc.setFontSize(8.5);
    black(); doc.text('• ' + (r.effect || r.assay || '—'), M, y);

    // bar
    const bx=M+88, bw=48, bh=2.5, by=y-2.5;
    doc.setFillColor(225,225,225); doc.rect(bx, by, bw, bh, 'F');
    if      (pct>50) doc.setFillColor(180,30,50);
    else if (pct>25) doc.setFillColor(180,110,0);
    else             doc.setFillColor(0,140,70);
    doc.rect(bx, by, bw*(pct/100), bh, 'F');

    doc.setFont('helvetica','bold'); doc.setFontSize(8);
    if      (pct>50) red();
    else if (pct>25) amber();
    else             green();
    doc.text(pct.toFixed(1)+'%', bx+bw+3, y);
    y += 6;
  });

  y += 3; line(y); y += 6;

  // ── SUMMARY — 2 lines max ────────────────────────────────────────────────
  sHead('Summary', '');
  const sumText = document.getElementById('summaryText').textContent;
  doc.setFont('helvetica','normal'); doc.setFontSize(8.5);
  dgray();
  const sumLines = doc.splitTextToSize(sumText, col);
  doc.text(sumLines.slice(0, 3), M, y);
  y += Math.min(sumLines.length, 3) * 5 + 6;

  // ── DISCLAIMER ────────────────────────────────────────────────────────────
  y = Math.max(y, 248);
  doc.setFillColor(255,251,240); doc.rect(M, y, col, 18, 'F');
  doc.setDrawColor(200,160,0); doc.setLineWidth(0.3); doc.rect(M, y, col, 18, 'S');
  doc.setFont('helvetica','bold'); doc.setFontSize(7.5);
  amber(); doc.text('DISCLAIMER', M+4, y+5.5);
  doc.setFont('helvetica','normal'); doc.setFontSize(7);
  dgray();
  const disc = 'DeepTox is a research prototype. NOT a validated clinical tool. Do not use for medical decisions. Always consult qualified professionals.';
  doc.text(doc.splitTextToSize(disc, col-8), M+4, y+11);

  // ── FOOTER ────────────────────────────────────────────────────────────────
  doc.setFillColor(245,248,252); doc.rect(0,285,W,12,'F');
  doc.setFillColor(0,140,70);   doc.rect(0,285,W,0.8,'F');
  gray(); doc.setFont('helvetica','normal'); doc.setFontSize(7);
  doc.text('DeepTox · Hybrid AI Toxicity Prediction System · Research Prototype', M, 291);
  doc.text('Page 1 of 1', W-M, 291, {align:'right'});

  // ── SAVE ──────────────────────────────────────────────────────────────────
  const fname = `DeepTox_Report_${(lastResult.name||'compound').replace(/\s+/g,'_')}_${now.toISOString().slice(0,10)}.pdf`;
  doc.save(fname);
}

// ── Search History ────────────────────────────────────────────────────────────
let searchHistory = JSON.parse(localStorage.getItem('deeptox-history') || '[]');

function saveToHistory(compound, inputType, result) {
  const entry = {
    compound,
    inputType,
    overall: result.overall_risk,
    time: new Date().toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' }),
    date: new Date().toLocaleDateString('en-IN', { day:'2-digit', month:'short' }),
  };
  searchHistory = [entry, ...searchHistory.filter(e => e.compound !== compound)].slice(0, 4);
  localStorage.setItem('deeptox-history', JSON.stringify(searchHistory));
  renderHistory();
}

function renderHistory() {
  const box = document.getElementById('historyBox');
  const list = document.getElementById('historyList');
  if (!searchHistory.length) { box.style.display = 'none'; return; }
  box.style.display = 'block';
  list.innerHTML = searchHistory.map(e => `
    <div class="hist-item" onclick="fillAndAnalyze('${e.compound}')">
      <div class="hist-left">
        <span class="hist-name">${e.compound}</span>
        <span class="hist-type">${e.inputType === 'name' ? 'Drug Name' : 'SMILES'}</span>
      </div>
      <div class="hist-right">
        <span class="hist-risk ${e.overall}">${(e.overall||'—').toUpperCase()}</span>
        <span class="hist-time">${e.date} · ${e.time}</span>
      </div>
    </div>`).join('');
}
renderHistory(); // init on load

// ── Theme toggle ──────────────────────────────────────────────────────────────
function toggleTheme() {
  const isLight = document.documentElement.classList.toggle('light');
  localStorage.setItem('deeptox-theme', isLight ? 'light' : 'dark');
}
// Restore saved theme on load
if (localStorage.getItem('deeptox-theme') === 'light') {
  document.documentElement.classList.add('light');
}

// ── Config ───────────────────────────────────────────────────────────────────
const API_BASE = window.DEEPTOX_API_URL || "http://127.0.0.1:5000"; 

let inputType  = 'name';
let isLive     = false;  // flips to true once /health confirms Flask is running

// ── Check Flask on load ───────────────────────────────────────────────────────
async function checkHealth() {
  try {
    const r = await fetch(`${API_BASE}/health`, { signal: AbortSignal.timeout(2500) });
    if (r.ok) {
      isLive = true;
      document.getElementById('statusBar').className = 'status-bar online';
      document.getElementById('statusText').textContent = 'FLASK LIVE';
    }
  } catch { /* server not running — stay in demo mode */ }
}
checkHealth();

// ── Navigation ────────────────────────────────────────────────────────────────
function showPage(id) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById('page-' + id).classList.add('active');
  const labels = { home:'Home', how:'How It Works', tech:'Technology', about:'About', ack:'Acknowledgements', analyze:'' };
  document.querySelectorAll('.nav-link').forEach(l => {
    l.classList.toggle('active', l.textContent.trim() === (labels[id] || '__'));
  });
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function setType(t) {
  inputType = t;
  document.getElementById('btn-name').classList.toggle('active', t === 'name');
  document.getElementById('btn-smiles').classList.toggle('active', t === 'smiles');
  document.getElementById('compoundInput').placeholder = t === 'name'
    ? 'e.g. Aspirin · Ibuprofen · Metformin'
    : 'e.g. CC(=O)Oc1ccccc1C(=O)O';
}

function fillAndAnalyze(name) {
  setType('name');
  document.getElementById('compoundInput').value = name;
  runAnalysis();
}

// ── Loading steps display ────────────────────────────────────────────────────
const STEPS = [
  'Looking up SMILES from PubChem...',
  'Scanning UniTox clinical database...',
  'Generating RDKit molecular fingerprint...',
  'Running Random Forest model on Tox21...',
  'Compiling results...',
];
function animateLoadingSteps() {
  let i = 0;
  const el = document.getElementById('loadingStep');
  return setInterval(() => {
    el.textContent = STEPS[i % STEPS.length];
    i++;
  }, 900);
}

// ── Main analyze function ─────────────────────────────────────────────────────
async function runAnalysis() {
  const compound = document.getElementById('compoundInput').value.trim();
  if (!compound) return;

  // Reset UI
  document.getElementById('loadingState').classList.add('visible');
  document.getElementById('resultSection').classList.remove('visible');
  document.getElementById('errorCard').classList.remove('visible');
  document.getElementById('demoNotice').style.display = 'none';
  const btn = document.getElementById('analyzeBtn');
  btn.disabled = true;
  const stepTimer = animateLoadingSteps();

  let data;
  let usedDemo = false;

  // Re-check health before each call
  await checkHealth();

  if (isLive) {
    // ── LIVE MODE ─────────────────────────────────────────────────────────────
    try {
      const resp = await fetch(`${API_BASE}/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ compound, input_type: inputType }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error || `Server responded with ${resp.status}`);
      }
      data = await resp.json();
    } catch (e) {
      clearInterval(stepTimer);
      document.getElementById('loadingState').classList.remove('visible');
      document.getElementById('errorCard').classList.add('visible');
      document.getElementById('errorMsg').textContent = e.message;
      btn.disabled = false;
      return;
    }
  } else {
    // ── DEMO MODE ─────────────────────────────────────────────────────────────
    await new Promise(r => setTimeout(r, 1800));
    data = generateDemoData(compound);
    usedDemo = true;
  }

  clearInterval(stepTimer);
  document.getElementById('loadingState').classList.remove('visible');
  if (usedDemo) document.getElementById('demoNotice').style.display = 'block';
  renderResults(data);
  saveToHistory(compound, inputType, data);
  btn.disabled = false;
}

// ── Render results ────────────────────────────────────────────────────────────
function renderResults(data) {
  lastResult = data; // save for PDF generation
  document.getElementById('resultName').textContent    = data.name || '—';
  document.getElementById('resultFormula').textContent = 'SMILES: ' + (data.smiles || '—');

  // Molecule visualizer
  const smiles = data.smiles || '';
  document.getElementById('molSmilesDisplay').textContent = smiles || '—';
  renderMolecule(smiles);

  // Overall badge
  const badge = document.getElementById('overallBadge');
  const risk  = (data.overall_risk || 'unknown').toLowerCase();
  badge.textContent = risk.toUpperCase() + ' RISK';
  badge.className   = 'risk-badge-lg ' + (risk === 'safe' ? 'safe' : risk === 'high' ? 'high' : 'moderate');

  // ── Clinical card ──────────────────────────────────────────────────────────
  const clinBody = document.getElementById('clinicalBody');
  const clinical = data.clinical || {};

  if (!clinical.found) {
    clinBody.innerHTML = `
      <div class="not-found-note">
        Not found in UniTox clinical database.<br/>
        This drug may be novel, unlisted, or entered under a different name.<br/>
        AI prediction is the sole data source for this compound.
      </div>`;
  } else {
    clinBody.innerHTML = (clinical.organs || []).map((org, i) => {
      const hasReasoning = org.reasoning && org.reasoning !== 'No details available.' && org.reasoning !== 'nan' && !org.reasoning.startsWith('[Demo]');
      return `
      <div class="tox-row">
        <div class="tox-row-top">
          <span class="tox-organ">${org.name}</span>
          <span class="tox-status ${org.rating}">${capitalise(org.rating)}</span>
        </div>
        ${hasReasoning ? `
          <div class="tox-reasoning-wrap">
            <div class="tox-reasoning" id="reason-${i}">${org.reasoning}</div>
            <button class="tox-expand-btn" id="expand-${i}" onclick="toggleReason(${i})">▾ Show full reasoning</button>
          </div>` : ''}
      </div>`;
    }).join('');
  }

  // ── AI card ────────────────────────────────────────────────────────────────
  const aiBody  = document.getElementById('aiBody');
  const aiRisks = data.ai_risks || [];

  if (aiRisks.length === 0) {
    aiBody.innerHTML = `<div style="color:var(--text2);font-size:13px;font-family:var(--font-mono);">AI model data unavailable.</div>`;
  } else {
    aiBody.innerHTML = aiRisks.map(r => {
      const pct = r.risk_pct ?? 0;
      const cls = pct > 50 ? 'hi' : pct > 25 ? 'med' : 'low';
      const label = r.effect || r.assay || '—';
      return `
        <div class="risk-bar-wrap">
          <div class="risk-bar-label">
            <span class="risk-bar-name">${label}</span>
            <span class="risk-bar-pct">${pct.toFixed(1)}%</span>
          </div>
          <div class="risk-bar-track">
            <div class="risk-bar-fill ${cls}" style="width:0%" data-target="${pct}%"></div>
          </div>
        </div>`;
    }).join('');

    // Animate bars after render
    requestAnimationFrame(() => {
      document.querySelectorAll('.risk-bar-fill[data-target]').forEach(el => {
        setTimeout(() => { el.style.width = el.dataset.target; }, 80);
      });
    });
  }

  // ── Summary ────────────────────────────────────────────────────────────────
  const found     = clinical.found;
  const toxOrgans = found ? (clinical.organs || []).filter(o => o.rating === 'toxic').map(o => o.name) : [];
  const highRisk  = (aiRisks).filter(r => (r.risk_pct ?? 0) > 50).map(r => r.effect || r.assay);
  let summary = `${data.name}: Clinical records ${found ? 'found in UniTox' : 'not found in UniTox database'}. `;
  if (found && toxOrgans.length > 0) summary += `Physician records show toxicity in: ${toxOrgans.join(', ')}. `;
  if (highRisk.length > 0) summary += `AI model flags high risk (>50%) for: ${highRisk.join(', ')}. `;
  summary += risk === 'high' ? 'Overall assessment: HIGH RISK — significant toxicity signals detected across multiple sources.'
           : risk === 'moderate' ? 'Overall assessment: MODERATE RISK — some toxicity signals present. Further evaluation recommended.'
           : 'Overall assessment: LOW RISK — minimal toxicity signals detected across both data sources.';
  document.getElementById('summaryText').textContent = summary;

  document.getElementById('resultSection').classList.add('visible');
}

function clearHistory() {
  searchHistory = [];
  localStorage.removeItem('deeptox-history');
  renderHistory();
}

// ── Demo fallback data ────────────────────────────────────────────────────────
function generateDemoData(name) {
  const map = {
    aspirin:       { organs:[{n:'Heart',r:'toxic'},{n:'Liver',r:'safe'},{n:'Kidney',r:'safe'},{n:'Lungs',r:'safe'},{n:'Fertility',r:'safe'}], overall:'moderate', aiMult:0.35 },
    ibuprofen:     { organs:[{n:'Heart',r:'toxic'},{n:'Liver',r:'safe'},{n:'Kidney',r:'toxic'},{n:'Lungs',r:'safe'},{n:'Fertility',r:'safe'}], overall:'high',     aiMult:0.60 },
    metformin:     { organs:[{n:'Heart',r:'safe'},{n:'Liver',r:'safe'},{n:'Kidney',r:'safe'},{n:'Lungs',r:'safe'},{n:'Fertility',r:'safe'}],   overall:'safe',     aiMult:0.10 },
    acetaminophen: { organs:[{n:'Heart',r:'safe'},{n:'Liver',r:'toxic'},{n:'Kidney',r:'safe'},{n:'Lungs',r:'safe'},{n:'Fertility',r:'safe'}],  overall:'moderate', aiMult:0.30 },
    warfarin:      { organs:[{n:'Heart',r:'safe'},{n:'Liver',r:'toxic'},{n:'Kidney',r:'safe'},{n:'Lungs',r:'safe'},{n:'Fertility',r:'toxic'}], overall:'moderate', aiMult:0.40 },
    cisplatin:     { organs:[{n:'Heart',r:'toxic'},{n:'Liver',r:'unknown'},{n:'Kidney',r:'toxic'},{n:'Lungs',r:'safe'},{n:'Fertility',r:'toxic'}], overall:'high', aiMult:0.75 },
  };
  const k    = name.toLowerCase();
  const d    = map[k] || { organs:[{n:'Heart',r:'unknown'},{n:'Liver',r:'unknown'},{n:'Kidney',r:'unknown'},{n:'Lungs',r:'unknown'},{n:'Fertility',r:'unknown'}], overall:'safe', aiMult:0.10 };
  const effects = ['Liver Toxicity (AhR)','Metabolism / Liver','Tumor Risk (DNA Damage)','Heart / Brain Energy','Fertility (Estrogen)','Fertility (Androgen)','Nuclear Receptor-Aromatase','Nuclear Receptor-ER-LBD','Stress Response-ARE','Stress Response-ATAD5','Stress Response-HSE','Stress Response-MMP'];
  const ai_risks = effects.map(e => ({ effect: e, risk_pct: Math.round((d.aiMult * 100 * (0.4 + Math.random() * 0.8)) * 10) / 10 }));
  ai_risks.sort((a,b) => b.risk_pct - a.risk_pct);
  const organs = d.organs.map(o => ({
    name: o.n, rating: o.r,
    reasoning: o.r === 'toxic'   ? `[Demo] Clinical evidence of ${o.n.toLowerCase()} toxicity documented in FDA label.`
             : o.r === 'safe'    ? `[Demo] No significant ${o.n.toLowerCase()} toxicity documented.`
             : `[Demo] Insufficient data in current dataset.`
  }));
  return { name, smiles: '[Demo] Connect Flask for real SMILES', clinical: { found: !!map[k], organs }, ai_risks, overall_risk: d.overall };
}

function toggleReason(i) {
  const box = document.getElementById(`reason-${i}`);
  const btn = document.getElementById(`expand-${i}`);
  const expanded = box.classList.toggle('expanded');
  btn.textContent = expanded ? '▴ Show less' : '▾ Show full reasoning';
}

// ── Utils ─────────────────────────────────────────────────────────────────────
function capitalise(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : '—'; }
function toggleFaq(el) {
  el.nextElementSibling.classList.toggle('open');
  el.querySelector('.faq-chevron').classList.toggle('open');
}
