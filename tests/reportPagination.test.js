import test from 'node:test';
import assert from 'node:assert/strict';
import { planReportPages, splitReportPage } from '../src/utils/reportPagination.js';
import { normalizeReportItems } from '../src/utils/reportRows.js';

const profiles = [['CBC',16], ['LFT',10], ['KFT',9], ['Lipid Profile',6]];
const fixture = (indices) => {
  const bookedServices = indices.map((index) => {
    const [name,count] = profiles[index];
    return { name, serviceId: 'service-'+index, bookableTestId: 'test-'+index,
      parameterDefIds: Array.from({ length: count }, (_, i) => 'nested-'+index+'-'+i) };
  });
  const tests = bookedServices.flatMap((service) => service.parameterDefIds.map((parameterDefId,i) => ({
    reportItemId: service.serviceId+'-'+i, bookedServiceId: service.serviceId, parameterDefId,
    value: String(i), resultFlag: i%2 ? 'L' : '', range: '1–8', unit: 'g/dL',
    name: i === 0 ? 'Shared Albumin' : 'Item '+i, testId: 'same-master',
    formulaSnapshot: i === 3 ? { definition: { expression: 'x*2' } } : undefined,
  })));
  tests.sort((a, b) => Number(b.parameterDefId.split('-').at(-1)) - Number(a.parameterDefId.split('-').at(-1)));
  return { bookedServices, tests };
};

for (const [indices, expected] of [
  [[0],[15,1]], [[1],[10]], [[2],[9]], [[3],[6]],
  [[0,1],[15,1,10]], [[1,2],[10,9]], [[0,1,2],[15,1,10,9]], [[0,1,2,3],[15,1,10,9,6]],
]) {
  test('booked profiles '+indices.join('+')+' use snapshot membership and parameter order', () => {
    const report = fixture(indices);
    const pages = planReportPages(report);
    assert.deepEqual(pages.map((page) => page.rows.length), expected);
    const actual = pages.flatMap((page) => page.rows.map(({ row }) => row));
    assert.equal(new Set(actual.map((row) => row.reportItemId)).size, report.tests.length);
    const expectedIds = report.bookedServices.flatMap((service) => service.parameterDefIds.map((id) =>
      report.tests.find((row) => row.parameterDefId === id).reportItemId));
    assert.deepEqual(actual.map((row) => row.reportItemId), expectedIds);
    assert.ok(actual.every((row) => report.tests.includes(row)));
  });
}

test('identical titles stay separate and custom order stays inside each service', () => {
  const report = fixture([1,2]);
  report.bookedServices[1].name = report.bookedServices[0].name;
  report.hasCustomItemOrder = true;
  report.tests.forEach((row, index) => { row.displayOrder = index; });
  const pages = planReportPages(report);
  assert.equal(pages.length,2);
  assert.equal(pages[0].rows[0].row.parameterDefId,'nested-1-9');
  assert.equal(pages[1].rows[0].row.parameterDefId,'nested-2-8');
  assert.notEqual(pages[0].sectionIndex,pages[1].sectionIndex);
});

test('larger services use at most fifteen standard rows per sheet', () => {
  for (const [count, expected] of [[15, [15]], [16, [15, 1]], [31, [15, 15, 1]]]) {
    const service = { serviceId: 's', name: 'Investigation' };
    const tests = Array.from({ length: count }, (_, i) => ({ reportItemId: String(i), bookedServiceId: 's', displayOrder: i }));
    assert.deepEqual(planReportPages({ bookedServices: [service], tests }).map((page) => page.rows.length), expected);
  }
});

test('measured overflow joins the next sheet of the same service in order', () => {
  const report = fixture([0, 1, 2, 3]);
  const original = planReportPages(report);
  const pages = splitReportPage(original, 0);
  assert.deepEqual(pages.map((page) => page.rows.length), [14, 2, 10, 9, 6]);
  assert.deepEqual(pages.flatMap((page) => page.rows), original.flatMap((page) => page.rows));
});

test('overflow passes through full continuation sheets without entering another service', () => {
  const pages = [[15, 0], [15, 0], [5, 0], [6, 1]].map(([size, sectionIndex], index) => ({
    sectionIndex,
    rows: Array.from({ length: size }, (_, row) => index * 15 + row),
  }));
  const reflowed = splitReportPage(pages, 0);
  assert.deepEqual(reflowed.map((page) => page.rows.length), [14, 15, 6, 6]);
  assert.deepEqual(reflowed.flatMap((page) => page.rows), pages.flatMap((page) => page.rows));
  assert.equal(reflowed.at(-1), pages.at(-1));
});

test('legacy membership requires unique snapshot evidence; unresolved rows remain visible', () => {
  const report = fixture([3]);
  report.tests[0].bookedServiceId = '';
  report.tests[0].bookableTestId = 'test-3';
  report.tests[1].bookedServiceId = '';
  const pages = planReportPages(report);
  assert.deepEqual(pages.map((page) => page.rows.length),[5,1]);
  assert.equal(pages[1].title,'Investigation');
});

test('single row and oversized narrative keep one original identity and all text', () => {
  const raw = { _id: 'row', testNameSnapshot: 'Narrative', testType: 'document', value: 'word '.repeat(200), remark: 'Review' };
  const [row] = normalizeReportItems([raw]);
  const initial = planReportPages({ tests: [row] });
  const split = splitReportPage(initial,0);
  assert.equal(split[0].rows[0].row.resultDisplay + split[1].rows[0].row.resultDisplay, raw.value);
  assert.equal(split.flatMap((page) => page.rows).filter((entry) => !entry.continuation).length, 1);
  assert.equal(split[0].rows[0].row.remark,'Review');
});

test('response merge preserves all distinct snapshot identifiers and updates by report item ID only', () => {
  const original = { _id: 'row', testNameSnapshot: 'Albumin', bookedServiceId: 'service', bookableTestId: 'Panel',
    parameterDefId: 'albumin', testId: 'master', testType: 'multi_parameter', parentPanelName: 'LFT',
    displayOrder: 0, resultFlag: 'H', resultDisplay: '4.2', unitSnapshot: 'g/dL', rangeSnapshot: '2-4', formulaSnapshot: { version: 2 } };
  const previous = normalizeReportItems([original]);
  const [updated] = normalizeReportItems([{ _id: 'row', resultFlag: '', resultDisplay: '4.0' }], previous);
  assert.deepEqual(updated,{ ...previous[0], resultFlag: '', resultDisplay: '4.0' });
});

test('publication IDs filter before grouping, preserve zero and leave editing and legacy reports intact', () => {
  const tests = Array.from({ length: 20 }, (_, i) => ({
    reportItemId: String(i), bookedServiceId: i < 10 ? 'first' : 'second', value: i < 5 ? i : '',
  }));
  const report = { status: 'Final', tests, bookedServices: [
    { serviceId:'first', name:'First' }, { serviceId:'second', name:'Second' },
  ] };
  assert.equal(planReportPages(report).flatMap(page => page.rows).length, 20);
  report.finalResultIds = ['0','1','2','3','4'];
  const pages = planReportPages(report);
  assert.deepEqual(pages.map(page => page.title), ['First']);
  assert.deepEqual(pages[0].rows.map(entry => entry.row.value), [0,1,2,3,4]);
  assert.equal(tests.length, 20);
  assert.equal(planReportPages({ ...report, status:'Draft' }).flatMap(page => page.rows).length, 20);
});
