import { isTextRemark } from './reportRows.js';

const id = (value) => String(value?.$oid ?? value ?? '');
const MAX_ROWS = 15;

export function groupReportRows(report) {
  // Preserve legacy layouts when no publication snapshot exists.
  const published = report.status === 'Final' && Array.isArray(report.finalResultIds)
    ? new Set(report.finalResultIds.map(id)) : null;
  const sections = (report.bookedServices || []).filter((service) => id(service.serviceId)).map((service) => ({
    id: id(service.serviceId),
    department: service.categoryName || '',
    title: service.name || 'Investigation',
    service,
    rows: [],
  }));
  const byService = new Map(sections.map((section) => [section.id, section]));
  const unresolved = { id: null, department: '', title: 'Investigation', rows: [] };
  (report.tests || []).forEach((row, index) => {
    if (isTextRemark(row) && (row.showTextRemark === false ||
        ![row.value, row.resultDisplay, row.remark, row.interpretation].some(value => String(value ?? '').trim()))) return;
    if (published && (!published.has(id(row.reportItemId)) || !String(row.value ?? '').trim())) return;
    // Filter the print view only. Calculation inputs remain on the original report.
    if (row.formulaSnapshot && row.calculation?.calculatedAt &&
        (!['CALCULATED', 'OVERRIDDEN'].includes(row.calculation.status) || !String(row.value ?? '').trim())) return;
    let section = byService.get(id(row.bookedServiceId));
    if (!section && !id(row.bookedServiceId) && id(row.bookableTestId) && id(row.parameterDefId)) {
      const matches = sections.filter(({ service }) => id(service.bookableTestId) === id(row.bookableTestId) &&
        (service.parameterDefIds || []).some((parameter) => id(parameter) === id(row.parameterDefId)));
      if (matches.length === 1) [section] = matches;
    }
    (section || unresolved).rows.push({ row, key: id(row.reportItemId) || 'legacy-' + index, index });
  });
  for (const section of [...sections, unresolved]) {
    section.department = section.department || section.rows[0]?.row?.category || '';
    const order = new Map((section.service?.parameterDefIds || []).map((parameter, index) => [id(parameter), index]));
    const position = ({ row }) => report.hasCustomItemOrder
      ? (Number.isFinite(row.displayOrder) ? row.displayOrder : Infinity)
      : (order.get(id(row.parameterDefId)) ?? (Number.isFinite(row.displayOrder) ? order.size + row.displayOrder : Infinity));
    section.rows.sort((a, b) => Number(isTextRemark(a.row)) - Number(isTextRemark(b.row)) ||
      position(a) - position(b) || a.index - b.index);
  }
  // Legacy items without service membership still need separate department headings.
  const legacy = new Map();
  for (const entry of unresolved.rows) {
    const department = entry.row.category || '';
    if (!legacy.has(department)) legacy.set(department, { ...unresolved, department, rows: [] });
    legacy.get(department).rows.push(entry);
  }
  return [...sections, ...legacy.values()].filter((section) => section.rows.length);
}

export function planReportPages(report) {
  const pages = groupReportRows(report).flatMap((section, sectionIndex) => {
    const chunks = [];
    for (let offset = 0; offset < section.rows.length; offset += MAX_ROWS) {
      chunks.push({
        sectionIndex,
        department: section.department,
        title: section.title,
        rows: section.rows.slice(offset, offset + MAX_ROWS),
      });
    }
    return chunks;
  });
  return pages.length ? pages : [{ sectionIndex: 0, department: '', title: 'Investigation', rows: [] }];
}


export function splitReportPage(pages, index) {
  const page = pages[index];
  if (page.rows.length > 1) {
    const plan = [...pages];
    let carry = page.rows.at(-1);
    plan[index] = { ...page, rows: page.rows.slice(0, -1) };
    let nextIndex = index + 1;
    while (plan[nextIndex]?.sectionIndex === page.sectionIndex) {
      const next = plan[nextIndex];
      const rows = [carry, ...next.rows];
      plan[nextIndex] = { ...next, rows: rows.slice(0, MAX_ROWS) };
      if (rows.length <= MAX_ROWS) return plan;
      carry = rows[MAX_ROWS];
      nextIndex++;
    }
    plan.splice(nextIndex, 0, { ...page, rows: [carry] });
    return plan;
  }
  if (!page.rows.length) return pages;
  const [entry] = page.rows;
  const row = entry.row;
  const fields = {
    resultDisplay: String(row.resultDisplay ?? row.value ?? ''),
    remark: String(row.remark ?? ''),
    printRange: String(row.printRange ?? ''),
    method: String(row.method ?? ''),
    interpretation: String(row.interpretation ?? ''),
  };
  // Split only an oversized single item. Keep original values for clinical flags.
  const [field, text] = Object.entries(fields).sort((a,b) => b[1].length - a[1].length)[0];
  if (text.length < 2) return pages;
  const middle = Math.floor(text.length / 2);
  const newline = text.lastIndexOf('\n', middle);
  const space = text.lastIndexOf(' ', middle);
  const boundary = Math.max(newline, space);
  let at = boundary > middle / 2 ? boundary + 1 : middle;
  if (at >= text.length) at = middle;
  if (/[\uDC00-\uDFFF]/.test(text[at])) at++;
  if (at === text.length) return pages;
  const continuation = {
    ...entry, key: entry.key + '-continued', continuation: true,
    row: { ...row, resultDisplay: '', remark: '', printRange: '', method: '', interpretation: '', [field]: text.slice(at) }
  };
  return [...pages.slice(0, index),
  { ...page, rows: [{ ...entry, row: { ...row, [field]: text.slice(0, at) } }] },
  { ...page, rows: [continuation] }, ...pages.slice(index + 1)];
}
