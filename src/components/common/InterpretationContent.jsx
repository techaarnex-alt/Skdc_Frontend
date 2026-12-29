import React from 'react';
import { sanitizeInterpretation } from '../../utils/interpretationHtml';
import './InterpretationEditor.css';
export default function InterpretationContent({ value, contentFormat }) {
  const printableHtml = () => {
    const root = document.createElement('div'); root.innerHTML = sanitizeInterpretation(value);
    for (const table of root.querySelectorAll('table')) if (!table.textContent.trim()) table.remove();
    for (const group of root.querySelectorAll('colgroup')) {
      const cols = [...group.children];
      const widths = cols.map(col => parseFloat(col.style.width || col.getAttribute('width')) || 1);
      const total = widths.reduce((a,b) => a+b, 0);
      cols.forEach((col,i) => { col.removeAttribute('width'); col.style.width = (widths[i] / total * 100) + '%'; });
    }
    return root.innerHTML;
  };
  return contentFormat === 'html'
    ? <div className="interpretation-content" dangerouslySetInnerHTML={{ __html: printableHtml() }} />
    : <div className="interpretation-content" style={{ whiteSpace: 'pre-wrap' }}>{value}</div>;
}
