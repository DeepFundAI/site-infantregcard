// Single-Card Workbench Controller for InfantRegCard Local v1.0.0 (Zero-Fetch Browser Local)
import { DURABLE_PRODUCT_CATEGORIES, PRESETS, createBlankState } from './rules.mjs';
import { buildCardLayout } from './geometry.mjs';
import { renderCardFaceSvg } from './svg-render.mjs';
import { generatePrintCardPdf, generateProofSheetPdf } from './cmyk-pdf.mjs';
import { generateWebRegistrationHtml } from './web-reg-template.mjs';
import {
  STRING_KEYS, BOOL_KEYS, escapeHtml, sanitizeFilename,
  downloadPdfBytes, downloadSvgFile, downloadHtmlFile, downloadJsonFile, parseImportedCardJson
} from './export-utils.mjs';

const PRESET_LIST = [
  { id: 'crib_standard_web', label: 'Crib · 5×7" Website + QR' },
  { id: 'nursing_pillow_email', label: 'Nursing Pillow (2024) · Email-Only' },
  { id: 'cushion_wide_pin', label: 'Support Cushion (2024) · 6×7.5" PIN + ABRM' }
];

const state = createBlankState();
let viewMode = 'both';
let lastLayout = null;
const $ = (id) => document.getElementById(id);

function syncDomFromState() {
  for (const k of STRING_KEYS) { const el = $(`f-${k}`); if (el) el.value = state[k] ?? ''; }
  for (const k of BOOL_KEYS) { const el = $(`f-${k}`); if (el) el.checked = Boolean(state[k]); }
}

function readStateFromDom() {
  for (const k of STRING_KEYS) { const el = $(`f-${k}`); if (el) state[k] = el.value; }
  for (const k of BOOL_KEYS) { const el = $(`f-${k}`); if (el) state[k] = el.checked; }
}

function updateVisibilityAndHighlights(errors) {
  const errFields = new Set(errors.map((e) => e.field));
  const toggleSection = (wrapId, normallyHidden, fields) => {
    const wrap = $(wrapId);
    if (!wrap) return;
    const hasErr = fields.some((f) => errFields.has(f));
    const revealByErr = normallyHidden && hasErr;
    wrap.classList.toggle('hidden', normallyHidden && !hasErr);
    wrap.classList.toggle('revealed-wrap', revealByErr);
    const note = wrap.querySelector('.revealed-banner');
    if (note) note.classList.toggle('hidden', !revealByErr);
  };

  toggleSection('wrap-website', state.registrationMode !== 'website', ['websiteUrl']);
  toggleSection('wrap-email', state.registrationMode !== 'email', ['registrationEmail']);
  toggleSection('wrap-qr-url', !state.includeQr, ['qrUrl']);
  toggleSection('wrap-return-addr', !state.useSeparateReturnAddress, ['returnStreet', 'returnCity', 'returnState', 'returnZip']);
  toggleSection('wrap-model-name', state.idMode === 'number_only', ['modelName']);
  toggleSection('wrap-model-num', state.idMode === 'name_only' || state.idMode === 'pin', ['modelNumber']);
  toggleSection('wrap-pin-num', state.idMode !== 'pin', ['pinNumber']);

  for (const k of STRING_KEYS) { const el = $(`f-${k}`); if (el) el.classList.toggle('field-invalid', errFields.has(k)); }
  for (const k of BOOL_KEYS) {
    const el = $(`f-${k}`);
    if (el && el.closest('.check-row')) el.closest('.check-row').classList.toggle('field-invalid', errFields.has(k));
  }
}

function showMsg(text, isErr = false) {
  const el = $('export-status');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('hidden', 'danger');
  if (isErr) el.classList.add('danger');
}

function render() {
  lastLayout = buildCardLayout(state);
  const lay = lastLayout;
  updateVisibilityAndHighlights(lay.errors);

  const wRaw = String(state.cardWidthIn ?? '').trim();
  const hRaw = String(state.cardHeightIn ?? '').trim();
  const wVal = wRaw === '' ? NaN : Number(wRaw);
  const hVal = hRaw === '' ? NaN : Number(hRaw);
  $('kpi-size').textContent = Number.isFinite(wVal) && Number.isFinite(hVal)
    ? `${wVal.toFixed(2)}" × ${hVal.toFixed(2)}" (Stock ${state.stockThicknessIn}")` : 'Invalid Size';
  $('kpi-comb').textContent = !lay.ok && (!Number.isFinite(wVal) || wVal < 5 || wVal > 8.5)
    ? 'Invalid Width (min 5.0")'
    : `${lay.metrics.comb.fullCells} cells × 5×7mm (City ${lay.metrics.comb.cityCells})`;
  $('kpi-cap').textContent = 'Purpose >=12.1pt | Other >=10.1pt (100% Tz)';
  const gateEl = $('kpi-gate');
  gateEl.textContent = lay.ok ? 'READY (16 CFR Part 1130)' : `BLOCKED (${lay.errors.length} error${lay.errors.length === 1 ? '' : 's'})`;
  gateEl.className = `kpi-val ${lay.ok ? 'ok' : 'err'}`;

  document.querySelectorAll('[data-view]').forEach((b) => b.classList.toggle('active', b.dataset.view === viewMode));

  const stage = $('preview-stage');
  if (!lay.ok) {
    stage.innerHTML = `<div class="blocked-stage"><strong>EXPORT BLOCKED — 16 CFR Part 1130 Compliance Gate</strong><p>[${escapeHtml(lay.errors[0].code)}] ${escapeHtml(lay.errors[0].msg)}</p></div>`;
  } else {
    const frontSvg = renderCardFaceSvg(lay, 'front');
    const backSvg = renderCardFaceSvg(lay, 'back');
    if (viewMode === 'both') {
      stage.innerHTML = `<div class="preview-dual"><div class="svg-frame"><div class="svg-frame-cap">FRONT — Side 1 (Purpose / Return Mail)</div>${frontSvg}</div><div class="svg-frame"><div class="svg-frame-cap">BACK — Side 2 (Contact / 5×7mm Combs)</div>${backSvg}</div></div>`;
    } else {
      const isBack = viewMode === 'back';
      stage.innerHTML = `<div class="preview-single"><div class="svg-frame"><div class="svg-frame-cap">${isBack ? 'BACK — Side 2 (Contact / 5×7mm Combs)' : 'FRONT — Side 1 (Purpose / Return Mail)'}</div>${isBack ? backSvg : frontSvg}</div></div>`;
    }
  }

  const alerts = $('compliance-alerts');
  const errItems = lay.errors.map((e) => {
    const canClear = STRING_KEYS.includes(e.field) || BOOL_KEYS.includes(e.field);
    const btns = canClear
      ? `<span class="alert-actions"><button type="button" class="btn btn-sm" data-focus="${escapeHtml(e.field)}">Focus</button><button type="button" class="btn btn-sm" data-clear="${escapeHtml(e.field)}">Clear</button></span>`
      : '';
    return `<li class="alert-item alert-danger"><span><strong>[${escapeHtml(e.code)}]</strong> ${escapeHtml(e.msg)}</span>${btns}</li>`;
  });
  const warnItems = lay.warnings.map((w) => `<li class="alert-item alert-warn"><span><strong>[NOTE]</strong> ${escapeHtml(w.msg)}</span></li>`);
  alerts.innerHTML = errItems.length || warnItems.length
    ? `<ul class="alert-list">${errItems.join('')}${warnItems.join('')}</ul>`
    : '<div class="status-line">All 16 CFR Part 1130 statutory checks passed: 20-category scope, Cap-Height, case rules, 5×7mm comb geometry, privacy &amp; USPS postal integrity.</div>';

  const dis = !lay.ok;
  ['btn-pdf-print', 'btn-pdf-proof', 'btn-svg-front', 'btn-svg-back', 'btn-web-html'].forEach((id) => { $(id).disabled = dis; });
}

function loadPreset(presetId) {
  const src = PRESETS[presetId] || PRESETS.crib_standard_web;
  Object.assign(state, createBlankState(), src);
  syncDomFromState();
  document.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('active', b.dataset.preset === presetId));
  render();
}

function init() {
  $('f-categoryId').innerHTML = DURABLE_PRODUCT_CATEGORIES
    .map((c) => `<option value="${escapeHtml(c.id)}">(${c.num}) ${escapeHtml(c.label)}</option>`).join('');
  $('preset-chips').innerHTML = PRESET_LIST
    .map((p) => `<button type="button" class="chip" data-preset="${p.id}">${escapeHtml(p.label)}</button>`).join('');

  $('preset-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (btn) { loadPreset(btn.dataset.preset); showMsg(`Loaded preset: ${btn.textContent}`); }
  });
  document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => { viewMode = b.dataset.view; render(); }));
  $('card-form').addEventListener('input', () => { readStateFromDom(); render(); });
  $('card-form').addEventListener('change', () => { readStateFromDom(); render(); });

  $('compliance-alerts').addEventListener('click', (e) => {
    const fBtn = e.target.closest('[data-focus]');
    if (fBtn) { const el = $(`f-${fBtn.dataset.focus}`); if (el) { el.focus(); el.scrollIntoView({ behavior: 'auto', block: 'center' }); } return; }
    const cBtn = e.target.closest('[data-clear]');
    if (cBtn) {
      const key = cBtn.dataset.clear;
      if (BOOL_KEYS.includes(key)) state[key] = false;
      else if (STRING_KEYS.includes(key)) state[key] = '';
      syncDomFromState(); render(); showMsg(`Cleared field "${key}".`);
    }
  });

  $('btn-pdf-print').addEventListener('click', () => {
    try { downloadPdfBytes(generatePrintCardPdf(lastLayout), `${sanitizeFilename(state.skuId)}-1130-print-cmyk.pdf`); showMsg('Downloaded 2-Page 1:1 Duplex DeviceCMYK Print PDF.'); }
    catch (err) { showMsg(err.message, true); }
  });
  $('btn-pdf-proof').addEventListener('click', () => {
    try { downloadPdfBytes(generateProofSheetPdf(lastLayout), `${sanitizeFilename(state.skuId)}-1130-letter-proof.pdf`); showMsg('Downloaded US Letter Prepress Proof DeviceCMYK PDF.'); }
    catch (err) { showMsg(err.message, true); }
  });
  $('btn-svg-front').addEventListener('click', () => {
    try { downloadSvgFile(renderCardFaceSvg(lastLayout, 'front'), `${sanitizeFilename(state.skuId)}-1130-front.svg`); showMsg('Downloaded 1:1 Front Vector SVG.'); }
    catch (err) { showMsg(err.message, true); }
  });
  $('btn-svg-back').addEventListener('click', () => {
    try { downloadSvgFile(renderCardFaceSvg(lastLayout, 'back'), `${sanitizeFilename(state.skuId)}-1130-back.svg`); showMsg('Downloaded 1:1 Back Vector SVG.'); }
    catch (err) { showMsg(err.message, true); }
  });
  $('btn-web-html').addEventListener('click', () => {
    try {
      const res = generateWebRegistrationHtml(state);
      if (!res.ok) throw new Error(res.errors[0]?.msg || 'Cannot generate §1130.7 Web HTML.');
      downloadHtmlFile(res.html, `${sanitizeFilename(state.skuId)}-1130-7-registration.html`);
      showMsg('Downloaded 16 CFR §1130.7 Compliant Static Web Registration HTML Template.');
    } catch (err) { showMsg(err.message, true); }
  });
  $('btn-export-json').addEventListener('click', () => {
    try { downloadJsonFile({ format: 'infantregcard-local-v1', state: { ...state } }, `${sanitizeFilename(state.skuId)}-1130-state.json`); showMsg('Exported infantregcard-local-v1 JSON snapshot.'); }
    catch (err) { showMsg(err.message, true); }
  });
  $('input-import-json').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const next = parseImportedCardJson(String(reader.result || ''));
        Object.assign(state, createBlankState(), next);
        syncDomFromState(); render();
        showMsg(lastLayout.ok ? `Imported JSON snapshot (${file.name}).` : `Imported JSON (${file.name}) with ${lastLayout.errors.length} compliance error(s) highlighted for review.`, !lastLayout.ok);
      } catch (err) { showMsg(`JSON import rejected: ${err.message}`, true); }
    };
    reader.readAsText(file);
  });

  loadPreset('crib_standard_web');
}

init();
