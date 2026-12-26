// Unified 16 CFR Part 1130 Dual-Postcard Geometry Orchestrator for InfantRegCard Local v1.0.0
// Single Source of Truth consumed by both DeviceCMYK PDF & 1:1 Vector SVG renderers
import { CARD_LIMITS, evaluateCardCompliance } from './rules.mjs';
import { layoutFrontFace } from './geometry-front.mjs';
import { layoutBackFace } from './geometry-back.mjs';
import { PT_PER_IN } from './text-metrics.mjs';

export function buildCardLayout(rawState) {
  const compliance = evaluateCardCompliance(rawState);
  const st = compliance.state;
  const wIn = Number.isFinite(compliance.metrics.cardWidthIn)
    ? Math.min(CARD_LIMITS.maxWidthIn, Math.max(CARD_LIMITS.minWidthIn, compliance.metrics.cardWidthIn))
    : CARD_LIMITS.minWidthIn;
  const hIn = Number.isFinite(compliance.metrics.cardHeightIn)
    ? Math.min(CARD_LIMITS.maxHeightIn, Math.max(CARD_LIMITS.minHeightIn, compliance.metrics.cardHeightIn))
    : CARD_LIMITS.minHeightIn;

  const W = wIn * PT_PER_IN;
  const H = hIn * PT_PER_IN;
  const perfY = H / 2;

  const front = layoutFrontFace(st, compliance, W, H, perfY);
  const back = layoutBackFace(st, compliance, W, H, perfY);

  const errors = [...compliance.errors, ...front.errors, ...back.errors];
  return {
    ok: errors.length === 0,
    errors,
    warnings: compliance.warnings,
    state: st,
    category: compliance.category,
    metrics: {
      ...compliance.metrics,
      widthPt: W,
      heightPt: H,
      perfYPt: perfY,
      comb: back.combMetrics
    },
    front,
    back
  };
}
