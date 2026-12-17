import React, { useEffect, useState } from 'react';
import { api } from '../../../api';
import { hasBookedDependency, resolveDependencyCandidates, sameContext } from '../../../utils/formulaEngine/formulaDependency.js';
import SpecimenDetails from './SpecimenDetails';
import SpecimenStatus, { verifiedSpecimen } from './SpecimenStatus';

const external = (row) => row?.formulaSnapshot?.disabled ? [] :
  row?.formulaSnapshot?.bindings?.filter((binding) => binding.sourceType && binding.sourceType !== 'local') || [];

function reviewNeeded(row, rows, evidence, calculation) {
  if (row.formulaSnapshot?.collectionType && (!row.collectionVerification ||
      calculation?.status === 'REVIEW_REQUIRED')) return true;
  if (!verifiedSpecimen(row.specimenContext) || calculation?.status === 'AMBIGUOUS_INPUT') return true;
  return external(row).some((binding) => {
    const dependency = row.formulaSnapshot?.definition?.dependencies?.find((item) => item.variable === binding.variable);
    const matches = resolveDependencyCandidates(rows, binding, row, dependency, row.specimenContext)
      .filter((item) => verifiedSpecimen(item.specimenContext) && sameContext(row.specimenContext, item.specimenContext));
    const recorded = evidence.some((item) => item.outputItemId === row.reportItemId &&
      item.variable === binding.variable && sameContext(row.specimenContext, item.specimenContext));
    return !matches.length && !recorded;
  });
}

export default function CalculationInputs({ correctFinal, reportId, rows, bookedServices = [], evidence = [], version, busy, preview,
  canResolve, onSaved, selection, setSelection }) {
  const [confirmation, setConfirmation] = useState('');
  const [open, setOpen] = useState(false);
  const [context, setContext] = useState({});
  const [existingId, setExistingId] = useState('');
  const [values, setValues] = useState({});
  const [sourceId, setSourceId] = useState('');
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [serviceIds, setServiceIds] = useState([]);
  useEffect(() => {
    if (selection) setOpen(true);
    setConfirmation('');
    setContext({});
    setExistingId('');
    setValues({});
    setSourceId('');
    setServiceIds([]);
    setMessage('');
  }, [selection]);

  const targets = rows.filter((row) => external(row).length || row.formulaSnapshot?.collectionType);
  if (!targets.length) return null;
  const pending = targets.filter((row) => reviewNeeded(row, rows, evidence, preview[row.reportItemId]?.calculation));
  const row = pending.find((item) => item.reportItemId === selection) || pending[0];
  const verified = [];
  for (const item of rows) {
    if (verifiedSpecimen(item.specimenContext) &&
        !verified.some((entry) => sameContext(entry.specimenContext, item.specimenContext))) verified.push(item);
  }

  const rowVerified = verifiedSpecimen(row?.specimenContext);
  const specimenRowId = rowVerified ? row.reportItemId : existingId;
  const chosenContext = rowVerified ? row.specimenContext : verified.find((item) => item.reportItemId === existingId)?.specimenContext;
  const selectedContext = chosenContext || context;
  const completeContext = Boolean(specimenRowId || ['specimenId', 'specimenType', 'collectedAt', 'method'].every((key) => context[key]?.trim()));
  const groups = new Map();
  for (const item of rows) {
    if (!item.reportItemId || item === row || item.specimenContext?.specimenId) continue;
    const key = item.bookedServiceId || item.reportItemId;
    const group = groups.get(key) || {
      name: bookedServices.find((service) => service.serviceId === key)?.name || item.parentPanelName || item.name, ids: [],
    };
    group.ids.push(item.reportItemId);
    groups.set(key, group);
  }
  const supplemental = row && completeContext ? external(row).filter((binding) => {
    const dependency = row.formulaSnapshot.definition?.dependencies.find((item) => item.variable === binding.variable);
    return dependency && (binding.sourceUnit || !dependency.requiredUnit) &&
      !hasBookedDependency(rows, binding, row, chosenContext, dependency) &&
      !evidence.some((item) => item.outputItemId === row.reportItemId && item.variable === binding.variable &&
        sameContext(selectedContext, item.specimenContext));
  }) : [];
  const calculation = preview[row?.reportItemId]?.calculation;
  const selectable = canResolve && calculation?.status === 'AMBIGUOUS_INPUT' &&
    external(row).some((binding) => binding.variable === calculation.variable) ? calculation.candidates : null;
  const collectionType = row?.formulaSnapshot?.collectionType;
  const collectionKey = JSON.stringify([row?.reportItemId, collectionType, selectedContext, serviceIds, values]);
  const confirmed = canResolve && confirmation === collectionKey;
  const hasChanges = confirmed || !rowVerified || serviceIds.length || sourceId ||
    supplemental.some((binding) => values[binding.variable]?.trim());
  const submit = async () => {
    setSaving(true);
    setMessage('');
    try {
      const updated = await api.saveCalculationInputs(reportId, {
        expectedVersion: version, correctFinal,
        verifiedCollectionType: collectionType,
        reportItemId: row.reportItemId,
        ...(specimenRowId ? { existingSpecimenRowId: specimenRowId } : {
          specimenContext: { ...context, collectedAt: new Date(context.collectedAt).toISOString() },
        }),
        sameSpecimenItemIds: serviceIds.flatMap((id) => groups.get(id)?.ids || []),
        ...(selectable?.includes(sourceId) ? { sourceSelections: [{ variable: calculation.variable, reportItemId: sourceId }] } : {}),
        inputs: supplemental.filter((binding) => values[binding.variable]?.trim()).map((binding) =>
          ({ variable: binding.variable, value: Number(values[binding.variable]) })),
      });
      setServiceIds([]);
      setValues({});
      setSourceId('');
      setConfirmation('');
      setOpen(false);
      onSaved(updated);
      setMessage('Verified specimen details saved.');
    } catch (error) { setMessage(error.message); }
    finally { setSaving(false); }
  };

  return <section id="calculation-specimen-details" className="grid gap-2">
    <SpecimenStatus specimens={verified} pending={pending.length > 0} onReview={() => setOpen(true)} />
    {open && row && <div className="grid gap-3 rounded border border-slate-200 p-3">
      {pending.length > 1 && <label>Calculation to review
        <select value={row.reportItemId} onChange={(event) => setSelection(event.target.value)}>
          {pending.map((item) => <option key={item.reportItemId} value={item.reportItemId}>{item.name}</option>)}
        </select>
      </label>}
      {!rowVerified && <SpecimenDetails verified={verified} existingId={existingId} setExistingId={setExistingId}
        context={context} setContext={setContext} />}
      {groups.size > 0 && <fieldset className="grid gap-1">
        <legend>Other investigations verified for the same specimen and method</legend>
        {[...groups].map(([id, group]) => <label key={id} className="flex items-center gap-2">
          <input type="checkbox" checked={serviceIds.includes(id)} onChange={(event) =>
            setServiceIds((previous) => event.target.checked ? [...previous, id] : previous.filter((key) => key !== id))} />
          {group.name} ({group.ids.length} rows awaiting specimen)
        </label>)}
      </fieldset>}
      {supplemental.length > 0 && <fieldset className="grid gap-2 sm:grid-cols-2">
        <legend>Verified measurements unavailable in Result Entry</legend>
        {supplemental.map((binding) => <label key={binding.variable}>{binding.sourceName || binding.variable} ({binding.sourceUnit || 'unitless'})
          <input type="number" step="any" value={values[binding.variable] || ''} onChange={(event) =>
            setValues({ ...values, [binding.variable]: event.target.value })} />
        </label>)}
      </fieldset>}
      {selectable?.length > 0 && <label>Verified observation for {calculation.variable}
        <select value={sourceId} onChange={(event) => setSourceId(event.target.value)}>
          <option value="">Select a compatible observation</option>
          {rows.filter((item) => selectable.includes(item.reportItemId)).map((item) =>
            <option key={item.reportItemId} value={item.reportItemId}>{item.name} · {item.parentPanelName || item.category} · {item.reportItemId}</option>)}
        </select>
      </label>}
      {collectionType && (canResolve ? <label className="flex gap-2 items-center">
        <input type="checkbox" checked={confirmed}
          onChange={event => setConfirmation(event.target.checked ? collectionKey : '')} />
        I verified the {collectionType} urine collection and matched the measurements for {row.name}.
      </label> : <p role="status">An administrator or pathologist must verify the urine collection.</p>)}
      <button type="button" disabled={saving || busy || !version || !completeContext || !hasChanges || (collectionType && !confirmed)} onClick={submit}>
        Save verified specimen
      </button>
    </div>}
    {message && <p role="status">{message}</p>}
  </section>;
}
