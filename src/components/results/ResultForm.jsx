import InterpretationEditor from "../common/InterpretationEditor";
import InterpretationContent from "../common/InterpretationContent";
import Swal from "sweetalert2";
import "sweetalert2/dist/sweetalert2.min.css";
import WidalGrid from "./WidalGrid";
import { widalGroups, widalValue, incompleteWidal } from "../../utils/widal";
import CalculationInputs from "./subcomponents/CalculationInputs";
import { api } from "../../api";
import FormulaMappingReview from "../catalogue/FormulaMappingReview";
import DynamicResultInput from "./subcomponents/DynamicResultInput";
import FormulaTooltip from "./subcomponents/FormulaTooltip";
import FormulaStatus from "./subcomponents/FormulaStatus";
import { isTextRemark, normalizeReportItem } from "../../utils/reportRows";
import { useCalculationPreview } from "./useCalculationPreview";
import React, {
  useState,
  useEffect,
  useMemo,
  useCallback,
  useRef,
  useId,
} from "react";
import {
  // LuGripVertical,
  // LuArrowUp,
  // LuArrowDown,
  LuSave,
  LuCheck,
  LuCircleAlert,
  LuLockKeyhole,
  LuEye,
  LuEyeOff,
  LuX,
} from "react-icons/lu";
import {
  patientName,
  date,
  sortTestsByCatalogueOrder,
} from "../../utils/helpers";
import {
  isAbnormalResult,
  resolveReferenceRange,
} from "../../utils/genderReferenceRanges";
import { useApp } from "../../context/AppContext";

const catalogueAlert = Swal.mixin({
  confirmButtonColor: "#115e59",
  cancelButtonColor: "#64748b",
});

export default function ResultForm({
  report: originalReport,
  patient,
  onFinalise,
  headerAction,
  showCalculationSetup = true,
}) {
  const { testGroups, reorderReportTests, syncSavedReport, currentUser } =
    useApp();

  const [correctFinal, setCorrectFinal] = useState(
    originalReport.status === "Final",
  );
  const [appliedRows, setAppliedRows] = useState({});
  const [addedRows, setAddedRows] = useState([]);
  const [editingInterpretations, setEditingInterpretations] = useState({});
  const [addingInterpretation, setAddingInterpretation] = useState(false);
  const [interpretationService, setInterpretationService] = useState('');
  const [interpretationHeading, setInterpretationHeading] = useState('Interpretation');
  const [calculationInputs, setCalculationInputs] = useState(
    originalReport.calculationInputs,
  );
  const [specimenRow, setSpecimenRow] = useState("");
  const formulaDetailsGroup = useId();
  const report = useMemo(
    () => ({
      ...originalReport,
      correctFinal,
      calculationInputs,
      tests: [...new Map([...addedRows, ...originalReport.tests].map(row => [String(row.reportItemId), row])).values()].map((row) => ({
        ...row,
        ...appliedRows[row.reportItemId],
      })),
    }),
    [originalReport, appliedRows, calculationInputs, correctFinal, addedRows],
  );

  const applyServerRows = (items) => {
    setAppliedRows((previous) => {
      const next = { ...previous };
      for (const item of items)
        next[item._id] = normalizeReportItem(item, previous[item._id]);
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
        (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0),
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
          (a, b) => (a.displayOrder || 0) - (b.displayOrder || 0),
        ),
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
        widal: t.widal,
        value: t.value ?? "",
        optionIds:
          Array.isArray(t.selectedOptions) && t.selectedOptions.length > 0
            ? t.selectedOptions.map((item) => item.id)
            : ["select", "radio", "multi-select"].includes(
              t.resultConfig?.control,
            )
              ? []
              : undefined,
        remark: t.remark ?? "",
        contentFormat: t.contentFormat,
        showTextRemark: t.showTextRemark !== false,
      };
    });
    return initial;
  });

  const [draftVersion, setDraftVersion] = useState(report.version);
  const [draftMessage, setDraftMessage] = useState("");
  const [draftError, setDraftError] = useState("");
  const [savingDraft, setSavingDraft] = useState(false);
  const [savingCatalogueKey, setSavingCatalogueKey] = useState(null);
  const [allowPartial, setAllowPartial] = useState(false);
  const [finalising, setFinalising] = useState(false);
  const [dirtyCatalogueKeys, setDirtyCatalogueKeys] = useState({});
  const dialogRef = useRef(null);
  const submitRef = useRef(null);
  const [showFinaliseDialog, setShowFinaliseDialog] = useState(false);
  const resultFormRef = useRef(null);
  const passwordRef = useRef(null);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [passwordError, setPasswordError] = useState("");
  const canLoadApprovedFormulas = [
    "administrator",
    "pathologist",
    "technician",
  ].includes(currentUser?.role);
  const canFinalize = ["administrator", "pathologist"].includes(
    currentUser?.role,
  );
  const preview = useCalculationPreview(report, valuesMap, draftVersion);
  const [formulaPreviews, setFormulaPreviews] = useState({});
  const [formulaPreviewError, setFormulaPreviewError] = useState("");
  useEffect(() => {
    const id = originalReport.backendId || originalReport.id;
    if (!id) return;
    const controller = new AbortController();
    // StrictMode cleans up its first effect before the scheduled request begins.
    const timer = setTimeout(() => {
      api
        .reportFormulaPreviews(id, controller.signal)
        .then((records) => {
          if (!controller.signal.aborted) {
            setFormulaPreviews(records);
            setFormulaPreviewError("");
          }
        })
        .catch((error) => {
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
  const [orderError, setOrderError] = useState("");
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
    setOrderError("");
    setOrderSuccess(false);
    try {
      const orderedItemIds = orderedRows
        .map((t) => t.reportItemId)
        .filter(Boolean);

      if (orderedItemIds.length !== orderedRows.length) {
        throw new Error(
          "Some investigations are missing report item IDs. Please save or refresh.",
        );
      }

      const ordered = await reorderReportTests(
        report.backendId || report.id || report.number,
        orderedItemIds,
      );
      setDraftVersion(ordered?.version);
      setSavingOrder(false);
      setIsDirtyOrder(false);
      setOrderSuccess(true);
      setTimeout(() => setOrderSuccess(false), 3500);
    } catch (err) {
      setSavingOrder(false);
      setOrderError(
        err.message || "Failed to save investigation order. Please retry.",
      );
    }
  };

  const observations = () =>
    orderedRows.map((test) => {
      const key = test.reportItemId || test.name;
      const vals = valuesMap[key] || {};
      return {
        ...test,
        widal: vals.widal,
        value: vals.widal
          ? widalValue(vals.widal)
          : vals.value !== undefined
            ? String(vals.value)
            : String(test.value ?? ""),
        optionIds: vals.optionIds,
        override:
          vals.override?.value || vals.override?.restore
            ? vals.override
            : undefined,
        contentFormat: vals.contentFormat || test.contentFormat,
        reviewed: canFinalize && isTextRemark(test) ? (vals.reviewed ?? true) : vals.reviewed,
        remark: vals.remark !== undefined ? vals.remark : (test.remark ?? ""),
        showTextRemark: isTextRemark(test)
          ? vals.showTextRemark !== false
          : undefined,
      };
    });
  const parameterRows = orderedRows.filter(row => !isTextRemark(row));
  const interpretationGroups = new Map();
  for (const row of orderedRows.filter(isTextRemark)) {
    const key = row.bookedServiceId || row.bookableTestId || row.parentPanelName || row.reportItemId;
    if (!interpretationGroups.has(key)) interpretationGroups.set(key, []);
    interpretationGroups.get(key).push(row);
  }
  const services = report.bookedServices || [];
  const grids = widalGroups(observations(), services);
  const parentName = (row) =>
    services.find((service) => service.serviceId === row.bookedServiceId)
      ?.name || row.parentPanelName;
  const investigationNames = [
    ...new Set(
      (services.length
        ? services.map((service) => service.name)
        : orderedRows.map((row) => parentName(row) || row.name)
      ).filter(Boolean),
    ),
  ];

  const missing = observations().filter((row) => {
    if (isTextRemark(row) && row.showTextRemark === false) return false;
    if (row.formulaSnapshot || row.resultConfig?.control === "calculated") {
      return !String(preview[row.reportItemId]?.value ?? "").trim();
    }
    return row.optionIds ? !row.optionIds.length : !row.value.trim();
  });
  const warnPartial = allowPartial && missing.length > 0;
  const handleSubmit = (event) => {
    event.preventDefault();
    if (finalising || showFinaliseDialog) return;
    if (incompleteWidal(grids))
      return setDraftError(
        "Complete all Widal dilutions and select the result before finalising.",
      );
    if (missing.length === orderedRows.length)
      return setDraftError("Enter at least one observed result.");
    if (!allowPartial && missing.some((row) => !row.optional)) {
      return setDraftError(
        "Complete all required results and review calculations before finalising.",
      );
    }
    setDraftError("");
    setShowFinaliseDialog(true);
    setPasswordVisible(false);
    setPasswordError("");
  };

  const closeFinaliseDialog = () => {
    dialogRef.current?.close();
    submitRef.current?.focus();
    setShowFinaliseDialog(false);
  };

  const confirmFinalisation = async () => {
    if (finalising) return;
    if (!passwordRef.current.value) {
      setPasswordError("Enter the finalisation password.");
      passwordRef.current.focus();
      return;
    }
    const formEvent = {
      preventDefault: () => { },
      currentTarget: resultFormRef.current,
    };
    setDraftError("");
    setFinalising(true);
    setPasswordVisible(false);
    try {
      const outcome = await onFinalise(
        { ...report, version: draftVersion, tests: observations() },
        formEvent,
        allowPartial,
        warnPartial,
        passwordRef.current.value,
      );
      if (outcome?.passwordError && passwordRef.current) {
        passwordRef.current.value = "";
        setPasswordError(outcome.passwordError);
        passwordRef.current.focus();
        return;
      }
      closeFinaliseDialog();
    } finally {
      setFinalising(false);
    }
  };

  useEffect(() => {
    if (showFinaliseDialog) {
      dialogRef.current.showModal();
      passwordRef.current?.focus();
    }
  }, [showFinaliseDialog]);
  const [mappingIssues, setMappingIssues] = useState({});
  const attemptedFormulaLoad = useRef(false);
  const applyApprovedFormulas = useCallback(
    async (refreshStale = false) => {
      setSavingDraft(true);
      setDraftMessage("");
      setDraftError("");
      try {
        const preserveItemIds = report.tests
          .filter((row) => {
            const input = valuesMap[row.reportItemId];
            return (
              row.reportItemId &&
              (input?.override ||
                input?.optionIds?.length ||
                String(input?.value ?? "").trim())
            );
          })
          .map((row) => row.reportItemId);
        const result = await api.applyApprovedFormulas(
          report.backendId || report.id,
          draftVersion,
          refreshStale,
          preserveItemIds,
          correctFinal,
        );
        if (correctFinal && result.status === "Draft") {
          setCorrectFinal(false);
          syncSavedReport?.(report.backendId || report.id, result);
        }
        setMappingIssues(result.issues || {});
        setDraftVersion(result.version);
        if (result.applied) {
          applyServerRows(result.items);
          if (!correctFinal)
            syncSavedReport?.(report.backendId || report.id, {
              version: result.version,
              items: result.items,
            });
        }
        setDraftMessage(
          Object.keys(result.issues || {}).length
            ? "Some parameters still need formula review. See the affected rows."
            : result.applied
              ? "Approved formulas loaded."
              : refreshStale
                ? "No eligible blank formula rows to refresh."
                : "",
        );
      } catch (error) {
        setDraftError(error.message);
      } finally {
        setSavingDraft(false);
      }
    },
    [report, valuesMap, draftVersion, syncSavedReport],
  );

  useEffect(() => {
    if (
      originalReport.status === "Final" ||
      !canLoadApprovedFormulas ||
      !draftVersion ||
      attemptedFormulaLoad.current ||
      !originalReport.tests.some(
        (row) => row.formulaSnapshot || !String(row.value ?? "").trim(),
      )
    )
      return;
    attemptedFormulaLoad.current = true;
    applyApprovedFormulas();
  }, [
    applyApprovedFormulas,
    canLoadApprovedFormulas,
    draftVersion,
    originalReport.tests,
  ]);

  const addInterpretation = async () => {
    setAddingInterpretation(true); setDraftError('');
    try {
      const updated = await api.addReportInterpretation(report.backendId || report.id, {
        expectedVersion: draftVersion, bookedServiceId: interpretationService || report.bookedServices?.[0]?.serviceId,
        heading: interpretationHeading, value: '',
      });
      const known = new Set(report.tests.map(row => String(row.reportItemId)));
      const added = updated.items.filter(item => !known.has(String(item._id))).map(item => normalizeReportItem(item));
      setAddedRows(previous => [...previous, ...added]);
      setDraftVersion(updated.version); applyServerRows(updated.items);
      setValuesMap(previous => ({ ...previous, ...Object.fromEntries(added.map(row => [row.reportItemId, { value: row.value, contentFormat: row.contentFormat, showTextRemark: true, ...(canFinalize ? { reviewed: true } : {}) }])) }));
      syncSavedReport?.(report.backendId || report.id, updated);
      setDraftMessage('Interpretation added. Enter content and save draft.');
    } catch (error) { setDraftError(error.message); }
    finally { setAddingInterpretation(false); }
  };
  const saveDraft = async () => {
    setSavingDraft(true);
    setDraftMessage("");
    setDraftError("");
    try {
      const updated = await api.saveResults(
        report.backendId || report.id,
        observations().map((row) => ({
          reportItemId: row.reportItemId,
          testName: row.name,
          remark: row.remark,
          contentFormat: row.contentFormat,
          reviewed: row.reviewed,
          showTextRemark: row.showTextRemark,
          ...(row.formulaSnapshot || row.resultConfig?.control === "calculated"
            ? row.override
              ? { override: row.override }
              : {}
            : row.widal
              ? { widal: row.widal }
              : row.optionIds
                ? { optionIds: row.optionIds }
                : { value: row.value }),
        })),
        draftVersion,
        correctFinal,
      );
      setCorrectFinal(false);
      setDraftVersion(updated.version);
      applyServerRows(updated.items);
      setValuesMap((current) =>
        Object.fromEntries(
          Object.entries(current).map(([id, fields]) => [
            id,
            fields.override === valuesMap[id]?.override
              ? { ...fields, override: undefined }
              : fields,
          ]),
        ),
      );
      setCalculationInputs(
        updated.calculationInputs ?? report.calculationInputs,
      );
      syncSavedReport?.(report.backendId || report.id, updated);
      const discrepancies = updated.items.filter((item) => {
        const local = preview[item._id];
        return (
          local?.calculation?.status === "CALCULATED" &&
          !valuesMap[item._id]?.override?.value &&
          (item.calculation?.status !== "CALCULATED" ||
            item.value !== local.value)
        );
      });
      setDraftMessage(
        discrepancies.length
          ? "Draft saved with backend results. Review calculation differences for " +
          discrepancies.map((item) => item.testNameSnapshot).join(", ") +
          "."
          : "Draft results saved.",
      );
    } catch (error) {
      setDraftError(error.message || "Could not save draft results.");
    } finally {
      setSavingDraft(false);
    }
  };

  return (
    <div className="result-entry-report-layout">
      {showCalculationSetup && canFinalize && draftVersion && (
        <details className="result-calculation-setup">
          <summary className="result-calculation-setup-toggle">
            Set up automatic calculations for this report
          </summary>
          <div className="result-calculation-setup-body">
            <p>
              Approval enables these mappings for the laboratory. Only eligible
              blank rows will update here.
            </p>
            <FormulaMappingReview
              key={report.backendId || report.id}
              reportRows={report.tests}
              saving={savingDraft}
              onApply={() => applyApprovedFormulas(true)}
            />
          </div>
        </details>
      )}
      <form
        onInvalid={(event) => setDraftError(event.target.validationMessage)}
        ref={resultFormRef}
        className="panel result-form"
        onSubmit={handleSubmit}
      >
        <header>
          <div>
            <h2>
              {report.number} · {patientName(patient)}
            </h2>
            <p>{investigationNames.join(", ")}</p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: "10px" }}>
            {report.hasCustomItemOrder && (
              <span
                style={{
                  fontSize: "11px",
                  fontWeight: 650,
                  color: "#15803d",
                  background: "#dcfce7",
                  padding: "3px 8px",
                  borderRadius: "4px",
                }}
              >
                Custom Order Saved
              </span>
            )}
            <div className={headerAction ? "report-editor-status" : undefined}>
              {headerAction}
              <span className="status draft">
                {correctFinal ? "Editing final report" : "Draft"}
              </span>
            </div>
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
                <span
                  style={{ fontSize: "12px", color: "#15803d", fontWeight: 600 }}
                >
                  <LuCheck
                    style={{ verticalAlign: "middle", marginRight: "4px" }}
                  />{" "}
                  Order saved!
                </span>
              )}
              {/* Show the save button only while there are order changes or a save is in progress. */}
              {(isDirtyOrder || savingOrder || orderError) && (
                <button
                  type="button"
                  className={`save-order-btn ${isDirtyOrder ? "is-dirty" : ""}`}
                  onClick={handleSaveOrder}
                  disabled={savingOrder}
                  title="Save changes to database"
                >
                  <LuSave /> {savingOrder ? "Saving Order..." : "Save New Order"}
                </button>
              )}
            </div>
          </div>
        )}

        {orderError && (
          <div className="reorder-error-banner" role="alert">
            <span>
              <LuCircleAlert
                style={{ verticalAlign: "middle", marginRight: "6px" }}
              />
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
            <LuCheck /> Investigation order updated successfully. This sequence
            will appear in Result Entry and the generated report / PDF.
          </div>
        )}

        <CalculationInputs
          correctFinal={correctFinal}
          reportId={report.backendId || report.id}
          rows={report.tests}
          version={draftVersion}
          busy={savingDraft}
          preview={preview}
          canResolve={canFinalize}
          bookedServices={report.bookedServices}
          evidence={report.calculationInputs}
          selection={specimenRow}
          setSelection={setSpecimenRow}
          onSaved={(updated) => {
            setCorrectFinal(false);
            setDraftVersion(updated.version);
            applyServerRows(updated.items);
            setCalculationInputs(
              updated.calculationInputs ?? report.calculationInputs,
            );
            syncSavedReport?.(report.backendId || report.id, updated);
          }}
        />
        {(preview.error || formulaPreviewError) && (
          <p role="alert">{preview.error || formulaPreviewError}</p>
        )}
        <div className="table-scroll">
          <table className="app-table result-table clinical-result-table">
            <thead>
              <tr>
                <th className="th-drag">Order</th>
                <th>Test</th>
                <th>Formula</th>
                <th>Value</th>
                {(
                  <>
                    <th>Unit</th>
                    <th>Reference range</th>
                    <th>Remark</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {parameterRows.map((test, index) => {
                const rowKey = test.reportItemId || test.name;
                const grid = grids.get(rowKey);
                if (grid)
                  return grid.first ? (
                    <tr key={rowKey}>
                      <td colSpan={7}>
                        <WidalGrid
                          panel={grid.panel}
                          onChange={(key, value) =>
                            updateFieldValue(key, "widal", value)
                          }
                        />
                      </td>
                    </tr>
                  ) : null;
                const currentVals = valuesMap[rowKey] || {
                  value: test.value ?? "",
                  remark: test.remark ?? "",
                };
                const calculated =
                  mappingIssues[rowKey] &&
                    preview[rowKey]?.calculation?.status === "DISABLED"
                    ? {
                      value: "",
                      calculation: {
                        status: "DISABLED",
                        message: mappingIssues[rowKey],
                      },
                    }
                    : preview[rowKey];
                const rangeContext = { patient, report };
                const abnormal =
                  !test.formulaSnapshot && Array.isArray(currentVals.optionIds)
                    ? Boolean(
                      test.resultConfig?.options.some(
                        (item) =>
                          currentVals.optionIds.includes(item.id) &&
                          item.interpretation === "abnormal",
                      ),
                    )
                    : isAbnormalResult(test, {
                      ...rangeContext,
                      value: test.formulaSnapshot
                        ? calculated?.value
                        : currentVals.value,
                      live: true,
                    });
                const referenceRange = resolveReferenceRange(
                  test,
                  rangeContext,
                ).range;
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
                    {/* <td>
                    <b className={parentName(test) || test.testType === 'multi_parameter' ? 'pl-3' : ''}>{test.name}</b>
                    {parentName(test) && (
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
                        {parentName(test)}
                      </span>
                    )}
                    {test.category && (
                      <small className="result-test-category">
                        {test.category}
                      </small>
                    )}
                  </td> */}
                    <td>
                      <b>{test.name}</b>
                      {(test.category || parentName(test)) && (
                        <small className="result-test-category">
                          {[test.category, parentName(test)]
                            .filter(Boolean)
                            .join(" : ")}
                        </small>
                      )}
                    </td>
                    <td>
                      <FormulaTooltip
                        row={test}
                        group={formulaDetailsGroup}
                        snapshot={test.formulaSnapshot || formulaPreviews[rowKey]}
                        calculation={calculated?.calculation}
                        canEdit={["administrator", "pathologist"].includes(
                          currentUser?.role,
                        )}
                      />
                    </td>
                    <>
                      <td>
                        <div
                          className={`result-observed-field${abnormal ? " is-abnormal" : ""}`}
                        >
                          {test.resultConfig || test.formulaSnapshot ? (
                            <DynamicResultInput
                              allowPartial={allowPartial}
                              test={test}
                              value={
                                test.formulaSnapshot
                                  ? calculated?.value
                                  : currentVals.value
                              }
                              optionIds={currentVals.optionIds}
                              onValue={(value) =>
                                updateFieldValue(rowKey, "value", value)
                              }
                              onOptions={(ids) =>
                                updateFieldValue(rowKey, "optionIds", ids)
                              }
                            />
                          ) : test.testType === "document" ||
                            test.inputType === "multiline" ? (
                            <textarea
                              name={rowKey}
                              data-report-item-id={test.reportItemId}
                              aria-label={test.name + " result"}
                              value={currentVals.value}
                              rows={3}
                              onChange={(e) =>
                                updateFieldValue(
                                  rowKey,
                                  "value",
                                  e.target.value,
                                )
                              }
                              placeholder="Enter narrative findings..."
                              style={{
                                width: "100%",
                                fontSize: "12px",
                                padding: "6px",
                              }}
                              required={!allowPartial && !test.optional}
                            />
                          ) : options.length ? (
                            <select
                              name={rowKey}
                              data-report-item-id={test.reportItemId}
                              aria-label={test.name + " result"}
                              value={currentVals.value}
                              onChange={(e) =>
                                updateFieldValue(
                                  rowKey,
                                  "value",
                                  e.target.value,
                                )
                              }
                              required={!allowPartial && !test.optional}
                            >
                              <option value="">Select result</option>
                              {currentVals.value &&
                                !options.includes(currentVals.value) && (
                                  <option value={currentVals.value}>
                                    {currentVals.value}
                                  </option>
                                )}
                              {options.map((option) => (
                                <option key={option}>{option}</option>
                              ))}
                            </select>
                          ) : (
                            <input
                              name={rowKey}
                              data-report-item-id={test.reportItemId}
                              aria-label={test.name + " result"}
                              value={currentVals.value}
                              onChange={(e) =>
                                updateFieldValue(
                                  rowKey,
                                  "value",
                                  e.target.value,
                                )
                              }
                              placeholder="Enter result"
                              required={!allowPartial && !test.optional}
                            />
                          )}
                        </div>
                        <FormulaStatus
                          test={test}
                          formulaPreview={formulaPreviews[rowKey]}
                          calculation={calculated?.calculation}
                          onReviewSpecimen={() => {
                            setSpecimenRow(test.reportItemId);
                            const details = document.getElementById(
                              "calculation-specimen-details",
                            );
                            details?.scrollIntoView({ block: "nearest" });
                          }}
                        />
                        {test.formulaSnapshot?.definition &&
                          ["administrator", "pathologist"].includes(
                            currentUser?.role,
                          ) && (
                            <details className="mt-1 text-xs">
                              <summary tabIndex={-1}>Manual override</summary>
                              {test.calculationOverride && (
                                <label>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(
                                      currentVals.override?.restore,
                                    )}
                                    onChange={(event) =>
                                      updateFieldValue(
                                        rowKey,
                                        "override",
                                        event.target.checked
                                          ? { restore: true, reason: "" }
                                          : undefined,
                                      )
                                    }
                                  />
                                  Restore automatic calculation on save
                                </label>
                              )}
                              <input
                                disabled={currentVals.override?.restore}
                                aria-label="Override value"
                                value={currentVals.override?.value || ""}
                                onChange={(event) =>
                                  updateFieldValue(rowKey, "override", {
                                    ...currentVals.override,
                                    value: event.target.value,
                                  })
                                }
                              />
                              <input
                                aria-label="Override reason"
                                placeholder="Reason (required)"
                                minLength={5}
                                required={Boolean(
                                  currentVals.override?.value ||
                                  currentVals.override?.restore,
                                )}
                                value={currentVals.override?.reason || ""}
                                onChange={(event) =>
                                  updateFieldValue(rowKey, "override", {
                                    ...currentVals.override,
                                    reason: event.target.value,
                                  })
                                }
                              />
                            </details>
                          )}
                      </td>
                      <td>
                        <input
                          name={`${rowKey}-unit`}
                          value={test.unit || ""}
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
                          tabIndex={-1}
                          value={currentVals.remark}
                          onChange={(e) =>
                            updateFieldValue(rowKey, "remark", e.target.value)
                          }
                          placeholder="Optional remark"
                        />
                      </td>
                    </>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {(interpretationGroups.size > 0 || report.bookedServices?.length > 0) && (
          <section className="result-interpretations" aria-label="Investigation Interpretations">
            <div className="result-interpretations-heading">
              <div>
                <h3>Investigation Interpretations</h3>
                <p>Review the interpretation for each booked investigation before finalising.</p>
              </div>
              {report.status !== 'Final' && ['administrator', 'pathologist', 'technician'].includes(currentUser?.role) && report.bookedServices?.length > 0 && <div className="interpretation-add">
                <select aria-label="Interpretation investigation" value={interpretationService || report.bookedServices[0].serviceId} onChange={e => setInterpretationService(e.target.value)}>{report.bookedServices.map(service => <option key={service.serviceId} value={service.serviceId}>{service.name}</option>)}</select>
                <input aria-label="New interpretation heading" value={interpretationHeading} maxLength={150} onChange={e => setInterpretationHeading(e.target.value)} />
                <button type="button" disabled={addingInterpretation || savingDraft} onClick={addInterpretation}>Add Interpretation</button>
              </div>}
            </div>
            {[...interpretationGroups].map(([key, rows]) => (
              <section className="result-interpretation-group" key={key}>
                <h4>{report.bookedServices?.find(service => service.serviceId === key)?.name || rows[0].parentPanelName || rows[0].name}</h4>
                {rows.map(test => {
                  const rowKey = test.reportItemId || test.name;
                  const currentVals = valuesMap[rowKey] || test;
                  return (
                    <article className="result-interpretation-card" key={rowKey}>
                      <div className="result-interpretation-card-header">
                        <h5>{test.name}</h5>
                        <div className="result-interpretation-controls">
                          {currentUser?.role !== 'receptionist' && <button type="button"
                            aria-expanded={Boolean(editingInterpretations[rowKey])}
                            onClick={() => setEditingInterpretations(previous => ({ ...previous, [rowKey]: !previous[rowKey] }))}>
                            {editingInterpretations[rowKey] ? 'Close editor' : 'Edit Interpretation'}
                          </button>}
                          <label className="result-interpretation-visibility"><input type="checkbox" checked={currentVals.showTextRemark !== false}
                            disabled={currentUser?.role === 'receptionist'}
                            onChange={event => updateFieldValue(rowKey, 'showTextRemark', event.target.checked)} /> Show in Report</label>
                          {['administrator', 'pathologist'].includes(currentUser?.role) && test.bookableTestId && <button type="button" disabled={!dirtyCatalogueKeys[rowKey] || savingCatalogueKey === rowKey} onClick={async () => {
                            const confirmation = await catalogueAlert.fire({
                              title: 'Save as catalogue default?',
                              text: 'Save this interpretation to Test Catalogue for future bookings? Existing patient reports will keep their snapshots.',
                              icon: 'question',
                              showCancelButton: true,
                              confirmButtonText: 'Save default',
                              cancelButtonText: 'Cancel',
                            });
                            if (!confirmation.isConfirmed) return;
                            setSavingCatalogueKey(rowKey);
                            setDraftMessage('');
                            setDraftError('');
                            try {
                              const master = await api.getCatalogueTest(test.bookableTestId);
                              const contentFormat = currentVals.contentFormat || test.contentFormat || 'plain';
                              const showTextRemark = currentVals.showTextRemark !== false;
                              const matchedParamIndex = !test.interpretationTemplateId && Array.isArray(master?.parameters)
                                ? master.parameters.findIndex(param => String(param.id || param._id) === String(test.parameterDefId) && (param.inputType || 'numeric') === 'text')
                                : -1;
                              let payload;
                              if (matchedParamIndex >= 0) {
                                payload = {
                                  parameters: master.parameters.map((param, index) => {
                                    const cleanParam = {
                                      ...param,
                                      unit: param.unitOverride !== undefined ? param.unitOverride : param.unit,
                                    };
                                    delete cleanParam.unitOverride;
                                    delete cleanParam.linkedDetails;
                                    return index === matchedParamIndex
                                      ? { ...cleanParam, defaultResult: currentVals.value, contentFormat, showTextRemark }
                                      : cleanParam;
                                  }),
                                };
                              } else if (!test.interpretationTemplateId && (!master?.parameters || master.parameters.length === 0) && master?.inputType === 'text') {
                                payload = {
                                  defaultResult: currentVals.value,
                                  contentFormat,
                                  showTextRemark,
                                };
                              } else {
                                const templates = master?.interpretations || [];
                                const existing = templates.find(template => template.id === test.interpretationTemplateId ||
                                  (!test.interpretationTemplateId && template.name.toLowerCase() === test.name.toLowerCase()));
                                const updated = {
                                  id: existing?.id || test.interpretationTemplateId || crypto.randomUUID(),
                                  name: existing?.name || test.name,
                                  showTextRemark: existing?.showTextRemark ?? showTextRemark,
                                  autoLoadOnBooking: existing?.autoLoadOnBooking ?? true,
                                  defaultResult: currentVals.value,
                                  contentFormat,
                                };
                                payload = {
                                  interpretations: existing ? templates.map(template => template === existing ? updated : template) : [...templates, updated],
                                };
                              }
                              await api.updateCatalogueTest(test.bookableTestId, payload);
                              setDirtyCatalogueKeys(previous => ({ ...previous, [rowKey]: false }));
                              setDraftMessage('Interpretation saved to Test Catalogue for future bookings.');
                              await catalogueAlert.fire({
                                title: 'Saved to Test Catalogue',
                                text: 'This interpretation is now saved as the catalogue default for future bookings.',
                                icon: 'success',
                              });
                            } catch (error) {
                              const message = error.message || 'Could not save catalogue default.';
                              setDraftError(message);
                              await catalogueAlert.fire({
                                title: 'Could not save default',
                                text: message,
                                icon: 'error',
                              });
                            } finally {
                              setSavingCatalogueKey(current => (current === rowKey ? null : current));
                            }
                          }}>{savingCatalogueKey === rowKey ? 'Saving…' : 'Save as catalogue default'}</button>}
                        </div>
                      </div>
                      {editingInterpretations[rowKey] && <InterpretationEditor id={'interpretation-' + rowKey} value={currentVals.value}
                        contentFormat={currentVals.contentFormat || test.contentFormat}
                        disabled={currentUser?.role === 'receptionist'}
                        onChange={html => {
                          updateFieldValue(rowKey, 'value', html);
                          updateFieldValue(rowKey, 'contentFormat', 'html');
                          setDirtyCatalogueKeys(previous => ({ ...previous, [rowKey]: true }));
                        }} />}
                      {/* {editingInterpretations[rowKey] && <button type="button" disabled={savingDraft} onClick={saveDraft}>Save draft</button>} */}
                      <div className="result-interpretation-preview" aria-label="Interpretation preview" role="region">
                        {currentVals.value ? <InterpretationContent value={currentVals.value} contentFormat={currentVals.contentFormat || test.contentFormat} /> : <p>No interpretation text yet.</p>}
                      </div>
                      {test.remark && (
                        <details>
                          <summary>Existing additional remark</summary>
                          <textarea
                            aria-label={test.name + " additional remark"}
                            value={currentVals.remark}
                            onChange={(e) =>
                              updateFieldValue(rowKey, "remark", e.target.value)
                            }
                          />
                        </details>
                      )}
                      {['administrator', 'pathologist'].includes(currentUser?.role) && (
                        <div className="result-interpretation-review">
                          <label><input type="checkbox" checked={currentVals.reviewed ?? true}
                            onChange={event => updateFieldValue(rowKey, 'reviewed', event.target.checked)} /> I reviewed this interpretation for this patient.</label>
                          {test.interpretationTemplateId && <span>Loaded from template</span>}
                        </div>
                      )}
                    </article>
                  );
                })}
              </section>
            ))}
          </section>
        )}


        <footer
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "12px",
          }}
        >
          <div
            style={{
              display: "flex",
              gap: "16px",
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <label
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                fontSize: "12px",
                fontWeight: 750,
                color: "#475569",
              }}
            >
              Reported on:{" "}
              <input
                name="reportedOn"
                defaultValue={report.reportedOn || date()}
                style={{
                  width: "110px",
                  padding: "6px 8px",
                  borderRadius: "6px",
                  border: "1px solid #cbd5e1",
                }}
              />
            </label>
            <p style={{ margin: 0 }}>
              Verify observations, units, reference ranges and remarks before
              finalising.
            </p>
          </div>
          <div className="result-footer-actions">
            {draftError && <p role="alert">{draftError}</p>}
            {draftMessage && <p role="status">{draftMessage}</p>}
            {canLoadApprovedFormulas && (
              <button
                type="button"
                disabled={savingDraft}
                onClick={() => applyApprovedFormulas(true)}
              >
                Apply Approved Formulas
              </button>
            )}
            <button type="button" disabled={savingDraft} onClick={saveDraft}>
              Save draft
            </button>
            {canFinalize && (
              <>
                <label className="partial-switch">
                  <input
                    type="checkbox"
                    role="switch"
                    checked={allowPartial}
                    onChange={(event) => {
                      setAllowPartial(event.target.checked);
                      setDraftError("");
                    }}
                  />
                  Allow partial report
                </label>
                <button
                  ref={submitRef}
                  type="submit"
                  disabled={savingDraft || finalising}
                >
                  Finalise report
                </button>
              </>
            )}
          </div>
        </footer>

        {showFinaliseDialog && (
          <dialog
            ref={dialogRef}
            className="result-confirmation"
            aria-labelledby="finalise-dialog-title"
            onCancel={(event) => {
              event.preventDefault();
              if (!finalising) closeFinaliseDialog();
            }}
          >
            <section
              className="finalise-dialog"
              data-confirmation={warnPartial ? "partial" : "complete"}
            >
              <button
                className="finalise-dialog-close"
                type="button"
                disabled={finalising}
                onClick={closeFinaliseDialog}
                aria-label="Close finalise report dialog"
              >
                <LuX aria-hidden="true" />
              </button>
              <div className="finalise-dialog-icon" aria-hidden="true">
                <LuLockKeyhole />
              </div>
              <h3 id="finalise-dialog-title">
                {warnPartial ? "Finalise partial report?" : "Finalise report"}
              </h3>
              {warnPartial && (
                <div className="partial-warning" role="alert">
                  <strong>
                    {missing.length} missing result
                    {missing.length === 1 ? "" : "s"}
                  </strong>
                  <p>
                    Blank results and their unresolved calculations will be
                    excluded from the report.
                  </p>
                  <ul tabIndex={0}>
                    {missing.map((row) => (
                      <li key={row.reportItemId || row.name}>
                        {row.name}
                        {parentName(row) && parentName(row) !== row.name
                          ? " - " + parentName(row)
                          : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              <label
                className="finalise-password-label"
                htmlFor="finalise-password"
              >
                Finalisation password{" "}
                <span aria-hidden="true" className="finalise-password-star">
                  *
                </span>
              </label>
              <div className="finalise-password-field">
                <input
                  id="finalise-password"
                  ref={passwordRef}
                  type={passwordVisible ? "text" : "password"}
                  required
                  autoComplete="off"
                  placeholder="Enter finalisation password"
                  readOnly={finalising}
                  aria-invalid={Boolean(passwordError)}
                  aria-describedby={passwordError ? "password-error" : undefined}
                  onChange={() => setPasswordError("")}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      confirmFinalisation();
                    }
                  }}
                />
                <button
                  type="button"
                  className="finalise-password-toggle"
                  disabled={finalising}
                  aria-label={passwordVisible ? "Hide password" : "Show password"}
                  aria-controls="finalise-password"
                  onClick={() => {
                    setPasswordVisible((visible) => !visible);
                    passwordRef.current?.focus();
                  }}
                >
                  {passwordVisible ? (
                    <LuEyeOff aria-hidden="true" />
                  ) : (
                    <LuEye aria-hidden="true" />
                  )}
                </button>
              </div>
              {passwordError && (
                <p
                  id="password-error"
                  className="finalise-dialog-error"
                  role="alert"
                >
                  {passwordError}
                </p>
              )}
              <div className="finalise-dialog-actions">
                <button
                  type="button"
                  className="finalise-dialog-cancel"
                  disabled={finalising}
                  onClick={closeFinaliseDialog}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="finalise-dialog-confirm"
                  disabled={finalising}
                  onClick={confirmFinalisation}
                >
                  <LuLockKeyhole aria-hidden="true" />{" "}
                  {finalising
                    ? "Finalising..."
                    : warnPartial
                      ? "Finalise partial report"
                      : "Finalise & print"}
                </button>
              </div>
            </section>
          </dialog>
        )}
      </form>
    </div>
  );
}
