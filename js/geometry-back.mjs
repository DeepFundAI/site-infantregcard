// Back Face Geometry Engine for 16 CFR §1130.6(d) (Top Back Contact + Box + Retention, Bottom Back 5x7mm Combs + Box)
// STRICT: Exact 5.0mm x 7.0mm comb blocks dynamically scaled to card width; >=10.1pt Bold pure black; zero silent truncation
import { CARD_LIMITS, VERBATIM_TEXT } from './catalog.mjs';
import { measureTextPt, PT_PER_IN, PT_PER_MM, wrapTextStrict } from './text-metrics.mjs';

function buildProductLines(state, includeManufacturer) {
  const rows = [];
  if (includeManufacturer && state.manufacturerName) rows.push(`Manufacturer: ${state.manufacturerName}`);
  if (state.idMode === 'name_and_number' || state.idMode === 'name_only' || (state.idMode === 'pin' && state.modelName)) {
    rows.push(`Model Name: ${state.modelName}`);
  }
  if (state.idMode === 'name_and_number' || state.idMode === 'number_only') {
    rows.push(`Model Number: ${state.modelNumber}`);
  }
  if (state.idMode === 'pin') {
    rows.push(`PIN: ${state.pinNumber}`);
  }
  rows.push(`Manufacture Date: ${state.manufactureDate}`);
  return rows;
}

export function layoutBackFace(state, compliance, W, H, perfY) {
  const errors = [];
  const texts = [];
  const rules = [];
  const rects = [];
  const combs = [];

  // 1. Top Back Centered Underlined Heading (§1130.6(d)(1)(i))
  const headFs = 11.2;
  const headText = VERBATIM_TEXT.contactHeading;
  const headW = measureTextPt(headText, headFs, true);
  texts.push({ x: W / 2, y: 24, text: headText, fs: headFs, bold: true, align: 'center', zone: 'other' });
  rules.push({ x1: W / 2 - headW / 2, y1: 26.5, x2: W / 2 + headW / 2, y2: 26.5, sw: 1.0, dash: '' });

  // 2. Top Back Retention Statement pinned right above perforation (§1130.6(d)(1)(ii))
  const retFs = 10.5;
  const retY2 = perfY - 11;
  const retY1 = perfY - 24.5;
  const retTopLimit = perfY - 36;
  texts.push({ x: W / 2, y: retY1, text: VERBATIM_TEXT.retentionLine1, fs: retFs, bold: true, align: 'center', zone: 'other' });
  texts.push({ x: W / 2, y: retY2, text: VERBATIM_TEXT.retentionLine2, fs: retFs, bold: true, align: 'center', zone: 'other' });

  // 3. Top Back Contact Info (sentence format) + Framed Product Box
  const displayName = state.brandName ? `${state.manufacturerName} (${state.brandName})` : state.manufacturerName;
  const sentenceAddr = `${displayName} \u2022 ${state.streetAddress} \u2022 ${state.city}, ${state.state.toUpperCase()} ${state.zip}`;
  const channelLine = state.registrationMode === 'email' ? state.registrationEmail : state.websiteUrl;
  const contactRaw = [sentenceAddr, channelLine, state.phone];
  const topProdRaw = buildProductLines(state, false);

  const boxX = 24, boxW = W - 48, innerPadX = 8;
  let topFit = null;
  for (const cfg of [{ fs: 10.4, padY: 7, gap: 9 }, { fs: CARD_LIMITS.otherMinFsPt, padY: 5.5, gap: 6 }]) {
    const leading = cfg.fs * 1.25;
    const cLines = [];
    let ok = true;
    for (const raw of contactRaw) {
      const r = wrapTextStrict(raw, W - 36, cfg.fs, true);
      if (!r.ok) { ok = false; break; }
      cLines.push(...r.lines);
    }
    const pLines = [];
    for (const raw of topProdRaw) {
      const r = wrapTextStrict(raw, boxW - innerPadX * 2, cfg.fs, true);
      if (!r.ok) { ok = false; break; }
      pLines.push(...r.lines);
    }
    if (!ok) continue;
    const cStartY = 43;
    const cBottom = cStartY + Math.max(0, cLines.length - 1) * leading + cfg.fs * 0.25;
    const boxY = cBottom + cfg.gap;
    const boxH = cfg.padY * 2 + pLines.length * leading - (leading - cfg.fs * 0.9);
    if (boxY + boxH <= retTopLimit) {
      topFit = { ...cfg, leading, cStartY, cLines, boxY, boxH, pLines };
      break;
    }
  }
  if (!topFit) {
    errors.push({ code: 'TEXT_OVERFLOW', field: 'modelName', msg: 'Top Back contact info or product box overflows into the Retention Statement at >=10.1pt.' });
  } else {
    topFit.cLines.forEach((line, idx) => {
      texts.push({ x: W / 2, y: topFit.cStartY + idx * topFit.leading, text: line, fs: topFit.fs, bold: true, align: 'center', zone: 'other' });
    });
    rects.push({ x: boxX, y: topFit.boxY, w: boxW, h: topFit.boxH, sw: 1.5, dash: '' });
    topFit.pLines.forEach((line, idx) => {
      texts.push({ x: boxX + innerPadX, y: topFit.boxY + topFit.padY + topFit.fs * 0.78 + idx * topFit.leading, text: line, fs: topFit.fs, bold: true, align: 'left', zone: 'other' });
    });
  }

  // 4. Midline Perforation (exact duplex registration)
  rules.push({ x1: 0, y1: perfY, x2: W, y2: perfY, sw: 0.75, dash: '3 2.5', isPerforation: true });

  // 5. Bottom Back 5.0mm x 7.0mm Open-Top Comb Blocks (§1130.6(d)(2)(i))
  const cellW = CARD_LIMITS.combCellWMm * PT_PER_MM;
  const cellH = CARD_LIMITS.combCellHMm * PT_PER_MM;
  const cardWidthMm = (W / PT_PER_IN) * 25.4;
  const fullCells = Math.floor((cardWidthMm - 2 * CARD_LIMITS.combMarginMm) / CARD_LIMITS.combCellWMm);
  const totalCombW = fullCells * cellW;
  const combX = (W - totalCombW) / 2;
  const cityCells = fullCells - 9; // 1 gap + 2 State + 1 gap + 5 Zip = 9
  const stateX = combX + (cityCells + 1) * cellW;
  const zipX = combX + (cityCells + 4) * cellW;
  const labelFs = CARD_LIMITS.otherMinFsPt;
  const rowPitch = 33.8;
  const row0BaseY = perfY + 13.5;

  const addCombRow = (rowIdx, labels, groups, hyphens = []) => {
    const labelY = row0BaseY + rowIdx * rowPitch;
    const combTop = labelY + 3.5;
    for (const lb of labels) {
      texts.push({ x: lb.x, y: labelY, text: lb.text, fs: labelFs, bold: true, align: 'left', zone: 'other' });
    }
    for (const g of groups) {
      combs.push({ x: g.x, y: combTop, count: g.count, cellW, cellH, sw: 0.65, field: g.field });
    }
    for (const hx of hyphens) {
      texts.push({ x: hx, y: combTop + cellH * 0.65, text: '-', fs: labelFs, bold: true, align: 'center', zone: 'other' });
    }
    return combTop + cellH;
  };

  addCombRow(0, [{ x: combX, text: 'Name' }], [{ x: combX, count: fullCells, field: 'name' }]);
  addCombRow(1, [{ x: combX, text: 'Mailing Address' }], [{ x: combX, count: fullCells, field: 'address' }]);
  addCombRow(2, [
    { x: combX, text: 'City' }, { x: stateX, text: 'State' }, { x: zipX, text: 'Zip Code' }
  ], [
    { x: combX, count: cityCells, field: 'city' },
    { x: stateX, count: 2, field: 'state' },
    { x: zipX, count: 5, field: 'zip' }
  ]);
  addCombRow(3, [{ x: combX, text: 'Telephone Number' }], [
    { x: combX, count: 3, field: 'tel1' },
    { x: combX + 4 * cellW, count: 3, field: 'tel2' },
    { x: combX + 8 * cellW, count: 4, field: 'tel3' }
  ], [combX + 3.5 * cellW, combX + 7.5 * cellW]);
  const lastCombBottom = addCombRow(4, [{ x: combX, text: 'E-mail address' }], [{ x: combX, count: fullCells, field: 'email' }]);

  // 6. Bottom Back Framed Product Information Box (§1130.6(d)(2)(ii))
  const botProdRaw = buildProductLines(state, Boolean(state.includeManufacturerOnBottomBack));
  const botFs = CARD_LIMITS.otherMinFsPt;
  const botLead = 12.2;
  const botPadY = 5.5;
  const botLines = [];
  let botOk = true;
  for (const raw of botProdRaw) {
    const r = wrapTextStrict(raw, boxW - innerPadX * 2, botFs, true);
    if (!r.ok) { botOk = false; break; }
    botLines.push(...r.lines);
  }
  const botBoxY = lastCombBottom + 7;
  const botBoxH = botPadY * 2 + botLines.length * botLead - (botLead - botFs * 0.9);
  if (!botOk || botBoxY + botBoxH > H - 6) {
    errors.push({ code: 'TEXT_OVERFLOW', field: 'modelName', msg: 'Bottom Back product box overflows card height at >=10.1pt (shorten model fields or increase card height).' });
  } else {
    rects.push({ x: boxX, y: botBoxY, w: boxW, h: botBoxH, sw: 1.5, dash: '' });
    botLines.forEach((line, idx) => {
      texts.push({ x: boxX + innerPadX, y: botBoxY + botPadY + botFs * 0.78 + idx * botLead, text: line, fs: botFs, bold: true, align: 'left', zone: 'other' });
    });
  }

  return {
    errors, texts, rules, rects, combs,
    combMetrics: { cellWMm: CARD_LIMITS.combCellWMm, cellHMm: CARD_LIMITS.combCellHMm, cellWPt: cellW, cellHPt: cellH, fullCells, cityCells, stateCells: 2, zipCells: 5 }
  };
}
