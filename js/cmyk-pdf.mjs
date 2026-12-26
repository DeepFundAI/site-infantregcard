// Native DeviceCMYK Vector PDF Generators (1:1 Duplex Print PDF, US Letter Proof Sheet & Multi-SKU Batch PDF)
// STRICT: ZERO DeviceRGB (rgb=0), explicit 100 Tz in EVERY BT...ET, header extreme-width oob=0
import {
  assemblePdfDocument, drawCombCmyk, drawCropAndRegMarksCmyk,
  drawLineCmyk, drawQrCmyk, drawRectCmyk, drawTextCmyk, f
} from './pdf-primitives.mjs';
import { measureTextPt, wrapTextStrict } from './text-metrics.mjs';

function renderFaceLocalOps(face, W, H) {
  const ops = [];
  for (const r of face.rects || []) drawRectCmyk(ops, r.x, r.y, r.w, r.h, { stroke: 'black', sw: r.sw, dash: r.dash }, H);
  for (const ln of face.rules || []) drawLineCmyk(ops, ln.x1, ln.y1, ln.x2, ln.y2, ln.sw, 'black', H, ln.dash);
  for (const cb of face.combs || []) drawCombCmyk(ops, cb, H);
  if (face.qr) drawQrCmyk(ops, face.qr, H);
  for (const t of face.texts || []) drawTextCmyk(ops, t.x, t.y, t.text, t.fs, t.bold, 'black', H, t.align);
  return ops;
}

function buildDuplexPages(layout) {
  if (!layout || !layout.ok) {
    const codes = (layout?.errors || []).map((e) => e.code).join(', ') || 'INVALID_LAYOUT';
    throw new Error(`Cannot emit Print PDF for non-compliant card layout (${codes}).`);
  }
  const W = layout.metrics.widthPt;
  const H = layout.metrics.heightPt;
  const perfY = layout.metrics.perfYPt;
  const pad = 36; // 0.50 in press margin on all 4 sides
  const pageW = W + 2 * pad;
  const pageH = H + 2 * pad;

  const makePage = (face) => {
    const ops = [];
    drawCropAndRegMarksCmyk(ops, pad, pad, W, H, perfY, pageH);
    ops.push(`q 1 0 0 1 ${f(pad)} ${f(pad)} cm`);
    ops.push(...renderFaceLocalOps(face, W, H));
    ops.push('Q');
    return { w: pageW, h: pageH, ops };
  };
  return [makePage(layout.front), makePage(layout.back)];
}

export function generatePrintCardPdf(layout) {
  return assemblePdfDocument(buildDuplexPages(layout));
}

export function generateBatchCardPdf(layouts) {
  if (!Array.isArray(layouts) || layouts.length === 0) throw new Error('Batch PDF requires at least 1 compliant SKU layout.');
  const pages = [];
  for (const l of layouts) pages.push(...buildDuplexPages(l));
  return assemblePdfDocument(pages);
}

function clampSingleLine(text, maxW, fs, bold) {
  const s = String(text || '');
  if (measureTextPt(s, fs, bold, 1.0) <= maxW) return s;
  let out = '';
  for (const ch of s) {
    if (measureTextPt(`${out}${ch}...`, fs, bold, 1.0) > maxW) break;
    out += ch;
  }
  return `${out}...`;
}

export function generateProofSheetPdf(layout) {
  if (!layout || !layout.ok) {
    const codes = (layout?.errors || []).map((e) => e.code).join(', ') || 'INVALID_LAYOUT';
    throw new Error(`Cannot emit Proof PDF for non-compliant card layout (${codes}).`);
  }
  const pageW = 612, pageH = 792, margin = 36;
  const ops = [];
  const st = layout.state;
  const W = layout.metrics.widthPt, H = layout.metrics.heightPt;

  // 1. Top Proof Header Bar (extreme-width clamped -> oob=0)
  drawRectCmyk(ops, margin, 28, pageW - 2 * margin, 46, { fill: 'navy' }, pageH);
  const titleStr = clampSingleLine('InfantRegCard Local v1.0.0 — 16 CFR Part 1130 Prepress Proof Sheet', pageW - 2 * margin - 24, 12.5, true);
  const subRaw = `SKU: ${st.skuId || 'N/A'} | ${st.manufacturerName} | ${layout.category?.label || st.categoryId} | ${layout.metrics.cardWidthIn}" x ${layout.metrics.cardHeightIn}"`;
  const subStr = clampSingleLine(subRaw, pageW - 2 * margin - 24, 8.5, false);
  drawTextCmyk(ops, margin + 12, 46, titleStr, 12.5, true, 'white', pageH, 'left');
  drawTextCmyk(ops, margin + 12, 62, subStr, 8.5, false, 'white', pageH, 'left');

  // 2. Side-by-Side Vector Card Previews (auto-fitted to slot -> zero overlap & oob=0 for any card size)
  const slotW = 256, slotH = 342;
  const scale = Math.min(slotW / W, slotH / H);
  const drawW = W * scale, drawH = H * scale;
  const leftSlotX = margin + (slotW - drawW) / 2;
  const rightSlotX = pageW - margin - slotW + (slotW - drawW) / 2;
  const previewTopY = 102;
  const previewBottomPdfY = pageH - (previewTopY + drawH);

  drawTextCmyk(ops, margin + slotW / 2, 93, 'PAGE 1: FRONT (Top Purpose / Bottom Return Mail)', 9.0, true, 'navy', pageH, 'center');
  drawTextCmyk(ops, pageW - margin - slotW / 2, 93, 'PAGE 2: BACK (Contact / 5x7mm Comb Blocks)', 9.0, true, 'navy', pageH, 'center');

  const drawPreview = (face, dx) => {
    drawRectCmyk(ops, dx, previewTopY, drawW, drawH, { fill: 'white', stroke: 'black', sw: 0.9 }, pageH);
    ops.push(`q ${f(scale)} 0 0 ${f(scale)} ${f(dx)} ${f(previewBottomPdfY)} cm`);
    ops.push(...renderFaceLocalOps(face, W, H));
    ops.push('Q');
  };
  drawPreview(layout.front, leftSlotX);
  drawPreview(layout.back, rightSlotX);

  // 3. Prepress Specification & Statutory Compliance Checklist Box (full wrap, zero '...' truncation)
  const specY = previewTopY + drawH + 16;
  const specH = pageH - margin - specY;
  drawRectCmyk(ops, margin, specY, pageW - 2 * margin, specH, { fill: 'softBg', stroke: 'lightRule', sw: 0.8 }, pageH);
  drawTextCmyk(ops, margin + 12, specY + 17, 'PREPRESS PRODUCTION & 16 CFR PART 1130 COMPLIANCE SPECIFICATIONS', 9.2, true, 'navy', pageH, 'left');

  const comb = layout.metrics.comb;
  const specRows = [
    `1. Trim & Perforation: ${layout.metrics.cardWidthIn.toFixed(2)}" W x ${layout.metrics.cardHeightIn.toFixed(2)}" H (two ${layout.metrics.cardWidthIn.toFixed(2)}" x ${(layout.metrics.cardHeightIn / 2).toFixed(2)}" halves, midline duplex perforation at ${(layout.metrics.cardHeightIn / 2).toFixed(2)}").`,
    `2. Paper Stock & Attachment (§1130.6(a) / §1130.5(c)): Print on >= ${layout.metrics.stockThicknessIn.toFixed(3)}" (min 0.007 in / 7 pt) card stock; attach to product surface so consumer must notice and handle it.`,
    `3. Color & Typography (§1130.6(b)(2)): Native DeviceCMYK Pure Black (0,0,0,1), Helvetica-Bold, 100% Tz; Purpose >= 12.1pt (>=0.12" cap-ht), Other >= 10.1pt (>=0.10" cap-ht).`,
    `4. Comb Blocks (§1130.6(d)(2)): Exact 5.0mm x 7.0mm (${comb.cellWPt.toFixed(2)}pt x ${comb.cellHPt.toFixed(2)}pt) open-top cells — ${comb.fullCells} full-width cells (City: ${comb.cityCells}, State: 2, Zip: 5, Tel: 3-3-4).`,
    `5. USPS Postage Boundary (Zero-Forge BRM): Zero fabricated USPS FIM/barcodes/permit numbers. Affix pre-paid First-Class stamp or obtain official BRM artwork via USPS ABRM.`,
    `6. Recordkeeping & Privacy (§1130.3(b) / §1130.8): Recall/safety-alert use ONLY; retain registrant records >= 6 years post-manufacture; produce within 24h upon CPSC request.`,
    `7. Scope & Disclaimer: Excludes NHTSA 49 CFR 571.213 car seats / travel systems (§1130.1(b)). Offline prepress formatting utility only — not legal advice.`
  ];
  const specMaxW = pageW - 2 * margin - 24;
  let curY = specY + 33;
  for (const row of specRows) {
    const wrapped = wrapTextStrict(row, specMaxW, 7.6, false);
    for (const ln of wrapped.lines) {
      drawTextCmyk(ops, margin + 12, curY, ln, 7.6, false, 'black', pageH, 'left');
      curY += 10.6;
    }
    curY += 3.5;
  }

  return assemblePdfDocument([{ w: pageW, h: pageH, ops }]);
}
