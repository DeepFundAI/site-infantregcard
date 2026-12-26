// Offline Download Helpers & Strict Whitelist JSON Importer for InfantRegCard Local v1.0.0
import { createBlankState, DURABLE_PRODUCT_CATEGORIES } from './rules.mjs';

const VALID_CATEGORIES = new Set(DURABLE_PRODUCT_CATEGORIES.map((c) => c.id));
const VALID_REG_MODES = new Set(['website', 'email']);
const VALID_POSTAGE_MODES = new Set(['stamp_placeholder', 'abrm_blank_zone']);
const VALID_ID_MODES = new Set(['name_and_number', 'name_only', 'number_only', 'pin']);

export const STRING_KEYS = [
  'skuId', 'categoryId', 'cardWidthIn', 'cardHeightIn', 'stockThicknessIn',
  'registrationMode', 'websiteUrl', 'registrationEmail', 'qrUrl', 'postageMode',
  'manufacturerName', 'brandName', 'careOf', 'streetAddress', 'city', 'state', 'zip',
  'returnStreet', 'returnCity', 'returnState', 'returnZip', 'phone',
  'idMode', 'modelName', 'modelNumber', 'pinNumber', 'manufactureDate'
];

export const BOOL_KEYS = [
  'includeQr', 'useSeparateReturnAddress', 'dateIsCoded',
  'includeManufacturerOnBottomBack', 'isCarSeatOrTravelSystem'
];

export function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;')
    .replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

export function sanitizeFilename(name) {
  const clean = String(name || 'infantregcard').toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
  return (clean || 'infantregcard').slice(0, 48);
}

function triggerBlobDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export function downloadPdfBytes(bytes, filename) {
  triggerBlobDownload(new Blob([bytes], { type: 'application/pdf' }), filename);
}

export function downloadSvgFile(svgText, filename) {
  triggerBlobDownload(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), filename);
}

export function downloadHtmlFile(htmlText, filename) {
  triggerBlobDownload(new Blob([htmlText], { type: 'text/html;charset=utf-8' }), filename);
}

export function downloadJsonFile(obj, filename) {
  triggerBlobDownload(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' }), filename);
}

export function downloadCsvText(csvText, filename) {
  triggerBlobDownload(new Blob([csvText], { type: 'text/csv;charset=utf-8' }), filename);
}

export function parseImportedCardJson(rawText) {
  let doc;
  try { doc = JSON.parse(rawText); } catch { throw new Error('Invalid JSON syntax.'); }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('Root JSON must be a non-empty object.');
  }
  if (Object.keys(doc).length === 0) {
    throw new Error('Empty JSON object {} rejected. Prior workbench state preserved.');
  }
  if (doc.format !== 'infantregcard-local-v1') {
    throw new Error('Unsupported JSON format (expected "infantregcard-local-v1").');
  }
  if (!doc.state || typeof doc.state !== 'object' || Array.isArray(doc.state) || Object.keys(doc.state).length === 0) {
    throw new Error('Missing or empty "state" object.');
  }

  const src = doc.state;
  const allowed = new Set([...STRING_KEYS, ...BOOL_KEYS]);
  for (const k of Object.keys(src)) {
    if (!allowed.has(k)) throw new Error(`Unknown state property "${k}".`);
  }
  if (!src.skuId && !src.manufacturerName && !src.modelName) {
    throw new Error('State must include at least one identifier ("skuId", "manufacturerName", or "modelName").');
  }

  const out = createBlankState();
  for (const k of STRING_KEYS) {
    if (src[k] !== undefined) {
      if (typeof src[k] !== 'string' && typeof src[k] !== 'number') {
        throw new Error(`Field "${k}" must be a scalar string or number.`);
      }
      out[k] = String(src[k]);
    }
  }
  for (const k of BOOL_KEYS) {
    if (src[k] !== undefined) {
      if (typeof src[k] !== 'boolean') {
        throw new Error(`Field "${k}" must be a strict boolean.`);
      }
      out[k] = src[k];
    }
  }

  if (!VALID_CATEGORIES.has(out.categoryId)) throw new Error(`Invalid categoryId "${out.categoryId}".`);
  if (!VALID_REG_MODES.has(out.registrationMode)) throw new Error(`Invalid registrationMode "${out.registrationMode}".`);
  if (!VALID_POSTAGE_MODES.has(out.postageMode)) throw new Error(`Invalid postageMode "${out.postageMode}".`);
  if (!VALID_ID_MODES.has(out.idMode)) throw new Error(`Invalid idMode "${out.idMode}".`);

  return out;
}
