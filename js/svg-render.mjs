// 1:1 Pure-Black Vector SVG Renderer for InfantRegCard Local v1.0.0
// Consumes the exact same geometry layout as DeviceCMYK PDF (Single Source of Truth; XML-valid)

function escXml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function n(v) { return Number(v).toFixed(3).replace(/0+$/, '').replace(/\.$/, '') || '0'; }

export function renderCardFaceSvg(layout, side = 'front') {
  const face = side === 'back' ? layout.back : layout.front;
  const W = layout.metrics.widthPt;
  const H = layout.metrics.heightPt;
  const wIn = layout.metrics.cardWidthIn;
  const hIn = layout.metrics.cardHeightIn;

  const els = [
    `<rect x="0" y="0" width="${n(W)}" height="${n(H)}" fill="#ffffff" stroke="#000000" stroke-width="0.5"/>`
  ];

  for (const r of face.rects || []) {
    const dash = r.dash ? ` stroke-dasharray="${r.dash}"` : '';
    els.push(`<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" fill="none" stroke="#000000" stroke-width="${n(r.sw)}"${dash}/>`);
  }

  for (const ln of face.rules || []) {
    const dash = ln.dash ? ` stroke-dasharray="${ln.dash}"` : '';
    els.push(`<line x1="${n(ln.x1)}" y1="${n(ln.y1)}" x2="${n(ln.x2)}" y2="${n(ln.y2)}" stroke="#000000" stroke-width="${n(ln.sw)}"${dash}/>`);
  }

  for (const cb of face.combs || []) {
    const yBot = cb.y + cb.cellH;
    const totalW = cb.count * cb.cellW;
    const dParts = [`M${n(cb.x)} ${n(yBot)} H${n(cb.x + totalW)}`];
    for (let i = 0; i <= cb.count; i += 1) {
      const vx = cb.x + i * cb.cellW;
      dParts.push(`M${n(vx)} ${n(cb.y)} V${n(yBot)}`);
    }
    els.push(`<path d="${dParts.join(' ')}" fill="none" stroke="#000000" stroke-width="${n(cb.sw)}" data-comb="${escXml(cb.field)}" data-cells="${cb.count}"/>`);
  }

  if (face.qr && face.qr.matrix) {
    const { x, y, size, matrix } = face.qr;
    const modSize = size / matrix.size;
    const qParts = [];
    for (let r = 0; r < matrix.size; r += 1) {
      for (let c = 0; c < matrix.size; c += 1) {
        if (!matrix.modules[r][c]) continue;
        qParts.push(`M${n(x + c * modSize)} ${n(y + r * modSize)}h${n(modSize)}v${n(modSize)}h-${n(modSize)}z`);
      }
    }
    els.push(`<path d="${qParts.join('')}" fill="#000000" data-qr="1130.8e"/>`);
  }

  for (const t of face.texts || []) {
    const anchor = t.align === 'center' ? 'middle' : t.align === 'right' ? 'end' : 'start';
    els.push(
      `<text x="${n(t.x)}" y="${n(t.y)}" font-family="Helvetica, Arial, sans-serif" font-weight="700" font-size="${n(t.fs)}" fill="#000000" text-anchor="${anchor}">${escXml(t.text)}</text>`
    );
  }

  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n(wIn)}in" height="${n(hIn)}in" viewBox="0 0 ${n(W)} ${n(H)}">\n  ${els.join('\n  ')}\n</svg>\n`;
}

export function renderCardSvgs(layout) {
  if (!layout || !layout.ok) {
    const codes = (layout?.errors || []).map((e) => e.code).join(', ') || 'INVALID_LAYOUT';
    throw new Error(`Cannot render SVG for non-compliant card layout (${codes}).`);
  }
  return {
    frontSvg: renderCardFaceSvg(layout, 'front'),
    backSvg: renderCardFaceSvg(layout, 'back')
  };
}
