import React from 'react';

const fields = [['specimenId', 'Specimen ID'], ['specimenType', 'Specimen type'],
  ['collectedAt', 'Collection time'], ['method', 'Method / compatibility code']];

export default function SpecimenDetails({ verified, existingId, setExistingId, context, setContext }) {
  return <div className="grid gap-2">
    {verified.length > 0 && <label>Verified specimen in this report
      <select value={existingId} onChange={(event) => setExistingId(event.target.value)}>
        <option value="">Record verified specimen details</option>
        {verified.map((row) => <option key={row.reportItemId} value={row.reportItemId}>
          {row.specimenContext.specimenId} · {row.specimenContext.specimenType} · {row.specimenContext.method} · {new Date(row.specimenContext.collectedAt).toLocaleString()}
        </option>)}
      </select>
    </label>}
    {!existingId && <div className="grid gap-2 sm:grid-cols-2">
      {fields.map(([key, label]) => <label key={key}>{label}
        <input type={key === 'collectedAt' ? 'datetime-local' : 'text'} value={context[key] || ''}
          onChange={(event) => setContext({ ...context, [key]: event.target.value })} />
      </label>)}
    </div>}
  </div>;
}
