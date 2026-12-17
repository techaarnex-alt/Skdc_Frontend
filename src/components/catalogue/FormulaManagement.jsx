import { useApp } from "../../context/AppContext";
import React, { useEffect, useRef, useState } from "react";
import { api } from "../../api";
import FormulaEditor from "./FormulaEditor";
import FormulaMappingReview from "./FormulaMappingReview";

export default function FormulaManagement({ initialId }) {
  const { currentUser, testGroups } = useApp();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("");
  const [examples, setExamples] = useState([]);
  const [example, setExample] = useState(null);
  const [target, setTarget] = useState("");
  const parameters = React.useMemo(() => (testGroups || []).flatMap(group =>
    (group.catalogTests || []).filter(t => t.isActive !== false && (t.id || t._id)).flatMap(t =>
      (t.parameters?.length ? t.parameters : [{ ...t, id: 'primary' }])
        .filter(p => p.isActive !== false && (p.id || p._id) && p.name)
        .map(p => ({
          name: p.name, unit: p.unit || '',
          label: [group.name, t.name, p.name, p.unit, t.id || t._id, p.id || p._id].filter(Boolean).join(' / '),
          href: '/test-catalogue/' + encodeURIComponent(t.category || group.name) + '/' +
            encodeURIComponent(t.id || t._id) + '/edit?parameter=' + encodeURIComponent(p.id || p._id) +
            '#parameter-result-config',
        })))), [testGroups]);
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
    api.formulas('/examples').then(setExamples).catch(error => setMessage(error.message));
  }, []);
  const selected = formulas.find((item) => item._id === selectedId);
  const displayed = selected?.versions.find(v => v.number === selected.activeVersion) || selected?.versions.at(-1);
  const selectedTarget = parameters.find(p => p.label === target);
  const panelOpen = mode === "new" || Boolean(mode && selected);
  const showPanel = () => {
    detailPanel.current?.scrollIntoView({ block: "start" });
    detailPanel.current?.focus({ preventScroll: true });
  };
  useEffect(() => {
    if (panelOpen) showPanel();
  }, [mode, selectedId, panelOpen]);

  const select = (id, action) => {
    setImpact(null);
    setExample(null);
    setTarget('');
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
      {!panelOpen && <div className="flex flex-wrap items-center gap-3">
        <input type="search" aria-label="Search formulas" placeholder="Search name, key, category or input"
          value={query} onChange={e => setQuery(e.target.value)} />
        <select aria-label="Filter formulas" value={filter} onChange={e => setFilter(e.target.value)}>
          <option value="">All statuses</option>
          {['Active', 'Inactive', 'Approved', 'Draft'].map(status => <option key={status}>{status}</option>)}
        </select>
        <select aria-label="Create example draft" value="" onChange={e => {
          const item = examples.find(x => x.key === e.target.value);
          if (!item) return;
          select("", "new");
          setExample(formulas.some(f => f.key === item.key) ? { ...item, key: item.key + '-example' } : item);
        }}>
          <option value="">Start with a sample formula</option>
          {examples.map(item => <option key={item.key} value={item.key}>{item.definition.name}</option>)}
        </select>
      </div>}
      {canApprove && !panelOpen && <FormulaMappingReview formulas={formulas} reload={load} />}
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
                {displayed.definition.name}
              </h3>
              <p>{selected.key} · {selected._id}</p>
              <p>{displayed.definition.expression}</p>
              {selected.activeVersion && <div className="grid gap-2 rounded border p-3">
                <strong>Formula assignment</strong>
                <label>Target test and output parameter
                  <input className="w-full" type="search" list="assignment-targets" value={target}
                    placeholder="Search test group, test or output parameter" onChange={e => setTarget(e.target.value)} />
                </label>
                <datalist id="assignment-targets">{parameters.map(p => <option key={p.label} value={p.label} />)}</datalist>
                {selectedTarget && <a className="underline"
                  href={selectedTarget.href.replace('#', '&assignFormula=' + selected._id + '#')}>Configure calculation and input bindings</a>}
              </div>}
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
                    {selected.activeVersion === revision.number ? "Active" : revision.approvedAt ? "Approved" : "Draft"}
                  </span>
                  <details className="text-sm">
                    <summary>Version details</summary>
                    <p>{revision.definition.name} · {revision.definition.expression} · {revision.definition.outputUnit} · {revision.definition.decimalPlaces} decimals</p>
                    <p>{revision.definition.description}</p>
                    <p>Created by {revision.createdBy || 'System import'} · {revision.createdAt || selected.createdAt}</p>
                    <p>Updated {revision.updatedAt || selected.updatedAt}</p>
                    {revision.approvedAt && <p>Approved by {revision.approvedBy} · {revision.approvedAt}</p>}
                  </details>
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
                <FormulaMappingReview
                  key={selected._id + ":" + selected.activeVersion}
                  formulas={formulas} reload={load} active={selected}
                />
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
              parameters={parameters}
              example={example}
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
              const states = [formula.activeVersion ? 'Active' : 'Inactive', revision.approvedAt ? 'Approved' : 'Draft'];
              if (filter && !states.includes(filter)) return null;
              if (![formula.key, item.name, item.category, item.expression, ...item.dependencies.map(d => d.variable)]
                .join(' ').toLowerCase().includes(query.trim().toLowerCase())) return null;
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
                    <span className={formula.activeVersion ? "rounded bg-green-100 px-2 text-green-900" : "rounded bg-slate-100 px-2"}>
                      {states[0]}
                    </span> <span className="rounded border px-2">{states[1]}</span>
                    {formula.activeVersion && formula.activeVersion !== revision.number &&
                      " (v" + formula.activeVersion + " active)"}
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
