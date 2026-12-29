import { splitInterpretationHtml } from './interpretationPagination.js';
import { isTextRemark } from './reportRows.js';
import { widalRows } from './widal.js';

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

const isParameter = entry => !isTextRemark(entry.row);

function chunksByParameterLimit(rows, limit) {
  const chunks = [];
  let chunk = [], count = 0;
  for (const entry of rows) {
    if (isParameter(entry) && count === limit) {
      chunks.push(chunk);
      chunk = [];
      count = 0;
    }
    chunk.push(entry);
    if (isParameter(entry)) count++;
  }
  if (chunk.length) chunks.push(chunk);
  return chunks;
}

function layoutSections(report, layout) {
  const results = [], interpretations = [];
  for (const section of groupReportRows(report)) {
    const parameters = [], notes = [];
    const widal = Boolean(widalRows(section.title, section.rows.filter(isParameter).map(entry => entry.row)));
    for (const entry of section.rows) {
      const { interpretation, ...row } = entry.row;
      if (isTextRemark(row)) notes.push({ ...entry, row });
      else parameters.push({ ...entry, row });
      if (String(interpretation ?? '').trim()) notes.push({
        key: entry.key + '-legacy-interpretation',
        row: { name: 'Interpretation — ' + row.name, inputType: 'text', value: interpretation, contentFormat: 'plain' },
      });
    }
    const separate = widal || layout.placement === 'separate' || layout.placement === 'end' || layout.pageBreak === 'new-page';
    if (parameters.length || (!separate && notes.length)) {
      results.push({ ...section, widal, rows: separate ? parameters : [...parameters, ...notes] });
    }
    if (separate && notes.length) {
      const noteSection = { ...section, title: section.title + ' — Interpretation', widal: false, rows: notes };
      (layout.placement === 'end' ? interpretations : results).push(noteSection);
    }
  }
  const sections = [...results, ...interpretations];
  if (String(report.interpretation ?? '').trim()) {
    const note = { key: 'report-interpretation', row: { name: 'Report Interpretation', inputType: 'text', value: report.interpretation, contentFormat: 'plain' } };
    const last = sections.at(-1);
    if (last && !last.widal && layout.placement !== 'end' && layout.placement !== 'separate' && layout.pageBreak !== 'new-page') last.rows.push(note);
    else sections.push({ title: 'Report Interpretation', department: '', rows: [note] });
  }
  return sections;
}

export function planReportPages(report, layout) {
  const sections = layout ? layoutSections(report, layout) : groupReportRows(report);
  const pages = sections.flatMap((section, sectionIndex) => {
    if (layout) {
      const chunks = section.widal ? [section.rows] : chunksByParameterLimit(section.rows, layout.maxParameters);
      return chunks.map(rows => ({ sectionIndex, department: section.department, title: section.title, rows }));
    }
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


export function splitReportPage(pages, index, measurement, layout) {
  const page = pages[index];
  if (page.rows.length > 1) {
    const tail = page.rows.at(-1);
    if (layout?.pageBreak === 'split' && measurement?.key === tail.key && tail.row.contentFormat === 'html') {
      const parts = splitInterpretationHtml(tail.row.resultDisplay ?? tail.row.value, { ...measurement, requireMeasuredFit: true });
      if (parts) {
        const first = { ...tail, row: { ...tail.row, resultDisplay: parts[0], value: parts[0], remark: '' } };
        const rest = { ...tail, key: tail.key + '-continued', continuation: true,
          row: { ...tail.row, resultDisplay: parts[1], value: parts[1] } };
        const next = pages[index + 1];
        return [...pages.slice(0, index), { ...page, rows: [...page.rows.slice(0, -1), first] },
          ...(next?.sectionIndex === page.sectionIndex
            ? [{ ...next, rows: [rest, ...next.rows] }, ...pages.slice(index + 2)]
            : [{ ...page, rows: [rest] }, ...pages.slice(index + 1)])];
      }
    }
    if (layout) {
      const next = pages[index + 1];
      const current = { ...page, rows: page.rows.slice(0, -1) };
      if (next?.sectionIndex === page.sectionIndex) {
        const chunks = chunksByParameterLimit([tail, ...next.rows], layout.maxParameters);
        return [...pages.slice(0, index), current, ...chunks.map(rows => ({ ...next, rows })), ...pages.slice(index + 2)];
      }
      return [...pages.slice(0, index), current, { ...page, rows: [tail] }, ...pages.slice(index + 1)];
    }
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
  if (row.contentFormat === 'html') {
    const parts = splitInterpretationHtml(row.resultDisplay ?? row.value, measurement);
    if (!parts) return pages;
    return [...pages.slice(0, index),
      { ...page, rows: [{ ...entry, row: { ...row, resultDisplay: parts[0], value: parts[0] } }] },
      { ...page, rows: [{ ...entry, key: entry.key + '-continued', continuation: true,
        row: { ...row, resultDisplay: parts[1], value: parts[1], remark: '' } }] }, ...pages.slice(index + 1)];
  }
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
