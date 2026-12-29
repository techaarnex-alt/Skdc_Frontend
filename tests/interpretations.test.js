import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeReportItem, isTextRemark } from '../src/utils/reportRows.js';
import { splitReportPage } from '../src/utils/reportPagination.js';
import { defaultReportLayout, normalizeReportLayout, resolveReportLayout } from '../src/utils/reportLayout.js';

test('saved interpretation metadata, explicit clearing and hiding survive response merges', () => {
  const previous={reportItemId:'r',value:'Old',contentFormat:'html',needsReview:true,showTextRemark:true};
  const row=normalizeReportItem({_id:'r',inputType:'text',value:'',contentFormat:'html',needsReview:false,showTextRemark:false,parameterType:'interpretation',interpretationOrder:2},previous);
  assert.equal(row.value,'');assert.equal(row.contentFormat,'html');assert.equal(row.showTextRemark,false);
  assert.equal(row.needsReview,false);assert.equal(row.interpretationOrder,2);assert.ok(isTextRemark(row));
});
test('legacy records default to plain, while numeric, calculated and choice controls stay outside the rich editor',()=>{
  assert.equal(normalizeReportItem({_id:'old',value:'<p>literal old text</p>'}).contentFormat,'plain');
  assert.equal(isTextRemark({inputType:'numeric'}),false);
  assert.equal(isTextRemark({inputType:'text',formulaSnapshot:{}}),false);
  assert.equal(isTextRemark({inputType:'text',resultConfig:{control:'select'}}),false);
});
test('HTML overflow never falls back to arbitrary string slicing without a browser DOM',()=>{
  const pages=[{rows:[{row:{contentFormat:'html',value:'<table><tr><td>Data</td></tr></table>'},key:'r'}]}];
  assert.equal(splitReportPage(pages,0),pages);
});
test('normalizeReportLayout preserves explicit layout settings even when matching defaults',()=>{
  assert.equal(normalizeReportLayout(null), null);
  assert.deepEqual(normalizeReportLayout(defaultReportLayout), defaultReportLayout);
  assert.equal(resolveReportLayout(defaultReportLayout), null);
  assert.equal(normalizeReportLayout({ ...defaultReportLayout, top: 45 }).top, 45);
});
