// Zero-dependency Strict RFC 4180 Batch CSV Parser & Duplex PDF Exporter for InfantRegCard Local v1.0.0
// STRICT: Zero SheetJS; unclosed quotes, blank mandatory fields, bad booleans, extra cols & overflow all return ok: false
import { buildCardLayout } from './geometry.mjs';
import { generateBatchCardPdf } from './cmyk-pdf.mjs';
import { createBlankState } from './rules.mjs';

export const MAX_BATCH_ROWS = 100;

export const REQUIRED_CSV_COLS = [
  'sku_id', 'category_id', 'registration_mode', 'manufacturer_name',
  'street_address', 'city', 'state', 'zip', 'phone', 'manufacture_date'
];

export function parseCsvMatrix(text) {
  const rows = [];
  let row = [], field = '', inQuotes = false, justClosedQuote = false;
  const src = String(text ?? '').replace(/^\uFEFF/, '');
  for (let i = 0; i < src.length; i += 1) {
    const ch = src[i];
    if (inQuotes) {
      if (ch === '"' && src[i + 1] === '"') { field += '"'; i += 1; }
      else if (ch === '"') { inQuotes = false; justClosedQuote = true; }
      else field += ch;
    } else if (ch === ',') {
      row.push(field); field = ''; justClosedQuote = false;
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && src[i + 1] === '\n') i += 1;
      row.push(field); field = ''; justClosedQuote = false;
      if (row.some((c) => c.trim() !== '')) rows.push(row);
      row = [];
    } else if (justClosedQuote) {
      return { ok: false, error: 'Malformed CSV: unexpected character immediately after closing double-quote (").', rows: [] };
    } else if (ch === '"') {
      if (field.length > 0) return { ok: false, error: 'Malformed CSV: unexpected double-quote inside unquoted field.', rows: [] };
      inQuotes = true;
    } else {
      field += ch;
    }
  }
  if (inQuotes) {
    return { ok: false, error: 'Malformed CSV: unclosed double-quote (") detected before end of input.', rows: [] };
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    if (row.some((c) => c.trim() !== '')) rows.push(row);
  }
  return { ok: true, error: '', rows };
}

function parseStrictBool(raw, colName, rowErrors, defaultVal = false) {
  const s = String(raw ?? '').trim().toLowerCase();
  if (!s) return defaultVal;
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  rowErrors.push({ code: 'INVALID_BOOL', field: colName, msg: `Column "${colName}" has invalid boolean "${raw}" (use true/false).` });
  return defaultVal;
}

function buildRowState(rawObj, rowErrors) {
  const st = createBlankState();
  const req = (col, key) => {
    const v = String(rawObj[col] ?? '').trim();
    if (!v) rowErrors.push({ code: 'MISSING_REQUIRED_FIELD', field: key, msg: `Column "${col}" is required and cannot be blank.` });
    return v;
  };
  st.skuId = req('sku_id', 'skuId');
  st.categoryId = req('category_id', 'categoryId').toLowerCase();
  st.cardWidthIn = String(rawObj.card_width_in ?? '').trim() || '5.0';
  st.cardHeightIn = String(rawObj.card_height_in ?? '').trim() || '7.0';
  st.stockThicknessIn = String(rawObj.stock_thickness_in ?? '').trim() || '0.007';
  st.registrationMode = req('registration_mode', 'registrationMode').toLowerCase();
  st.websiteUrl = String(rawObj.website_url ?? '').trim();
  st.registrationEmail = String(rawObj.registration_email ?? '').trim();
  st.includeQr = parseStrictBool(rawObj.include_qr, 'include_qr', rowErrors, false);
  st.qrUrl = String(rawObj.qr_url ?? '').trim();
  st.postageMode = String(rawObj.postage_mode ?? '').trim().toLowerCase() || 'stamp_placeholder';
  st.manufacturerName = req('manufacturer_name', 'manufacturerName');
  st.brandName = String(rawObj.brand_name ?? '').trim();
  st.careOf = String(rawObj.care_of ?? '').trim();
  st.streetAddress = req('street_address', 'streetAddress');
  st.city = req('city', 'city');
  st.state = req('state', 'state');
  st.zip = req('zip', 'zip');
  st.useSeparateReturnAddress = parseStrictBool(rawObj.use_separate_return_address, 'use_separate_return_address', rowErrors, false);
  st.returnStreet = String(rawObj.return_street ?? '').trim();
  st.returnCity = String(rawObj.return_city ?? '').trim();
  st.returnState = String(rawObj.return_state ?? '').trim();
  st.returnZip = String(rawObj.return_zip ?? '').trim();
  st.phone = req('phone', 'phone');
  st.idMode = String(rawObj.id_mode ?? '').trim().toLowerCase() || 'name_and_number';
  st.modelName = String(rawObj.model_name ?? '').trim();
  st.modelNumber = String(rawObj.model_number ?? '').trim();
  st.pinNumber = String(rawObj.pin_number ?? '').trim();
  st.manufactureDate = req('manufacture_date', 'manufactureDate');
  st.dateIsCoded = parseStrictBool(rawObj.date_is_coded, 'date_is_coded', rowErrors, false);
  st.includeManufacturerOnBottomBack = parseStrictBool(rawObj.include_mfr_bottom_back, 'include_mfr_bottom_back', rowErrors, false);
  st.isCarSeatOrTravelSystem = parseStrictBool(rawObj.is_car_seat_or_travel_system, 'is_car_seat_or_travel_system', rowErrors, false);
  return st;
}

export function parseBatchCsv(csvText) {
  const parsed = parseCsvMatrix(csvText);
  if (!parsed.ok) return { ok: false, allValid: false, fatalError: parsed.error, rows: [] };
  const matrix = parsed.rows;
  if (matrix.length < 2) return { ok: false, allValid: false, fatalError: 'CSV must include a header row plus at least 1 SKU row.', rows: [] };
  const headers = matrix[0].map((h) => h.trim().toLowerCase());
  const missing = REQUIRED_CSV_COLS.filter((c) => !headers.includes(c));
  if (missing.length > 0) return { ok: false, allValid: false, fatalError: `Missing required CSV column(s): ${missing.join(', ')}.`, rows: [] };
  const dataRows = matrix.slice(1);
  if (dataRows.length > MAX_BATCH_ROWS) return { ok: false, allValid: false, fatalError: `Batch limit is ${MAX_BATCH_ROWS} SKUs (received ${dataRows.length}).`, rows: [] };

  const rows = dataRows.map((cols, idx) => {
    const csvErrors = cols.length > headers.length
      ? [{ code: 'CSV_EXTRA_COLS', field: 'csv', msg: `Row ${idx + 1} has ${cols.length} columns (expected ${headers.length}).` }] : [];
    const rawObj = {};
    headers.forEach((h, i) => { rawObj[h] = cols[i] !== undefined ? cols[i] : ''; });
    const state = buildRowState(rawObj, csvErrors);
    const layout = buildCardLayout(state);
    const seen = new Set(csvErrors.map((e) => `${e.code}:${e.field}`));
    const merged = [...csvErrors];
    for (const e of layout.errors) {
      const k = `${e.code}:${e.field}`;
      if (!seen.has(k)) { seen.add(k); merged.push(e); }
    }
    return {
      rowIndex: idx + 1, skuId: state.skuId || `(blank row ${idx + 1})`,
      ready: merged.length === 0, errors: merged, warnings: layout.warnings, layout
    };
  });
  const allValid = rows.length > 0 && rows.every((r) => r.ready);
  return { ok: allValid, allValid, fatalError: allValid ? '' : 'One or more CSV rows failed 16 CFR Part 1130 compliance or geometry checks.', rows };
}

export function exportBatchPdfFromCsv(csvText) {
  const res = parseBatchCsv(csvText);
  if (!res.ok || !res.allValid) return { ok: false, fatalError: res.fatalError, rows: res.rows, pdfBytes: null };
  const pdfBytes = generateBatchCardPdf(res.rows.map((r) => r.layout));
  return { ok: true, fatalError: '', rows: res.rows, pdfBytes };
}

export const SAMPLE_BATCH_CSV = [
  'sku_id,category_id,card_width_in,card_height_in,registration_mode,website_url,registration_email,include_qr,postage_mode,manufacturer_name,brand_name,care_of,street_address,city,state,zip,phone,id_mode,model_name,model_number,pin_number,manufacture_date,date_is_coded,include_mfr_bottom_back',
  'CRB-101,cribs,5.0,7.0,website,www.harborcreekbaby.com/register,,true,stamp_placeholder,Harbor Creek Baby Products LLC,Harbor Creek Nursery,,410 Meadowbrook Ave,Columbus,OH,43215,1-800-555-0194,name_and_number,Willow Convertible Crib,HC-CRB-420W,,January 2026,false,true',
  'NPW-202,nursing_pillows,5.0,7.0,email,,recall-reg@cloverloom.com,false,stamp_placeholder,Clover Loom Infant Goods Inc.,,Safety Reg Dept.,285 Cedar Mill Rd,Portland,OR,97229,1-888-555-0142,name_and_number,Organic Cotton Nursing Pillow,CL-NP-108,,02/2026,false,false',
  'ISC-303,infant_support_cushions,6.0,7.5,website,www.northstarinfant.com/register,,true,abrm_blank_zone,NorthStar Infant Gear Corp.,NorthStar Little,c/o SafeTrack Services,720 Industrial Pkwy,Minneapolis,MN,55414,1-877-555-0168,pin,Lounger Support Cushion,,PIN-NS26-88412,LOT-2603B,true,true'
].join('\n');
