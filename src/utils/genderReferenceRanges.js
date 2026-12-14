import { getResultFlag, isNumericRule } from './referenceRange.js';

/*
 * LABORATORY APPROVAL
 * -------------------
 * A range below is used on reports only after `approvedFrom` is filled in.
 * While it is null, the range already stored against the test stays in use.
 *
 * To activate, set the date and time of the laboratory's approval, for example:
 *   approvedFrom: '2026-12-15T09:00:00+05:30'
 *
 * It applies to draft reports, and to reports finalised on or after that moment.
 * Reports finalised earlier keep their original range.
 *
 * Once a range has been used on a finalised report, do not edit it in place:
 * the API does not store it, so editing it would change that report on reprint.
 */
export const GENDER_REFERENCE_RANGES = {
  creatinine: {
    label: 'Serum Creatinine', male: '0.72–1.18', female: '0.55–1.02', approvedFrom: null,
    units: ['mg/dl'],
    names: ['creatinine', 'serum creatinine', 's creatinine'],
  },
  uricAcid: {
    label: 'Serum Uric Acid', male: '3.5–7.2', female: '2.6–6', approvedFrom: null,
    units: ['mg/dl'],
    names: ['uric acid', 'serum uric acid', 's uric acid'],
  },
  sgpt: {
    label: 'SGPT (ALT)', male: '13–40', female: '10–28', approvedFrom: null,
    units: ['u/l', 'iu/l'],
    names: ['sgpt', 'alt', 'alanine aminotransferase', 'alt alanine aminotransferase', 'serum sgpt'],
  },
  sgot: {
    label: 'SGOT (AST)', male: '0–37', female: '0–31', approvedFrom: null,
    units: ['u/l', 'iu/l'],
    names: ['sgot', 'ast', 'aspartate aminotransferase', 'ast aspartate aminotransferase', 'serum sgot'],
  },
  haemoglobin: {
    label: 'Haemoglobin (including RBC Indices)', male: '13–17', female: '12–15', approvedFrom: null,
    units: ['g/dl', 'gm/dl', 'g%', 'gm%'],
    names: ['haemoglobin', 'hemoglobin', 'hb', 'haemoglobin hb', 'hemoglobin hb'],
  },
  esr: {
    label: 'ESR', male: '0–9', female: '0–20', approvedFrom: null,
    units: ['mm/hr', 'mm/h', 'mm/hour', 'mm/1sthr', 'mm/1sthour', 'mm'],
    names: ['esr', 'erythrocyte sedimentation rate', 'esr westergren', 'esr wintrobe'],
  },
  rbcCount: {
    label: 'Total RBC Count', male: '4.5–5.5', female: '3.9–4.8', approvedFrom: null,
    units: ['million/ul', 'millions/ul', 'mill/ul', 'million/cumm', 'millions/cumm', 'mill/cumm', 'million/mm3', '10^6/ul', 'x10^6/ul', '10^12/l'],
    names: ['total rbc count', 'rbc count', 'rbc', 'total rbc'],
  },
  hct: {
    label: 'HCT (PCV)', male: '40–50', female: '36–46', approvedFrom: null,
    units: ['%'],
    names: ['hct', 'pcv', 'hematocrit', 'haematocrit', 'packed cell volume', 'packed cell volume pcv'],
  },
  ferritin: {
    label: 'Ferritin', male: '22–332', female: '10–291', approvedFrom: null,
    units: ['ng/ml', 'ug/l'],
    names: ['ferritin', 'serum ferritin', 's ferritin'],
  },
  serumIron: {
    label: 'Serum Iron', male: '65–175', female: '50–170', approvedFrom: null,
    units: ['ug/dl', 'mcg/dl'],
    names: ['iron', 'serum iron', 's iron'],
  },
  freePsa: {
    label: 'Free PSA', male: '0.0–1.5', female: '0.0–0.1', approvedFrom: null,
    units: ['ng/ml'],
    names: ['free psa', 'psa free', 'serum free psa'],
  },
  totalPsa: {
    label: 'Total PSA', male: '0.0–4', female: '0.0–0.5', approvedFrom: null,
    units: ['ng/ml'],
    names: ['total psa', 'psa total', 'psa', 'serum psa', 'serum total psa'],
  },
  prolactin: {
    label: 'Prolactin (PRL)', male: '0–15', female: '34–386', approvedFrom: null,
    units: ['ng/ml'],
    names: ['prolactin', 'prl', 'serum prolactin', 's prolactin', 'prolactin prl'],
  },
};

const ADULT_AGE = 18;
// Urine, fluid and similar specimens have their own intervals.
const NON_BLOOD = /urin|fluid|csf|stool|semen|vomit|clearance|24\s*h/i;
const AGE_SPECIFIC = /child|infant|newborn|neonat|p(a)?ediatric|adult|\byears?\b|\byrs?\b|\bmonths?\b|\bdays?\b/i;

export const normaliseGender = (gender) => {
  const value = String(gender ?? '').trim().toLowerCase();
  if (value === 'male' || value === 'm') return 'male';
  if (value === 'female' || value === 'f') return 'female';
  return '';
};

const isAdult = (patient) =>
  /^y/i.test(String(patient?.ageUnit || 'Years')) && Number(patient?.age) >= ADULT_AGE;

const normaliseUnit = (unit) =>
  String(unit ?? '').toLowerCase().replace(/[µμ]/g, 'u').replace(/\s+/g, '');

const normaliseName = (name) =>
  String(name ?? '')
    .toLowerCase()
    .replace(/\b(?:[a-z]\.){2,}[a-z]?/g, (dotted) => dotted.replace(/\./g, '')) // S.G.P.T -> sgpt
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();

const keyByName = new Map(
  Object.entries(GENDER_REFERENCE_RANGES).flatMap(([key, entry]) =>
    entry.names.map((name) => [normaliseName(name), key])),
);

// Exact matching only, so "HbA1c", "MCH" or "Free/Total PSA ratio" never match.
export const matchParameter = (name) => {
  const text = String(name ?? '');
  const direct = keyByName.get(normaliseName(text));
  if (direct) return direct;
  const outside = text.replace(/\([^()]*\)/g, ' ');
  const stripped = keyByName.get(normaliseName(outside));
  if (stripped) return stripped;
  const parts = outside.split('/').map((part) => keyByName.get(normaliseName(part)));
  return parts.length > 1 && parts.every((key) => key && key === parts[0]) ? parts[0] : '';
};

const bookedServiceName = (row, report) =>
  (report?.bookedServices || []).find((service) =>
    row?.bookedServiceId && String(service.serviceId) === String(row.bookedServiceId))?.name || '';

const parameterFor = (row, report) => {
  const service = bookedServiceName(row, report);
  const context = [row?.name, row?.parentPanelName, row?.category, service, report?.sampleType].join(' ');
  if (NON_BLOOD.test(context)) return '';
  const name = normaliseName(row?.name) === 'result' ? row?.parentPanelName || service : row?.name;
  const key = matchParameter(name);
  return key && GENDER_REFERENCE_RANGES[key].units.includes(normaliseUnit(row?.unit)) ? key : '';
};

const isFinalised = (report) => Boolean(report?.status) && !['Draft', 'Pending'].includes(report.status);

const approvalApplies = (entry, report, approvals) => {
  const approvedFrom = approvals ? approvals[entry.key] : entry.approvedFrom;
  if (!approvedFrom) return false;
  const from = Date.parse(approvedFrom);
  if (!Number.isFinite(from)) return false;
  if (!isFinalised(report)) return true;
  return Date.parse(report.finalisedAt) >= from;
};

// "Male: 4-15; Female: 4-23" -> only the section for this patient.
const sectionForGender = (range, gender) => {
  const text = String(range ?? '').trim();
  const labels = [...text.matchAll(/\b(male|female|m|f)\b\s*(\([^)]*\))?\s*:/gi)];
  if (!gender || !labels.length || labels[0].index !== 0) return null;
  const index = labels.findIndex((label) => label[1][0].toLowerCase() === gender[0]);
  if (index < 0) return null;
  const label = labels[index];
  const section = text
    .slice(label.index + label[0].length, labels[index + 1]?.index ?? text.length)
    .replace(/[\s;,·|/]+$/, '')
    .trim();
  return section ? [section, label[2]].filter(Boolean).join(' ') : null;
};

/**
 * Range to show for one report row.
 * `approvals` is for tests only; the app uses `approvedFrom` above.
 */
export const resolveReferenceRange = (row, { patient, report, approvals } = {}) => {
  const existing = row?.range ?? '';
  const gender = normaliseGender(patient?.gender);
  const key = gender ? parameterFor(row, report) : '';
  if (key && isAdult(patient) && !AGE_SPECIFIC.test(existing) &&
      approvalApplies({ ...GENDER_REFERENCE_RANGES[key], key }, report, approvals)) {
    return { range: GENDER_REFERENCE_RANGES[key][gender], applied: key };
  }
  return { range: sectionForGender(existing, gender) ?? existing, applied: '' };
};

/**
 * Whether a result is printed in bold. The stored API flag is never modified.
 * Pass `live: true` for values still being typed in Result Entry.
 */
export const isAbnormalResult = (row, { patient, report, approvals, value = row?.value, live = false } = {}) => {
  if (row?.alertable === false) return false;
  const { range, applied } = resolveReferenceRange(row, { patient, report, approvals });
  const local = () => Boolean(getResultFlag(value, range, row?.alertable, patient?.gender));
  // A number with a numeric range is judged against the range printed beside it.
  // The stored flag is used only for what cannot be compared here.
  if (live || applied || isNumericRule(value, range)) return local();
  return row?.resultFlag === undefined || row?.resultFlag === null ? local() : Boolean(row.resultFlag);
};
