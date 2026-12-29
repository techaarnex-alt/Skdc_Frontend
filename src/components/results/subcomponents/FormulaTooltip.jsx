import React from 'react';

export default function FormulaTooltip({ snapshot, calculation, canEdit, group, row }) {
  if (!snapshot) return null;
  const formula = snapshot.definition;
  const pending = snapshot.pendingAssignment;
  const title = formula ? formula.name + ' = ' + formula.expression : 'Formula unavailable';
  return <details name={group} className="group relative inline-block align-middle" onKeyDown={(event) => {
    if (event.key === 'Escape' && event.currentTarget.open) {
      event.currentTarget.open = false;
      event.currentTarget.querySelector('summary')?.focus();
    }
  }}>
    <summary tabIndex={-1} className="cursor-pointer list-none px-1 font-bold text-orange-700" aria-label="Formula details">[f]
      <span role="tooltip" className="pointer-events-none absolute z-20 hidden w-60 rounded bg-slate-900 p-2 text-xs text-white group-hover:block group-focus-within:block group-open:!hidden">
        {title}{pending && <span className="block">Pending approved assignment</span>}
        {calculation?.message && <span className="block">{calculation.message}</span>}
      </span>
    </summary>
    <div className="absolute z-20 mt-1 w-64 rounded border bg-white p-3 text-xs shadow-lg">
      <strong>{formula?.name || 'Formula unavailable'} · Version {snapshot.version}</strong>
      <p>{formula?.expression}</p>
      <ul>{formula?.dependencies.map((dependency) => {
        const input = calculation?.inputs?.[dependency.variable];
        return <li key={dependency.variable}>{input?.label || dependency.variable}: {input?.value ?? 'Pending'} {input?.unit || dependency.requiredUnit}</li>;
      })}</ul>
      <p>{pending ? 'Pending approved assignment' : calculation?.status || 'PENDING_INPUTS'} {calculation?.value} {calculation?.unit}</p>
      {pending && snapshot.assignmentMessage && <p>{snapshot.assignmentMessage}</p>}
      {pending && canEdit && snapshot.testId && snapshot.parameterId && <a tabIndex={-1} className="block" href={
        '/test-catalogue/' + encodeURIComponent(snapshot.category) + '/' + encodeURIComponent(snapshot.testId) +
        '/edit?parameter=' + encodeURIComponent(snapshot.parameterId) + '#parameter-result-config'
      }>Open parameter configuration</a>}
      {calculation?.message && <p>{calculation.message}</p>}
      {!formula && canEdit && row?.bookableTestId && <a tabIndex={-1} className="underline" href={
        '/test-catalogue/' + encodeURIComponent(row.category || 'All') + '/' + encodeURIComponent(row.bookableTestId) +
        '/edit?parameter=' + encodeURIComponent(row.parameterDefId || 'primary') + '#parameter-result-config'
      }>Review parameter mapping</a>}
      {formula && <a tabIndex={-1} href={'/test-catalogue?formula=' + encodeURIComponent(snapshot.formulaId)}>View formula</a>}
      {formula && canEdit && !pending && <a tabIndex={-1} className="ml-2" href={'/test-catalogue?formula=' + encodeURIComponent(snapshot.formulaId) + '&action=edit'}>Edit formula</a>}
    </div>
  </details>;
}
