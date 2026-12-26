// 16 CFR Part 1130 Authoritative Compliance Rules Engine for InfantRegCard Local v1.0.0
// Zero-dependency; strictly enforces 20 categories, NHTSA exclusion, case rules, §1130.3(b) privacy & anti-endorsement
import { CARD_LIMITS, DURABLE_PRODUCT_CATEGORIES, PRESETS, US_STATES, VERBATIM_TEXT } from './catalog.mjs';
import { findNonWinAnsiChars } from './winansi.mjs';

export { CARD_LIMITS, DURABLE_PRODUCT_CATEGORIES, PRESETS, US_STATES, VERBATIM_TEXT };

const CATEGORY_MAP = new Map(DURABLE_PRODUCT_CATEGORIES.map((c) => [c.id, c]));
const ID_MODES = new Set(['name_and_number', 'name_only', 'number_only', 'pin']);
const REG_MODES = new Set(['website', 'email']);
const POSTAGE_MODES = new Set(['stamp_placeholder', 'abrm_blank_zone']);

const MARKETING_RE = /\b(coupon|coupons|discount|discounts|promo|promotional|promotion|newsletter|subscribe|unsubscribe|warranty|marketing|sweepstakes|giveaway|free\s+gift|rebate|survey|rewards?|loyalty|exclusive\s+deal|bonus|upsell|opt[\s-]?in|mailing\s+list|special\s+offer)\b|%\s*off\b/i;
const ENDORSEMENT_RE = /\b(cpsc\s+approved|cpsc\s+certified|cpsc\s+endorsed|cpsc\s+seal|official\s+seal|government\s+approved|federal\s+approved|approved\s+by\s+cpsc|certified\s+by\s+cpsc|usps\s+approved)\b/i;
const CAR_SEAT_RE = /\b(car\s+seat|child\s+restraint\s+system|automobile\s+restraint|travel\s+system\s+with\s+car\s+seat|49\s+cfr\s+571\.213|nhtsa)\b/i;
const MONTH_NAME_RE = /\b(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/i;
const NUM_MONTH_YEAR_RE = /^(?:(0?[1-9]|1[0-2])[\/\-](19\d{2}|20\d{2})|(19\d{2}|20\d{2})[\/\-](0?[1-9]|1[0-2]))$/;

export function createBlankState() {
  return {
    skuId: '', categoryId: 'cribs', cardWidthIn: '5.0', cardHeightIn: '7.0', stockThicknessIn: '0.007',
    registrationMode: 'website', websiteUrl: '', registrationEmail: '', includeQr: false, qrUrl: '',
    postageMode: 'stamp_placeholder', manufacturerName: '', brandName: '', careOf: '',
    streetAddress: '', city: '', state: '', zip: '',
    useSeparateReturnAddress: false, returnStreet: '', returnCity: '', returnState: '', returnZip: '',
    phone: '', idMode: 'name_and_number', modelName: '', modelNumber: '', pinNumber: '',
    manufactureDate: '', dateIsCoded: false, includeManufacturerOnBottomBack: false, isCarSeatOrTravelSystem: false
  };
}

function isAllCapsText(str) {
  const letters = String(str || '').replace(/[^A-Za-z]/g, '');
  return letters.length >= 4 && letters === letters.toUpperCase();
}

function isValidMonthYear(str) {
  const s = String(str || '').trim();
  if (!s) return false;
  if (NUM_MONTH_YEAR_RE.test(s)) return true;
  return MONTH_NAME_RE.test(s) && /\b(19\d{2}|20\d{2})\b/.test(s);
}

function isValidWebsite(val) {
  const s = String(val || '').trim();
  return /^(?:https?:\/\/)?[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+(?::\d+)?(?:\/[^\s]*)?$/i.test(s);
}

function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(val || '').trim());
}

export function buildPurposeStatement(state) {
  const suffix = state.registrationMode === 'email'
    ? `${VERBATIM_TEXT.purposeEmailSuffix} ${state.registrationEmail}.`
    : `${VERBATIM_TEXT.purposeWebSuffix} ${state.websiteUrl.replace(/\.+$/, '')}.`;
  return `${VERBATIM_TEXT.purposeIntro} ${suffix}`;
}

export function evaluateCardCompliance(rawState) {
  const st = { ...createBlankState(), ...(rawState && typeof rawState === 'object' ? rawState : {}) };
  for (const k of Object.keys(st)) if (typeof st[k] === 'string') st[k] = st[k].trim();
  const errors = [], warnings = [];
  const err = (code, field, msg) => errors.push({ code, field, msg });
  const warn = (code, field, msg) => warnings.push({ code, field, msg });

  // 1. Category & NHTSA 49 CFR 571.213 exclusion (§1130.1(b) & §1130.2(a))
  const category = CATEGORY_MAP.get(st.categoryId) || null;
  if (!category) err('INVALID_CATEGORY', 'categoryId', `Product category "${st.categoryId}" is not one of the 20 durable infant/toddler categories in 16 CFR §1130.2(a).`);
  if (st.isCarSeatOrTravelSystem || CAR_SEAT_RE.test(`${st.modelName} ${st.brandName} ${st.skuId}`)) {
    err('NHTSA_49CFR571_213_EXCLUDED', 'isCarSeatOrTravelSystem', '16 CFR §1130.1(b) excludes automobile child restraint systems (car seats) and travel systems sold with one; those follow NHTSA 49 CFR 571.213.');
  }

  // 2. Physical card dimensions & paper stock (§1130.6(a))
  const wIn = st.cardWidthIn === '' ? NaN : Number(st.cardWidthIn);
  const hIn = st.cardHeightIn === '' ? NaN : Number(st.cardHeightIn);
  const thickIn = st.stockThicknessIn === '' ? NaN : Number(st.stockThicknessIn);
  if (!Number.isFinite(wIn)) err('INVALID_DIMENSIONS', 'cardWidthIn', 'Card width must be a valid number in inches.');
  else if (wIn < CARD_LIMITS.minWidthIn) err('CARD_TOO_SMALL', 'cardWidthIn', `16 CFR §1130.6(a) requires card width >= ${CARD_LIMITS.minWidthIn}" (got ${wIn}").`);
  else if (wIn > CARD_LIMITS.maxWidthIn) err('CARD_TOO_LARGE', 'cardWidthIn', `Card width cannot exceed ${CARD_LIMITS.maxWidthIn}" (got ${wIn}").`);
  if (!Number.isFinite(hIn)) err('INVALID_DIMENSIONS', 'cardHeightIn', 'Card height must be a valid number in inches.');
  else if (hIn < CARD_LIMITS.minHeightIn) err('CARD_TOO_SMALL', 'cardHeightIn', `16 CFR §1130.6(a) requires full card height >= ${CARD_LIMITS.minHeightIn}" (two >=3.5" halves; got ${hIn}").`);
  else if (hIn > CARD_LIMITS.maxHeightIn) err('CARD_TOO_LARGE', 'cardHeightIn', `Card height cannot exceed ${CARD_LIMITS.maxHeightIn}" (got ${hIn}").`);
  if (!Number.isFinite(thickIn) || thickIn < CARD_LIMITS.minThicknessIn) err('STOCK_TOO_THIN', 'stockThicknessIn', `16 CFR §1130.6(a) requires paper stock thickness >= 0.007 in (got "${st.stockThicknessIn}").`);

  // 3. Modes & USPS Postage Integrity
  if (!REG_MODES.has(st.registrationMode)) err('INVALID_REG_MODE', 'registrationMode', 'Registration mode must be "website" or "email".');
  if (!ID_MODES.has(st.idMode)) err('INVALID_ID_MODE', 'idMode', 'Product ID mode must be name_and_number, name_only, number_only, or pin.');
  if (!POSTAGE_MODES.has(st.postageMode)) err('INVALID_POSTAGE_MODE', 'postageMode', 'Postage mode must be stamp_placeholder or abrm_blank_zone (fabricated USPS FIM/barcodes are strictly prohibited).');

  // 4. WinAnsi / English, Privacy (§1130.3(b)), Anti-Endorsement & Strict Case (§1130.6(b)(2))
  const textFields = ['skuId', 'manufacturerName', 'brandName', 'careOf', 'streetAddress', 'city', 'state', 'zip', 'returnStreet', 'returnCity', 'returnState', 'returnZip', 'phone', 'websiteUrl', 'registrationEmail', 'qrUrl', 'modelName', 'modelNumber', 'pinNumber', 'manufactureDate'];
  const noAllCapsFields = ['manufacturerName', 'brandName', 'careOf', 'streetAddress', 'city', 'returnStreet', 'returnCity', 'modelName', 'websiteUrl', 'registrationEmail'];
  for (const fKey of textFields) {
    const val = st[fKey];
    if (!val) continue;
    const nonWin = findNonWinAnsiChars(val);
    if (nonWin.length > 0) err('NON_ENGLISH_OR_NON_WINANSI', fKey, `Field "${fKey}" contains unsupported/non-English characters (${nonWin.join(', ')}); 16 CFR §1130.5(b) requires English text.`);
    if (MARKETING_RE.test(val)) err('PRIVACY_MARKETING_PROHIBITED', fKey, `16 CFR §1130.3(b) prohibits marketing, coupon, warranty, or promotional language ("${fKey}").`);
    if (ENDORSEMENT_RE.test(val)) err('PROHIBITED_ENDORSEMENT', fKey, `Unauthorized CPSC/government endorsement or seal wording detected in "${fKey}".`);
    if (noAllCapsFields.includes(fKey) && isAllCapsText(val)) err('ALL_CAPS_PROHIBITED', fKey, `16 CFR §1130.6(b)(2) restricts ALL CAPS to the purpose title and retention statement only; use Capital & Lowercase in "${fKey}".`);
  }
  if (!st.dateIsCoded && st.manufactureDate && isAllCapsText(st.manufactureDate)) {
    err('ALL_CAPS_PROHIBITED', 'manufactureDate', '16 CFR §1130.6(b)(2) prohibits ALL CAPS in non-coded Manufacture Date (use e.g. "January 2026").');
  }

  // 5. Registration channel & optional QR (§1130.6(c)(1), §1130.8(e))
  if (st.registrationMode === 'website') {
    if (!isValidWebsite(st.websiteUrl)) err('INVALID_WEBSITE', 'websiteUrl', 'Valid registration website URL is required (e.g., www.brand.com/register).');
  } else if (!isValidEmail(st.registrationEmail)) {
    err('INVALID_EMAIL', 'registrationEmail', 'Valid registration e-mail address is required for Email-only mode (§1130.7(d)).');
  }
  const effectiveQrUrl = st.includeQr ? (st.qrUrl || (st.websiteUrl ? (/^https?:\/\//i.test(st.websiteUrl) ? st.websiteUrl : `https://${st.websiteUrl}`) : '')) : '';
  if (st.includeQr) {
    if (!/^https?:\/\/[^\s]+$/i.test(effectiveQrUrl)) err('INVALID_QR_URL', 'qrUrl', 'Optional §1130.8(e) QR code requires a direct http(s):// URL pointing to a §1130.7-compliant registration page.');
    else if (effectiveQrUrl.length > CARD_LIMITS.maxQrUrlChars) err('QR_URL_TOO_LONG', 'qrUrl', `QR URL exceeds ${CARD_LIMITS.maxQrUrlChars} characters.`);
  }

  // 6. Manufacturer U.S. contact & return address + phone (§1130.4(a), §1130.6(c)(2), §1130.6(d)(1))
  if (!st.manufacturerName) err('MISSING_REQUIRED_FIELD', 'manufacturerName', 'Manufacturer or importer name is required.');
  if (!st.streetAddress) err('MISSING_REQUIRED_FIELD', 'streetAddress', 'U.S. street or P.O. Box address is required.');
  if (!st.city) err('MISSING_REQUIRED_FIELD', 'city', 'U.S. city is required.');
  if (!US_STATES.has(st.state.toUpperCase())) err('INVALID_US_STATE', 'state', 'Valid 2-letter U.S. state/territory code is required (§1130.4(a)).');
  if (!/^\d{5}(?:-\d{4})?$/.test(st.zip)) err('INVALID_US_ZIP', 'zip', 'Valid 5-digit or ZIP+4 U.S. postal code is required.');
  if (st.useSeparateReturnAddress) {
    if (!st.returnStreet) err('MISSING_REQUIRED_FIELD', 'returnStreet', 'Return mailing street / P.O. Box is required when separate return address is enabled.');
    if (!st.returnCity) err('MISSING_REQUIRED_FIELD', 'returnCity', 'Return mailing city is required.');
    if (!US_STATES.has(st.returnState.toUpperCase())) err('INVALID_US_STATE', 'returnState', 'Valid 2-letter U.S. state code is required for return address.');
    if (!/^\d{5}(?:-\d{4})?$/.test(st.returnZip)) err('INVALID_US_ZIP', 'returnZip', 'Valid U.S. ZIP code is required for return address.');
  }
  const phoneDigits = st.phone.replace(/\D/g, '');
  if (phoneDigits.length < 10 || phoneDigits.length > 11) err('INVALID_PHONE', 'phone', 'Valid 10-digit U.S. telephone number is required.');
  else {
    const area = phoneDigits.length === 11 && phoneDigits.startsWith('1') ? phoneDigits.slice(1, 4) : phoneDigits.slice(0, 3);
    if (!['800', '888', '877', '866', '855', '844', '833'].includes(area)) warn('NON_TOLL_FREE_PHONE', 'phone', '16 CFR §1130.6(d)(1)(i) recommends a toll-free telephone number (800/888/877/etc.), if available.');
  }

  // 7. Model / PIN & Manufacture Date (§1130.4(a)(1)-(3))
  if ((st.idMode === 'name_and_number' || st.idMode === 'name_only') && !st.modelName) err('MISSING_REQUIRED_FIELD', 'modelName', 'Model Name is required for the selected ID mode.');
  if ((st.idMode === 'name_and_number' || st.idMode === 'number_only') && !st.modelNumber) err('MISSING_REQUIRED_FIELD', 'modelNumber', 'Model Number is required for the selected ID mode.');
  if (st.idMode === 'pin' && !st.pinNumber) err('MISSING_REQUIRED_FIELD', 'pinNumber', 'Product Identification Number (PIN) is required in PIN mode (§1130.4(a)(2)).');
  if (!st.manufactureDate) err('MISSING_REQUIRED_FIELD', 'manufactureDate', 'Manufacture Date (month and year) is required (§1130.4(a)(3)).');
  else if (!st.dateIsCoded && !isValidMonthYear(st.manufactureDate)) err('INVALID_MFG_DATE', 'manufactureDate', 'Manufacture Date must include month and year (e.g., "January 2026" or "01/2026"), or enable coded date mode (§1130.4(a)(3)).');
  if (st.dateIsCoded) warn('CODED_DATE_NOTICE', 'manufactureDate', 'Coded manufacture date enabled (§1130.4(a)(3)): ensure your internal records decode this code to exact month and year.');

  return {
    ok: errors.length === 0, errors, warnings, state: st, category,
    metrics: {
      cardWidthIn: wIn, cardHeightIn: hIn, stockThicknessIn: thickIn,
      purposeText: buildPurposeStatement(st), effectiveQrUrl
    }
  };
}
