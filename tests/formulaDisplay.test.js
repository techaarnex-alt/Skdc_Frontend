import test from 'node:test';
import assert from 'node:assert/strict';
import { planReportPages } from '../src/utils/reportPagination.js';
import { normalizeReportItems } from '../src/utils/reportRows.js';

test('report rendering keeps calculated zero, category and override, skips unresolved outputs and hidden inputs', () => {
  const items = ['0.0', 'G2', '92', '', 'stale'].map((value, index) => ({
    _id: String(index), value, resultDisplay: value, formulaSnapshot: { version: 2 },
    calculation: { calculatedAt: '2026-01-01', status: ['CALCULATED','CALCULATED','OVERRIDDEN','PENDING_INPUTS','INVALID_INPUT'][index] },
  }));
  const report = { tests: normalizeReportItems(items), calculationInputs: [{ value: 123 }] };
  const printValues = () => planReportPages(report).flatMap(p => p.rows.map(r => r.row.resultDisplay));
  assert.deepEqual(printValues(), ['0.0', 'G2', '92']);
  assert.deepEqual(printValues(), ['0.0', 'G2', '92']);
  assert.equal(report.tests.length, 5);
  assert.equal(report.calculationInputs.length, 1);
});
