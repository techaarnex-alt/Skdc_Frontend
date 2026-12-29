import WidalGrid from '../results/WidalGrid';
import { widalGroups } from '../../utils/widal';
import ResultForm from '../results/ResultForm';
import { normalizeReportItems } from '../../utils/reportRows';
import '../results/ResultEntry.css';
import { api } from '../../api';
import React, { useState, useEffect, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import { SAMPLE_TYPES } from '../../constants';
import { patientName } from '../../utils/helpers';
import { resolveReferenceRange } from '../../utils/genderReferenceRanges';
import { LuSquarePen, LuX } from 'react-icons/lu';
import './EditReportModal.css';

export default function EditReportModal({ report, patient, isOpen, onClose }) {
  const { updateReport } = useApp();

  const [formData, setFormData] = useState({
    status: 'Final',
    sampleType: 'Blood',
    reportedOn: '',
    collectedOn: '',
    fee: 0,
    tests: [],
  });

  const { currentUser, finalise, syncSavedReport } = useApp();
  const [reopened, setReopened] = useState(null);
  const [modified, setModified] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (report) {
      setFormData({
        status: report.status || 'Final',
        sampleType: report.sampleType || 'Blood',
        reportedOn: report.reportedOn || '',
        collectedOn: report.collectedOn || '',
        fee: report.fee !== undefined ? report.fee : 0,
        tests: (report.tests || []).map((t) => ({
          ...t,
          widal: t.widal,
          bookedServiceId: t.bookedServiceId,
          parentPanelName: t.parentPanelName,
          name: t.name || '',
          value: t.value ?? '',
          unit: t.unit || '',
          range: t.range || '',
          remark: t.remark ?? '',
          reportItemId: t.reportItemId || '',
          resultConfig: t.resultConfig,
          formulaSnapshot: t.formulaSnapshot,
        })),
      });
      setError('');
    }
  }, [report, isOpen]);

  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen && !reopened && !submitting) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose, reopened, submitting]);

  const requested = useRef(null);

  const openDraft = draft => {
    if (!Array.isArray(draft.items) || draft.status !== report.status) {
      throw new Error('Report changed. Refresh and try again.');
    }
    if (draft.status !== 'Final') syncSavedReport(report.backendId || report.id, draft);
    setReopened({ ...report, status: draft.status, version: draft.version,
      isPartial: false, finalResultIds: undefined, finalisedAt: null,
      reportedOn: draft.reportedOn, bookedServices: draft.bookedServices,
      calculationInputs: draft.calculationInputs, hasCustomItemOrder: draft.hasCustomItemOrder,
      tests: normalizeReportItems(draft.items) });
  };

  const canReopen = ['administrator', 'pathologist'].includes(currentUser?.role);
  useEffect(() => {
    if (!isOpen || !canReopen || report?.status !== 'Final' || requested.current === report) return;
    // Opening or closing the editor must never change the published report.
    requested.current = report;
    setSubmitting(true);
    api.getReport(report.backendId || report.id)
      .then(openDraft)
      .catch(err => setError(err.message || 'Could not open report for editing.'))
      .finally(() => setSubmitting(false));
  }, [isOpen, canReopen, report]);

  if (!isOpen || !report) return null;
  if (reopened) return <div className="modal-backdrop">
    <section role="dialog" aria-modal="true" aria-label="Edit report" className="modal-container result-entry-container"
      style={{ width: '96vw', maxWidth: '1400px', maxHeight: '94vh', overflow: 'auto' }}>
      <ResultForm report={reopened} patient={patient || report.patientSnapshot} onFinalise={finalise}
        showCalculationSetup={false}
        headerAction={
          <div className="report-editor-toolbar">
            <button type="button" aria-label="Close editor" title="Close editor" onClick={onClose}>
              <LuX size={20} aria-hidden="true" />
            </button>
          </div>
        } />
    </section>
  </div>;

  if (report.status === 'Final') {
    const message = canReopen ? error : 'Only an administrator or pathologist can edit a finalized report.';
    if (!message) return (
      <div className="modal-backdrop">
        <div className="report-editor-loader" role="status" aria-label="Loading report editor">
          <span className="session-restoring-spinner" aria-hidden="true" />
        </div>
      </div>
    );
    return <div className="modal-backdrop">
      <section role="dialog" aria-modal="true" aria-label="Edit report" className="modal-container edit-report-modal p-4">
        <p role="alert">{message}</p>
        <button type="button" onClick={onClose}>Close</button>
      </section>
    </div>;
  }

  const grids = widalGroups(formData.tests, report.bookedServices);
  const handleFieldChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleTestValueChange = (index, field, value) => {
    setFormData((prev) => {
      const nextTests = [...prev.tests];
      nextTests[index] = { ...nextTests[index], [field]: value };
      return { ...prev, tests: nextTests };
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    setSubmitting(true);
    try {
      await updateReport(report.id, {
        sampleType: formData.sampleType,
        reportedOn: formData.reportedOn.trim(),
        collectedOn: formData.collectedOn.trim(),
        ...(Number(formData.fee) !== Number(report.fee ?? 0) ? { fee: Number(formData.fee) } : {}),
        items: formData.tests
          .filter((t) => !t.formulaSnapshot && t.resultConfig?.control !== 'calculated')
          .map((t) => ({
            reportItemId: t.reportItemId,
            testName: t.name,
            ...(t.widal ? { widal: t.widal } : !['select', 'radio', 'multi-select'].includes(t.resultConfig?.control)
              ? { value: String(t.value ?? '').trim() }
              : {}),
            unit: String(t.unit ?? '').trim(),
            referenceRange: String(t.range ?? '').trim(),
            remark: String(t.remark ?? '').trim(),
          })),
      });
      onClose();
    } catch (err) {
      setError(err.message || 'Failed to update report.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-container edit-report-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="modal-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div className="modal-header-icon">
              <LuSquarePen size={20} color="#ffffff" />
            </div>
            <div>
              <span className="modal-eyebrow">UPDATE INVESTIGATION REPORT</span>
              <h2>Edit Report: {report.number}</h2>
              <p className="modal-subtext">
                Patient: <b>{patientName(patient)}</b> ({report.patientId})
              </p>
            </div>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label="Close dialog"
          >
            ✕
          </button>
        </header>

        {error && <div className="modal-error-banner">{error}</div>}

        {!modified && <button type="button" disabled={submitting} onClick={async () => {
          setSubmitting(true);
          try { openDraft(await api.getReport(report.backendId || report.id)); }
          catch (err) { setError(err.message); }
          finally { setSubmitting(false); }
        }}>Open result entry</button>}
        <form onChange={() => setModified(true)} onSubmit={handleSubmit} className="edit-report-form">
          <div className="form-grid edit-report-meta-grid">
            <label>
              Report number
              <input
                type="text"
                value={report.number}
                disabled
                className="input-disabled"
              />
            </label>

            <label>
              Sample type
              <select
                name="sampleType"
                value={formData.sampleType}
                onChange={handleFieldChange}
              >
                {SAMPLE_TYPES.map((type) => (
                  <option key={type} value={type}>
                    {type}
                  </option>
                ))}
              </select>
            </label>

            <label>
              Reported on
              <input
                type="text"
                name="reportedOn"
                value={formData.reportedOn}
                onChange={handleFieldChange}
                placeholder="DD/MM/YYYY"
              />
            </label>

            <label>
              Collected on
              <input
                type="text"
                name="collectedOn"
                value={formData.collectedOn}
                onChange={handleFieldChange}
                placeholder="DD/MM/YYYY"
              />
            </label>

            <label>
              Total Fee (₹)
              <input
                type="number"
                name="fee"
                min="0"
                step="0.01"
                value={formData.fee}
                onChange={handleFieldChange}
              />
            </label>
          </div>

          <fieldset className="edit-report-items-section">
            <legend>Observed Investigation Results ({formData.tests.length} tests)</legend>
            <p className="field-help" style={{ margin: '0 0 12px', fontSize: '12.5px', color: '#64748b' }}>
              Modify observed test values and clinical remarks. Reference ranges and units are pulled from catalogue.
            </p>

            <div className="table-scroll">
              <table className="app-table edit-report-table">
                <thead>
                  <tr>
                    <th>Investigation</th>
                    <th>Observed result</th>
                    <th>Unit</th>
                    <th>Reference range</th>
                    <th>Remark</th>
                  </tr>
                </thead>
                <tbody>
                  {formData.tests.map((test, index) => {
                    const grid = grids.get(test.reportItemId);
                    if (grid) return grid.first ? (
                      <tr key={test.reportItemId}><td colSpan={5}>
                        <WidalGrid panel={grid.panel} onChange={(id, value) =>
                          handleTestValueChange(formData.tests.findIndex(t => t.reportItemId === id), 'widal', value)} />
                      </td></tr>
                    ) : null;
                    return (
                    <tr key={test.name || index}>
                      <td>
                        <b>{test.name}</b>
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.value}
                          onChange={(e) =>
                            handleTestValueChange(index, 'value', e.target.value)
                          }
                          placeholder="Observed value"
                          className="report-val-input"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.unit}
                          disabled
                          className="input-disabled"
                          title="Unit is configured in catalogue"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={resolveReferenceRange(report.tests[index], { patient, report }).range}
                          disabled
                          className="input-disabled"
                          title="Reference range"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={test.remark}
                          onChange={(e) =>
                            handleTestValueChange(index, 'remark', e.target.value)
                          }
                          placeholder="Optional remark"
                        />
                      </td>
                    </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </fieldset>

          <footer className="modal-actions">
            <button
              type="button"
              className="secondary"
              onClick={onClose}
              disabled={submitting}
            >
              Cancel
            </button>
            <button type="submit" disabled={submitting}>
              {submitting ? 'Saving report...' : 'Save changes'}
            </button>
          </footer>
        </form>
      </div>
    </div>
  );
}
