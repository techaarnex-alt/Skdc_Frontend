import { useEffect, useMemo, useState } from 'react';
import { calculateReport } from '../../utils/formulaEngine/formulaGraph.js';

import { api } from '../../api';

export function useCalculationPreview(report, values, version) {
  const [server, setServer] = useState(null);
  const request = useMemo(() => {
    const rows = report.tests.filter(row => row.reportItemId);
    const remote = new Set(rows.filter(row => row.formulaSnapshot && (
      row.calculationOverride || values[row.reportItemId]?.override?.value ||
      values[row.reportItemId]?.override?.restore || row.formulaSnapshot.definition?.requiredContext ||
      row.formulaSnapshot.bindings?.some(b => b.sourceType && b.sourceType !== 'local')
    )));
    if (!remote.size) return null;
    // Include downstream local calculations that consume a server result.
    for (const source of remote) {
      for (const row of rows) {
        if (source.bookedServiceId === row.bookedServiceId && source.parameterDefId &&
            row.formulaSnapshot?.bindings?.some(b => b.parameterId === source.parameterDefId)) remote.add(row);
      }
    }
    const items = rows.map(row => {
      const reportItemId = row.reportItemId;
      const input = values[reportItemId] || {};
      if (row.formulaSnapshot || row.resultConfig?.control === 'calculated') {
        const override = input.override;
        return override?.value || override?.restore ? { reportItemId, override } : { reportItemId };
      }
      if (input.widal) return { reportItemId, widal: input.widal };
      return input.optionIds ? { reportItemId, optionIds: input.optionIds }
        : { reportItemId, value: String(input.value ?? row.value ?? ''), contentFormat: input.contentFormat || row.contentFormat };
    });
    return { id: report.backendId || report.id, version, correctFinal: report.correctFinal, items, ids: new Set([...remote].map(r => r.reportItemId)) };
  }, [report, values, version]);
  useEffect(() => {
    if (!request) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const rows = await api.previewReportResults(request.id, request.items, controller.signal, request.version, request.correctFinal);
        if (!controller.signal.aborted) setServer({ request, rows });
      } catch (error) {
        if (!controller.signal.aborted) setServer({ request, error: error.message });
      }
    }, 500);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [request]);
  const local = useMemo(() => {
    const items = report.tests.filter((row) => row.reportItemId).map((row) => {
      const input = values[row.reportItemId];
      const isChoice = Array.isArray(input?.optionIds);
      const selected = isChoice ? input.optionIds.map((id) =>
        row.resultConfig?.options?.find((option) => option.isActive && option.id === id)) : [];
      return {
        ...row,
        _id: row.reportItemId,
        value: row.formulaSnapshot ? row.value
          : isChoice ? selected.map((option) => option?.value ?? '').join(', ')
          : String(input?.value ?? row.value ?? '').trim(),
        unitSnapshot: row.unit,
        testNameSnapshot: row.name,
      };
    });
    try {
      const calculated = calculateReport({ items, calculationInputs: report.calculationInputs });
      return Object.fromEntries([...calculated].map(([id, calculation]) =>
        [id, { value: calculation?.value ?? '', calculation }]));
    } catch {
      return { error: 'This draft contains calculation data that could not be previewed. Refresh the approved formula snapshots.' };
    }
  }, [report, values]);
  if (!request) return local;
  const result = { ...local };
  for (const id of request.ids) result[id] = { value: '', calculation: { status: 'PENDING' } };
  if (server?.request === request) {
    if (server.error) result.error = server.error;
    for (const row of server.rows || []) {
      if (request.ids.has(row._id)) result[row._id] = { value: row.value, calculation: row.calculation };
    }
  }
  return result;
}
