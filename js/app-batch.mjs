// Offline RFC 4180 Batch CSV Controller for InfantRegCard Local v1.0.0 (Zero-Fetch Browser Local)
import { parseBatchCsv, SAMPLE_BATCH_CSV, MAX_BATCH_ROWS } from './csv-batch.mjs';
import { renderCardFaceSvg } from './svg-render.mjs';
import { generateBatchCardPdf, generatePrintCardPdf } from './cmyk-pdf.mjs';
import {
  escapeHtml, sanitizeFilename, downloadPdfBytes, downloadSvgFile, downloadCsvText
} from './export-utils.mjs';

let rows = [];
let selectedIdx = 0;
let sideTab = 'front';
let fatalMsg = '';
let allValid = false;
const $ = (id) => document.getElementById(id);

function setStatus(msg, isErr = false) {
  const el = $('batch-status');
  if (!el) return;
  el.textContent = msg;
  el.classList.remove('hidden', 'danger');
  if (isErr) el.classList.add('danger');
}

function renderBatch(preserveFatal = false) {
  const readyCount = rows.filter((r) => r.ready).length;
  const blockedCount = rows.length - readyCount;
  $('batch-summary').innerHTML = rows.length
    ? `<span class="badge ok">${readyCount} Ready</span> <span class="badge ${blockedCount ? 'danger' : ''}">${blockedCount} Blocked</span>`
    : '<span class="badge">0 Rows</span>';

  // Strict hard-block: batch duplex PDF export allowed ONLY when 100% of parsed rows pass compliance
  $('btn-batch-pdf').disabled = !allValid || rows.length === 0;

  const tbody = $('batch-tbody');
  if (!rows.length) {
    tbody.innerHTML = '<tr><td colspan="5" class="hint">No parsed SKU rows. Load sample CSV, upload a .csv file, or paste RFC 4180 rows above.</td></tr>';
  } else {
    tbody.innerHTML = rows.map((r, idx) => {
      const st = r.layout.state;
      const badge = r.ready ? '<span class="badge ok">READY</span>' : '<span class="badge danger">BLOCKED</span>';
      const detail = r.ready
        ? `${r.layout.metrics.cardWidthIn}"×${r.layout.metrics.cardHeightIn}" · ${r.layout.metrics.comb.fullCells} comb cells`
        : r.errors.map((e) => `[${e.code}] ${e.msg}`).join('; ');
      const catTag = r.layout.category ? `#${r.layout.category.num} ${r.layout.category.id}` : st.categoryId;
      return `<tr>
        <td><strong>#${r.rowIndex} ${escapeHtml(r.skuId)}</strong></td>
        <td>${escapeHtml(catTag)}<br><span class="hint">${escapeHtml(st.registrationMode)} / ${escapeHtml(st.idMode)}</span></td>
        <td>${badge}</td>
        <td>${escapeHtml(detail)}</td>
        <td><button type="button" class="btn btn-sm" data-pick="${idx}">Inspect</button></td>
      </tr>`;
    }).join('');
  }

  document.querySelectorAll('[data-side]').forEach((b) => b.classList.toggle('active', b.dataset.side === sideTab));
  const sel = rows[selectedIdx] || null;
  const stage = $('batch-preview-stage');
  if (!sel) {
    stage.innerHTML = '<div class="hint">Select a parsed SKU row to inspect its 1:1 Front &amp; Back card layout.</div>';
    $('btn-row-pdf').disabled = true;
    $('btn-row-svg-front').disabled = true;
    $('btn-row-svg-back').disabled = true;
  } else if (!sel.ready) {
    stage.innerHTML = `<div class="blocked-stage"><strong>SKU ${escapeHtml(sel.skuId)} — BLOCKED</strong><p>[${escapeHtml(sel.errors[0].code)}] ${escapeHtml(sel.errors[0].msg)}</p></div>`;
    $('btn-row-pdf').disabled = true;
    $('btn-row-svg-front').disabled = true;
    $('btn-row-svg-back').disabled = true;
  } else {
    const svg = renderCardFaceSvg(sel.layout, sideTab);
    stage.innerHTML = `<div class="preview-single"><div class="svg-frame"><div class="svg-frame-cap">${escapeHtml(sel.skuId)} — ${sideTab === 'back' ? 'BACK (Side 2)' : 'FRONT (Side 1)'}</div>${svg}</div></div>`;
    $('btn-row-pdf').disabled = false;
    $('btn-row-svg-front').disabled = false;
    $('btn-row-svg-back').disabled = false;
  }

  if (preserveFatal && fatalMsg) setStatus(fatalMsg, true);
}

function runParse() {
  const res = parseBatchCsv($('csv-input').value);
  rows = res.rows || [];
  selectedIdx = 0;
  allValid = Boolean(res.ok && res.allValid);
  if (!res.ok) {
    fatalMsg = res.fatalError || 'CSV validation failed.';
    renderBatch(true);
    return;
  }
  fatalMsg = '';
  setStatus(`Validated ${rows.length}/${MAX_BATCH_ROWS} SKU row(s): 100% READY (${rows.length * 2} duplex CMYK pages).`, false);
  renderBatch(false);
}

function init() {
  $('csv-input').value = SAMPLE_BATCH_CSV;
  $('btn-parse-csv').addEventListener('click', runParse);
  $('btn-sample-csv').addEventListener('click', () => { $('csv-input').value = SAMPLE_BATCH_CSV; runParse(); });
  $('btn-download-sample').addEventListener('click', () => {
    try { downloadCsvText(SAMPLE_BATCH_CSV, 'infantregcard-3sku-sample.csv'); setStatus('Downloaded 3-SKU sample RFC 4180 CSV.'); }
    catch (err) { setStatus(err.message, true); }
  });
  $('input-csv-file').addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { $('csv-input').value = String(reader.result || ''); runParse(); };
    reader.readAsText(file);
  });

  $('batch-tbody').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pick]');
    if (btn) { selectedIdx = Number(btn.dataset.pick); renderBatch(false); }
  });
  document.querySelectorAll('[data-side]').forEach((b) => b.addEventListener('click', () => {
    sideTab = b.dataset.side;
    renderBatch(false);
  }));

  $('btn-batch-pdf').addEventListener('click', () => {
    try {
      if (!allValid || rows.length === 0) throw new Error('Batch export blocked: fix all invalid rows first.');
      const pdfBytes = generateBatchCardPdf(rows.map((r) => r.layout));
      downloadPdfBytes(pdfBytes, `infantregcard-batch-${rows.length}skus-duplex-cmyk.pdf`);
      setStatus(`Downloaded ${rows.length * 2}-page Duplex DeviceCMYK Batch PDF for ${rows.length} SKU(s).`);
    } catch (err) { setStatus(err.message, true); }
  });
  $('btn-row-pdf').addEventListener('click', () => {
    try {
      const sel = rows[selectedIdx];
      downloadPdfBytes(generatePrintCardPdf(sel.layout), `${sanitizeFilename(sel.skuId)}-1130-print-cmyk.pdf`);
      setStatus(`Downloaded 2-page 1:1 Print PDF for ${sel.skuId}.`);
    } catch (err) { setStatus(err.message, true); }
  });
  $('btn-row-svg-front').addEventListener('click', () => {
    try {
      const sel = rows[selectedIdx];
      downloadSvgFile(renderCardFaceSvg(sel.layout, 'front'), `${sanitizeFilename(sel.skuId)}-1130-front.svg`);
      setStatus(`Downloaded Front SVG for ${sel.skuId}.`);
    } catch (err) { setStatus(err.message, true); }
  });
  $('btn-row-svg-back').addEventListener('click', () => {
    try {
      const sel = rows[selectedIdx];
      downloadSvgFile(renderCardFaceSvg(sel.layout, 'back'), `${sanitizeFilename(sel.skuId)}-1130-back.svg`);
      setStatus(`Downloaded Back SVG for ${sel.skuId}.`);
    } catch (err) { setStatus(err.message, true); }
  });

  runParse();
}

init();
