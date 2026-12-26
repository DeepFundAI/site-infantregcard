// Zero-dependency ISO 32000-1 Native DeviceCMYK Vector PDF 1.4 Primitives for InfantRegCard Local v1.0.0
// STRICT: Emits ONLY DeviceCMYK operators (k/K) — ZERO DeviceRGB (rg/RG); explicit 100 Tz in EVERY BT...ET
import { measureTextPt } from './text-metrics.mjs';
import { encodePdfWinAnsi } from './winansi.mjs';

export function f(n) { return Number(n).toFixed(3).replace(/0+$/, '').replace(/\.$/, '') || '0'; }
export function fSize(n) {
  const s = Number(n).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
  return s.includes('.') ? s : `${s}.00`;
}

export const CMYK = {
  black: '0 0 0 1',
  white: '0 0 0 0',
  navy: '1 0.72 0.20 0.55',
  gray: '0 0 0 0.55',
  lightRule: '0 0 0 0.20',
  softBg: '0 0 0 0.04'
};

export function drawTextCmyk(ops, x, topY, text, fs, bold, colorKey, pageH, align = 'left') {
  const display = String(text ?? '');
  if (!display) return;
  const encoded = encodePdfWinAnsi(display);
  const fontKey = bold ? 'F2' : 'F1';
  let tx = x;
  if (align === 'center') tx = x - measureTextPt(display, fs, bold, 1.0) / 2;
  else if (align === 'right') tx = x - measureTextPt(display, fs, bold, 1.0);
  const cmyk = CMYK[colorKey] || CMYK.black;
  ops.push(`BT /${fontKey} ${fSize(fs)} Tf 100 Tz ${cmyk} k ${f(tx)} ${f(pageH - topY)} Td (${encoded}) Tj ET`);
}

export function drawLineCmyk(ops, x1, topY1, x2, topY2, sw, colorKey, pageH, dash = '') {
  const cmyk = CMYK[colorKey] || CMYK.black;
  const dashOp = dash ? `[${dash}] 0 d ` : '';
  ops.push(`q ${cmyk} K ${f(sw)} w 0 J ${dashOp}${f(x1)} ${f(pageH - topY1)} m ${f(x2)} ${f(pageH - topY2)} l S Q`);
}

export function drawRectCmyk(ops, x, topY, w, h, { fill = '', stroke = '', sw = 0.8, dash = '' } = {}, pageH) {
  const py = pageH - topY - h;
  ops.push('q');
  if (fill) ops.push(`${CMYK[fill] || CMYK.black} k`);
  if (stroke) ops.push(`${CMYK[stroke] || CMYK.black} K ${f(sw)} w`);
  if (dash) ops.push(`[${dash}] 0 d`);
  const op = fill && stroke ? 'B' : fill ? 'f' : 'S';
  ops.push(`${f(x)} ${f(py)} ${f(w)} ${f(h)} re ${op}`);
  ops.push('Q');
}

export function drawCombCmyk(ops, comb, pageH) {
  const { x, y, count, cellW, cellH, sw } = comb;
  const yTop = pageH - y;
  const yBot = pageH - (y + cellH);
  const totalW = count * cellW;
  const segs = [`${f(x)} ${f(yBot)} m ${f(x + totalW)} ${f(yBot)} l`];
  for (let i = 0; i <= count; i += 1) {
    const vx = x + i * cellW;
    segs.push(`${f(vx)} ${f(yTop)} m ${f(vx)} ${f(yBot)} l`);
  }
  ops.push(`q ${CMYK.black} K ${f(sw)} w 0 J ${segs.join(' ')} S Q`);
}

export function drawQrCmyk(ops, qr, pageH) {
  if (!qr || !qr.matrix) return;
  const { x, y, size, matrix } = qr;
  const modSize = size / matrix.size;
  ops.push(`q ${CMYK.black} k`);
  for (let r = 0; r < matrix.size; r += 1) {
    for (let c = 0; c < matrix.size; c += 1) {
      if (!matrix.modules[r][c]) continue;
      const mx = x + c * modSize;
      const my = pageH - (y + (r + 1) * modSize);
      ops.push(`${f(mx)} ${f(my)} ${f(modSize)} ${f(modSize)} re f`);
    }
  }
  ops.push('Q');
}

export function drawCropAndRegMarksCmyk(ops, x, topY, w, h, perfY, pageH) {
  const gap = 3, len = 10, sw = 0.45;
  // 4 corner crop marks
  drawLineCmyk(ops, x - gap - len, topY, x - gap, topY, sw, 'black', pageH);
  drawLineCmyk(ops, x, topY - gap - len, x, topY - gap, sw, 'black', pageH);
  drawLineCmyk(ops, x + w + gap, topY, x + w + gap + len, topY, sw, 'black', pageH);
  drawLineCmyk(ops, x + w, topY - gap - len, x + w, topY - gap, sw, 'black', pageH);
  drawLineCmyk(ops, x - gap - len, topY + h, x - gap, topY + h, sw, 'black', pageH);
  drawLineCmyk(ops, x, topY + h + gap, x, topY + h + gap + len, sw, 'black', pageH);
  drawLineCmyk(ops, x + w + gap, topY + h, x + w + gap + len, topY + h, sw, 'black', pageH);
  drawLineCmyk(ops, x + w, topY + h + gap, x + w, topY + h + gap + len, sw, 'black', pageH);
  // Perforation exterior ticks (exact duplex alignment)
  drawLineCmyk(ops, x - gap - len, topY + perfY, x - gap, topY + perfY, 0.5, 'black', pageH, '2 1.5');
  drawLineCmyk(ops, x + w + gap, topY + perfY, x + w + gap + len, topY + perfY, 0.5, 'black', pageH, '2 1.5');
  // 4 registration crosshairs (top/bottom/left/right centered 18pt outside trim)
  const cross = (cx, cy) => {
    const r = 3.5, k = 0.5523 * r, py = pageH - cy;
    ops.push(`q ${CMYK.black} K 0.4 w ${f(cx - 6)} ${f(py)} m ${f(cx + 6)} ${f(py)} l ${f(cx)} ${f(py - 6)} m ${f(cx)} ${f(py + 6)} l S`);
    ops.push(`${f(cx + r)} ${f(py)} m ${f(cx + r)} ${f(py + k)} ${f(cx + k)} ${f(py + r)} ${f(cx)} ${f(py + r)} c ${f(cx - k)} ${f(py + r)} ${f(cx - r)} ${f(py + k)} ${f(cx - r)} ${f(py)} c ${f(cx - r)} ${f(py - k)} ${f(cx - k)} ${f(py - r)} ${f(cx)} ${f(py - r)} c ${f(cx + k)} ${f(py - r)} ${f(cx + r)} ${f(py - k)} ${f(cx + r)} ${f(py)} c S Q`);
  };
  cross(x + w / 2, topY - 18);
  cross(x + w / 2, topY + h + 18);
  cross(x - 18, topY + h * 0.25);
  cross(x + w + 18, topY + h * 0.25);
}

export function assemblePdfDocument(pages) {
  const objects = [];
  const addObj = (body) => { objects.push(body); return objects.length; };
  const catalogId = addObj('');
  const pagesId = addObj('');
  const f1Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
  const f2Id = addObj('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>');

  const pageIds = [];
  for (const pg of pages) {
    const stream = pg.ops.join('\n') + '\n';
    const contentId = addObj(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`);
    pageIds.push(addObj(`<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${f(pg.w)} ${f(pg.h)}] /Resources << /Font << /F1 ${f1Id} 0 R /F2 ${f2Id} 0 R >> >> /Contents ${contentId} 0 R >>`));
  }
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;
  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  const chunks = ['%PDF-1.4\n'];
  const offsets = [0];
  let byteLen = chunks[0].length;
  for (let i = 0; i < objects.length; i += 1) {
    offsets.push(byteLen);
    const block = `${i + 1} 0 obj\n${objects[i]}\nendobj\n`;
    chunks.push(block);
    byteLen += block.length;
  }
  const xrefPos = byteLen;
  chunks.push(`xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`);
  for (let i = 1; i <= objects.length; i += 1) chunks.push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  chunks.push(`trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefPos}\n%%EOF\n`);

  const text = chunks.join('');
  const bytes = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i += 1) bytes[i] = text.charCodeAt(i) & 0xff;
  return bytes;
}
