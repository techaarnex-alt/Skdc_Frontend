import React, { useEffect, useRef, useState } from 'react';
import { api } from '../../api';

const labels = {
  ready: 'Ready for approval', chooseSource: 'Choose one source panel', already: 'Already assigned', missingTarget: 'Missing target',
  missingDependency: 'Missing dependency', unitMismatch: 'Unit mismatch',
  labMismatch: 'Laboratory mismatch', validation: 'Needs laboratory validation', ambiguous: 'Ambiguous',
};
const count = rows => new Set(rows.map(row => row.key)).size;

export default function FormulaMappingReview({ reload, active, reportRows, onApply, saving }) {
  const [plan, setPlan] = useState(null);
  const [selected, setSelected] = useState([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [result, setResult] = useState(null);
  const applyRef = useRef(onApply);
  applyRef.current = onApply;
  const bulk = !active && !reportRows;
  const rows = (plan?.rows || []).filter(row => active ? row.formulaId === active._id :
    !reportRows || reportRows.some(item => item.bookableTestId === row.testId &&
      (item.parameterDefId === row.paramId || row.paramId === 'primary' && item.parameterDefId === row.testId)));
  const ready = rows.filter(row => ['ready', 'chooseSource'].includes(row.status));
  function toggle(row, checked) {
    setSelected(previous => {
      const others = previous.filter(token => !ready.some(candidate =>
        candidate.token === token && candidate.testId === row.testId && candidate.paramId === row.paramId));
      return checked ? [...others, row.token] : others;
    });
  }
  const chosen = ready.filter(row => selected.includes(row.token));
  const disabled = saving || busy;

  async function review() {
    const next = await api.formulas('/mapping-plan?summary=1');
    setPlan(next);
    setSelected(next.rows.filter(row => row.status === 'ready').map(row => row.token));
  }
  async function run(action) {
    setBusy(true);
    setMessage('');
    try { await action(); }
    catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  }
  useEffect(() => {
    if (!bulk) run(review);
  }, [bulk, active?._id, active?.activeVersion]);

  async function approve() {
    if (!window.confirm('I have verified the selected methods, validation rules, units and input mappings for ' +
      plan.code + '. Approve the listed draft versions, activate them and publish ' + chosen.length +
      ' laboratory assignments? This applies to eligible draft and future results.')) return;
    const saved = await api.formulas('/mapping-plan', 'POST', {
      tokens: chosen.map(row => row.token), confirmed: true,
    });
    setResult(saved);
    setPlan(null);
    if (saved.assigned.length) {
      await applyRef.current?.();
      await reload?.();
    }
    await review();
  }
  return <section className="grid gap-3 rounded border p-3">
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className="primary" disabled={disabled} onClick={() => run(review)}>
        {busy ? 'Checking assignments…' : plan ? 'Retry Pending Assignments' : bulk ? 'Apply All Formulas' : 'Review assignments'}
      </button>
      {bulk && !plan && <small>Review all laboratory mappings before publishing.</small>}
    </div>
    {message && <p role="alert">{message}</p>}
    {result && <div role="status">
      <strong>{count(result.assigned)} formulas assigned across {result.assigned.length} parameters. {result.failures.length} failed assignments.</strong>
      {result.failures.map((r, i) => <p key={i}>{r.key} · {r.test} / {r.target} — {r.reason}</p>)}
    </div>}
    {plan && <>
      <p>{plan.code} · {plan.laboratoryId} · {plan.total} formulas found · {plan.active} approved and active</p>
      <p>{count(rows.filter(row => row.status === 'already'))} formulas assigned to {rows.filter(row => row.status === 'already').length} parameters in this view.</p>
      {rows.some(row => row.status === 'chooseSource') && <p>Multiple panels can supply these results. Select one verified source per output before approval.</p>}
      <div className="flex flex-wrap gap-2 text-sm">
        {Object.entries(labels).map(([status, label]) =>
          <span className="rounded bg-slate-100 px-2 py-1" key={status}>{label} {count(rows.filter(row => row.status === status))}</span>)}
        <span>Awaiting version approval {count(ready.filter(row => !row.approved))}</span>
      </div>
      {ready.length > 0 && <p>Review each proposed mapping below. Uncheck any formula whose method or inputs have not been verified. Existing manual results are preserved.</p>}
      {!rows.length && <p>No matching output parameters in this report.</p>}
      <div className="max-h-96 overflow-auto">
        <table className="app-table">
          <thead><tr><th>Formula</th><th>Output</th><th>Sources and rules</th><th>Review</th></tr></thead>
          <tbody>{rows.map((row, i) => <tr key={row.token || i}>
            <td>{ready.includes(row) && <input type="checkbox" aria-label={'Include ' + row.key + ' for ' + row.test + (row.sourcePanel ? ' from ' + row.sourcePanel : '')}
              disabled={disabled} checked={selected.includes(row.token)} onChange={event => toggle(row, event.target.checked)} />}
              {row.key} · v{row.version} <br />{row.activeVersion ? 'Active' : row.approved ? 'Inactive' : 'Draft'}</td>
            <td>{row.test} {row.target} {row.unit}</td>
            <td>{row.definition && <strong>{row.definition.expression}</strong>}
              <div>{row.inputs?.join(', ') || row.dependencies.join(', ')}</div>
              {row.definition && <small>{row.definition.method} {row.definition.reference} · {row.formula.outputDecimalPlaces} decimals
                {row.definition.rules?.map((rule, index) => <div key={index}>{rule.when} — {rule.message}</div>)}</small>}
            </td>
            <td>{row.sourcePanel && <strong>{row.sourcePanel} ({row.sourcePanelId})<br /></strong>}{labels[row.status]} {row.reason}</td>
          </tr>)}</tbody>
        </table>
      </div>
      {ready.length > 0 && <button type="button" className="primary" disabled={disabled || !chosen.length}
        onClick={() => run(approve)}>Approve and apply selected ({chosen.length})</button>}
    </>}
  </section>;
}
