import React, { useState } from 'react';
import { api } from '../../api';

const empty = { name: '', category: '', expression: '', dependencies: [], rules: [],
  outputUnit: '', outputType: 'numeric', decimalPlaces: 2, method: '', reference: '', description: '' };

export default function FormulaEditor({ formula, duplicate, onSave }) {
  const [key, setKey] = useState(duplicate ? formula.key + '-copy' : formula?.key || '');
  const [definition, setDefinition] = useState(formula?.versions.at(-1).definition || empty);
  const [values, setValues] = useState({});
  const [result, setResult] = useState(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const edit = (field, value) => setDefinition((current) => ({ ...current, [field]: value }));
  const run = async (save) => {
    setBusy(true);
    setMessage('');
    try {
      if (!save) setResult(await api.formulas('/preview', 'POST', { definition, values }));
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
      <label key={field}>{label} <input value={definition[field] || ''} onChange={(event) => edit(field, event.target.value)} /></label>)}
    <div className="flex flex-wrap gap-1" aria-label="Expression operators and functions">
      {['+', '-', '*', '/', '^', '(', ')', 'min(', 'max(', 'pow(', 'abs(', 'sqrt(', 'round(', 'if('].map((token) =>
        <button key={token} type="button" onClick={() => edit('expression', definition.expression + token)}>{token}</button>)}
    </div>
    <label>Output type <select value={definition.outputType} onChange={(event) => edit('outputType', event.target.value)}>
      <option value="numeric">Numeric</option><option value="category">Category</option>
    </select></label>
    <label>Decimal places <input type="number" min="0" max="10" value={definition.decimalPlaces}
      onChange={(event) => edit('decimalPlaces', Number(event.target.value))} /></label>
    <h4 className="font-semibold">Dependencies and sample inputs</h4>
    {definition.dependencies.map((dependency, index) => (
      <div key={index} className="flex flex-wrap items-center gap-2">
        {['variable', 'requiredUnit'].map((field) => <input key={field} aria-label={field} placeholder={field} value={dependency[field]}
          onChange={(event) => edit('dependencies', definition.dependencies.map((item, i) =>
            i === index ? { ...item, [field]: event.target.value } : item))} />)}
        <input type="number" step="any" placeholder="Sample value" aria-label={'Sample ' + dependency.variable}
          value={values[dependency.variable] ?? ''} onChange={(event) => setValues({ ...values, [dependency.variable]: event.target.value })} />
        <button type="button" onClick={() => edit('expression', definition.expression + dependency.variable)}>Insert variable</button>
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
