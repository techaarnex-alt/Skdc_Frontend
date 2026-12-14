import React from 'react';
import { sameContext } from '../../../utils/formulaEngine/formulaDependency.js';

export function verifiedSpecimen(context) {
  return Boolean(context?.recordedBy && context.recordedAt && sameContext(context, context));
}

export default function SpecimenStatus({ specimens, pending, onReview }) {
  return <div className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded border border-slate-200 px-3 py-2 text-sm">
    <strong>Specimen</strong>
    {specimens.length > 0 && <span>{specimens.map(({ specimenContext }) =>
      specimenContext.specimenId + ' · ' + specimenContext.specimenType).join(', ')}</span>}
    {pending
      ? <button type="button" onClick={onReview}>Review specimen and inputs</button>
      : <span className="text-emerald-800">Verified</span>}
  </div>;
}
