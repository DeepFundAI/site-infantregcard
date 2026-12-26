// Front Face Geometry Engine for 16 CFR §1130.6(c) (Top Front Purpose + QR, Bottom Front Postage + Return Address)
// STRICT: Never silently truncates; enforces Purpose >= 12.1pt, Other >= 10.1pt, 100% Tz, zero-forge USPS postage placeholder
import { CARD_LIMITS, VERBATIM_TEXT } from './catalog.mjs';
import { generateQrMatrix } from './qr-vector.mjs';
import { measureTextPt, wrapTextStrict, wrapTextVariableWidth } from './text-metrics.mjs';

export function layoutFrontFace(state, compliance, W, H, perfY) {
  const errors = [];
  const margin = 18;
  const contentW = W - 2 * margin;
  const texts = [];
  const rules = [];
  const rects = [];
  let qr = null;

  // 1. Top Front Title (ALL CAPS, >= 0.12" Cap-Height => 13.0pt Bold)
  const titleFs = 13.0;
  const titleLines = ['PRODUCT REGISTRATION FOR', 'SAFETY ALERT OR RECALL ONLY.'];
  for (let i = 0; i < titleLines.length; i += 1) {
    if (measureTextPt(titleLines[i], titleFs, true) > contentW) {
      errors.push({ code: 'TEXT_OVERFLOW', field: 'cardWidthIn', msg: 'Top Front title exceeds card width.' });
    }
    texts.push({ x: W / 2, y: 33 + i * 15.5, text: titleLines[i], fs: titleFs, bold: true, align: 'center', zone: 'purpose' });
  }
  rules.push({ x1: margin, y1: 58, x2: W - margin, y2: 58, sw: 1.5, dash: '' });

  // 2. Optional §1130.8(e) Pure-Vector QR Code (bottom-right of Top Front)
  if (state.includeQr && compliance.metrics.effectiveQrUrl) {
    try {
      const qrMatrix = generateQrMatrix(compliance.metrics.effectiveQrUrl);
      const qrSize = 52;
      const qrX = W - margin - qrSize;
      const qrY = perfY - 12 - qrSize;
      qr = { x: qrX, y: qrY, size: qrSize, matrix: qrMatrix };
    } catch (e) {
      errors.push({ code: 'QR_ENCODE_FAILED', field: 'qrUrl', msg: e.message });
    }
  }

  // 3. Top Front Verbatim Purpose Statement (>= 12.1pt Bold, zero silent chop, zero QR overlap)
  const purposeText = compliance.metrics.purposeText;
  const purposeStartY = 80;
  let purposeFit = null;
  for (const fs of [12.2, CARD_LIMITS.purposeMinFsPt]) {
    const leading = fs === 12.2 ? 14.8 : 14.3;
    const widthForLine = (lineIdx) => {
      if (!qr) return contentW;
      const ly = purposeStartY + lineIdx * leading;
      return ly + fs * 0.25 >= qr.y - 6 ? (qr.x - margin - 10) : contentW;
    };
    const wRes = wrapTextVariableWidth(purposeText, widthForLine, fs, true);
    const lastBottom = purposeStartY + Math.max(0, wRes.lines.length - 1) * leading + fs * 0.25;
    if (wRes.ok && lastBottom <= perfY - 10) {
      purposeFit = { fs, leading, lines: wRes.lines };
      break;
    }
  }
  if (!purposeFit) {
    const fld = state.registrationMode === 'email' ? 'registrationEmail' : 'websiteUrl';
    errors.push({ code: 'TEXT_OVERFLOW', field: fld, msg: 'Top Front Purpose Statement overflows available height or contains an unbreakable token wider than the card at >=12.1pt.' });
  } else {
    purposeFit.lines.forEach((line, idx) => {
      texts.push({ x: margin, y: purposeStartY + idx * purposeFit.leading, text: line, fs: purposeFit.fs, bold: true, align: 'left', zone: 'purpose' });
    });
  }

  // 4. Midline Perforation (exact duplex registration)
  rules.push({ x1: 0, y1: perfY, x2: W, y2: perfY, sw: 0.75, dash: '3 2.5', isPerforation: true });

  // 5. Bottom Front USPS Postage Placeholder Box (ZERO fake USPS FIM/barcode/permit)
  const boxW = 122.4, boxH = 82.8;
  const boxX = W - margin - boxW;
  const boxY = perfY + 14;
  const isAbrm = state.postageMode === 'abrm_blank_zone';
  rects.push({ x: boxX, y: boxY, w: boxW, h: boxH, sw: isAbrm ? 0.9 : 1.1, dash: isAbrm ? '3 2' : '' });
  const postageLines = isAbrm
    ? ['USPS ABRM', 'ARTWORK ZONE', '(INSERT OFFICIAL', 'USPS ARTWORK', 'BEFORE PRESS)']
    : ['AFFIX PRE-PAID', 'FIRST-CLASS', 'POSTAGE STAMP', 'OR OFFICIAL', 'USPS ABRM', 'ARTWORK HERE'];
  const pFs = CARD_LIMITS.otherMinFsPt;
  const pLead = 11.4;
  const pStartY = boxY + (isAbrm ? 21.0 : 16.5);
  postageLines.forEach((line, idx) => {
    texts.push({ x: boxX + boxW / 2, y: pStartY + idx * pLead, text: line, fs: pFs, bold: true, align: 'center', zone: 'other' });
  });

  // 6. Bottom Front Pre-Addressed Manufacturer Return Address (§1130.6(c)(2))
  const addrX = Math.max(margin + 48, W * 0.22);
  const addrMaxW = W - addrX - margin;
  const addrStartY = perfY + 114;
  const retStreet = state.useSeparateReturnAddress ? state.returnStreet : state.streetAddress;
  const retCity = state.useSeparateReturnAddress ? state.returnCity : state.city;
  const retState = (state.useSeparateReturnAddress ? state.returnState : state.state).toUpperCase();
  const retZip = state.useSeparateReturnAddress ? state.returnZip : state.zip;

  const rawAddrLines = [
    state.brandName ? `${state.brandName} / ${state.manufacturerName}` : state.manufacturerName
  ];
  if (state.careOf) {
    rawAddrLines.push(/^c\/o\b/i.test(state.careOf) ? state.careOf : `c/o ${state.careOf}`);
  }
  rawAddrLines.push(retStreet, `${retCity}, ${retState} ${retZip}`);

  let addrFit = null;
  for (const fs of [11.0, 10.5, CARD_LIMITS.otherMinFsPt]) {
    const leading = fs * 1.28;
    const wrappedAll = [];
    let ok = true;
    for (const raw of rawAddrLines) {
      const r = wrapTextStrict(raw, addrMaxW, fs, true);
      if (!r.ok) { ok = false; break; }
      wrappedAll.push(...r.lines);
    }
    const lastBottom = addrStartY + Math.max(0, wrappedAll.length - 1) * leading + fs * 0.25;
    if (ok && lastBottom <= H - 14) {
      addrFit = { fs, leading, lines: wrappedAll };
      break;
    }
  }
  if (!addrFit) {
    errors.push({ code: 'TEXT_OVERFLOW', field: 'manufacturerName', msg: 'Bottom Front return mailing address overflows card bounds at >=10.1pt.' });
  } else {
    addrFit.lines.forEach((line, idx) => {
      texts.push({ x: addrX, y: addrStartY + idx * addrFit.leading, text: line, fs: addrFit.fs, bold: true, align: 'left', zone: 'other' });
    });
  }

  return { errors, texts, rules, rects, qr };
}
