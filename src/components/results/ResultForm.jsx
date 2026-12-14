import CalculationInputs from './subcomponents/CalculationInputs';
import { api } from '../../api';
import DynamicResultInput from './subcomponents/DynamicResultInput';
import FormulaTooltip from './subcomponents/FormulaTooltip';
import FormulaStatus from './subcomponents/FormulaStatus';
import { normalizeReportItem } from '../../utils/reportRows';
import { useCalculationPreview } from './useCalculationPreview';
import React, { useState, useEffect, useMemo, useCallback, useRef, useId } from 'react';
import {
  // LuGripVertical,
  // LuArrowUp,
  // LuArrowDown,
  LuSave,
  LuCheck,
  LuCircleAlert,
  LuEye,
  LuEyeOff,
  LuLockKeyhole,
  LuX,
} from 'react-icons/lu';
import { patientName, date, sortTestsByCatalogueOrder } from '../../utils/helpers';
import { isAbnormalResult, resolveReferenceRange } from '../../utils/genderReferenceRanges';
import { useApp } from '../../context/AppContext';

export default function ResultForm({ report: originalReport, patient, onFinalise }) {
  const { testGroups, reorderReportTests, syncSavedReport, currentUser } = useApp();

  const [appliedRows, setAppliedRows] = useState({});
  const [calculationInputs, setCalculationInputs] = useState(originalReport.calculationInputs);
  const [specimenRow, setSpecimenRow] = useState('');
  const formulaDetailsGroup = useId();
  const report = useMemo(() => ({
    ...originalReport,
    calculationInputs,
    tests: originalReport.tests.map((row) => ({ ...row, ...appliedRows[row.reportItemId] })),
  }), [originalReport, appliedRows, calculationInputs]);

  const applyServerRows = (items) => {
    setAppliedRows((previous) => {
      const next = { ...previous };
      for (const item of items) next[item._id] = normalizeReportItem(item, previous[item._id]);
      return next;
    });
  };

  // 1. Initial order:
  // If report has explicit custom order, preserve its saved displayOrder.
  // Otherwise, default strictly to Test Catalogue order.
  const [orderedRows, setOrderedRows] = useState(() => {
    const rawTests = report.tests || [];
    if (report.hasCustomItemOrder) {
      return [...rawTests].sort(
        (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
      );
    }
    return sortTestsByCatalogueOrder(rawTests, testGroups);
  });

  // Keep orderedRows in sync if external report changes and user hasn't edited order locally
  useEffect(() => {
    const rawTests = report.tests || [];
    if (report.hasCustomItemOrder) {
      setOrderedRows(
        [...rawTests].sort(
          (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)
        )
      );
    } else {
      setOrderedRows(sortTestsByCatalogueOrder(rawTests, testGroups));
    }
  }, [report.tests, report.hasCustomItemOrder, testGroups]);

  // 2. Controlled values keyed by reportItemId (or test.name)
  // so values remain permanently attached to their investigation row when dragged!
  const [valuesMap, setValuesMap] = useState(() => {
    const initial = {};
    (report.tests || []).forEach((t) => {
      const key = t.reportItemId || t.name;
      initial[key] = {
        value: t.value ?? '',
        optionIds: Array.isArray(t.selectedOptions) && t.selectedOptions.length > 0
          ? t.selectedOptions.map((item) => item.id)
          : (['select', 'radio', 'multi-select'].includes(t.resultConfig?.control) ? [] : undefined),
        remark: t.remark ?? '',
      };
    });
    return initial;
  });

  const [draftVersion, setDraftVersion] = useState(report.version);
  const [draftMessage, setDraftMessage] = useState('');
  const [draftError, setDraftError] = useState('');
  const [savingDraft, setSavingDraft] = useState(false);
  const [showFinaliseDialog, setShowFinaliseDialog] = useState(false);
  const [finalisationPassword, setFinalisationPassword] = useState('');
  const [finaliseDialogError, setFinaliseDialogError] = useState('');
  const [isPasswordVisible, setIsPasswordVisible] = useState(false);
  const resultFormRef = useRef(null);
  const finalisePasswordInputRef = useRef(null);
  const canLoadApprovedFormulas = ['administrator', 'pathologist', 'technician'].includes(currentUser?.role);
  const canFinalize = ['administrator', 'pathologist'].includes(currentUser?.role);
  const preview = useCalculationPreview(report, valuesMap);
  const [formulaPreviews, setFormulaPreviews] = useState({});
  const [formulaPreviewError, setFormulaPreviewError] = useState('');
  useEffect(() => {
    const id = originalReport.backendId || originalReport.id;
    if (!id) return;
    const controller = new AbortController();
    // StrictMode cleans up its first effect before the scheduled request begins.
    const timer = setTimeout(() => {
      api.reportFormulaPreviews(id, controller.signal).then((records) => {
        if (!controller.signal.aborted) {
          setFormulaPreviews(records);
          setFormulaPreviewError('');
        }
      }).catch((error) => {
        if (!controller.signal.aborted) setFormulaPreviewError(error.message);
      });
    }, 0);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [originalReport.backendId, originalReport.id]);

  const updateFieldValue = (key, field, val) => {
    setValuesMap((prev) => ({
      ...prev,
      [key]: {
        ...(prev[key] || {}),
        [field]: val,
      },
    }));
  };

  // Reorder & drag state
  // const [dragIndex, setDragIndex] = useState(null);
  // const [dragOverIndex, setDragOverIndex] = useState(null);
  const [isDirtyOrder, setIsDirtyOrder] = useState(false);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderError, setOrderError] = useState('');
  const [orderSuccess, setOrderSuccess] = useState(false);

  /*
  const moveRow = (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= orderedRows.length) return;
    const next = [...orderedRows];
    const temp = next[index];
    next[index] = next[target];
    next[target] = temp;
    setOrderedRows(next);
    setIsDirtyOrder(true);
    setOrderError('');
    setOrderSuccess(false);
  };
  */

  /*
  const handleDragStart = (e, index) => {
    setDragIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    try {
      e.dataTransfer.setData('text/plain', String(index));
    } catch {}
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    if (dragOverIndex !== index) {
      setDragOverIndex(index);
    }
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (dragIndex === null || dragIndex === targetIndex) {
      setDragIndex(null);
      setDragOverIndex(null);
      return;
    }
    const next = [...orderedRows];
    const [moved] = next.splice(dragIndex, 1);
    next.splice(targetIndex, 0, moved);
    setOrderedRows(next);
    setIsDirtyOrder(true);
    setOrderError('');
    setOrderSuccess(false);
    setDragIndex(null);
    setDragOverIndex(null);
  };
  */

  const handleSaveOrder = async () => {
    setSavingOrder(true);
    setOrderError('');
    setOrderSuccess(false);
    try {
      const orderedItemIds = orderedRows
        .map((t) => t.reportItemId)
        .filter(Boolean);

      if (orderedItemIds.length !== orderedRows.length) {
        throw new Error('Some investigations are missing report item IDs. Please save or refresh.');
      }

      const ordered = await reorderReportTests(
        report.backendId || report.id || report.number,
        orderedItemIds
      );
      setDraftVersion(ordered?.version);
      setSavingOrder(false);
      setIsDirtyOrder(false);
      setOrderSuccess(true);
      setTimeout(() => setOrderSuccess(false), 3500);
    } catch (err) {
      setSavingOrder(false);
      setOrderError(err.message || 'Failed to save investigation order. Please retry.');
    }
  };

  const observations = () => orderedRows.map((test) => {
      const key = test.reportItemId || test.name;
      const vals = valuesMap[key] || {};
      return {
        ...test,
        value: vals.value !== undefined ? String(vals.value) : String(test.value ?? ''),
        optionIds: vals.optionIds,
        override: vals.override?.value && vals.override?.reason ? vals.override : undefined,
        remark: vals.remark !== undefined ? vals.remark : (test.remark ?? ''),
      };
    });
  const handleSubmit = (event) => {
    event.preventDefault();
    setDraftError('');
    setFinalisationPassword('');
    setFinaliseDialogError('');
    setShowFinaliseDialog(true);
  };

  const closeFinaliseDialog = () => {
    setShowFinaliseDialog(false);
    setFinalisationPassword('');
    setFinaliseDialogError('');
    setIsPasswordVisible(false);
  };

  const confirmFinalisation = () => {
    if (finalisationPassword !== 'SKDC@2027') {
      setFinaliseDialogError('Incorrect password. The report has not been finalised.');
      finalisePasswordInputRef.current?.focus();
      return;
    }
    const formEvent = {
      preventDefault: () => {},
      currentTarget: resultFormRef.current,
    };
    setDraftError('');
    closeFinaliseDialog();
    onFinalise(
      { ...report, version: draftVersion, tests: observations() },
      formEvent,
      finalisationPassword
    );
  };

  useEffect(() => {
    if (!showFinaliseDialog) return undefined;
    const focusTimer = window.setTimeout(() => finalisePasswordInputRef.current?.focus(), 0);
    const onKeyDown = (event) => {
      if (event.key === 'Escape') closeFinaliseDialog();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.clearTimeout(focusTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showFinaliseDialog]);
  const attemptedFormulaLoad = useRef(false);
  const applyApprovedFormulas = useCallback(async (refreshStale = false) => {
    setSavingDraft(true);
    setDraftMessage('');
    setDraftError('');
    try {
      const result = await api.applyApprovedFormulas(report.backendId || report.id, draftVersion, refreshStale);
      setDraftVersion(result.version);
      if (result.applied) {
        applyServerRows(result.items);
        syncSavedReport?.(report.backendId || report.id, { version: result.version, items: result.items });
      }
      setDraftMessage(result.applied ? 'Approved formulas loaded.' : refreshStale ? 'No eligible blank formula rows to refresh.' : '');
    } catch (error) { setDraftError(error.message); }
    finally { setSavingDraft(false); }
  }, [report.backendId, report.id, draftVersion, syncSavedReport]);

  useEffect(() => {
    if (!canLoadApprovedFormulas || !draftVersion || attemptedFormulaLoad.current ||
        !originalReport.tests.some((row) => row.formulaSnapshot || (!row.resultConfig && !String(row.value ?? '').trim()))) return;
    attemptedFormulaLoad.current = true;
    applyApprovedFormulas();
  }, [applyApprovedFormulas, canLoadApprovedFormulas, draftVersion, originalReport.tests]);

  const saveDraft = async () => {
    setSavingDraft(true);
    setDraftMessage('');
    setDraftError('');
    try {
      const updated = await api.saveResults(report.backendId || report.id, observations().map((row) => ({
        reportItemId: row.reportItemId,
        testName: row.name,
        remark: row.remark,
        ...((row.formulaSnapshot || row.resultConfig?.control === 'calculated')
          ? (row.override ? { override: row.override } : {})
          : row.optionIds ? { optionIds: row.optionIds } : { value: row.value }),
      })), draftVersion);
      setDraftVersion(updated.version);
      applyServerRows(updated.items);
      setCalculationInputs(updated.calculationInputs ?? report.calculationInputs);
      syncSavedReport?.(report.backendId || report.id, updated);
      const discrepancies = updated.items.filter((item) => {
        const local = preview[item._id];
        return local?.calculation?.status === 'CALCULATED' && !valuesMap[item._id]?.override?.value &&
          (item.calculation?.status !== 'CALCULATED' || item.value !== local.value);
      });
      setDraftMessage(discrepancies.length
        ? 'Draft saved with backend results. Review calculation differences for ' + discrepancies.map((item) => item.testNameSnapshot).join(', ') + '.'
        : 'Draft results saved.');
    } catch (error) { setDraftError(error.message || 'Could not save draft results.'); }
    finally { setSavingDraft(false); }
  };

  return (
    <form ref={resultFormRef} className="panel result-form" onSubmit={handleSubmit}>
      <header>
        <div>
          <h2>
            {report.number} · {patientName(patient)}
          </h2>
          <p>{orderedRows.map((test) => test.name).join(', ')}</p>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          {report.hasCustomItemOrder && (
            <span
              style={{
                fontSize: '11px',
                fontWeight: 650,
                color: '#15803d',
                background: '#dcfce7',
                padding: '3px 8px',
                borderRadius: '4px',
              }}
            >
              Custom Order Saved
            </span>
          )}
          <span className="status draft">Draft</span>
        </div>
      </header>

      {/* Reorder Toolbar */}
      {(isDirtyOrder || savingOrder || orderError || orderSuccess) && (
      <div className="result-order-toolbar">
        {/* <p className="reorder-instructions">
          <LuGripVertical /> Drag rows to adjust investigation sequence for results and report.
        </p> */}
        <div className="order-actions-group">
          {orderSuccess && (
            <span style={{ fontSize: '12px', color: '#15803d', fontWeight: 600 }}>
              <LuCheck style={{ verticalAlign: 'middle', marginRight: '4px' }} /> Order saved!
            </span>
          )}
          {/* Show the save button only while there are order changes or a save is in progress. */}
          {(isDirtyOrder || savingOrder || orderError) && (
            <button
              type="button"
              className={`save-order-btn ${isDirtyOrder ? 'is-dirty' : ''}`}
              onClick={handleSaveOrder}
              disabled={savingOrder}
              title="Save changes to database"
            >
              <LuSave /> {savingOrder ? 'Saving Order...' : 'Save New Order'}
            </button>
          )}
        </div>
      </div>
      )}

      {orderError && (
        <div className="reorder-error-banner" role="alert">
          <span>
            <LuCircleAlert style={{ verticalAlign: 'middle', marginRight: '6px' }} />
            {orderError}
          </span>
          <button
            type="button"
            className="reorder-retry-btn"
            onClick={handleSaveOrder}
          >
            Retry
          </button>
        </div>
      )}

      {orderSuccess && (
        <div className="reorder-success-banner" role="status">
          <LuCheck /> Investigation order updated successfully. This sequence will appear in Result Entry and the generated report / PDF.
        </div>
      )}

      <CalculationInputs reportId={report.backendId || report.id} rows={report.tests} version={draftVersion} busy={savingDraft} preview={preview} canResolve={canFinalize}
        bookedServices={report.bookedServices} evidence={report.calculationInputs}
        selection={specimenRow} setSelection={setSpecimenRow}
        onSaved={(updated) => {
          setDraftVersion(updated.version);
          applyServerRows(updated.items);
          setCalculationInputs(updated.calculationInputs ?? report.calculationInputs);
          syncSavedReport?.(report.backendId || report.id, updated);
        }} />
      {(preview.error || formulaPreviewError) && <p role="alert">{preview.error || formulaPreviewError}</p>}
      <div className="table-scroll">
        <table className="app-table result-table clinical-result-table">
          <thead>
            <tr>
              <th className="th-drag">Order</th>
              <th>Test</th>
              <th>Formula</th>
              <th>Value</th>
              <th>Unit</th>
              <th>Reference range</th>
              <th>Remark</th>
            </tr>
          </thead>
          <tbody>
            {orderedRows.map((test, index) => {
              const rowKey = test.reportItemId || test.name;
              const currentVals = valuesMap[rowKey] || {
                value: test.value ?? '',
                remark: test.remark ?? '',
              };
              const calculated = preview[rowKey];
              const rangeContext = { patient, report };
              const abnormal = !test.formulaSnapshot && Array.isArray(currentVals.optionIds)
                ? Boolean(test.resultConfig?.options.some((item) =>
                  currentVals.optionIds.includes(item.id) && item.interpretation === 'abnormal'))
                : isAbnormalResult(test, {
                  ...rangeContext,
                  value: test.formulaSnapshot ? calculated?.value : currentVals.value,
                  live: true,
                });
              const referenceRange = resolveReferenceRange(test, rangeContext).range;
              const options = test.legacyResultOptions || [];

              return (
                <tr key={rowKey} className="result-row">
                  <td className="td-drag">
                    <div className="drag-cell-content">
                      {/* <span
                        className="row-drag-handle"
                        title="Drag to reorder investigation"
                      >
                        <LuGripVertical />
                      </span> */}
                      <span className="row-order-badge">#{index + 1}</span>
                      {/* <div className="row-arrow-buttons">
                        <button
                          type="button"
                          className="row-arrow-btn"
                          disabled={index === 0}
                          onClick={() => moveRow(index, -1)}
                          title="Move up"
                        >
                          <LuArrowUp />
                        </button>
                        <button
                          type="button"
                          className="row-arrow-btn"
                          disabled={index === orderedRows.length - 1}
                          onClick={() => moveRow(index, 1)}
                          title="Move down"
                        >
                          <LuArrowDown />
                        </button>
                      </div> */}
                    </div>
                  </td>
                  <td>
                    <b className={test.parentPanelName || test.testType === 'multi_parameter' ? 'pl-3' : ''}>{test.name}</b>
                    {test.parentPanelName && (
                      <span
                        style={{
                          display: 'inline-block',
                          marginLeft: '6px',
                          fontSize: '10px',
                          padding: '1px 5px',
                          borderRadius: '3px',
                          background: '#ccfbf1',
                          color: '#115e59',
                          fontWeight: 600,
                        }}
                      >
                        {test.parentPanelName}
                      </span>
                    )}
                    {test.category && (
                      <small className="result-test-category">
                        {test.category}
                      </small>
                    )}
                  </td>
                  <td><FormulaTooltip group={formulaDetailsGroup} snapshot={test.formulaSnapshot || formulaPreviews[rowKey]} calculation={calculated?.calculation} canEdit={['administrator', 'pathologist'].includes(currentUser?.role)} /></td>
                  <td>
                    <div className={`result-observed-field${abnormal ? ' is-abnormal' : ''}`}>
                      {test.resultConfig || test.formulaSnapshot ? (
                        <DynamicResultInput test={test} value={test.formulaSnapshot ? calculated?.value : currentVals.value}
                          optionIds={currentVals.optionIds} onValue={(value) => updateFieldValue(rowKey, 'value', value)}
                          onOptions={(ids) => updateFieldValue(rowKey, 'optionIds', ids)} />
                      ) : test.testType === 'document' || test.inputType === 'multiline' ? (
                        <textarea
                          name={rowKey}
                          data-report-item-id={test.reportItemId}
                          aria-label={test.name + ' result'}
                          value={currentVals.value}
                          rows={3}
                          onChange={(e) =>
                            updateFieldValue(rowKey, 'value', e.target.value)
                          }
                          placeholder="Enter narrative findings..."
                          style={{ width: '100%', fontSize: '12px', padding: '6px' }}
                          required={!test.optional}
                        />
                      ) : options.length ? (
                        <select
                          name={rowKey}
                          data-report-item-id={test.reportItemId}
                          aria-label={test.name + ' result'}
                          value={currentVals.value}
                          onChange={(e) => updateFieldValue(rowKey, 'value', e.target.value)}
                          required={!test.optional}
                        >
                          <option value="">Select result</option>
                          {currentVals.value && !options.includes(currentVals.value) && (
                            <option value={currentVals.value}>{currentVals.value}</option>
                          )}
                          {options.map((option) => <option key={option}>{option}</option>)}
                        </select>
                      ) : (
                        <input
                          name={rowKey}
                          data-report-item-id={test.reportItemId}
                          aria-label={test.name + ' result'}
                          value={currentVals.value}
                          onChange={(e) =>
                            updateFieldValue(rowKey, 'value', e.target.value)
                          }
                          placeholder="Enter result"
                          required={!test.optional}
                        />
                      )}
                    </div>
                    <FormulaStatus test={test} calculation={calculated?.calculation} onReviewSpecimen={() => {
                      setSpecimenRow(test.reportItemId);
                      const details = document.getElementById('calculation-specimen-details');
                      details?.scrollIntoView({ block: 'nearest' });
                    }} />
                    {test.formulaSnapshot?.definition && ['administrator', 'pathologist'].includes(currentUser?.role) &&
                      <details className="mt-1 text-xs">
                        <summary>Manual override</summary>
                        <input aria-label="Override value" value={currentVals.override?.value || ''}
                          onChange={(event) => updateFieldValue(rowKey, 'override', { ...currentVals.override, value: event.target.value })} />
                        <input aria-label="Override reason" placeholder="Reason (required)" minLength={5}
                          required={Boolean(currentVals.override?.value)} value={currentVals.override?.reason || ''}
                          onChange={(event) => updateFieldValue(rowKey, 'override', { ...currentVals.override, reason: event.target.value })} />
                      </details>}
                  </td>
                  <td>
                    <input
                      name={`${rowKey}-unit`}
                      value={test.unit || ''}
                      placeholder="Unit"
                      disabled
                      title="Unit is configured in test catalogue"
                    />
                  </td>
                  <td>
                    <input
                      name={`${rowKey}-range`}
                      value={referenceRange}
                      placeholder="Reference range"
                      disabled
                      title="Reference range is configured in test catalogue"
                    />
                  </td>
                  <td>
                    <input
                      name={`${rowKey}-remark`}
                      value={currentVals.remark}
                      onChange={(e) =>
                        updateFieldValue(rowKey, 'remark', e.target.value)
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

      <footer
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div
          style={{
            display: 'flex',
            gap: '16px',
            alignItems: 'center',
            flexWrap: 'wrap',
          }}
        >
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '12px',
              fontWeight: 750,
              color: '#475569',
            }}
          >
            Reported on:{' '}
            <input
              name="reportedOn"
              defaultValue={report.reportedOn || date()}
              style={{
                width: '110px',
                padding: '6px 8px',
                borderRadius: '6px',
                border: '1px solid #cbd5e1',
              }}
            />
          </label>
          <p style={{ margin: 0 }}>
            Verify observations, units, reference ranges and remarks before
            finalising.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {draftError && <p role="alert">{draftError}</p>}
          {draftMessage && <p role="status">{draftMessage}</p>}
          {canLoadApprovedFormulas && report.tests.some((row) => (row.formulaSnapshot || row.resultConfig?.control === 'calculated') && !String(row.value ?? '').trim()) &&
            <button type="button" disabled={savingDraft} onClick={() => applyApprovedFormulas(true)}>Refresh approved formulas on blank rows</button>}
          <button type="button" disabled={savingDraft} onClick={saveDraft}>Save draft</button>
          {canFinalize && <button type="submit" disabled={savingDraft}>Finalise report</button>}
        </div>
      </footer>

      {showFinaliseDialog && (
        <div
          className="finalise-dialog-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeFinaliseDialog();
          }}
        >
          <section
            className="finalise-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="finalise-dialog-title"
            aria-describedby="finalise-dialog-description"
          >
            <button
              className="finalise-dialog-close"
              type="button"
              onClick={closeFinaliseDialog}
              aria-label="Close finalise report dialog"
            >
              <LuX aria-hidden="true" />
            </button>
            <div className="finalise-dialog-icon" aria-hidden="true"><LuLockKeyhole /></div>
            <h3 id="finalise-dialog-title">Finalise report</h3>
            <p id="finalise-dialog-description">
              Enter the authorisation password to lock this report and prepare it for printing.
            </p>
            <label className="finalise-password-label" htmlFor="finalise-password">
              Finalisation password
            </label>
            <div className="finalise-password-field">
              <input
                ref={finalisePasswordInputRef}
                id="finalise-password"
                type={isPasswordVisible ? 'text' : 'password'}
                value={finalisationPassword}
                onChange={(event) => {
                  setFinalisationPassword(event.target.value);
                  if (finaliseDialogError) setFinaliseDialogError('');
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault();
                    confirmFinalisation();
                  }
                }}
                autoComplete="current-password"
                aria-invalid={Boolean(finaliseDialogError)}
                aria-describedby={finaliseDialogError ? 'finalise-password-error' : undefined}
              />
              <button
                type="button"
                className="finalise-password-toggle"
                onClick={() => setIsPasswordVisible((visible) => !visible)}
                aria-label={isPasswordVisible ? 'Hide password' : 'Show password'}
              >
                {isPasswordVisible ? <LuEyeOff aria-hidden="true" /> : <LuEye aria-hidden="true" />}
              </button>
            </div>
            {finaliseDialogError && <p id="finalise-password-error" className="finalise-dialog-error" role="alert">{finaliseDialogError}</p>}
            <div className="finalise-dialog-actions">
              <button type="button" className="finalise-dialog-cancel" onClick={closeFinaliseDialog}>Cancel</button>
              <button type="button" className="finalise-dialog-confirm" onClick={confirmFinalisation}>
                <LuLockKeyhole aria-hidden="true" /> Finalise &amp; print
              </button>
            </div>
          </section>
        </div>
      )}
    </form>
  );
}
