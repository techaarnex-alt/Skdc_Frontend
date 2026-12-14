import { useApp } from "../../context/AppContext";
import React, { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import FormulaEditor from "./FormulaEditor";

export default function FormulaManagement({ initialId }) {
  const { currentUser } = useApp();
  const canApprove = ["administrator", "pathologist"].includes(
    currentUser?.role,
  );
  const [formulas, setFormulas] = useState([]);
  const [selectedId, setSelectedId] = useState(initialId || "");
  const [mode, setMode] = useState(
    initialId
      ? new URLSearchParams(window.location.search).get("action") === "edit"
        ? "edit"
        : "view"
      : "",
  );
  const [message, setMessage] = useState("");
  const detailPanel = useRef(null);
  const load = () =>
    api
      .formulas()
      .then(setFormulas)
      .catch((error) => setMessage(error.message));
  useEffect(() => {
    load();
  }, []);
  const selected = formulas.find((item) => item._id === selectedId);
  const panelOpen = mode === "new" || Boolean(mode && selected);
  const showPanel = () => {
    detailPanel.current?.scrollIntoView({ block: "start" });
    detailPanel.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (panelOpen) showPanel();
  }, [mode, selectedId, panelOpen]);

  const select = (id, action) => {
    if (selectedId === id && mode === action) showPanel();
    setSelectedId(id);
    setMode(action);
    setMessage("");
  };
  const importDraft = async (id) => {
    try {
      const record = await api.formulas("/" + id + "/import-draft", "POST", {});
      await load();
      select(record._id, "view");
    } catch (error) {
      setMessage(error.message);
    }
  };
  const [impact, setImpact] = useState(null);
  const reviewActivation = async (version) => {
    try {
      const result = await api.formulas(
        "/" + selected._id + "/activation-impact/" + version,
      );
      setImpact({ ...result, formulaId: selected._id });
    } catch (error) {
      setMessage(error.message);
    }
  };
  const transition = async (action, version) => {
    try {
      await api.formulas("/" + selected._id + "/" + action, "POST", {
        expectedRevision: selected.__v,
        ...(version ? { version } : {}),
      });
      await load();
      setMessage("Formula updated.");
    } catch (error) {
      setMessage(error.message);
    }
  };
  return (
    <section className="panel grid gap-3 p-4">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Formula Management</h2>
        <button type="button" onClick={() => select("", "new")}>
          Add Formula
        </button>
      </div>
      {panelOpen && (
        <section
          ref={detailPanel}
          tabIndex={-1}
          aria-label="Selected formula"
          className="scroll-mt-20 rounded-md border p-4"
        >
          <div className="flex justify-end">
            <button type="button" onClick={() => select("", "")}>
              Close
            </button>
          </div>
          {mode === "view" && selected && (
            <div className="grid gap-2 border-t py-3">
              <h3 className="font-semibold">
                {selected.versions.at(-1).definition.name}
              </h3>
              <p>{selected.versions.at(-1).definition.expression}</p>
              {!canApprove && (
                <p>
                  An administrator or pathologist must approve and enable
                  formula revisions.
                </p>
              )}
              <p>
                Assign an active formula from the target parameter's
                configuration in Test Edit.
              </p>
              {selected.versions.map((revision) => (
                <div key={revision.number} className="flex flex-wrap gap-2">
                  <span>
                    Version {revision.number} —{" "}
                    {revision.approvedAt ? "Approved" : "Draft"}
                  </span>
                  {revision.approvedAt ? (
                    <>
                      {canApprove &&
                        selected.activeVersion !== revision.number && (
                          <button
                            type="button"
                            onClick={() => reviewActivation(revision.number)}
                          >
                            Review activation
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => transition("restore", revision.number)}
                      >
                        Restore as draft
                      </button>
                    </>
                  ) : (
                    canApprove && (
                      <button
                        type="button"
                        onClick={() => transition("approve", revision.number)}
                      >
                        Approve
                      </button>
                    )
                  )}
                </div>
              ))}
              {impact?.formulaId === selected._id && (
                <section className="rounded border p-3">
                  <p>
                    {impact.assignments.length
                      ? impact.assignments.length +
                        " approved assignments use a different version."
                      : "No approved assignments use a different version."}
                  </p>
                  {impact.assignments.map((item) => (
                    <p key={item._id}>
                      {item.testId} / {item.parameterId}
                    </p>
                  ))}
                  <button
                    type="button"
                    disabled={impact.assignments.length > 0}
                    onClick={() => {
                      transition("activate", impact.version);
                      setImpact(null);
                    }}
                  >
                    Enable version {impact.version}
                  </button>
                </section>
              )}
              {selected.activeVersion && (
                <button type="button" onClick={() => transition("deactivate")}>
                  Disable
                </button>
              )}
            </div>
          )}
          {(mode === "new" ||
            (selected && ["edit", "duplicate"].includes(mode))) && (
            <FormulaEditor
              key={selectedId + mode}
              formula={selected}
              duplicate={mode === "duplicate"}
              onSave={(saved) => {
                select(saved._id, "view");
                load();
              }}
            />
          )}
          {message && <p role="status">{message}</p>}
        </section>
      )}
      {!panelOpen && message && <p role="status">{message}</p>}
      <div className="overflow-x-auto">
        <table className="app-table">
          <thead>
            <tr>
              {[
                "Formula Name",
                "Category",
                "Expression",
                "Dependencies",
                "Output Unit",
                "Version",
                "Status",
                "Actions",
              ].map((heading) => (
                <th key={heading}>{heading}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {formulas.map((formula) => {
              const revision = formula.versions.at(-1);
              const item = revision.definition;
              return (
                <tr key={formula._id}>
                  <td>{item.name}</td>
                  <td>{item.category}</td>
                  <td>{item.expression}</td>
                  <td>
                    {item.dependencies.map((dep) => dep.variable).join(", ")}
                  </td>
                  <td>{item.outputUnit}</td>
                  <td>{revision.number}</td>
                  <td>
                    {formula.activeVersion === revision.number
                      ? "Active"
                      : revision.approvedAt
                        ? "Approved"
                        : "Draft"}
                  </td>
                  <td>
                    <div className="flex flex-wrap gap-2">
                      {formula.importedDraft ? (
                        <button
                          type="button"
                          onClick={() => importDraft(formula._id)}
                        >
                          Import as lab draft
                        </button>
                      ) : (
                        Object.entries({
                          view: "View / History",
                          edit: "Edit / Test",
                          duplicate: "Duplicate",
                        }).map(([action, label]) => (
                          <button
                            key={action}
                            type="button"
                            onClick={() => select(formula._id, action)}
                          >
                            {label}
                          </button>
                        ))
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
