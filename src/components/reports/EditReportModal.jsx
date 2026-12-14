import { api } from '../../api';
import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { SAMPLE_TYPES } from '../../constants';
import { patientName } from '../../utils/helpers';
import { resolveReferenceRange } from '../../utils/genderReferenceRanges';
import { LuSquarePen } from 'react-icons/lu';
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

  const { currentUser } = useApp();
  const [reopenReason, setReopenReason] = useState('');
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
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !report) return null;

  if (report.status === 'Final') {
    const canReopen = ['administrator', 'pathologist'].includes(currentUser?.role);
    return <div className="modal-backdrop"><section className="modal-container edit-report-modal p-4" role="dialog" aria-label="Reopen report">
      <h2>Finalized report</h2>
      {canReopen && <form className="grid gap-2" onSubmit={async (event) => {
        event.preventDefault();
        setSubmitting(true);
        try {
          await api.reopenReport(report.backendId || report.id, reopenReason);
          window.location.reload();
        } catch (err) { setError(err.message); }
        finally { setSubmitting(false); }
      }}>
        <label>Clinical reason <textarea minLength={5} required value={reopenReason}
          onChange={(event) => setReopenReason(event.target.value)} /></label>
        <button type="submit" disabled={submitting}>Reopen for correction</button>
      </form>}
      {error && <p role="alert">{error}</p>}
      <button type="button" onClick={onClose}>Close</button>
    </section></div>;
  }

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
        fee: Number(formData.fee),
        items: formData.tests
          .filter((t) => !t.formulaSnapshot && t.resultConfig?.control !== 'calculated')
          .map((t) => ({
            reportItemId: t.reportItemId,
            testName: t.name,
            ...(!['select', 'radio', 'multi-select'].includes(t.resultConfig?.control)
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

        <form onSubmit={handleSubmit} className="edit-report-form">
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
                  {formData.tests.map((test, index) => (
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
                  ))}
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
