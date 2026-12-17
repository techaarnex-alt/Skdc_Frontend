export const titres = ['1/20', '1/40', '1/80', '1/160', '1/320', '1/640'];
export const antigens = ['S. typhi O', 'S. typhi H', 'S. paratyphi AH', 'S. paratyphi BH'];
const names = [
  /^(?:widalsalmonellatyphio(?:to)?|styphio)$/,
  /^(?:widalsalmonellatyphih(?:th)?|styphih)$/,
  /^(?:widalsalmonellatyphiah(?:ah)?|sparatyphiah)$/,
  /^(?:widalsalmonellatyphibh(?:bh)?|sparatyphibh)$/,
];

// Leave historical scalar results and other panels on their original rendering path.
export function widalRows(title, rows) {
  if (!/^widal test$/i.test(title?.trim()) || rows.length !== 4 ||
    rows.some(r => !r.reportItemId || r.formulaSnapshot || (!r.widal && String(r.value ?? '').trim()) ||
      ['calculated', 'select', 'multi-select', 'radio'].includes(r.resultConfig?.control))) return null;
  const ordered = names.map(pattern => rows.find(row => pattern.test(row.name.toLowerCase().replace(/[^a-z]/g, ''))));
  return ordered.every(Boolean) ? ordered : null;
}

export function widalGroups(rows, services = []) {
  const panels = new Map();
  for (const row of rows) {
    if (!row.bookedServiceId) continue;
    if (!panels.has(row.bookedServiceId)) panels.set(row.bookedServiceId, []);
    panels.get(row.bookedServiceId).push(row);
  }
  const groups = new Map();
  for (const [id, items] of panels) {
    const panel = widalRows(services.find(s => s.serviceId === id)?.name || items[0].parentPanelName, items);
    if (panel) for (const item of items) groups.set(item.reportItemId, { panel, first: item === items[0] });
  }
  return groups;
}

export function widalValue(widal) {
  return widal?.cells?.some(Boolean) ? widal.cells.join(' ') : '';
}

export function incompleteWidal(groups) {
  for (const { first, panel } of groups.values()) {
    if (!first) continue;
    const started = panel.some(row => widalValue(row.widal) || row.widal?.result);
    if (started && (!panel[0].widal?.result || panel.some(row =>
      !row.widal || row.widal.cells.length !== titres.length || !row.widal.cells.every(Boolean)))) return true;
  }
  return false;
}
