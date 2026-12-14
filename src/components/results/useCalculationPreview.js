import { useMemo } from 'react';
import { calculateReport } from '../../utils/formulaEngine/formulaGraph.js';

export function useCalculationPreview(report, values) {
  return useMemo(() => {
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
}
