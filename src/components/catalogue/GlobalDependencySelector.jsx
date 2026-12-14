import React, { useEffect, useState } from 'react';
import { api } from '../../api';

export default function GlobalDependencySelector({ testId, parameterId, formulaId, version, variable, binding, onSelect }) {
  const [search, setSearch] = useState('');
  const [entries, setEntries] = useState([]);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!search.trim()) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const rows = await api.dependencyCandidates(testId, parameterId, formulaId, version, variable, search, controller.signal);
        if (!controller.signal.aborted) { setEntries(rows); setMessage(rows.length ? '' : 'No matching catalogue inputs.'); }
      } catch (error) { if (!controller.signal.aborted) setMessage(error.message); }
    }, 250);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [testId, parameterId, formulaId, version, variable, search]);
  return <div className="grid gap-1">
    {binding?.sourceType && binding.sourceType !== 'local' && <p>Linked input: {binding.sourceName || binding.masterTestId || binding.parameterId}</p>}
    <label>Search lab catalogue for {variable}
      <input value={search} onChange={(event) => { setSearch(event.target.value); setEntries([]); setMessage(''); }} />
    </label>
    {entries.length > 0 && <select aria-label={'Catalogue source for ' + variable} value="" onChange={(event) => {
      if (event.target.value === '') return;
      const item = entries[Number(event.target.value)];
      onSelect(item.sourceType === 'master' ? { variable, sourceType: 'master', masterTestId: item.masterTestId, sourceName: item.name }
        : { variable, sourceType: 'cross-service', sourceTestId: item.sourceTestId, parameterId: item.parameterId, sourceName: item.name });
      setSearch('');
      setEntries([]);
    }}>
      <option value="">Select a catalogue source</option>
      {entries.map((item, index) => <option key={index} value={index} disabled={!item.compatible}>
        {[item.name, item.masterName !== item.name ? item.masterName : '', item.category, item.investigation, item.unit,
          item.sourceType, item.compatible ? '' : 'Incompatible unit'].filter(Boolean).join(' · ')}
      </option>)}
    </select>}
    {message && <p role="status">{message}</p>}
  </div>;
}