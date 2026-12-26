// 16 CFR §1130.7 Compliant Zero-Dependency Static Web Registration Page Generator
// STRICT: Verbatim §1130.7(b) statement, ONLY 6 statutory fields, phone & email OPTIONAL, zero popups/banners/marketing
import { evaluateCardCompliance, VERBATIM_TEXT } from './rules.mjs';

function escHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeHomeUrl(url) {
  const s = String(url || '').trim();
  if (!s) return '';
  if (/^https?:\/\//i.test(s)) return s;
  return `https://${s.split('/')[0]}`;
}

export function generateWebRegistrationHtml(rawState, { formAction = '' } = {}) {
  const comp = evaluateCardCompliance(rawState);
  if (!comp.ok) {
    return { ok: false, errors: comp.errors, html: '' };
  }
  const st = comp.state;
  const homeUrl = st.registrationMode === 'website' ? normalizeHomeUrl(st.websiteUrl) : '';
  const homeLinkHtml = homeUrl
    ? `\n      <a href="${escHtml(homeUrl)}" rel="noopener noreferrer">Manufacturer Home Page</a>`
    : '';
  const mfrTitle = st.brandName ? `${st.manufacturerName} (${st.brandName})` : st.manufacturerName;
  const actionAttr = formAction ? ` action="${escHtml(formAction)}" method="post"` : ' method="post"';

  const modelNumField = st.idMode === 'pin'
    ? `<label for="pin">Product Identification Number (PIN) *</label>\n      <input id="pin" name="pin_number" type="text" required value="${escHtml(st.pinNumber)}">`
    : st.idMode === 'name_only'
      ? ''
      : `<label for="model_number">Product Model Number *</label>\n      <input id="model_number" name="model_number" type="text" required value="${escHtml(st.modelNumber)}">`;

  const modelNameField = (st.idMode === 'number_only' || (st.idMode === 'pin' && !st.modelName))
    ? ''
    : `<label for="model_name">Product Model Name *</label>\n      <input id="model_name" name="model_name" type="text" required value="${escHtml(st.modelName)}">`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; form-action 'self' https:;">
  <title>Product Registration — ${escHtml(mfrTitle)}</title>
  <style>
    :root { color-scheme: light; }
    * { box-sizing: border-box; }
    body { margin: 0; font-family: Arial, Helvetica, sans-serif; background: #ffffff; color: #000000; line-height: 1.5; }
    main { max-width: 640px; margin: 24px auto; padding: 20px; border: 2px solid #000000; }
    .purpose { font-weight: 700; font-size: 1rem; border-bottom: 2px solid #000000; padding-bottom: 12px; margin: 0 0 18px; }
    .mfr-bar { display: flex; justify-content: space-between; align-items: baseline; flex-wrap: wrap; gap: 8px; margin-bottom: 16px; font-size: 0.92rem; }
    .mfr-bar a { color: #000000; font-weight: 700; }
    fieldset { border: 1px solid #000000; margin: 0 0 16px; padding: 12px; }
    legend { font-weight: 700; padding: 0 6px; }
    label { display: block; font-weight: 700; margin: 10px 0 4px; font-size: 0.92rem; }
    input { width: 100%; padding: 8px; border: 1px solid #000000; font-size: 1rem; background: #ffffff; color: #000000; }
    .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
    .opt { font-weight: 400; font-size: 0.85rem; }
    button { width: 100%; padding: 12px; background: #000000; color: #ffffff; border: 0; font-size: 1rem; font-weight: 700; cursor: pointer; }
    #status { margin-top: 14px; padding: 10px; border: 1px solid #000000; display: none; font-weight: 700; }
    @media (max-width: 480px) { .row2 { grid-template-columns: 1fr; } }
  </style>
</head>
<body>
  <main>
    <p class="purpose">${escHtml(VERBATIM_TEXT.webRegPurpose)}</p>
    <div class="mfr-bar">
      <span><strong>Manufacturer:</strong> ${escHtml(mfrTitle)}</span>${homeLinkHtml}
    </div>
    <form id="cpscRegForm"${actionAttr} novalidate>
      <fieldset>
        <legend>Consumer Contact Information</legend>
        <label for="consumer_name">Consumer Name *</label>
        <input id="consumer_name" name="consumer_name" type="text" autocomplete="name" required>
        <label for="consumer_street">Mailing Address (Street) *</label>
        <input id="consumer_street" name="consumer_street" type="text" autocomplete="street-address" required>
        <div class="row2">
          <div>
            <label for="consumer_city">City *</label>
            <input id="consumer_city" name="consumer_city" type="text" autocomplete="address-level2" required>
          </div>
          <div>
            <label for="consumer_state">State (2-letter U.S.) *</label>
            <input id="consumer_state" name="consumer_state" type="text" autocomplete="address-level1" required>
          </div>
        </div>
        <label for="consumer_zip">ZIP Code *</label>
        <input id="consumer_zip" name="consumer_zip" type="text" autocomplete="postal-code" required>
        <label for="consumer_phone">Telephone Number <span class="opt">(Optional — not required to submit)</span></label>
        <input id="consumer_phone" name="consumer_phone" type="tel" autocomplete="tel">
        <label for="consumer_email">E-mail Address <span class="opt">(Optional — not required to submit)</span></label>
        <input id="consumer_email" name="consumer_email" type="email" autocomplete="email">
      </fieldset>
      <fieldset>
        <legend>Product Information</legend>
        ${modelNameField}
        ${modelNumField}
        <label for="manufacture_date">Date of Manufacture (Month and Year) *</label>
        <input id="manufacture_date" name="manufacture_date" type="text" required value="${escHtml(st.manufactureDate)}">
      </fieldset>
      <button type="submit">Submit Product Registration</button>
      <div id="status" role="status" aria-live="polite"></div>
    </form>
  </main>
  <script>
    (function () {
      var form = document.getElementById('cpscRegForm');
      var box = document.getElementById('status');
      form.addEventListener('submit', function (ev) {
        var invalid = [];
        var reqs = form.querySelectorAll('[required]');
        for (var i = 0; i < reqs.length; i += 1) {
          if (!reqs[i].value.trim()) invalid.push(reqs[i].name);
        }
        var zip = document.getElementById('consumer_zip').value.trim();
        if (zip && !/^\\d{5}(?:-\\d{4})?$/.test(zip)) invalid.push('consumer_zip');
        if (invalid.length > 0) {
          ev.preventDefault();
          box.style.display = 'block';
          box.textContent = 'Please complete or correct required field(s) before submitting: ' + invalid.join(', ') + '.';
          return;
        }
        if (!form.getAttribute('action')) {
          ev.preventDefault();
          box.style.display = 'block';
          box.textContent = 'Registration confirmed. Your product registration details have been validated (configure form action to connect your §1130.8 6-year recall database).';
        }
      });
    })();
  </script>
</body>
</html>
`;
  return { ok: true, errors: [], html };
}
