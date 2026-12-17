import React, { useState } from 'react';
import { api } from '../../api';
import { calculate, validateDefinition } from '../../utils/formulaEngine/formulaCalculation';

const empty = { name: '', category: '', expression: '', dependencies: [], rules: [],
  outputUnit: '', outputType: 'numeric', decimalPlaces: 2, method: '', reference: '', description: '' };

export default function FormulaEditor({ formula, duplicate, onSave, parameters, example }) {
  const [key, setKey] = useState(duplicate ? formula.key + '-copy' : formula?.key || example?.key || '');
  const [definition, setDefinition] = useState(formula?.versions.at(-1).definition || example?.definition || empty);
  const [values, setValues] = useState(example?.sample.values || {});
  const [search, setSearch] = useState('');
  const units = [...new Set(parameters.map(p => p.unit).filter(Boolean))].sort();
  const expression = React.useRef(null);
  const insert = token => {
    const field = expression.current;
    const start = field.selectionStart;
    edit('expression', definition.expression.slice(0, start) + token + definition.expression.slice(field.selectionEnd));
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(start + token.length, start + token.length);
    });
  };
  const samples = Object.fromEntries(definition.dependencies.map(({ variable }) => [variable, values[variable] ?? '']));
  let preview;
  try {
    validateDefinition(definition);
    preview = calculate(definition, samples);
  } catch (error) { preview = { message: error.message }; }
  const choose = label => {
    setSearch(label);
    const selected = parameters.find(p => p.label === label);
    if (!selected) return;
    const variable = selected.name.replace(/[^a-zA-Z0-9_]/g, '').replace(/^[0-9]+/, '').slice(0, 32).toLowerCase() || 'input';
    edit('dependencies', [...definition.dependencies, { variable, requiredUnit: selected.unit || '' }]);
    setSearch('');
  };
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const edit = (field, value) => setDefinition((current) => ({ ...current, [field]: value }));
  React.useEffect(() => { setResult(null); setMessage(''); }, [definition, values]);
  const run = async (save) => {
    setBusy(true);
    setMessage('');
    try {
      if (!save) setResult(await api.formulas('/preview', 'POST', { definition, values: samples }));
      else if (formula && !duplicate) onSave(await api.formulas('/' + formula._id, 'PATCH', {
        expectedRevision: formula.__v, definition,
      }));
      else onSave(await api.formulas('', 'POST', { key, definition }));
    } catch (error) { setMessage(error.message); }
    finally { setBusy(false); }
  };
  return <form onSubmit={(event) => { event.preventDefault(); run(true); }} className="grid gap-3 border-t py-4">
    <label>Formula key <input value={key} required disabled={Boolean(formula && !duplicate)} onChange={(event) => setKey(event.target.value)} /></label>
    {Object.entries({ name: 'Name', category: 'Category', description: 'Description', method: 'Calculation method',
      reference: 'Clinical reference', expression: 'Expression', outputUnit: 'Output unit' }).map(([field, label]) =>
      <label key={field}>{label} <input ref={field === 'expression' ? expression : undefined} list={field === 'outputUnit' ? 'formula-units' : undefined} value={definition[field] || ''} onChange={(event) => edit(field, event.target.value)} /></label>)}
    <div className="flex flex-wrap gap-1" aria-label="Expression operators and functions">
      {['+', '-', '*', '/', '^', '(', ')', ',', '>', '<', '>=', '<=', '==', '!=', 'min(', 'max(', 'pow(', 'abs(', 'sqrt(', 'round(', 'if('].map((token) =>
        <button key={token} type="button" onClick={() => insert(token)}>{token}</button>)}
    </div>
    <label>Output type <select value={definition.outputType} onChange={(event) => edit('outputType', event.target.value)}>
      <option value="numeric">Numeric</option><option value="category">Category</option>
    </select></label>
    <label>Decimal places <input type="number" min="0" max="10" value={definition.decimalPlaces}
      onChange={(event) => edit('decimalPlaces', Number(event.target.value))} /></label>
    <output aria-live="polite" className="rounded border p-2">
      Live preview · {preview.message || [preview.value, preview.unit].join(' ')}
    </output>
    <h4 className="font-semibold">Dependencies and sample inputs</h4>
    <label>Add input from catalogue
      <input type="search" list="formula-parameters" placeholder="Search test or parameter" value={search}
        onChange={event => choose(event.target.value)} />
    </label>
    <datalist id="formula-parameters">{parameters.map(p => <option key={p.label} value={p.label} />)}</datalist>
    <datalist id="formula-units">{units.map(unit => <option key={unit}>{unit}</option>)}</datalist>
    <small>Set the variable name here. Bind the actual parameter IDs when assigning the approved version.</small>
    {definition.dependencies.map((dependency, index) => (
      <div key={index} className="flex flex-wrap items-center gap-2">
        {['variable', 'requiredUnit'].map((field) => <input key={field} aria-label={field} placeholder={field} list={field === 'requiredUnit' ? 'formula-units' : undefined} value={dependency[field]}
          onChange={(event) => edit('dependencies', definition.dependencies.map((item, i) =>
            i === index ? { ...item, [field]: event.target.value } : item))} />)}
        <select aria-label="Dependency source" value={dependency.source || 'parameter'}
          onChange={event => edit('dependencies', definition.dependencies.map((item, i) =>
            i === index ? { ...item, source: event.target.value === 'constant' ? 'constant' : undefined } : item))}>
          <option value="parameter">Parameter</option><option value="constant">Constant</option>
        </select>
        <input type="number" step="any" placeholder="Sample value" aria-label={'Sample ' + dependency.variable}
          value={values[dependency.variable] ?? ''} onChange={(event) => setValues({ ...values, [dependency.variable]: event.target.value })} />
        <button type="button" onClick={() => insert(dependency.variable)}>Insert variable</button>
        <button type="button" onClick={() => edit('dependencies', definition.dependencies.filter((_, i) => i !== index))}>Remove</button>
      </div>
    ))}
    <button type="button" onClick={() => edit('dependencies', [...definition.dependencies, { variable: '', requiredUnit: '' }])}>Add dependency</button>
    <h4 className="font-semibold">Validation conditions</h4>
    {(definition.rules || []).map((rule, index) => <div className="flex flex-wrap gap-2" key={index}>
      {['when', 'message'].map((field) => <input key={field} aria-label={field} placeholder={field} value={rule[field]}
        onChange={(event) => edit('rules', definition.rules.map((item, i) => i === index ? { ...item, [field]: event.target.value } : item))} />)}
      <select value={rule.status} aria-label="Calculation status" onChange={(event) => edit('rules',
        definition.rules.map((item, i) => i === index ? { ...item, status: event.target.value } : item))}>
        {['INVALID_INPUT', 'REVIEW_REQUIRED', 'METHOD_NOT_APPLICABLE'].map((status) => <option key={status}>{status}</option>)}
      </select>
      <button type="button" onClick={() => edit('rules', definition.rules.filter((_, i) => i !== index))}>Remove rule</button>
    </div>)}
    <button type="button" onClick={() => edit('rules', [...(definition.rules || []), { when: '', message: '', status: 'REVIEW_REQUIRED' }])}>Add condition</button>
    <div className="flex gap-2"><button type="button" disabled={busy} onClick={() => run(false)}>Test Formula</button>
      <button type="submit" disabled={busy}>Save draft</button></div>
    {result && <output>{result.status}: {result.message || [result.value, result.unit].join(' ')}</output>}
    {message && <p role="alert">{message}</p>}
  </form>;
}
