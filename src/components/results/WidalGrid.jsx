import React from 'react';
import { titres, antigens } from '../../utils/widal';
import './WidalGrid.css';

export default function WidalGrid({ panel, onChange, department }) {
  const editing = Boolean(onChange);
  const result = panel[0].widal?.result || '';
  function select(row, index, label) {
    const cells = row.widal?.cells || titres.map(() => '');
    const overall = index === -1;
    return <select aria-label={label} value={overall ? result : cells[index]}
      onChange={event => {
        const value = event.target.value;
        onChange(row.reportItemId, {
          cells: overall ? cells : cells.map((cell, i) => i === index ? value : cell),
          result: overall ? value : row.widal?.result || '',
        });
      }}>
      <option value="">Select</option>
      {(overall ? ['Positive', 'Negative'] : ['+', '-']).map(value => <option key={value}>{value}</option>)}
    </select>;
  }
  return <div className={editing ? 'widal-entry' : 'widal-print'}>
    {!editing && department && <div className="widal-department">{department}</div>}
    <div className="widal-title">WIDAL TEST</div>
    <div className="widal-matrix" role="table" aria-label="Widal test">
      <div role="row">
        <div role="columnheader">Test Description</div>
        {titres.map(t => <div key={t} role="columnheader">{t}</div>)}
      </div>
      {panel.map((row, i) => <div role="row" key={row.reportItemId} data-report-item-id={row.reportItemId}>
        <div role="rowheader">{antigens[i]}</div>
        {titres.map((titre, j) => <div key={titre} role="cell">
          {editing ? select(row, j, antigens[i] + ' ' + titre) : row.widal?.cells[j] || '—'}
        </div>)}
      </div>)}
    </div>
    <div className="widal-summary">{editing ? <>RESULT {select(panel[0], -1, 'Widal result')}</> :
      'RESULT: ' + (result.toUpperCase() || '—')}</div>
    {panel.map((row, i) => row.remark && <div key={row.reportItemId}>{antigens[i]} — {row.remark}</div>)}
  </div>;
}
