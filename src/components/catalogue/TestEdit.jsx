import InterpretationEditor from "../common/InterpretationEditor";
import ParameterConfigPanel from "./ParameterConfigPanel";
import React, { useState, useEffect } from "react";
import { scheduleCatalogueRead } from "./scheduleCatalogueRead";
import { api } from "../../api";
import { REQUIRED_CATEGORIES } from "./CategoryNav";
// import { TEST_SAMPLE_TYPES } from "../../constants";
import { TEST_SAMPLE_TYPES } from "../../constants/index";
import {
  parameterDragHandle,
  parameterDropHandlers,
  reorderParameters,
} from "./parameterOrder";
import {
  LuArrowLeft,
  LuSave,
  LuPlus,
  LuTrash2,
  LuLayers,
  LuCheck,
  LuX,
  LuGripVertical,
} from "react-icons/lu";

export default function TestEdit({
  testId, // null if creating new
  category,
  onBack,
  onSaveSuccess,
  isNew = false,
}) {
  const [formData, setFormData] = useState({
    name: "",
    shortName: "",
    code: "",
    category: category && category !== "All" ? category : "Haematology",
    testType: "single_parameter",
    unit: "",
    inputType: "numeric",
    defaultResult: "",
    referenceRange: "",
    rate: 0,
    optional: false,
    alertable: true,
    status: "active",
    orderable: true,
    order: 1,
    note: "",
    sampleType: "",
    interpretations: [],
    parameters: [],
  });

  const [loading, setLoading] = useState(!isNew);
  const [saving, setSaving] = useState(false);
  const [savedParameterIds, setSavedParameterIds] = useState([]);
  const [orderMessage, setOrderMessage] = useState("");
  const [error, setError] = useState("");
  const [availableTests, setAvailableTests] = useState([]);
  const [testListStatus, setTestListStatus] = useState("loading");
  const [linkedTestCategory, setLinkedTestCategory] = useState("");
  const [linkedTestSearch, setLinkedTestSearch] = useState("");
  const [showLinkedMatches, setShowLinkedMatches] = useState(false);
  const [selectedCatalogueTestId, setSelectedCatalogueTestId] = useState("");
  const [showAddParamModal, setShowAddParamModal] = useState(false);
  const [newParamForm, setNewParamForm] = useState({
    name: "",
    testId: "",
    unit: "",
    referenceRange: "",
    rate: 0,
    inputType: "numeric",
    defaultResult: "",
    optional: false,
  });

  // Load test details if editing
  useEffect(() => {
    if (!isNew && testId) {
      setLoading(true);
      setError("");
      return scheduleCatalogueRead(async (signal) => {
        try {
          const data = await api.getCatalogueTest(testId, signal);
          if (signal.aborted) return;
          setSavedParameterIds(
            (data.parameters || []).map((param) => param.id || param._id),
          );
          setFormData({
            ...data,
            name: data.name || "",
            shortName: data.shortName || "",
            code: data.code || "",
            category:
              data.category || (category !== "All" ? category : "Haematology"),
            testType:
              data.testType ||
              (data.parameters?.length > 1
                ? "multi_parameter"
                : "single_parameter"),
            unit: data.unit || data.parameters?.[0]?.unit || "",
            inputType: data.inputType || "numeric",
            defaultResult: data.defaultResult || "",
            referenceRange:
              data.referenceRange || data.parameters?.[0]?.referenceRange || "",
            rate: data.rate !== undefined ? data.rate : 0,
            optional: Boolean(data.optional),
            alertable: data.alertable !== false,
            status: data.status || "active",
            orderable: data.orderable !== false,
            order: data.order || 1,
            note: data.note || "",
            sampleType: data.sampleType || "",
            interpretations: data.interpretations || [],
            parameters: Array.isArray(data.parameters) ? data.parameters : [],
          });
        } catch (err) {
          if (!signal.aborted)
            setError(err.message || "Failed to load test details");
        } finally {
          if (!signal.aborted) setLoading(false);
        }
      });
    }
  }, [testId, isNew, category]);

  useEffect(() => {
    // The full list is only needed when copying a catalogue parameter.
    if (!showAddParamModal || testListStatus === "ready") return;
    return scheduleCatalogueRead(async (signal) => {
      try {
        const response = await api.getCatalogueTests(
          "All",
          { limit: 0 },
          signal,
        );
        if (!signal.aborted) {
          setAvailableTests(
            Array.isArray(response) ? response : response.tests,
          );
          setTestListStatus("ready");
        }
      } catch {
        if (!signal.aborted) setTestListStatus("error");
      }
    });
  }, [showAddParamModal, testListStatus]);

  const linkedCategories = [
    ...new Set(availableTests.map((test) => test.category || "General")),
  ];
  const linkedTestQuery = linkedTestSearch.trim().toLowerCase();
  const visibleLinkedTests = availableTests.filter(
    (test) =>
      (!linkedTestCategory ||
        (test.category || "General") === linkedTestCategory) &&
      [
        test.name,
        test.investigation,
        test.shortName,
        test.code,
        test.testCode,
      ].some((value) =>
        String(value ?? "")
          .toLowerCase()
          .includes(linkedTestQuery),
      ),
  );
  const currentLinkedTest = availableTests.find(
    (test) => String(test._id || test.id) === selectedCatalogueTestId,
  );
  const hiddenLinkedTest =
    currentLinkedTest && !visibleLinkedTests.includes(currentLinkedTest);

  const handleChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  // Reorder parameter in list
  const moveParam = (from, to) => {
    setOrderMessage("");
    setFormData((prev) => ({
      ...prev,
      parameters: reorderParameters(prev.parameters, from, to),
    }));
  };

  const orderedParamIds = formData.parameters.map(
    (param) => param.id || param._id,
  );
  const canSaveOrder =
    !isNew &&
    orderedParamIds.length === savedParameterIds.length &&
    orderedParamIds.every((id) => id && savedParameterIds.includes(id)) &&
    orderedParamIds.some((id, index) => id !== savedParameterIds[index]);

  const saveParameterOrder = async () => {
    setSaving(true);
    setOrderMessage("");
    try {
      await api.reorderTestParameters(testId, orderedParamIds);
      setSavedParameterIds(orderedParamIds);
      setOrderMessage("Parameter order saved.");
    } catch (err) {
      setOrderMessage(err.message || "Could not save parameter order.");
    } finally {
      setSaving(false);
    }
  };

  // Remove parameter
  const removeParam = (index) => {
    const nextParams = formData.parameters.filter((_, idx) => idx !== index);
    nextParams.forEach((p, idx) => {
      p.order = idx + 1;
    });
    setFormData((prev) => ({
      ...prev,
      parameters: nextParams,
      testType: nextParams.length <= 1 ? "single_parameter" : prev.testType,
    }));
  };

  // Handle selecting an existing test to auto-populate new parameter
  const selectLinkedTest = (selectedId) => {
    const linked = availableTests.find(
      (t) => String(t._id || t.id) === String(selectedId),
    );
    setSelectedCatalogueTestId(selectedId);

    if (linked) {
      const parameter =
        linked.parameters?.length === 1 ? linked.parameters[0] : null;
      setNewParamForm((prev) => ({
        ...prev,
        testId: String(parameter?.testId || ""),
        name: linked.name || linked.investigation || "",
        unit: linked.unit || parameter?.unit || "",
        referenceRange:
          linked.referenceRange || parameter?.referenceRange || "",
        rate: linked.rate ?? parameter?.rate ?? 0,
      }));
    } else {
      setNewParamForm((prev) => ({ ...prev, testId: "" }));
    }
  };

  // Add parameter to test
  const handleAddParameter = (e) => {
    e.preventDefault();
    if (!newParamForm.name.trim()) return;

    const newParam = {
      ...newParamForm,
      order: formData.parameters.length + 1,
      rate: Number(newParamForm.rate) || 0,
      optional: Boolean(newParamForm.optional),
    };

    const nextParams = [...formData.parameters, newParam];
    setFormData((prev) => ({
      ...prev,
      parameters: nextParams,
      testType: nextParams.length > 1 ? "multi_parameter" : prev.testType,
    }));

    // Reset modal
    setNewParamForm({
      name: "",
      testId: "",
      unit: "",
      referenceRange: "",
      rate: 0,
      inputType: "numeric",
      defaultResult: "",
      optional: false,
    });
    setSelectedCatalogueTestId("");
    setShowAddParamModal(false);
  };

  // Submit test form
  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setError("Test name is required");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = {
        ...formData,
        name: formData.name.trim(),
        shortName: formData.shortName.trim(),
        code: formData.code.trim().toUpperCase(),
        rate: Number(formData.rate) || 0,
        order: Number(formData.order) || 1,
        optional: Boolean(formData.optional),
        alertable: Boolean(formData.alertable),
        orderable: Boolean(formData.orderable),
        sampleType: (formData.sampleType || "").trim(),
        parameters: formData.parameters.map((p, idx) => ({
          ...p,
          unit:
            p.unitOverride === "" && p.unit === p.linkedDetails?.unit
              ? ""
              : p.unit,
          order: idx + 1,
          rate: Number(p.rate) || 0,
          optional: Boolean(p.optional),
          showTextRemark: p.showTextRemark !== false,
        })),
      };

      let result;
      if (isNew) {
        result = await api.createCatalogueTest(payload.category, payload);
      } else {
        result = await api.updateCatalogueTest(testId, payload);
      }

      setSaving(false);
      onSaveSuccess(result, isNew ? "created" : "updated");
    } catch (err) {
      setSaving(false);
      setError(err.message || "Failed to save test");
    }
  };

  if (loading) {
    return (
      <div className="catalogue-view-container">
        <div className="catalogue-loading-state">
          <div className="catalogue-spinner" />
          <p>Loading test configuration...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="catalogue-view-container">
      {/* Header */}
      <div className="catalogue-view-header">
        <div className="view-header-left">
          <button
            type="button"
            className="cat-btn-back"
            onClick={onBack}
            title="Cancel and go back"
          >
            <LuArrowLeft /> Cancel
          </button>
          <h1>
            {isNew ? "Add New Laboratory Test" : `Edit Test: ${formData.name}`}
          </h1>
        </div>

        <div className="view-header-actions">
          <button
            type="button"
            className="cat-btn-primary"
            onClick={handleSubmit}
            disabled={saving}
          >
            <LuSave />{" "}
            {saving ? "Saving..." : isNew ? "Create Test" : "Save Changes"}
          </button>
        </div>
      </div>

      {error && <div className="catalogue-error-banner">{error}</div>}

      <form className="catalogue-edit-form" onSubmit={handleSubmit}>
        {/* Basic Details Panel */}
        <div className="catalogue-details-panel">
          <h2 className="section-title">Test Information</h2>
          <div className="catalogue-form-grid">
            <label className="form-field">
              <span className="field-label">
                Test Name <span className="required-star">*</span>
              </span>
              <input
                type="text"
                value={formData.name}
                onChange={(e) => handleChange("name", e.target.value)}
                placeholder="e.g. Total Bilirubin"
                required
              />
            </label>

            <label className="form-field">
              <span className="field-label">Short Name / Abbreviation</span>
              <input
                type="text"
                value={formData.shortName}
                onChange={(e) => handleChange("shortName", e.target.value)}
                placeholder="e.g. TBIL"
              />
            </label>

            <label className="form-field">
              <span className="field-label">Test Code</span>
              <input
                type="text"
                value={formData.code}
                onChange={(e) => handleChange("code", e.target.value)}
                placeholder="e.g. BC005"
                style={{ textTransform: "uppercase" }}
              />
            </label>

            <label className="form-field">
              <span className="field-label">Category</span>
              <select
                value={formData.category}
                onChange={(e) => handleChange("category", e.target.value)}
              >
                {REQUIRED_CATEGORIES.filter((c) => c !== "All").map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </label>

            <label className="form-field">
              <span className="field-label">Test Type</span>
              <select
                value={formData.testType}
                onChange={(e) => handleChange("testType", e.target.value)}
              >
                <option value="single_parameter">Single Parameter</option>
                <option value="multi_parameter">Multi-Parameter</option>
                <option value="panel">Panel / Profile</option>
                <option value="document">Document / Descriptive</option>
              </select>
            </label>

            <label className="form-field">
              <span className="field-label">Rate / Price (₹)</span>
              <input
                type="number"
                min="0"
                step="0.01"
                value={formData.rate}
                onChange={(e) => handleChange("rate", e.target.value)}
              />
            </label>

            <label className="form-field">
              <span className="field-label">Display Order</span>
              <input
                type="number"
                min="1"
                value={formData.order}
                onChange={(e) => handleChange("order", e.target.value)}
              />
            </label>

            <label className="form-field">
              <span className="field-label">Status</span>
              <select
                value={formData.status}
                onChange={(e) => handleChange("status", e.target.value)}
              >
                <option value="active">Active</option>
                <option value="needs_review">Needs Review</option>
                <option value="inactive">Inactive</option>
              </select>
            </label>
          </div>
          <label className="form-field">
            <span className="field-label">Sample Type</span>
            <select
              value={formData.sampleType}
              onChange={(e) => handleChange("sampleType", e.target.value)}
            >
              <option value="">Select sample type</option>
              {TEST_SAMPLE_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          {/* Single parameter configurations */}
          {formData.testType === "single_parameter" && (
            <div className="catalogue-form-grid mt-4">
              <label className="form-field">
                <span className="field-label">Unit</span>
                <input
                  type="text"
                  value={formData.unit}
                  onChange={(e) => handleChange("unit", e.target.value)}
                  placeholder="e.g. mg/dL, g/dL"
                />
              </label>

              <label className="form-field">
                <span className="field-label">Reference Range</span>
                <input
                  type="text"
                  value={formData.referenceRange}
                  onChange={(e) =>
                    handleChange("referenceRange", e.target.value)
                  }
                  placeholder="e.g. 0.2–1.2"
                />
              </label>

              <label className="form-field">
                <span className="field-label">Input Type</span>
                <select
                  value={formData.inputType}
                  onChange={(e) => handleChange("inputType", e.target.value)}
                >
                  <option value="numeric">Numeric</option>
                  <option value="text">Text / Free text</option>
                  <option value="qualitative">Qualitative / Dropdown</option>
                  <option value="document">Document / Template</option>
                </select>
              </label>

              <label className="form-field">
                <span className="field-label">Default Result</span>
                {formData.inputType === 'text' ? <InterpretationEditor value={formData.defaultResult} contentFormat={formData.contentFormat}
                  onChange={html => setFormData(prev => ({ ...prev, defaultResult: html, contentFormat: 'html' }))} /> : (                <input
                  type="text"
                  value={formData.defaultResult}
                  onChange={(e) =>
                    handleChange("defaultResult", e.target.value)
                  }
                  placeholder="e.g. Negative"
                />)} 
              </label>
            </div>
          )}

          {/* Toggles */}
          <div className="catalogue-checkbox-row mt-4">
            <label className="cat-checkbox-label">
              <input
                type="checkbox"
                checked={formData.orderable}
                onChange={(e) => handleChange("orderable", e.target.checked)}
              />
              <span>Orderable (Available in Test Booking)</span>
            </label>

            <label className="cat-checkbox-label">
              <input
                type="checkbox"
                checked={formData.alertable}
                onChange={(e) => handleChange("alertable", e.target.checked)}
              />
              <span>Alertable (Highlight out-of-range abnormal results)</span>
            </label>

            <label className="cat-checkbox-label">
              <input
                type="checkbox"
                checked={formData.optional}
                onChange={(e) => handleChange("optional", e.target.checked)}
              />
              <span>Optional test</span>
            </label>
          </div>

          <label className="form-field mt-4">
            <span className="field-label">
              Clinical Notes / Sample Instructions
            </span>
            <textarea
              rows="2"
              value={formData.note}
              onChange={(e) => handleChange("note", e.target.value)}
              placeholder="e.g. Fasting 10-12 hours required before blood draw."
            />
          </label>
        </div>

        {/* Multi-Parameter Management Panel */}
        <div className="catalogue-parameters-panel mt-6">
          <div className="panel-header-with-action">
            <div>
              <h2 className="section-title">
                <LuLayers /> Nested Parameters ({formData.parameters.length})
              </h2>
              <span className="subtext">
                Manage components reported under this test. Add, reorder, or
                remove parameters.
              </span>
            </div>

            <button
              type="button"
              className="cat-btn-secondary"
              onClick={() => {
                setLinkedTestCategory("");
                setLinkedTestSearch("");
                setShowLinkedMatches(false);
                setShowAddParamModal(true);
              }}
            >
              <LuPlus /> Add Parameter
            </button>
          </div>

          {canSaveOrder && (
            <button
              type="button"
              className="cat-btn-secondary"
              onClick={saveParameterOrder}
              disabled={saving}
            >
              Save parameter order
            </button>
          )}
          {orderMessage && <p role="status">{orderMessage}</p>}
          {formData.parameters.length > 0 ? (
            <div className="table-scroll mt-3">
              <table className="app-table catalogue-parameters-edit-table">
                <thead>
                  <tr>
                    <th style={{ width: "80px" }}>Order</th>
                    <th>Parameter Name</th>
                    <th>Unit</th>
                    <th>Reference Range</th>
                    <th>Input Type</th>
                    <th>Rate (₹)</th>
                    <th>Optional</th>
                    <th style={{ width: "100px" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {formData.parameters.map((param, pIdx) => (
                    <tr
                      key={param.id || param._id || pIdx}
                      {...parameterDropHandlers(pIdx, moveParam, saving)}
                    >
                      <td>
                        <div className="reorder-mini-group">
                          <span {...parameterDragHandle(pIdx, saving)}>
                            <LuGripVertical />
                          </span>
                          <span className="order-number">#{pIdx + 1}</span>
                        </div>
                      </td>
                      <td>
                        <input
                          type="text"
                          value={param.name || ""}
                          onChange={(e) => {
                            const next = [...formData.parameters];
                            next[pIdx] = {
                              ...next[pIdx],
                              name: e.target.value,
                            };
                            setFormData((prev) => ({
                              ...prev,
                              parameters: next,
                            }));
                          }}
                          placeholder="Parameter name"
                          className="param-inline-input font-medium"
                          required
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={param.unit || ""}
                          onChange={(e) => {
                            const next = [...formData.parameters];
                            next[pIdx] = {
                              ...next[pIdx],
                              unit: e.target.value,
                            };
                            setFormData((prev) => ({
                              ...prev,
                              parameters: next,
                            }));
                          }}
                          placeholder="Unit"
                          className="param-inline-input"
                        />
                      </td>
                      <td>
                        <input
                          type="text"
                          value={param.referenceRange || ""}
                          onChange={(e) => {
                            const next = [...formData.parameters];
                            next[pIdx] = {
                              ...next[pIdx],
                              referenceRange: e.target.value,
                            };
                            setFormData((prev) => ({
                              ...prev,
                              parameters: next,
                            }));
                          }}
                          placeholder="Reference range"
                          className="param-inline-input"
                        />
                      </td>
                      <td>
                        <select
                          value={param.inputType || "numeric"}
                          onChange={(e) => {
                            const next = [...formData.parameters];
                            next[pIdx] = {
                              ...next[pIdx],
                              inputType: e.target.value,
                            };
                            setFormData((prev) => ({
                              ...prev,
                              parameters: next,
                            }));
                          }}
                          className="param-inline-select"
                        >
                          <option value="numeric">Numeric</option>
                          <option value="text">Text</option>
                          <option value="qualitative">Qualitative</option>
                        </select>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          value={param.rate !== undefined ? param.rate : 0}
                          onChange={(e) => {
                            const next = [...formData.parameters];
                            next[pIdx] = {
                              ...next[pIdx],
                              rate: Number(e.target.value),
                            };
                            setFormData((prev) => ({
                              ...prev,
                              parameters: next,
                            }));
                          }}
                          className="param-inline-input"
                          style={{ width: "70px" }}
                        />
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="checkbox"
                          checked={Boolean(param.optional)}
                          onChange={(e) => {
                            const next = [...formData.parameters];
                            next[pIdx] = {
                              ...next[pIdx],
                              optional: e.target.checked,
                            };
                            setFormData((prev) => ({
                              ...prev,
                              parameters: next,
                            }));
                          }}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          className="cat-action-btn delete small"
                          onClick={() => removeParam(pIdx)}
                          title="Remove parameter"
                        >
                          <LuTrash2 />
                        </button>
                        {param.inputType === "text" && !param.testId && (
                          <button type="button" className="cat-btn-secondary"
                            onClick={() => setFormData(prev => ({
                              ...prev,
                              parameters: prev.parameters.filter((_, index) => index !== pIdx),
                              interpretations: [...prev.interpretations, {
                                id: crypto.randomUUID(), name: param.name,
                                defaultResult: param.defaultResult || "",
                                contentFormat: param.contentFormat || "plain",
                                showTextRemark: param.showTextRemark !== false,
                              }],
                            }))}>
                            Move to Interpretations
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="catalogue-empty-params">
              <p>
                No parameters added yet. Click "+ Add Parameter" to link or
                create parameters.
              </p>
            </div>
          )}
        </div>
        {/* Report Interpretations / Text Remarks */}
        <div className="catalogue-parameters-panel mt-6">
          <div className="panel-header-with-action">
            <div>
              <h2 className="section-title">
                Report Interpretations / Remarks
              </h2>
              <span className="subtext">
                e.g. General Blood Picture(G.B.P) — prints below parameters when
                "Show on report" is ticked.
              </span>
            </div>
            <button
              type="button"
              className="cat-btn-secondary"
              onClick={() =>
                setFormData((prev) => ({
                  ...prev,
                  interpretations: [...prev.interpretations, {
                    id: crypto.randomUUID(), name: "", defaultResult: "",
                    contentFormat: "html", showTextRemark: true,
                  }],
                }))
              }
            >
              <LuPlus /> Add Interpretation
            </button>
          </div>

          {formData.interpretations.map((param, pIdx) => {
            return (
              <div
                key={param.id || param._id || pIdx}
                className="mt-3 rounded-lg border border-slate-200 p-3 grid gap-3"
              >
                <div className="flex items-center justify-between gap-3 flex-wrap">
                  <label
                    className="form-field flex-1"
                    style={{ minWidth: "240px" }}
                  >
                    <span className="field-label">
                      Interpretation Name / Heading
                    </span>
                    <input
                      type="text"
                      value={param.name || ""}
                      placeholder="e.g. General Blood Picture(G.B.P)"
                      onChange={(e) => {
                        const next = [...formData.interpretations];
                        next[pIdx] = { ...next[pIdx], name: e.target.value };
                        setFormData((prev) => ({ ...prev, interpretations: next }));
                      }}
                      required
                    />
                  </label>

                  <label className="cat-checkbox-label mt-4">
                    <input
                      type="checkbox"
                      checked={param.showTextRemark !== false}
                      onChange={(e) => {
                        const next = [...formData.interpretations];
                        next[pIdx] = {
                          ...next[pIdx],
                          showTextRemark: e.target.checked,
                        };
                        setFormData((prev) => ({ ...prev, interpretations: next }));
                      }}
                    />
                    <span>Show on report</span>
                  </label>
                  <label className="cat-checkbox-label mt-4">
                    <input type="checkbox" checked={param.autoLoadOnBooking !== false}
                      onChange={event => {
                        const checked = event.target.checked;
                        setFormData(prev => ({ ...prev, interpretations: prev.interpretations.map((item, index) => index === pIdx ? { ...item, autoLoadOnBooking: checked } : item) }));
                      }} />
                    <span>Automatically load on new booking</span>
                  </label>

                  <button
                    type="button"
                    className="cat-action-btn delete small mt-4"
                    onClick={() => setFormData(prev => ({ ...prev, interpretations: prev.interpretations.filter((_, index) => index !== pIdx) }))}
                    title="Remove interpretation"
                  >
                    <LuTrash2 />
                  </button>
                </div>

                <div className="form-field">
                  <span className="field-label">
                    Interpretation Text (Enter se next line)
                  </span>
                  <InterpretationEditor value={param.defaultResult || ""} contentFormat={param.contentFormat}
                    onChange={html => setFormData(prev => ({ ...prev, interpretations: prev.interpretations.map((p, i) => i === pIdx ? { ...p, defaultResult: html, contentFormat: 'html' } : p) }))} />
                </div>
              </div>
            );
          })}
        </div>
        {/* Footer actions */}
        <div className="catalogue-form-actions mt-6">
          <button type="button" className="cat-btn-secondary" onClick={onBack}>
            Cancel
          </button>
          <button type="submit" className="cat-btn-primary" disabled={saving}>
            <LuSave />{" "}
            {saving ? "Saving..." : isNew ? "Create Test" : "Save Changes"}
          </button>
        </div>
      </form>
      {testId && (
        <ParameterConfigPanel
          testId={testId}
          parameters={formData.parameters}
          editable
        />
      )}

      {/* Add Parameter Modal */}
      {showAddParamModal && (
        <div
          className="cat-modal-backdrop"
          onClick={() => setShowAddParamModal(false)}
        >
          <div
            className="cat-modal-content"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cat-modal-header">
              <h3>Add Parameter</h3>
              <button
                type="button"
                className="cat-modal-close"
                onClick={() => setShowAddParamModal(false)}
              >
                <LuX />
              </button>
            </div>

            <form onSubmit={handleAddParameter} className="cat-modal-form">
              <label className="form-field">
                <span className="field-label">Test category</span>
                <select
                  value={linkedTestCategory}
                  onChange={(event) =>
                    setLinkedTestCategory(event.target.value)
                  }
                >
                  <option value="">All tests ({availableTests.length})</option>
                  {linkedCategories.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <div
                className="cat-test-search"
                onBlur={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget))
                    setShowLinkedMatches(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Escape") setShowLinkedMatches(false);
                }}
              >
                <label className="form-field">
                  <span className="field-label">Search catalogue tests</span>
                  <input
                    type="search"
                    value={linkedTestSearch}
                    onFocus={() => setShowLinkedMatches(true)}
                    onChange={(event) => {
                      setLinkedTestSearch(event.target.value);
                      setShowLinkedMatches(true);
                    }}
                    placeholder="Search by test name or code"
                  />
                </label>
                {showLinkedMatches &&
                  linkedTestQuery &&
                  visibleLinkedTests.length > 0 && (
                    <ul
                      aria-label="Matching catalogue tests"
                      className="cat-test-search-dropdown"
                    >
                      {visibleLinkedTests.map((test) => {
                        const id = String(test._id || test.id);
                        return (
                          <li key={id}>
                            <button
                              type="button"
                              className="cat-test-search-option"
                              onClick={() => {
                                selectLinkedTest(id);
                                setLinkedTestSearch("");
                                setShowLinkedMatches(false);
                              }}
                            >
                              {test.name || test.investigation} (
                              {test.category || "General"})
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
              </div>
              <label className="form-field">
                <span className="field-label">
                  Copy from catalogue test (optional)
                </span>
                <select
                  value={selectedCatalogueTestId}
                  onChange={(event) => selectLinkedTest(event.target.value)}
                >
                  <option value="">-- Choose existing test to copy --</option>
                  {hiddenLinkedTest && (
                    <option value={selectedCatalogueTestId}>
                      {currentLinkedTest.name ||
                        currentLinkedTest.investigation}
                    </option>
                  )}
                  {visibleLinkedTests.map((t) => (
                    <option key={t._id || t.id} value={t._id || t.id}>
                      {t.name || t.investigation} ({t.category || "General"})
                    </option>
                  ))}
                </select>
              </label>
              {testListStatus === "ready" &&
                linkedTestQuery &&
                visibleLinkedTests.length === 0 && (
                  <p role="status">No catalogue tests match your search.</p>
                )}
              {testListStatus === "loading" && (
                <p role="status">Loading existing tests…</p>
              )}
              {testListStatus === "error" && (
                <p role="alert">
                  Could not load existing tests. You can still add a parameter
                  manually.
                </p>
              )}

              <label className="form-field">
                <span className="field-label">
                  Parameter Name <span className="required-star">*</span>
                </span>
                <input
                  type="text"
                  value={newParamForm.name}
                  onChange={(e) =>
                    setNewParamForm((p) => ({ ...p, name: e.target.value }))
                  }
                  placeholder="e.g. Neutrophils"
                  required
                />
              </label>

              <div className="form-row-2">
                <label className="form-field">
                  <span className="field-label">Unit</span>
                  <input
                    type="text"
                    value={newParamForm.unit}
                    onChange={(e) =>
                      setNewParamForm((p) => ({ ...p, unit: e.target.value }))
                    }
                    placeholder="e.g. %"
                  />
                </label>

                <label className="form-field">
                  <span className="field-label">Reference Range</span>
                  <input
                    type="text"
                    value={newParamForm.referenceRange}
                    onChange={(e) =>
                      setNewParamForm((p) => ({
                        ...p,
                        referenceRange: e.target.value,
                      }))
                    }
                    placeholder="e.g. 40–70"
                  />
                </label>
              </div>

              <div className="form-row-2">
                <label className="form-field">
                  <span className="field-label">Input Type</span>
                  <select
                    value={newParamForm.inputType}
                    onChange={(e) =>
                      setNewParamForm((p) => ({
                        ...p,
                        inputType: e.target.value,
                      }))
                    }
                  >
                    <option value="numeric">Numeric</option>
                    <option value="text">Text</option>
                    <option value="qualitative">Qualitative</option>
                  </select>
                </label>

                <label className="form-field">
                  <span className="field-label">Rate (₹)</span>
                  <input
                    type="number"
                    min="0"
                    value={newParamForm.rate}
                    onChange={(e) =>
                      setNewParamForm((p) => ({
                        ...p,
                        rate: Number(e.target.value),
                      }))
                    }
                  />
                </label>
              </div>

              <label className="cat-checkbox-label mt-2">
                <input
                  type="checkbox"
                  checked={newParamForm.optional}
                  onChange={(e) =>
                    setNewParamForm((p) => ({
                      ...p,
                      optional: e.target.checked,
                    }))
                  }
                />
                <span>Optional parameter in test booking</span>
              </label>

              <div className="cat-modal-actions mt-4">
                <button
                  type="button"
                  className="cat-btn-secondary"
                  onClick={() => setShowAddParamModal(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="cat-btn-primary">
                  Add Parameter
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
