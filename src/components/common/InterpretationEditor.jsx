import { CellSelection, cellAround } from '@tiptap/pm/tables';
import React, { useEffect, useRef, useState } from 'react';
import { useEditor, EditorContent } from '@tiptap/react';
import { Extension } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { TableKit } from '@tiptap/extension-table';
import { TextStyleKit } from '@tiptap/extension-text-style';
import TextAlign from '@tiptap/extension-text-align';
import Highlight from '@tiptap/extension-highlight';
import Subscript from '@tiptap/extension-subscript';
import Superscript from '@tiptap/extension-superscript';
import { editorHtml, sanitizeInterpretation } from '../../utils/interpretationHtml';
import './InterpretationEditor.css';

const ParagraphStyle = Extension.create({
  name: 'paragraphStyle',
  addGlobalAttributes() { return [{ types: ['paragraph','heading','tableCell','tableHeader'], attributes: {
    lineHeight: { default: null, parseHTML: el => el.style.lineHeight || null, renderHTML: a => a.lineHeight ? { style: `line-height:${a.lineHeight}` } : {} },
    paddingLeft: { default: null, parseHTML: el => el.style.paddingLeft || null, renderHTML: a => a.paddingLeft ? { style: `padding-left:${a.paddingLeft}` } : {} },
    backgroundColor: { default: null, parseHTML: el => el.style.backgroundColor || null, renderHTML: a => a.backgroundColor ? { style: `background-color:${a.backgroundColor}` } : {} },
    verticalAlign: { default: null, parseHTML: el => el.style.verticalAlign || null, renderHTML: a => a.verticalAlign ? { style: `vertical-align:${a.verticalAlign}` } : {} },
    border: { default: null, parseHTML: el => el.style.border || null, renderHTML: a => a.border ? { style: `border:${a.border}` } : {} },
  } }]; },
});

export default function InterpretationEditor({ value = '', contentFormat, onChange, disabled = false, id, error }) {
  const change = useRef(onChange); change.current = onChange;
  const last = useRef(value);
  const [fullscreen, setFullscreen] = useState(false);
  const [source, setSource] = useState(null);
  const [, refresh] = useState(0);
  const [tablePicker, setTablePicker] = useState(false);
  const [tableSize, setTableSize] = useState({ rows: 3, cols: 3 });
  const [headerRow, setHeaderRow] = useState(true);
  const tableButton = useRef(null);
  const editor = useEditor({
    extensions: [StarterKit.configure({ link: { openOnClick: false } }), TableKit.configure({ table: { resizable: true } }), TextStyleKit, TextAlign.configure({ types: ['heading','paragraph','tableCell','tableHeader'] }), Highlight.configure({ multicolor: true }), Subscript, Superscript, ParagraphStyle],
    content: editorHtml(value, contentFormat), editable: !disabled,
    editorProps: { attributes: { id, 'aria-label': 'Interpretation text', role: 'textbox' }, transformPastedHTML: sanitizeInterpretation },
    onUpdate: ({ editor: e }) => { const html = e.isEmpty ? '' : sanitizeInterpretation(e.getHTML()); last.current = html; change.current?.(html); refresh(n => n + 1); },
    onSelectionUpdate: () => refresh(n => n + 1),
  });
  useEffect(() => { if (editor && value !== last.current) { last.current = value; editor.commands.setContent(editorHtml(value, contentFormat), { emitUpdate: false }); } }, [value, contentFormat, editor]);
  useEffect(() => { editor?.setEditable(!disabled, false); }, [disabled, editor]);
  if (!editor) return null;
  const run = (command, ...args) => editor.chain().focus()[command](...args).run();
  const insertTable = (rows, cols) => {
    run('insertTable', { rows, cols, withHeaderRow: headerRow });
    setTablePicker(false);
  };
  const closeTablePicker = () => {
    setTablePicker(false);
    tableButton.current?.focus();
  };
  const button = (label, command, ...args) => <button key={label} type="button" disabled={disabled} onClick={() => run(command, ...args)}>{label}</button>;
  const selectCells = axis => {
    const { selection } = editor.state;
    const cell = selection.$anchorCell || cellAround(selection.$from);
    if (!cell) return;
    const select = axis === 'row' ? CellSelection.rowSelection : CellSelection.colSelection;
    editor.view.dispatch(editor.state.tr.setSelection(select(cell)));
    editor.view.focus();
  };
  const swatches = (colors, label, apply) => colors.map(color => (
    <button key={color} type="button" className="interpretation-swatch" style={{ '--swatch': color }}
      aria-label={label + ' ' + color} title={label + ' ' + color} disabled={disabled} onClick={() => apply(color)} />
  ));
  const cellAttribute = (attribute, value) => run('setCellAttribute', attribute, value || null);
  const indent = delta => { const type = editor.isActive('heading') ? 'heading' : 'paragraph'; const n = parseInt(editor.getAttributes(type).paddingLeft || '0') || 0; run('updateAttributes', type, { paddingLeft: Math.max(0, Math.min(240, n + delta)) + 'px' }); };
  return <div className={`interpretation-editor ${fullscreen ? 'is-fullscreen' : ''}`}>
    <div className="interpretation-toolbar" role="toolbar" aria-label="Interpretation formatting">
      {button('Add Paragraph','insertContent','<p></p>')}
      <div className="interpretation-table-picker"
        onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setTablePicker(false); }}
        onKeyDown={event => { if (event.key === 'Escape' && tablePicker) { event.stopPropagation(); closeTablePicker(); } }}>
        <button ref={tableButton} type="button" disabled={disabled} aria-expanded={tablePicker}
          onClick={() => { setTableSize({ rows: 3, cols: 3 }); setTablePicker(!tablePicker); }}>Add Table</button>
        {tablePicker && !disabled && <div className="interpretation-table-popover" role="group" aria-label="Insert table">
          <div className="interpretation-table-picker-header">
            <strong>Insert Table ({tableSize.rows} × {tableSize.cols})</strong>
            <label><input type="checkbox" checked={headerRow} onChange={event => setHeaderRow(event.target.checked)} /> Header row</label>
          </div>
          <div className="interpretation-table-grid">
            {Array.from({ length: 64 }, (_, index) => {
              const rows = Math.floor(index / 8) + 1;
              const cols = index % 8 + 1;
              return <button key={index} type="button" aria-label={`Insert ${rows} rows and ${cols} columns`}
                data-highlighted={rows <= tableSize.rows && cols <= tableSize.cols}
                onPointerEnter={() => setTableSize({ rows, cols })}
                onFocus={() => setTableSize({ rows, cols })}
                onClick={() => insertTable(rows, cols)} />;
            })}
          </div>
          <div className="interpretation-table-picker-footer">
            <button type="button" onClick={() => insertTable(3, 3)}>Quick 3×3</button>
            <button type="button" onClick={closeTablePicker}>Cancel</button>
          </div>
        </div>}
      </div>
      {button('Undo','undo')}{button('Redo','redo')}
      <select aria-label="Paragraph style" disabled={disabled} value={editor.isActive('heading') ? editor.getAttributes('heading').level : 'p'} onChange={e => e.target.value === 'p' ? run('setParagraph') : run('setHeading', { level: Number(e.target.value) })}><option value="p">Paragraph</option>{[1,2,3,4,5,6].map(n => <option key={n} value={n}>Heading {n}</option>)}</select>
      <select aria-label="Font family" disabled={disabled} onChange={e => run('setFontFamily', e.target.value)} defaultValue="Arial"><option>Arial</option><option>Times New Roman</option><option>Georgia</option><option>Verdana</option><option>Courier New</option></select>
      <select aria-label="Font size" disabled={disabled} defaultValue="12pt" onChange={e => run('setFontSize', e.target.value)}>{[8,9,10,11,12,14,16,18,20,24,28,32,36].map(n => <option key={n}>{n}pt</option>)}</select>
      {button('Bold','toggleBold')}{button('Italic','toggleItalic')}{button('Underline','toggleUnderline')}{button('Strike','toggleStrike')}{button('Subscript','toggleSubscript')}{button('Superscript','toggleSuperscript')}
      <label>Color <input aria-label="Text color" type="color" disabled={disabled} onChange={e => run('setColor', e.target.value)} /></label>
      {swatches(['#111827','#263b56','#1d3880','#982839'], 'Text color', color => run('setColor', color))}
      {button('Clear color','unsetColor')}
      <label>Highlight <input aria-label="Highlight color" type="color" defaultValue="#ffff00" disabled={disabled} onChange={e => run('setHighlight', { color: e.target.value })} /></label>
      {swatches(['#fef08a','#bbf7d0','#bae6fd'], 'Highlight', color => run('setHighlight', { color }))}
      {button('Clear highlight','unsetHighlight')}
      {['left','center','right','justify'].map(a => button(a,'setTextAlign', a))}
      {button('Bullet list','toggleBulletList')}{button('Numbered list','toggleOrderedList')}
      <button type="button" disabled={disabled} onClick={() => indent(24)}>Indent</button><button type="button" disabled={disabled} onClick={() => indent(-24)}>Outdent</button>
      <select aria-label="Line height" disabled={disabled} defaultValue="1.4" onChange={e => run('updateAttributes', editor.isActive('heading') ? 'heading' : 'paragraph', { lineHeight: e.target.value })}>{['1','1.2','1.4','1.5','1.8','2'].map(n => <option key={n}>{n}</option>)}</select>
      <button type="button" disabled={disabled} onClick={() => { const href = window.prompt('Link URL (https:// or mailto:). Empty removes link.', editor.getAttributes('link').href || ''); if (href === '') run('unsetLink'); else if (href && /^(https?:\/\/|mailto:)/i.test(href)) run('setLink', { href }); }}>Link</button>
      {button('Remove link','unsetLink')}
      {button('Horizontal line','setHorizontalRule')}
      <button type="button" disabled={disabled} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>Clear formatting</button>
      <button type="button" disabled={disabled} onClick={() => { if (source === null) setSource(editor.getHTML()); else { editor.commands.setContent(sanitizeInterpretation(source), { emitUpdate: true }); setSource(null); } }}> {source === null ? 'HTML source' : 'Apply HTML'}</button>
      <button type="button" onClick={() => setFullscreen(v => !v)}>{fullscreen ? 'Exit fullscreen' : 'Fullscreen'}</button>
    </div>
    {source === null && editor.isActive('table') && <div className="interpretation-toolbar interpretation-table-tools" role="toolbar" aria-label="Table formatting">
      <strong>Table</strong>
      <button type="button" disabled={disabled} onClick={() => selectCells('row')}>Select Row</button>
      <button type="button" disabled={disabled} onClick={() => selectCells('column')}>Select Col</button>
      {button('Row Above','addRowBefore')}{button('Row +','addRowAfter')}{button('Delete Row','deleteRow')}
      {button('Col Before','addColumnBefore')}{button('Column +','addColumnAfter')}{button('Delete Col','deleteColumn')}
      {button('Merge cells','mergeCells')}{button('Split cell','splitCell')}
      {button('Header Row','toggleHeaderRow')}{button('Header Col','toggleHeaderColumn')}
      <select aria-label="Cell Align" disabled={disabled} value="" onChange={event => cellAttribute('textAlign', event.target.value)}>
        <option value="" disabled>Cell Align</option>{['left','center','right','justify'].map(value => <option key={value}>{value}</option>)}
      </select>
      <select aria-label="Vertical Align" disabled={disabled} value="" onChange={event => cellAttribute('verticalAlign', event.target.value)}>
        <option value="" disabled>V-Align</option>{['top','middle','bottom'].map(value => <option key={value}>{value}</option>)}
      </select>
      <label>Cell Bg <input aria-label="Cell background" type="color" defaultValue="#ffffff" disabled={disabled} onChange={event => cellAttribute('backgroundColor', event.target.value)} /></label>
      {swatches(['#f4f6f8','#eaf3ff','#edf8ef'], 'Cell background', color => cellAttribute('backgroundColor', color))}
      {button('Clear Bg','setCellAttribute','backgroundColor',null)}
      <select aria-label="Cell borders" disabled={disabled} value="" onChange={event => cellAttribute('border', event.target.value)}>
        <option value="" disabled>Borders</option><option value="1px solid #687582">All Borders</option>
        <option value="0px solid #ffffff">No Borders</option>
        <option value="2px solid #687582">Thick Borders</option>
      </select>
      {button('Delete Table','deleteTable')}
    </div>}
    {source === null ? <EditorContent editor={editor} /> : <textarea aria-label="HTML source" value={source} onChange={e => { setSource(e.target.value); editor.commands.setContent(sanitizeInterpretation(e.target.value), { emitUpdate: true }); }} />}
    <footer>{editor.getText().trim().split(/\s+/).filter(Boolean).length} words{source !== null && ' · HTML changes applied as you type'}</footer>
    {error && <p role="alert">{error}</p>}
  </div>;
}
