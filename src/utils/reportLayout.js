export const layoutControls = [
  ['maxParameters', 'Maximum parameters per page', 15, 1, 40, 1],
  ['top', 'Top margin', 37, 30, 75, 0.5],
  ['bottom', 'Bottom margin', 72, 72, 105, 0.5],
  ['left', 'Left margin', 12, 5, 35, 0.5],
  ['right', 'Right margin', 12, 5, 35, 0.5],
  ['rowVertical', 'Vertical row padding', 1.5, 0, 5, 0.1],
  ['rowHorizontal', 'Horizontal row padding', 2, 0, 8, 0.1],
  ['investigationSpacing', 'Spacing before investigation', 1, 0, 16, 0.5],
  ['interpretationY', 'Vertical offset', 0, 0, 70, 0.5],
  ['interpretationX', 'Horizontal offset', 0, 0, 45, 0.5],
  ['interpretationTop', 'Top spacing', 0, 0, 25, 0.5],
  ['interpretationBottom', 'Bottom spacing', 0, 0, 25, 0.5],
  ['interpretationLeft', 'Left spacing', 0, 0, 25, 0.5],
  ['interpretationRight', 'Right spacing', 0, 0, 25, 0.5],
  ['interpretationPadding', 'Container padding', 0, 0, 12, 0.5],
  ['interpretationWidth', 'Maximum container width', 186, 55, 200, 0.5],
];

const choices = {
  placement: ['after', 'end', 'separate', 'custom'],
  alignment: ['left', 'center', 'right'],
  pageBreak: ['together', 'split', 'new-page'],
};

export const defaultReportLayout = Object.freeze({
  ...Object.fromEntries(layoutControls.map(([key, , value]) => [key, value])),
  placement: 'after', alignment: 'left', pageBreak: 'together',
});

export function normalizeReportLayout(input) {
  if (!input || typeof input !== 'object') return null;
  const resolved = { ...defaultReportLayout };
  for (const [key, , , min, max, step] of layoutControls) {
    if (typeof input[key] !== 'number' || !Number.isFinite(input[key])) continue;
    resolved[key] = Number(Math.min(max, Math.max(min, Math.round(input[key] / step) * step)).toFixed(2));
  }
  for (const [key, values] of Object.entries(choices)) {
    if (values.includes(input[key])) resolved[key] = input[key];
  }
  return resolved;
}

export function resolveReportLayout(input) {
  const resolved = normalizeReportLayout(input);
  if (!resolved) return null;
  return Object.keys(resolved).some(key => resolved[key] !== defaultReportLayout[key]) ? resolved : null;
}

export function reportLayoutStyles(layout) {
  if (!layout) return undefined;
  const values = {
    'page-top': layout.top, 'page-bottom': layout.bottom, 'side-left': layout.left, 'side-right': layout.right,
    'row-y': layout.rowVertical, 'row-x': layout.rowHorizontal, 'investigation-gap': layout.investigationSpacing,
    'note-top': layout.interpretationTop + (layout.placement === 'custom' ? layout.interpretationY : 0),
    'note-bottom': layout.interpretationBottom,
    'note-left': layout.interpretationLeft + (layout.placement === 'custom' ? layout.interpretationX : 0),
    'note-right': layout.interpretationRight, 'note-padding': layout.interpretationPadding,
    'note-width': layout.interpretationWidth,
  };
  return {
    ...Object.fromEntries(Object.entries(values).map(([key, value]) => ['--' + key, value + 'mm'])),
    '--note-auto-left': layout.alignment === 'left' ? '0' : 'auto',
    '--note-auto-right': layout.alignment === 'right' ? '0' : 'auto',
  };
}
