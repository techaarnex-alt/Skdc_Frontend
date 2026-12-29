import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useApp } from '../../context/AppContext';
import ReportDocument from '../reports/ReportDocument';
import Swal from 'sweetalert2';
import 'sweetalert2/dist/sweetalert2.min.css';
import { api } from '../../api';
import { defaultReportLayout, layoutControls, normalizeReportLayout } from '../../utils/reportLayout';
import './ReportLayoutSettings.css';

const samplePatient = { id: 'SAMPLE', name: 'Sample Patient', age: 40, gender: 'Male' };
const sampleReport = {
  number: 'LAYOUT-SAMPLE', status: 'Draft', sampleType: 'Blood',
  bookedServices: [{ serviceId: 'sample-lft', name: 'Liver Function Test (LFT) FULL', categoryName: 'Biochemistry' }],
  tests: [
    ...Array.from({ length: 10 }, (_, index) => ({
      reportItemId: 'sample-' + index, bookedServiceId: 'sample-lft',
      name: 'Sample parameter ' + (index + 1), value: '20', unit: 'U/L', range: '0–40', inputType: 'numeric',
    })),
    {
      reportItemId: 'sample-note', bookedServiceId: 'sample-lft', name: 'Interpretation',
      inputType: 'text', contentFormat: 'html',
      value: '<p>Sample interpretation paragraph.</p><table><thead><tr><th>Finding</th><th>Comment</th></tr></thead><tbody><tr><td>Sample finding</td><td>Sample comment</td></tr><tr><td>Additional finding</td><td>Additional comment</td></tr></tbody></table>',
    },
  ],
};

const layoutAlert = Swal.mixin({ confirmButtonColor: '#115e59', cancelButtonColor: '#64748b' });

function MeasurementControl({ field, value, onChange }) {
  const [key, label, original, min, max, step] = field;
  const [inputValue, setInputValue] = useState(null);
  const unit = key === 'maxParameters' ? 'parameters' : 'mm';
  const difference = Number((value - original).toFixed(2));
  const update = next => {
    if (Number.isFinite(next)) onChange(key, Number(Math.min(max, Math.max(min, next)).toFixed(2)));
  };
  return (
    <div className="layout-setting-card">
      <label htmlFor={'layout-' + key}>{label} <strong>{value} {unit}</strong></label>
      <input type="range" aria-label={label + ' slider'} min={min} max={max} step={step}
        value={value} onChange={event => update(event.target.valueAsNumber)} />
      <div className="layout-number-controls">
        <button type="button" aria-label={'Decrease ' + label} disabled={value <= min} onClick={() => update(value - step)}>−</button>
        <input id={'layout-' + key} type="number" min={min} max={max} step={step}
          value={inputValue ?? value}
          onChange={event => {
            const number = event.target.valueAsNumber;
            setInputValue(event.target.value);
            if (number >= min && number <= max) update(number);
          }}
          onBlur={event => { update(event.target.valueAsNumber); setInputValue(null); }}
          onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
        <button type="button" aria-label={'Increase ' + label} disabled={value >= max} onClick={() => update(value + step)}>+</button>
      </div>
      <div className="layout-setting-default">
        <span>Default {original} {unit} · {difference > 0 ? '+' : ''}{difference}</span>
        <button type="button" disabled={!difference} onClick={async () => {
          const result = await layoutAlert.fire({
            title: 'Reset ' + label + '?', text: 'This updates the preview. Save layout to apply it to the laboratory.',
            icon: 'question', showCancelButton: true, confirmButtonText: 'Reset',
          });
          if (result.isConfirmed) update(original);
        }}>Reset</button>
      </div>
    </div>
  );
}

const mmToPx = 96 / 25.4;
const sameLayout = (first, second) =>
  Object.keys(defaultReportLayout).every(key => first[key] === second[key]);

export default function ReportLayoutSettings() {
  const { currentUser, data, labProfile } = useApp();
  const labId = currentUser?.laboratory?._id || currentUser?.laboratory?.id || currentUser?.laboratoryId;
  const [draft, setDraft] = useState(defaultReportLayout);
  const [savedLayout, setSavedLayout] = useState(defaultReportLayout);
  const draftRef = useRef(defaultReportLayout);
  const [reportId, setReportId] = useState('');
  const [letterhead, setLetterhead] = useState(true);
  const [compare, setCompare] = useState(false);
  const [zoom, setZoom] = useState(null);
  const [fitZoom, setFitZoom] = useState(0.65);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [geometryVersion, setGeometryVersion] = useState(0);
  const [readState, setReadState] = useState({ loading: true, error: '' });
  const [readAttempt, setReadAttempt] = useState(0);
  const [saving, setSaving] = useState(false);
  const [guideOffset, setGuideOffset] = useState(0);
  const viewport = useRef(null);
  const documentArea = useRef(null);
  const drag = useRef(null);
  const layout = useMemo(() => normalizeReportLayout(draft), [draft]);
  const hasChanges = !sameLayout(draft, savedLayout);
  const shown = !compare && layout ? layout : defaultReportLayout;
  const reports = data?.reports || [];
  const chosen = reports.find(report => String(report.id) === reportId);
  const patient = chosen
    ? data?.patients?.find(item => item.id === chosen.patientId) || chosen.patientSnapshot
    : samplePatient;
  const previewScale = zoom ?? fitZoom;

  const commitDraft = next => {
    const resolved = normalizeReportLayout(typeof next === 'function' ? next(draftRef.current) : next) || defaultReportLayout;
    draftRef.current = resolved;
    setDraft(resolved);
    return resolved;
  };

  useEffect(() => {
    const controller = new AbortController();
    setReadState({ loading: true, error: '' });
    api.getReportLayout(controller.signal).then(({ layout: saved }) => {
      if (controller.signal.aborted) return;
      setSavedLayout(commitDraft(saved));
      setReadState({ loading: false, error: '' });
    }).catch(error => {
      if (!controller.signal.aborted) setReadState({ loading: false, error: error.message || 'Could not load the laboratory layout.' });
    });
    return () => controller.abort();
  }, [labId, readAttempt]);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => {
      setFitZoom(Math.min(1, Math.max(0.2, (entry.contentRect.width - 40) / (210 * mmToPx)),
        (entry.contentRect.height - 32) / (297 * mmToPx)));
    });
    observer.observe(viewport.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const area = documentArea.current;
    const observer = new MutationObserver(records => {
      setPageCount(Math.max(1, area.querySelectorAll('.report-page').length));
      if (records.some(record => record.attributeName === 'data-pagination-state' && record.target.dataset.paginationState === 'ready')) {
        setGeometryVersion(value => value + 1);
      }
    });
    observer.observe(area, { childList: true, subtree: true, attributes: true, attributeFilter: ['data-pagination-state'] });
    setPageCount(Math.max(1, area.querySelectorAll('.report-page').length));
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    const nextPage = Math.min(page, pageCount);
    if (nextPage !== page) setPage(nextPage);
    const sheet = documentArea.current.querySelectorAll('.report-page')[nextPage - 1];
    if (!sheet) return;
    const offset = sheet.getBoundingClientRect().top - documentArea.current.getBoundingClientRect().top;
    setGuideOffset(offset);
    viewport.current.scrollTop = Math.max(0, offset);
  }, [page, pageCount, previewScale, compare, reportId, letterhead, geometryVersion]);

  const change = (key, value) => {
    commitDraft(previous => ({ ...previous, [key]: value }));
  };
  const save = async () => {
    if (document.activeElement instanceof HTMLInputElement) {
      document.activeElement.blur();
    }
    const payload = normalizeReportLayout(draftRef.current) || defaultReportLayout;
    if (saving || readState.loading || readState.error || sameLayout(payload, savedLayout)) return;
    setSaving(true);
    try {
      const response = await api.updateReportLayout(payload);
      const saved = normalizeReportLayout(response?.layout) || payload;
      setSavedLayout(saved);
      if (sameLayout(draftRef.current, payload)) commitDraft(saved);
      await layoutAlert.fire({ title: 'Layout saved', text: 'This layout applies to all users in this laboratory when they open Report Preview.', icon: 'success' });
    } catch (error) {
      await layoutAlert.fire({ title: 'Could not save layout', text: error.message || 'Please try again.', icon: 'error' });
    } finally {
      setSaving(false);
    }
  };
  const reset = async () => {
    const result = await layoutAlert.fire({
      title: 'Reset to default layout?', text: 'This resets the preview. Save layout to apply defaults for the entire laboratory.',
      icon: 'warning', showCancelButton: true, confirmButtonText: 'Reset preview',
    });
    if (result.isConfirmed) commitDraft(defaultReportLayout);
  };
  const guide = (axis, key, max) => ({
    onPointerDown: event => {
      drag.current = { start: event[axis], value: draft[key] };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerMove: event => {
      if (!drag.current) return;
      const offset = (event[axis] - drag.current.start) / (previewScale * mmToPx);
      change(key, Math.max(0, Math.min(max, drag.current.value + offset)));
    },
    onPointerUp: () => { drag.current = null; },
    onPointerCancel: () => { drag.current = null; },
  });

  return (
    <section className="report-layout-settings page-container">
      <header className="page-head"><div><h1>Report Layout Settings</h1><p>Configure the printed layout for all users in this laboratory.</p></div>
        <div className="layout-actions">
          <button type="button" className="secondary" disabled={saving || readState.loading} onClick={reset}>Reset to default</button>
          <button type="button" disabled={!hasChanges || saving || readState.loading || Boolean(readState.error)} onClick={save}>{saving ? 'Saving…' : 'Save layout'}</button>
        </div>
      </header>
      {readState.loading && <p role="status">Loading saved layout…</p>}
      {readState.error && <p role="alert">{readState.error} <button type="button" onClick={() => setReadAttempt(value => value + 1)}>Retry</button></p>}
      <div className="layout-settings-grid">
        {layoutControls.slice(0, 8).map(field => <MeasurementControl key={field[0]} field={field} value={draft[field[0]]} onChange={change} />)}
      </div>
      <details className="layout-interpretation-settings" open>
        <summary>Interpretation Layout</summary>
        <div className="layout-actions layout-choices">
          <label>Placement <select value={draft.placement} onChange={event => change('placement', event.target.value)}>
            <option value="after">After respective investigation</option><option value="end">At end of report</option>
            <option value="separate">Separate page per investigation</option><option value="custom">Custom position in printable area</option>
          </select></label>
          <label>Alignment <select value={draft.alignment} onChange={event => change('alignment', event.target.value)}>
            <option value="left">Left</option><option value="center">Center</option><option value="right">Right</option>
          </select></label>
          <label>Page break <select value={draft.pageBreak} onChange={event => change('pageBreak', event.target.value)}>
            <option value="together">Keep together when possible</option><option value="split">Fill available space before continuing</option>
            <option value="new-page">Start on a new page</option>
          </select></label>
        </div>
        <div className="layout-settings-grid">
          {layoutControls.slice(draft.placement === 'custom' ? 8 : 10).map(field =>
            <MeasurementControl key={field[0]} field={field} value={draft[field[0]]} onChange={change} />)}
        </div>
      </details>
      <div className="layout-preview-controls layout-actions">
        <h2>Live A4 Preview</h2>
        <select aria-label="Preview report" value={reportId} onChange={event => { setPage(1); setReportId(event.target.value); }}>
          <option value="">Sample LFT report</option>
          {reports.map(report => <option key={report.id} value={report.id}>{report.number}</option>)}
        </select>
        <select aria-label="Letterhead" value={letterhead ? 'with' : 'without'} onChange={event => setLetterhead(event.target.value === 'with')}>
          <option value="with">With letterhead</option><option value="without">Without letterhead</option>
        </select>
        <button type="button" className="secondary" aria-pressed={compare} onClick={() => setCompare(value => !value)}>{compare ? 'Show customized' : 'Compare with default'}</button>
        <button type="button" className="secondary" disabled={page <= 1} onClick={() => setPage(value => value - 1)}>Previous</button>
        <span>Page {page} of {pageCount}</span>
        <button type="button" className="secondary" disabled={page >= pageCount} onClick={() => setPage(value => value + 1)}>Next</button>
        <button type="button" className="secondary" aria-label="Zoom out" onClick={() => setZoom(Math.max(0.2, previewScale - 0.1))}>−</button>
        <span>{Math.round(previewScale * 100)}%</span>
        <button type="button" className="secondary" aria-label="Zoom in" onClick={() => setZoom(Math.min(1.5, previewScale + 0.1))}>+</button>
        <button type="button" className="secondary" onClick={() => setZoom(null)}>Fit Page</button>
      </div>
      <div className="layout-preview-viewport" ref={viewport}>
        <div className="layout-preview-stage" style={{ width: 210 * mmToPx * previewScale }}>
          <div className="layout-preview-document" ref={documentArea} style={{ zoom: previewScale }}>
            <ReportDocument report={chosen || sampleReport} patient={patient || samplePatient} labProfile={labProfile}
              withoutLetterhead={!letterhead} layoutConfig={compare ? null : layout} />
          </div>
          <div className="layout-preview-guides" style={{ top: guideOffset, height: 297 * mmToPx * previewScale, '--ruler-step': 10 * mmToPx * previewScale + 'px' }}>
            <div className="layout-ruler-horizontal">{[0, 50, 100, 150, 200].map(mm => <span key={mm} style={{ left: mm * mmToPx * previewScale }}>{mm}</span>)}</div>
            <div className="layout-ruler-vertical">{[0, 50, 100, 150, 200, 250].map(mm => <span key={mm} style={{ top: mm * mmToPx * previewScale }}>{mm}</span>)}</div>
            <div className="layout-margin-guide" style={{ top: shown.top * mmToPx * previewScale, bottom: shown.bottom * mmToPx * previewScale,
              left: shown.left * mmToPx * previewScale, right: shown.right * mmToPx * previewScale }} />
            {!compare && draft.placement === 'custom' && <>
              <button className="layout-offset-guide layout-offset-horizontal" type="button" aria-label="Drag horizontal interpretation offset"
                style={{ left: (shown.left + shown.interpretationLeft + shown.interpretationX) * mmToPx * previewScale }}
                {...guide('clientX', 'interpretationX', 45)} />
              <button className="layout-offset-guide layout-offset-vertical" type="button" aria-label="Drag vertical interpretation offset"
                style={{ top: (shown.top + shown.interpretationTop + shown.interpretationY) * mmToPx * previewScale }}
                {...guide('clientY', 'interpretationY', 70)} />
            </>}
          </div>
        </div>
      </div>
    </section>
  );
}
