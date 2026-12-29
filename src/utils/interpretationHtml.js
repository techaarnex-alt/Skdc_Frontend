import DOMPurify from 'dompurify';

export const isHtml = value => /<(?:p|div|h[1-6]|table|ul|ol|blockquote)(?:\s|>)/i.test(value || '');
export function sanitizeInterpretation(value) {
  const clean = DOMPurify.sanitize(String(value || ''), {
    ALLOWED_TAGS: ['p','div','br','h1','h2','h3','h4','h5','h6','strong','b','em','i','u','s','sub','sup','span','mark','ul','ol','li','blockquote','hr','a','table','thead','tbody','tfoot','tr','th','td','colgroup','col'],
    ALLOWED_ATTR: ['style','href','target','rel','colspan','rowspan','colwidth','width','start'],
  });
  if (typeof document === 'undefined') return clean;
  const root = document.createElement('div'); root.innerHTML = clean;
  const styles = {
    color: /^(#[\da-f]{3,8}|rgb\([\d\s,]+\)|[a-z]{1,20})$/i,
    'background-color': /^(#[\da-f]{3,8}|rgb\([\d\s,]+\)|[a-z]{1,20})$/i,
    'text-align': /^(left|right|center|justify)$/,
    'vertical-align': /^(top|middle|bottom)$/,
    'font-family': /^(?:"|')?(Arial|Times New Roman|Georgia|Verdana|Courier New|sans-serif|serif|monospace)(?:"|')?$/i,
    'font-size': /^(?:[8-9]|[1-2]\d|3[0-6])(?:pt|px)$/,
    'line-height': /^[12](?:\.\d{1,2})?$/,
    'padding-left': /^(?:\d|[1-9]\d|1\d\d|2[0-3]\d|240)px$/,
    border: /^[012]px solid (?:#[\da-f]{3,6}|rgb\([\d\s,]+\))$/i,
    width: /^\d{1,4}(px|%)$/,
  };
  for (const el of root.querySelectorAll('[style]')) {
    for (const property of [...el.style]) if (!styles[property]?.test(el.style.getPropertyValue(property).trim())) el.style.removeProperty(property);
    if (!el.style.length) el.removeAttribute('style');
  }
  for (const link of root.querySelectorAll('a')) { link.removeAttribute('target'); link.setAttribute('rel', 'noopener noreferrer'); }
  return root.innerHTML;
}
export function editorHtml(value, format) {
  if (format === 'html') return sanitizeInterpretation(value);
  return String(value || '').split('\n').map(line => '<p>' + line.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;') + '</p>').join('');
}
