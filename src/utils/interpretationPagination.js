import { sanitizeInterpretation } from './interpretationHtml.js';

// Called only after the report's real printable area overflows. Every fragment
// is a valid document; table rows and rowspan groups stay together.
export function splitInterpretationHtml(html, measurement) {
  if (typeof document === 'undefined') return null;
  const root = document.createElement('div');
  root.innerHTML = sanitizeInterpretation(html);
  const blocks = [...root.children];
  if (measurement?.element && measurement.availableHeight > 0) {
    const units = [];
    for (const block of blocks) {
      if (block.tagName !== 'TABLE') { units.push({ block }); continue; }
      const rows = [...block.rows].filter(row => row.parentElement.tagName !== 'THEAD');
      let group = [], end = 0;
      rows.forEach((row, i) => {
        group.push(row);
        for (const cell of row.cells) end = Math.max(end, cell.rowSpan === 0 ? rows.length : i + cell.rowSpan);
        if (i + 1 >= end) { units.push({ table: block, rows: group }); group = []; }
      });
      if (group.length) units.push({ table: block, rows: group });
    }
    const render = items => {
      const wrapper = document.createElement('div'); let previous, body;
      for (const unit of items) {
        if (unit.block) { wrapper.append(unit.block.cloneNode(true)); previous = null; continue; }
        if (previous !== unit.table) {
          const table = unit.table.cloneNode(false);
          for (const child of unit.table.children) if (['THEAD','COLGROUP'].includes(child.tagName)) table.append(child.cloneNode(true));
          body = document.createElement('tbody'); table.append(body); wrapper.append(table); previous = unit.table;
        }
        unit.rows.forEach(row => body.append(row.cloneNode(true)));
      }
      return wrapper.innerHTML;
    };
    if (units.length > 1) {
      const el = measurement.element, original = el.innerHTML;
      let low = 1, high = units.length - 1, best = 0;
      try {
        while (low <= high) {
          const at = Math.floor((low + high) / 2); el.innerHTML = render(units.slice(0, at));
          if (el.getBoundingClientRect().height <= measurement.availableHeight) { best = at; low = at + 1; }
          else high = at - 1;
        }
      } finally { el.innerHTML = original; }
      if (best) return [render(units.slice(0, best)), render(units.slice(best))];
    }
  }
  if (measurement?.requireMeasuredFit) return null;
  if (blocks.length > 1) {
    const at = Math.ceil(blocks.length / 2);
    return [blocks.slice(0, at), blocks.slice(at)].map(nodes => nodes.map(n => n.outerHTML).join(''));
  }
  const block = blocks[0];
  if (!block) return null;
  if (block.tagName === 'TABLE') {
    const bodyRows = [...block.rows].filter(row => row.parentElement.tagName !== 'THEAD');
    const boundaries = [];
    let spanEnd = 0;
    bodyRows.forEach((row, i) => {
      for (const cell of row.cells) spanEnd = Math.max(spanEnd, cell.rowSpan === 0 ? bodyRows.length : i + cell.rowSpan);
      if (i + 1 >= spanEnd && i + 1 < bodyRows.length) boundaries.push(i + 1);
    });
    if (!boundaries.length) return null; // An indivisible tall row fails closed at export.
    const at = boundaries.reduce((best, n) => Math.abs(n - bodyRows.length / 2) < Math.abs(best - bodyRows.length / 2) ? n : best);
    return [bodyRows.slice(0, at), bodyRows.slice(at)].map(rows => {
      const table = block.cloneNode(false);
      for (const child of block.children) if (['COLGROUP','THEAD'].includes(child.tagName)) table.append(child.cloneNode(true));
      const body = document.createElement('tbody');
      rows.forEach(row => body.append(row.cloneNode(true))); table.append(body);
      return table.outerHTML;
    });
  }
  if (['UL','OL','BLOCKQUOTE','DIV'].includes(block.tagName) && block.children.length > 1) {
    const nodes = [...block.children], at = Math.ceil(nodes.length / 2);
    return [nodes.slice(0, at), nodes.slice(at)].map(children => { const copy = block.cloneNode(false); children.forEach(n => copy.append(n.cloneNode(true))); return copy.outerHTML; });
  }
  const length = block.textContent.length;
  if (length < 2) return null;
  const text = block.textContent, mid = Math.floor(length / 2);
  const space = text.lastIndexOf(' ', mid), offset = space > mid / 2 ? space + 1 : mid;
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let node, seen = 0;
  while ((node = walker.nextNode())) {
    if (seen + node.length >= offset) break;
    seen += node.length;
  }
  if (!node) return null;
  const range = document.createRange(); range.selectNodeContents(block); range.setEnd(node, offset - seen);
  const left = block.cloneNode(false); left.append(range.cloneContents());
  range.selectNodeContents(block); range.setStart(node, offset - seen);
  const right = block.cloneNode(false); right.append(range.cloneContents());
  return [left.outerHTML, right.outerHTML];
}
