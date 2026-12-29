import InterpretationContent from "../common/InterpretationContent";
import ParameterConfigPanel from "./ParameterConfigPanel";
import React, { useEffect, useState } from "react";
import { scheduleCatalogueRead } from "./scheduleCatalogueRead";
import { api } from "../../api";
import {
  parameterDragHandle,
  parameterDropHandlers,
  reorderParameters,
} from "./parameterOrder";
import {
  LuArrowLeft,
  LuGripVertical,
  LuPencil,
  LuCheck,
  LuX,
  LuLayers,
  LuFileText,
  LuTag,
  LuHash,
  LuDollarSign,
  LuActivity,
} from "react-icons/lu";

export default function TestView({
  testId,
  category,
  onBack,
  onEdit,
  onEditParameter,
  noticeMessage,
}) {
  const [test, setTest] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [orderedParameters, setOrderedParameters] = useState(null);
  const [savingOrder, setSavingOrder] = useState(false);
  const [orderMessage, setOrderMessage] = useState("");

  useEffect(() => {
    setLoading(true);
    setError("");
    setOrderedParameters(null);
    setOrderMessage("");

    return scheduleCatalogueRead(async (signal) => {
      try {
        const data = await api.getCatalogueTest(testId, signal);
        if (!signal.aborted) setTest(data);
      } catch (err) {
        if (!signal.aborted) setError(err.message || "Failed to load test details");
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    });
  }, [testId]);

  if (loading) {
    return (
      <div className="catalogue-view-container">
        <div className="catalogue-loading-state">
          <div className="catalogue-spinner" />
          <p>Loading test details...</p>
        </div>
      </div>
    );
  }

  if (error || !test) {
    return (
      <div className="catalogue-view-container">
        <div className="catalogue-error-state">
          <h3>Test Not Found</h3>
          <p>
            {error ||
              `No test found with ID "${testId}" in category "${category}".`}
          </p>
          <button type="button" className="cat-btn-primary" onClick={onBack}>
            <LuArrowLeft /> Back to Catalogue
          </button>
        </div>
      </div>
    );
  }

  const parameters = orderedParameters || test.parameters || [];
  const moveParameter = (from, to) => {
    const next = reorderParameters(parameters, from, to);
    if (next === parameters) return;
    setOrderMessage("");
    setOrderedParameters(next);
  };
  const saveParameterOrder = async () => {
    setSavingOrder(true);
    setOrderMessage("");
    try {
      const updated = await api.reorderTestParameters(
        testId,
        parameters.map((param) => param.id || param._id),
      );
      setTest(updated);
      setOrderedParameters(null);
      setOrderMessage("Parameter order saved.");
    } catch (err) {
      setOrderMessage(err.message || "Could not save parameter order.");
    } finally {
      setSavingOrder(false);
    }
  };
  const isMultiParam =
    test.testType === "multi_parameter" ||
    test.testType === "panel" ||
    parameters.length > 1;

  return (
    <div className="catalogue-view-container">
      <ParameterConfigPanel testId={testId} parameters={test?.parameters} />
      {/* View Header */}
      <div className="catalogue-view-header">
        <div className="view-header-left">
          <button
            type="button"
            className="cat-btn-back"
            onClick={onBack}
            title="Back to test list"
          >
            <LuArrowLeft /> Back to {category || "Catalogue"}
          </button>
          <div className="view-title-group">
            <h1>{test.name}</h1>
            <div className="view-header-badges">
              {test.code && <span className="cat-tag-code">{test.code}</span>}
              {test.shortName && (
                <span className="cat-tag-shortname">({test.shortName})</span>
              )}
              <span className="cat-tag-category">{test.category}</span>
              <span
                className={`cat-badge cat-badge-${test.status === "inactive" ? "muted" : test.status === "needs_review" ? "warning" : "success"}`}
              >
                {test.status || "Active"}
              </span>
            </div>
          </div>
        </div>

        <div className="view-header-actions">
          <button
            type="button"
            className="cat-btn-primary"
            onClick={() => onEdit(test)}
          >
            <LuPencil /> Edit Test
          </button>
        </div>
      </div>

      {noticeMessage && (
        <div className="catalogue-notice-banner">{noticeMessage}</div>
      )}

      {/* Main Metadata Grid */}
      <div className="catalogue-details-panel">
        <h2 className="section-title">Test Configuration</h2>
        <div className="catalogue-details-grid">
          <div className="detail-item">
            <span className="detail-label">Test Name</span>
            <span className="detail-value font-medium">{test.name}</span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Short Name</span>
            <span className="detail-value">{test.shortName || "—"}</span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Test Code</span>
            <span className="detail-value">{test.code || "—"}</span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Category</span>
            <span className="detail-value">{test.category}</span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Test Type</span>
            <span className="detail-value capitalize">
              {test.testType
                ? test.testType.replace("_", " ")
                : "Single Parameter"}
            </span>
          </div>
          <div className="detail-item">
            <span className="detail-label">Sample Type</span>
            <span className="detail-value">{test.sampleType || "—"}</span>
          </div>
          <div className="detail-item">
            <span className="detail-label">Display Order</span>
            <span className="detail-value">#{test.order || 1}</span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Rate / Price</span>
            <span className="detail-value font-semibold">
              ₹{test.rate !== undefined ? test.rate : 0}
            </span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Orderable Status</span>
            <span className="detail-value">
              {test.orderable !== false ? (
                <span className="text-success">
                  <LuCheck /> Orderable
                </span>
              ) : (
                <span className="text-muted">
                  <LuX /> Non-Orderable
                </span>
              )}
            </span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Alertable Status</span>
            <span className="detail-value">
              {test.alertable !== false ? "Yes (Alert on abnormal)" : "No"}
            </span>
          </div>

          <div className="detail-item">
            <span className="detail-label">Review Status</span>
            <span className="detail-value capitalize">
              {test.status || "Active"}
            </span>
          </div>

          {/* Unit & Range for Single Parameter Tests */}
          {!isMultiParam && (
            <>
              <div className="detail-item">
                <span className="detail-label">Unit</span>
                <span className="detail-value">
                  {test.unit || parameters[0]?.unit || "—"}
                </span>
              </div>

              <div className="detail-item">
                <span className="detail-label">Reference Range</span>
                <span className="detail-value">
                  {test.referenceRange || parameters[0]?.referenceRange || "—"}
                </span>
              </div>

              <div className="detail-item">
                <span className="detail-label">Input Type</span>
                <span className="detail-value capitalize">
                  {test.inputType || "Numeric"}
                </span>
              </div>

              <div className="detail-item">
                <span className="detail-label">Default Result</span>
                <span className="detail-value">
                  {test.defaultResult || "—"}
                </span>
              </div>
            </>
          )}

          {test.source && (
            <div className="detail-item">
              <span className="detail-label">Source</span>
              <span className="detail-value">{test.source}</span>
            </div>
          )}
        </div>

        {test.note && (
          <div className="detail-note-box">
            <b>Note:</b> {test.note}
          </div>
        )}
      </div>

      {/* Linked Parameters Section */}
      {(test.interpretations || []).map(p => <section key={p.id || p._id || p.name} className="catalogue-parameters-panel"><h3>{p.name}</h3><InterpretationContent value={p.defaultResult} contentFormat={p.contentFormat} /></section>)}
      <div className="catalogue-parameters-panel">
        <div className="panel-header-with-count">
          <h2 className="section-title">
            <LuLayers /> Linked Parameters &amp; Components ({parameters.length}
            )
          </h2>
          <span className="subtext">
            {isMultiParam
              ? "Multi-parameter tests include individual test components reported together."
              : "Single parameter test linked to laboratory reference range."}
          </span>
        </div>

        {orderedParameters && (
          <button
            type="button"
            className="cat-btn-secondary"
            onClick={saveParameterOrder}
            disabled={savingOrder}
          >
            Save parameter order
          </button>
        )}
        {orderMessage && <p role="status">{orderMessage}</p>}
        {parameters.length > 0 ? (
          <div className="table-scroll">
            <table className="app-table catalogue-parameters-table">
              <thead>
                <tr>
                  <th style={{ width: "60px" }}>Order</th>
                  <th>Parameter Name</th>
                  <th>Database Link</th>
                  <th>Unit</th>
                  <th>Reference Range</th>
                  <th>Rate</th>
                  <th>Input Type</th>
                  <th>Optional</th>
                  <th style={{ width: "80px" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {parameters.map((param, pIdx) => {
                  const paramId = param.id || param._id;
                  const isLinked = Boolean(param.testId);

                  return (
                    <tr
                      key={paramId || pIdx}
                      {...parameterDropHandlers(
                        pIdx,
                        moveParameter,
                        savingOrder,
                      )}
                    >
                      <td>
                        <div className="reorder-mini-group">
                          <span {...parameterDragHandle(pIdx, savingOrder)}>
                            <LuGripVertical />
                          </span>
                          <b>#{pIdx + 1}</b>
                        </div>
                      </td>
                      <td>
                        <b className="param-name">{param.name}</b>
                        {param.linkedDetails?.code && (
                          <span className="test-code-badge ml-2">
                            {param.linkedDetails.code}
                          </span>
                        )}
                      </td>
                      <td>
                        {isLinked ? (
                          <span
                            className="param-link-badge linked"
                            title={`Linked to test ID: ${param.testId}`}
                          >
                            Linked (
                            {param.linkedDetails?.name || "tests collection"})
                          </span>
                        ) : (
                          <span className="param-link-badge unlinked">
                            Unlinked
                          </span>
                        )}
                      </td>
                      <td>{param.unit || param.linkedDetails?.unit || "—"}</td>
                      <td>
                        <span className="ref-range-cell">
                          {param.referenceRange ||
                            param.linkedDetails?.referenceRange ||
                            "—"}
                        </span>
                      </td>
                      <td>
                        ₹
                        {param.rate !== undefined
                          ? param.rate
                          : param.linkedDetails?.rate || 0}
                      </td>
                      <td>
                        <span className="capitalize">
                          {param.inputType || "numeric"}
                        </span>
                      </td>
                      <td>
                        {param.optional ? (
                          <span className="cat-badge cat-badge-warning">
                            Optional
                          </span>
                        ) : (
                          <span className="cat-badge cat-badge-muted">
                            Required
                          </span>
                        )}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="cat-action-btn edit small"
                          onClick={() =>
                            onEditParameter && onEditParameter(test, param)
                          }
                          title="Edit parameter configuration"
                        >
                          <LuPencil />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="catalogue-empty-params">
            <p>No parameters currently mapped to this test.</p>
          </div>
        )}
      </div>
    </div>
  );
}
