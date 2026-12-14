import React, { useEffect, useState } from 'react';
import { api } from '../../api';

const create = (label = '') => ({
  label, value: label.toLowerCase(), reportLabel: label, interpretation: null, isActive: true,
});

export default function ResultOptionsManager({ options, onChange }) {
  const [templates, setTemplates] = useState([]);
  const [templateError, setTemplateError] = useState('');
  useEffect(() => {
    let active = true;
    api.resultOptionTemplates().then((records) => {
      if (active) setTemplates(records);
    }).catch((error) => {
      if (active) setTemplateError(error.message);
    });
    return () => { active = false; };
  }, []);
  const [preview, setPreview] = useState('');
  const [dragIndex, setDragIndex] = useState(null);
  const move = (from, to) => {
    if (from == null || to < 0 || to >= options.length) return;
    const next = [...options];
    next.splice(to, 0, next.splice(from, 1)[0]);
    onChange(next);
  };
  const change = (index, field, value) => onChange(options.map((item, i) => i === index ? { ...item, [field]: value } : item));
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Option template" value="" onChange={(event) => {
          const template = templates.find((item) => item.key === event.target.value);
          if (!template) return;
          const additions = template.options.filter((item) => !options.some((existing) => existing.value === item.value));
          onChange([...options, ...additions]);
        }}>
          <option value="">Add option template</option>
          {templates.map((template) => <option value={template.key} key={template.key}>{template.name}</option>)}
        </select>
        <button type="button" onClick={() => onChange([...options, create()])}>Add custom option</button>
      </div>
      {templateError && <p role="alert">{templateError}</p>}
      {options.map((item, index) => (
        <div key={item.id || index} className="flex flex-wrap items-center gap-2"
          onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            event.preventDefault();
            move(dragIndex, index);
            setDragIndex(null);
          }}>
          <span draggable onDragStart={() => setDragIndex(index)} onDragEnd={() => setDragIndex(null)}
            className="cursor-grab" aria-hidden="true">::</span>
          {[['label', 'Option label'], ['value', 'Internal value'], ['reportLabel', 'Report label']].map(([field, label]) => (
            <input key={field} aria-label={label} placeholder={label} value={item[field] || ''}
              onChange={(event) => change(index, field, event.target.value)} />
          ))}
          <select aria-label="Interpretation" value={item.interpretation || ''}
            onChange={(event) => change(index, 'interpretation', event.target.value || null)}>
            <option value="">No interpretation</option>
            <option value="normal">Normal</option><option value="abnormal">Abnormal</option><option value="review">Review</option>
          </select>
          <label><input type="checkbox" checked={item.isActive}
            onChange={(event) => change(index, 'isActive', event.target.checked)} /> Active</label>
          <button type="button" disabled={index === 0} onClick={() => move(index, index - 1)}>Up</button>
          <button type="button" disabled={index === options.length - 1} onClick={() => move(index, index + 1)}>Down</button>
          {!item.id && <button type="button" onClick={() => onChange(options.filter((_, i) => i !== index))}>Remove</button>}
        </div>
      ))}
      <select aria-label="Dropdown preview" value={preview} onChange={(event) => setPreview(event.target.value)}>
        <option value="">Select Result</option>
        {options.filter((item) => item.isActive).map((item, index) => <option key={item.id || index} value={item.id || item.value}>{item.label}</option>)}
      </select>
    </div>
  );
}
