import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GENDER_REFERENCE_RANGES as R, resolveReferenceRange, isAbnormalResult, matchParameter,
} from '../src/utils/genderReferenceRanges.js';

const approvals = Object.fromEntries(Object.keys(R).map((key) => [key, '2026-12-01T00:00:00+05:30']));
const male = { gender: 'Male', age: 40, ageUnit: 'Years' };
const female = { ...male, gender: 'Female' };
const draft = { status: 'Draft' };
const range = (row, patient, report = draft, a = approvals) => resolveReferenceRange(row, { patient, report, approvals: a }).range;
const bold = (row, value, patient, report = draft, a = approvals) => isAbnormalResult(row, { patient, report, approvals: a, value });

// name, unit, value, male range, bold for male, female range, bold for female
const examples = [
  ['Haemoglobin', 'g/dL', 12.5, '13–17', true, '12–15', false],
  ['Serum Creatinine', 'mg/dL', 1.10, '0.72–1.18', false, '0.55–1.02', true],
  ['Serum Uric Acid', 'mg/dL', 6.5, '3.5–7.2', false, '2.6–6', true],
  ['ESR', 'mm/hour', 15, '0–9', true, '0–20', false],
  ['Total RBC Count', 'million/uL', 5.0, '4.5–5.5', false, '3.9–4.8', true],
  ['HCT', '%', 45, '40–50', false, '36–46', false],
  ['SGPT', 'U/L', 35, '13–40', false, '10–28', true],
  ['SGOT', 'IU/L', 35, '0–37', false, '0–31', true],
];
for (const [name, unit, value, mr, mb, fr, fb] of examples) {
  test('specification example: ' + name, () => {
    const row = { name, unit, range: '1-2', resultFlag: 'H' };
    assert.equal(range(row, male), mr);
    assert.equal(bold(row, value, male), mb);
    assert.equal(range(row, female), fr);
    assert.equal(bold(row, value, female), fb);
  });
}

test('every configured range: boundaries are normal, just outside is bold', () => {
  for (const entry of Object.values(R)) {
    const row = { name: entry.names[0], unit: entry.units[0], range: '' };
    for (const patient of [male, female]) {
      const [low, high] = range(row, patient).split('–').map(Number);
      assert.equal(bold(row, low, patient), false, entry.label);
      assert.equal(bold(row, high, patient), false, entry.label);
      assert.equal(bold(row, high + 0.01, patient), true, entry.label);
      assert.equal(bold(row, low - 0.01, patient), true, entry.label);
    }
  }
});

test('empty and non-numeric results are never bold', () => {
  const row = { name: 'Hb', unit: 'g/dL', range: '', resultFlag: '' };
  for (const value of ['', '  ', 'abc', '12,5', '<5', 'Negative', null, undefined]) {
    assert.equal(bold(row, value, male), false, String(value));
  }
});

test('nothing changes until the laboratory approves', () => {
  for (const entry of Object.values(R)) assert.equal(entry.approvedFrom, null);
  const row = { name: 'Haemoglobin', unit: 'g/dL', range: 'Male: 13-18; Female: 12-16' };
  assert.equal(resolveReferenceRange(row, { patient: male, report: draft }).range, '13-18');
  assert.equal(resolveReferenceRange(row, { patient: female, report: draft }).range, '12-16');
});

test('combined ranges show one gender only; unknown gender keeps the stored text', () => {
  const row = { name: 'Prolactin', unit: 'ng/mL', range: 'Male: 4-15; Female (non-pregnant): 4-23' };
  assert.equal(range(row, male, draft, {}), '4-15');
  assert.equal(range(row, female, draft, {}), '4-23 (non-pregnant)');
  assert.equal(range(row, { gender: '' }), row.range);
  assert.equal(bold(row, 30, { gender: 'Other', age: 30 }), false);
});

test('children and age-specific ranges keep the existing range', () => {
  const row = { name: 'Haemoglobin', unit: 'g/dL', range: '11-14' };
  assert.equal(range(row, { ...male, age: 10 }), '11-14');
  assert.equal(range(row, { ...male, age: 30, ageUnit: 'Months' }), '11-14');
  assert.equal(range({ ...row, range: '60 years and above: 11-15' }, male), '60 years and above: 11-15');
});

test('finalised reports keep their range unless finalised after approval', () => {
  const row = { name: 'ESR', unit: 'mm/hour', range: '0-15', resultFlag: '' };
  const old = { status: 'Final', finalisedAt: '2026-11-20T10:00:00Z' };
  const recent = { status: 'Final', finalisedAt: '2026-12-10T10:00:00Z' };
  assert.equal(range(row, male, old), '0-15');
  assert.equal(range(row, male, { status: 'Final' }), '0-15');
  assert.equal(range(row, male, recent), '0–9');
  assert.equal(bold(row, 12, male, old), false);
  assert.equal(bold(row, 12, male, recent), true);
  assert.equal(bold({ ...row, resultFlag: 'H' }, 12, male, old), false);
  assert.equal(bold(row, 16, male, old), true);
  assert.equal(bold({ ...row, resultFlag: 'A' }, 'Positive', male, old), true);
});

test('names, panels and dotted spellings', () => {
  for (const name of ['Hb', 'Hemoglobin', 'Haemoglobin (Hb)']) assert.equal(matchParameter(name), 'haemoglobin');
  assert.equal(matchParameter('S.G.P.T (ALT-Alanine Aminotransferase)'), 'sgpt');
  assert.equal(matchParameter('ALT/SGPT'), 'sgpt');
  assert.equal(matchParameter('AST/SGOT'), 'sgot');
  assert.equal(matchParameter('P.C.V'), 'hct');
  for (const name of ['HbA1c', 'HB A2', 'MCV', 'MCH', 'MCHC', 'RDW', 'Mean Corpuscular Haemoglobin (MCH)', 'Free/Total PSA', 'TIBC', 'HB, TLC']) {
    assert.equal(matchParameter(name), '', name);
  }
});

test('urine tests, wrong units and missing units are left alone', () => {
  const keep = (row, report = draft) => assert.equal(range({ range: 'x', ...row }, male, report), 'x');
  keep({ name: 'Creatinine', unit: 'mg/dL', parentPanelName: 'SPOT URINE CREATININE' });
  keep({ name: 'Creatinine', unit: 'mg/dL', bookedServiceId: 's1' },
    { ...draft, bookedServices: [{ serviceId: 's1', name: '24 Hrs URINARY CREATININE' }] });
  keep({ name: 'RBC', unit: '/HPF' });
  keep({ name: 'Creatinine', unit: 'µmol/L' });
  keep({ name: 'SGPT', unit: '' });
});

test('a single-parameter row called Result uses its booked test name', () => {
  const report = { ...draft, bookedServices: [{ serviceId: 's1', name: 'SGPT' }] };
  assert.equal(range({ name: 'Result', unit: 'U/L', bookedServiceId: 's1' }, female, report), '10–28');
});

