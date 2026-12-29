import React, { useEffect, useState } from 'react';
import { api } from '../../api';
import { useApp } from '../../context/AppContext';
import ReportDocument from './ReportDocument';
import { normalizeReportLayout } from '../../utils/reportLayout';

export default function ReportPreview() {
  const {
    selected,
    selectedPatient,
    labProfile,
    currentUser,
    reportPrintMode,
    reportPrintOption,
    setReportPrintOption,
    setReportPrintMode,
    reportPdfMode,
    isGeneratingReportPdf,
    shareReportPdf,
    syncSavedReport,
    setView,
  } = useApp();
  const labId = currentUser?.laboratory?._id || currentUser?.laboratory?.id || currentUser?.laboratoryId;
  const [layoutState, setLayoutState] = useState({ loading: true, error: '', config: null });
  const [layoutAttempt, setLayoutAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    setLayoutState({ loading: true, error: '', config: null });
    api.getReportLayout(controller.signal).then(({ layout }) => {
      if (!controller.signal.aborted) setLayoutState({ loading: false, error: '', config: normalizeReportLayout(layout) });
    }).catch(error => {
      if (!controller.signal.aborted) setLayoutState({ loading: false, error: error.message || 'Could not load report layout.', config: null });
    });
    return () => controller.abort();
  }, [labId, selected?.id, layoutAttempt]);

  useEffect(() => {
    const id = selected?.backendId;
    if (!id) return;
    const controller = new AbortController();
    api.getReport(id, controller.signal).then((fresh) => {
      if (!controller.signal.aborted && fresh?._id) {
        syncSavedReport?.(id, fresh);
      }
    }).catch(() => {});
    return () => controller.abort();
  }, [selected?.backendId]);

  if (!selected || !selectedPatient) {
    return (
      <div className="panel empty" style={{ margin: '20px auto', maxWidth: '600px', textAlign: 'center' }}>
        <p>No report selected for preview.</p>
        <button onClick={() => setView('reports')}>Back to reports</button>
      </div>
    );
  }
  const unresolved = selected.status === 'Final' ? [] : selected.tests.filter((item) => !item.optional &&
    (item.formulaSnapshot || item.resultConfig?.control === 'calculated') &&
    (!String(item.value ?? '').trim() || !['CALCULATED', 'OVERRIDDEN'].includes(item.calculation?.status)));
  const layoutReady = !layoutState.loading && !layoutState.error;

  return (
    <div className="page-container preview-container">
      <header className="page-head preview-head">
        <div>
          <span className="eyebrow">REPORT PREVIEW</span>
          <h1>{selected.number}</h1>
          <p>Choose a report print format.</p>
        </div>
        <div>
          <button className="secondary" onClick={() => setView('reports')}>
            Back to reports
          </button>
          <div className="report-print-control">
            <select
              aria-label="Letterhead print option"
              value={reportPrintOption}
              onChange={(event) => setReportPrintOption(event.target.value)}
            >
              <option value="with">With letterhead</option>
              <option value="without">Without letterhead</option>
            </select>
            <button disabled={!layoutReady || unresolved.length > 0} onClick={() => setReportPrintMode(reportPrintOption)}>
              Print report
            </button>
            <button
              className="secondary"
              type="button"
              disabled={!layoutReady || isGeneratingReportPdf || unresolved.length > 0}
              onClick={shareReportPdf}
            >
              {isGeneratingReportPdf ? 'Generating PDF…' : 'Share PDF'}
            </button>
          </div>
        </div>
      </header>
      {unresolved.length > 0 && <p role="status">Save valid calculation results before printing or exporting. Review {unresolved.map((item) => item.name).join(', ')}.</p>}

      {layoutState.loading && <p role="status">Loading the laboratory report layout…</p>}
      {layoutState.error && <p role="alert">{layoutState.error} <button type="button" onClick={() => setLayoutAttempt(value => value + 1)}>Retry layout</button></p>}
      {layoutReady && <ReportDocument
        report={selected}
        patient={selectedPatient}
        labProfile={labProfile}
        layoutConfig={layoutState.config}
        withoutLetterhead={
          reportPrintOption === 'without' ||
          reportPrintMode === 'without' ||
          reportPdfMode === 'without'
        }
        pdfExport={reportPdfMode !== null}
      />}
    </div>
  );
}
