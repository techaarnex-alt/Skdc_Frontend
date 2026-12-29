import React from 'react';
import { verifiedSpecimen } from './SpecimenStatus';

export default function FormulaStatus({ test, formulaPreview, calculation, onReviewSpecimen }) {
  if (test.resultConfig?.control === 'calculated' && !test.formulaSnapshot) {
    return <small className="mt-1 block text-xs">This draft is missing its approved formula snapshot.</small>;
  }
  if (!test.formulaSnapshot) {
    return formulaPreview ? <small className="text-slate-500">Manual</small> : null;
  }
  if (calculation?.status === 'OVERRIDDEN') return <strong className="text-amber-700">Overridden</strong>;
  if (!calculation?.message) return <small className="text-teal-700">
    {calculation?.status === 'CALCULATED' ? 'Auto Calculated' : 'Pending calculation'}
  </small>;
  const missingSpecimen = calculation.message.startsWith('Record the verified specimen for this output');
  const needsSpecimenReview = Boolean(test.formulaSnapshot.collectionType) ||
    (!verifiedSpecimen(test.specimenContext) && calculation.message.includes('specimen')) ||
    calculation.message.startsWith('Incompatible specimen') ||
    calculation.status === 'AMBIGUOUS_INPUT';

  return <div className="mt-1 text-xs">
    <p>{missingSpecimen ? 'Verified specimen details are required to calculate this result.' : calculation.message}</p>
    {needsSpecimenReview && (
      <button type="button" tabIndex={-1} className="underline" onClick={onReviewSpecimen}>Review specimen details</button>
    )}
  </div>;
}
