import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, writeFile, mkdir, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const bundle = await build({ stdin: { loader: 'jsx', resolveDir: process.cwd(), contents: `
import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import InterpretationEditor from './src/components/common/InterpretationEditor';
import ResultForm from './src/components/results/ResultForm';
import ResultEntry from './src/components/results/ResultEntry';
import Reports from './src/components/reports/Reports';
import Billing from './src/components/billing/Billing';
import TestEdit from './src/components/catalogue/TestEdit';
import ReportDocument from './src/components/reports/ReportDocument';
import ReportLayoutSettings from './src/components/settings/ReportLayoutSettings';
import { defaultReportLayout, resolveReportLayout } from './src/utils/reportLayout';
import { createReportPdf, waitForReportPages } from './src/utils/reportPdf';
import { splitInterpretationHtml } from './src/utils/interpretationPagination';
import { sanitizeInterpretation } from './src/utils/interpretationHtml';
const root = createRoot(document.getElementById('app'));
const wait = async f => { for(let i=0;i<400;i++) { if(f()) return; await new Promise(r=>setTimeout(r,25)); } throw Error('Timeout '+f); };
const check = (ok, label) => { if(!ok) throw Error(label); };
const button = label => [...document.querySelectorAll('button')].find(b=>b.textContent.trim()===label);
const patient = { id:'SYN-ONLY', name:'Synthetic Sample', age:35, gender:'Male' };
const html = '<p><strong>Description:</strong> Formatted interpretation.</p><p>Sample: EDTA blood.</p><table><thead><tr><th>Finding</th><th>Comment</th></tr></thead><tbody>'+Array.from({length:80},(_,i)=>'<tr><td>Finding '+i+'</td><td>Comment '+i+'</td></tr>').join('')+'</tbody></table><p>Final interpretation comment.</p>';
const report = { id:'synthetic', version:1, number:'SYN-HTML',status:'Draft',sampleType:'Blood',bookedServices:[{serviceId:'s',name:'Synthetic investigation'}], tests:[{reportItemId:'r',bookedServiceId:'s',bookableTestId:'t',name:'Interpretation',inputType:'text',contentFormat:'html',value:'<p>Initial content</p>',optional:true}] };
window.renderReport = (value,withoutLetterhead) => root.render(<ReportDocument report={{...report,tests:[{...report.tests[0],value}]}} patient={patient} withoutLetterhead={withoutLetterhead} pdfExport />);
async function run() {
 const lft = {...report, bookedServices:[{serviceId:'s',name:'Liver Function Test (LFT) FULL',categoryName:'Biochemistry'}],
  tests:[...Array.from({length:10},(_,i)=>({reportItemId:'lft-'+i,bookedServiceId:'s',name:'LFT parameter '+(i+1),inputType:'numeric',value:'10',unit:'U/L',range:'0?40'})),
  {...report.tests[0],reportItemId:'lft-note',value:'<table><thead><tr><th>Finding</th><th>Comment</th></tr></thead><tbody>'+Array.from({length:15},(_,i)=>'<tr><td>Finding '+i+'</td><td>Comment '+i+'</td></tr>').join('')+'</tbody></table>'}]};
 let baseline;
 const observer = new MutationObserver(()=>{
  const page=document.querySelector('.report-paper');
  const note=page?.querySelector('.interpretation-content');
  if(!baseline && note && page.querySelectorAll('tr[data-report-item-id]').length===11){
   const bottom=page.querySelector('.lab-body').getBoundingClientRect().bottom;
   const signature=page.querySelector('.lab-signatures').getBoundingClientRect().top;
   baseline={bottom,signature,interpretationHeight:note.getBoundingClientRect().height,remainingAtInterpretation:signature-note.getBoundingClientRect().top,entries:11};
  }
 });
 observer.observe(document.getElementById('app'),{childList:true,subtree:true});
 root.render(<ReportDocument report={lft} patient={patient} />);
 await wait(()=>document.querySelector('[data-pagination-state="ready"]'));
 observer.disconnect();
 window.lftBaseline={...baseline,notePage:[...document.querySelectorAll('.report-paper')].findIndex(page=>page.querySelector('[data-report-item-id="lft-note"]'))+1,movedRow:'lft-note'};
 check(baseline.entries === 11 && baseline.bottom > baseline.signature && window.lftBaseline.notePage === 2, 'baseline overflow moves LFT interpretation');
 const defaultMarkup = document.querySelector('.report-stack').innerHTML;
 let revision = 0;
 async function showLayout(config, fixture = lft, without = false) {
   const previous = document.querySelector('.report-stack');
   root.render(<ReportDocument key={++revision} report={fixture} patient={patient}
     withoutLetterhead={without} layoutConfig={resolveReportLayout(config)} />);
   await wait(()=>document.querySelector('.report-stack') !== previous);
   await wait(()=>document.querySelector('[data-pagination-state="ready"],[data-pagination-state="overflow"],[data-pagination-state="font"]'));
   check(!!document.querySelector('[data-pagination-state="ready"]'), 'layout overflow for '+JSON.stringify(config)+' / '+fixture.bookedServices[0].name+' / '+[...document.querySelectorAll('.report-paper')].map(sheet=>[sheet.querySelector('.lab-body').getBoundingClientRect().height,!!sheet.querySelector('.widal-print')]));
   return [...document.querySelectorAll('.report-paper')];
 }
 await showLayout(defaultReportLayout);
 check(document.querySelector('.report-stack').innerHTML === defaultMarkup, 'explicit defaults render the same markup as no settings');
 const splitPages = await showLayout({pageBreak:'split'});
 check(splitPages[0].querySelector('[data-report-item-id="lft-note"]'), 'LFT starts on same page when safe space can fit rows');
 check(document.querySelectorAll('.interpretation-content tbody tr').length === 15, 'LFT split preserves every table row');
 const profileNames=['CBC','KFT','Lipid Profile'];
 const panels = {
   ...lft,
   interpretation: 'Report-level legacy note',
   bookedServices:[...lft.bookedServices,...profileNames.map(name=>({serviceId:name,name}))],
   tests:[...lft.tests,...profileNames.flatMap(name=>[
     {reportItemId:name+'-result',bookedServiceId:name,inputType:'numeric',name:name+' result',value:'2',interpretation:name+' legacy note'},
     {reportItemId:name+'-note',bookedServiceId:name,inputType:'text',name:name+' interpretation',value:'<p>Sample context</p>',contentFormat:'html'},
   ])],
 };
 const endPages = await showLayout({placement:'end'},panels,true);
 const firstNote = endPages.findIndex(sheet=>sheet.querySelector('.interpretation-content'));
 const lastResult = endPages.findIndex(sheet=>sheet.querySelector('[data-report-item-id="Lipid Profile-result"]'));
 check(firstNote > lastResult, 'end mode follows all panel results');
 check(document.querySelectorAll('.interpretation-content').length===8,'modern and legacy notes rendered once');
 check(!document.querySelector('.lab-art'),'without letterhead mode');
 const separatePages = await showLayout({placement:'separate',maxParameters:1});
 check(separatePages.filter(sheet=>sheet.querySelector('.interpretation-content')).every(sheet=>!sheet.querySelector('[data-report-item-id^="lft-"]:not([data-report-item-id="lft-note"])')),'dedicated interpretation pages and minimum parameter limit');
 const compact = {...lft,tests:lft.tests.slice(0,1).concat({...lft.tests.at(-1),value:'<p>Short interpretation</p>'})};
 const customPages = await showLayout({placement:'custom',interpretationX:45,interpretationY:20,maxParameters:40,top:37,bottom:72},compact);
 check(customPages[0].querySelector('.lab-interpretation-layout') && customPages.length===1,'bounded custom positioning and maximum parameter limit');
 check(parseFloat(getComputedStyle(customPages[0].querySelector('.lab-text-remark > td')).paddingLeft) > 150, 'custom interpretationX horizontal padding applies');
 for (const without of [false,true]) {
   await showLayout({placement:'custom',interpretationX:10,interpretationY:15},compact,without);
   const pdf = await createReportPdf(document.querySelector('.report-stack'));
   check(pdf.type === 'application/pdf' && pdf.size > 1000,'customized Share PDF renderer in both letterhead modes');
   window.layoutPrintPages = 1;
   await wait(()=>!window.layoutPrintPages);
 }
 const widalFixture = {...report,bookedServices:[{serviceId:'w',name:'Widal Test'}],tests:['O','H','AH','BH'].map(name=>({
   name:'S. typhi '+name, reportItemId:name, bookedServiceId:'w', inputType:'numeric', value:'', widal:{cells:['-','-','-','-','-','-'],result:'Negative'},
 }))};
 widalFixture.tests[2].name='S. paratyphi AH'; widalFixture.tests[3].name='S. paratyphi BH';
 await showLayout({maxParameters:1},widalFixture);
 check(!!document.querySelector('.widal-print'),'custom layout retains the Widal grid');
 root.render(<ReportLayoutSettings />);
 await wait(()=>document.querySelector('.report-layout-settings [data-pagination-state="ready"]'));
 check(!!document.querySelector('.layout-margin-guide') && !!button('Fit Page'),'live settings preview and guides');
 check(button('Save layout').disabled,'Save layout starts disabled');
 document.querySelector('[aria-label="Decrease Maximum parameters per page"]').click();
 await wait(()=>document.querySelector('#layout-maxParameters').value==='14' && !button('Save layout').disabled);
 document.querySelector('[aria-label="Increase Maximum parameters per page"]').click();
 await wait(()=>document.querySelector('#layout-maxParameters').value==='15' && button('Save layout').disabled);
 document.querySelector('[aria-label="Decrease Maximum parameters per page"]').click();
 await wait(()=>!button('Save layout').disabled);
 button('Save layout').click();
 await wait(()=>document.querySelector('.swal2-title')?.textContent==='Layout saved');
 check(window.savedReportLayout?.maxParameters===14,'layout is saved through the laboratory API');
 document.querySelector('.swal2-confirm').click();
 await wait(()=>!document.querySelector('.swal2-container'));
 check(button('Save layout').disabled,'Save layout is disabled after success');
 button('Reset to default').click();
 await wait(()=>document.querySelector('.swal2-title')?.textContent==='Reset to default layout?');
 document.querySelector('.swal2-confirm').click();
 await wait(()=>document.querySelector('#layout-maxParameters').value==='15');
 check(window.savedReportLayout.maxParameters===14,'reset changes the preview until explicitly saved');
 await wait(()=>!document.querySelector('.swal2-container'));
 button('Save layout').click();
 await wait(()=>document.querySelector('.swal2-title')?.textContent==='Layout saved');
 check(window.savedReportLayout !== null && window.savedReportLayout?.maxParameters===15,'saving default layout persists the layout object instead of null');
 document.querySelector('.swal2-confirm').click();
 await wait(()=>!document.querySelector('.swal2-container'));

 const malicious=sanitizeInterpretation('<p onclick="bad()" style="position:fixed;background-image:url(https://bad)">Safe<script>bad()</script><img src=x onerror=bad()></p>');
 check(!/onclick|script|img|position|background-image/.test(malicious),'frontend XSS and CSS filter');
 const tableParts=splitInterpretationHtml('<table><thead><tr><th>H</th></tr></thead><tbody><tr><td rowspan="2">A</td></tr><tr><td>B</td></tr><tr><td>C</td></tr><tr><td>D</td></tr></tbody></table>');
 check(tableParts?.length===2 && tableParts.every(p=>p.includes('<thead>')),'table header repetition');
 let changes=0; window.editorValue='';
 root.render(<InterpretationEditor value="Plain initial text" onChange={value=>{changes++;window.editorValue=value;}} />);
 await wait(()=>document.querySelector('.tiptap'));
 check(changes===0,'initialization does not change content or review');
 button('Add Table').click();
 await wait(()=>document.querySelector('.interpretation-table-grid'));
 const size = document.querySelector('[aria-label="Insert 3 rows and 3 columns"]');
 size.dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
 await wait(()=>document.querySelectorAll('.interpretation-table-grid [data-highlighted=true]').length===9);
 size.click(); await wait(()=>document.querySelector('.tiptap table'));
 check(document.querySelectorAll('.tiptap tr').length===3,'table insertion');
 button('Row +').click(); check(document.querySelectorAll('.tiptap tr').length===4,'add row');
 button('Column +').click(); check(document.querySelectorAll('.tiptap tr')[0].cells.length===4,'add column');
 button('Select Row').click();
 check(document.querySelectorAll('.tiptap .selectedCell').length===4,'select entire table row');
 button('Select Col').click();
 check(document.querySelectorAll('.tiptap .selectedCell').length===4,'select entire table column');
 document.querySelector('[aria-label="Cell background #eaf3ff"]').click();
 check(window.editorValue.includes('background-color'),'cell background persists in editor HTML');
 button('HTML source').click(); await wait(()=>document.querySelector('textarea')); const source=document.querySelector('textarea');
 const setter=Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set;
 setter.call(source,'<p><strong>Updated</strong> interpretation</p>');source.dispatchEvent(new Event('input',{bubbles:true}));
 await new Promise(r=>setTimeout(r,30)); button('Apply HTML').click();
 check(window.editorValue.includes('<strong>Updated</strong>'),'source update');
 root.render(<TestEdit isNew category="Haematology" onBack={()=>{}} />);
 await wait(()=>button('Add Interpretation'));button('Add Interpretation').click();
 await wait(()=>document.querySelector('.tiptap')); check(!!button('Add Table'),'Test Edit editor');
 root.render(<ResultForm report={report} patient={patient} onFinalise={()=>{}} />);
 await wait(()=>document.querySelector('.result-form .interpretation-content')?.textContent.includes('Initial content'));
 check(!document.querySelector('.result-form .tiptap'),'saved content starts in preview mode');
 button('Edit Interpretation').click();
 await wait(()=>document.querySelector('.result-form .tiptap'));
 check(!!document.querySelector('[aria-label="Interpretation preview"]'),'Result Entry preview');
 check(!!button('Save as catalogue default'),'explicit catalogue action');
 check(button('Save as catalogue default').disabled === true,'save catalogue default starts disabled until editor changes');
 check([...document.querySelectorAll('.result-interpretation-card button')].every(b => b.textContent.trim() !== 'Save draft'),'upper editor Save draft button removed');
 button('HTML source').click(); await wait(()=>document.querySelector('.result-form textarea'));
 const formSource = document.querySelector('.result-form textarea');
 setter.call(formSource,'<p>Edited content</p>'); formSource.dispatchEvent(new Event('input',{bubbles:true}));
 await new Promise(r=>setTimeout(r,30)); button('Apply HTML').click();
 await wait(()=>!button('Save as catalogue default').disabled);
 button('Save as catalogue default').click();
 await wait(()=>document.querySelector('.swal2-title')?.textContent==='Save as catalogue default?');
 document.querySelector('.swal2-confirm').click();
 await wait(()=>document.querySelector('.swal2-title')?.textContent==='Saved to Test Catalogue');
 check(window.savedCatalogueDefault?.interpretations?.[0]?.defaultResult === '<p>Edited content</p>', 'catalogue default saved via SweetAlert confirmation and API');
 document.querySelector('.swal2-confirm').click();
 await wait(()=>!document.querySelector('.swal2-container'));
 check(button('Save as catalogue default').disabled === true,'save catalogue default disables again after saving');
 const reviewCheckbox = [...document.querySelectorAll('input[type=checkbox]')].find(e=>e.parentElement.textContent.includes('I reviewed'));
 check(reviewCheckbox?.checked === true,'review checkbox is checked by default');
 reviewCheckbox.click();
 await wait(()=>!reviewCheckbox.checked);
 check(reviewCheckbox.checked === false,'review checkbox can still be manually unchecked');
 reviewCheckbox.click();
 await wait(()=>reviewCheckbox.checked);
 const tabReport = {
   ...report,
   bookedServices: [{ serviceId: 'kft', name: 'Kidney Function Test' }],
   tests: [
     { reportItemId: 'row1', bookedServiceId: 'kft', name: 'Blood Urea', inputType: 'numeric', value: '15', unit: 'mg/dL', range: '10-45' },
     {
       reportItemId: 'row2', bookedServiceId: 'kft', name: 'BUN', inputType: 'numeric', value: '7.01', unit: 'mg/dL', range: '6-20',
       formulaSnapshot: { formulaId: 'bun', version: 1, definition: { name: 'BUN', expression: 'urea * 0.467', outputType: 'numeric', dependencies: [{ variable: 'urea', requiredUnit: 'mg/dL' }] } },
     },
     { reportItemId: 'row3', bookedServiceId: 'kft', name: 'Potassium', inputType: 'numeric', value: '', unit: 'mEq/L', range: '3.5-5.1' },
   ],
 };
 root.render(<ResultForm report={tabReport} patient={patient} onFinalise={()=>{}} />);
 await wait(()=>document.querySelector('[data-report-item-id="row3"]'));
 document.querySelector('[data-report-item-id="row1"]').focus();
 check(document.activeElement?.dataset?.reportItemId === 'row1', 'focused first value input');
 window.tabCheck = 'ready';
 await wait(()=>window.tabCheck === 'done');
 check(window.tabTargets?.forward === 'row3', 'Tab skips remark, formula tooltip, calculated readonly, and override to reach next editable value: ' + window.tabTargets?.forward);
 check(window.tabTargets?.backward === 'row1', 'Shift+Tab returns directly to previous editable value: ' + window.tabTargets?.backward);
 const longPatient = {
   ...patient,
   name: 'Mr. ' + 'Aarnex'.repeat(12),
   reference: 'Dr. ' + 'Aarnex'.repeat(12),
   address: 'Aarnex'.repeat(16),
 };
 root.render(<ReportDocument key={++revision} report={report} patient={longPatient} />);
 await wait(()=>document.querySelector('[data-pagination-state="ready"]'));
 const fieldValues = Object.fromEntries([...document.querySelectorAll('.lab-field')].map(row => [row.children[0].textContent, row.children[2]]));
 const linePx = el => parseFloat(getComputedStyle(el).lineHeight);
 check(fieldValues['Patient Name'].textContent.endsWith('...') && fieldValues['Patient Name'].offsetHeight <= linePx(fieldValues['Patient Name']) + 3, 'Patient Name truncates to 1 line with ellipsis: ' + fieldValues['Patient Name'].textContent);
 check(fieldValues['Referred By'].textContent.endsWith('...') && fieldValues['Referred By'].offsetHeight <= linePx(fieldValues['Referred By']) + 3, 'Referred By truncates to 1 line with ellipsis: ' + fieldValues['Referred By'].textContent);
 check(fieldValues['Address'].textContent.endsWith('...') && fieldValues['Address'].offsetHeight <= linePx(fieldValues['Address']) * 2 + 3 && fieldValues['Address'].offsetHeight > linePx(fieldValues['Address']) + 3, 'Address truncates to 2 lines with ellipsis: ' + fieldValues['Address'].textContent);
 root.render(<ResultEntry />);
 await wait(()=>button('Enter results'));
 button('Enter results').click();
 await wait(()=>document.querySelector('.result-entry-loading .result-entry-spinner'));
 check(document.querySelector('.result-entry-loading')?.textContent.includes('Loading report results'), 'Result Entry shows spinner loader while API loads');
 window.mockWorkspaceLoading = true;
 root.render(<Reports />);
 await wait(()=>document.querySelector('.reports-panel .workspace-loading .workspace-spinner'));
 check(!document.body.textContent.includes('No reports created yet.'), 'Reports hides empty message while workspace loads');
 root.render(<Billing />);
 await wait(()=>document.querySelector('.billing-section-container .workspace-loading .workspace-spinner'));
 check(!document.body.textContent.includes('No billing records yet.'), 'Billing hides empty message while workspace loads');
 window.releaseInvoices();
 await wait(()=>document.querySelector('.billing-table tbody')?.textContent.includes('SKDC/INV/FIXTURE'));
 check(document.querySelector('.billing-table time')?.dateTime === '2026-12-29T06:00:00.000Z', 'invoice endpoint supplies invoice identity and time');
 const collectButton = document.querySelector('.billing-receipt-card button[type="submit"]');
 await wait(()=>collectButton && !collectButton.disabled);
 collectButton.click();
 await wait(()=>document.querySelector('.billing-section-container [role="alert"]')?.textContent.includes('Fixture payment rejected'));
 check(!document.querySelector('.billing-collected-banner'),'rejected API payment does not mark bill paid');
 const statusFilter = document.querySelector('[aria-label="Invoice status"]');
 statusFilter.value='Paid';
 statusFilter.dispatchEvent(new Event('change',{bubbles:true}));
 await wait(()=>window.invoiceRequests.some(request=>request.status==='Paid'));
 const billingSearch=document.querySelector('.billing-register-search input');
 const searchedBefore=window.invoiceRequests.filter(request=>request.search).length;
 for (const text of ['A','Aa','Aar']) {
   Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(billingSearch,text);
   billingSearch.dispatchEvent(new Event('input',{bubbles:true}));
   await new Promise(resolve=>setTimeout(resolve,45));
 }
 check(window.invoiceRequests.filter(request=>request.search).length===searchedBefore,'search waits for typing to stop');
 await wait(()=>window.invoiceRequests.some(request=>request.search==='aar'));
 check(window.invoiceRequests.filter(request=>request.search).length===searchedBefore+1,'only the latest query reaches the invoice API');
 root.render(<ResultEntry />);
 await wait(()=>document.querySelector('.result-queue .workspace-loading .workspace-spinner'));
 check(!document.body.textContent.includes('No reports waiting for results.'), 'Result Entry hides empty queue message while workspace loads');
 window.mockWorkspaceLoading = false;
 window.artifacts=[];
 for(const [name,value] of [['paragraph','<p><strong>Interpretation:</strong> Simple paragraph with preserved formatting.</p>'],['mixed-table',html]]) {
  for(const without of [false,true]) {
   window.renderReport(value,without);await wait(()=>document.querySelector('.report-stack'));
   await new Promise(r=>setTimeout(r,100)); const stack=document.querySelector('.report-stack');
   await waitForReportPages(stack);
   const pages=stack.querySelectorAll('.report-paper');
   if(name==='mixed-table') {
    check(pages.length>1,'multipage table');
    const rows=[...stack.querySelectorAll('.interpretation-content tbody tr')];
    check(rows.length===80,'no missing or duplicate table rows: '+rows.length);
    check([...stack.querySelectorAll('.interpretation-content table')].every(t=>t.querySelector('thead')),'repeated headers');
   }
   check(!stack.querySelector('button,.interpretation-toolbar'),'no editor in PDF');
   const blob=await createReportPdf(stack);
   const buffer=new Uint8Array(await blob.arrayBuffer());
   let binary='';for(let i=0;i<buffer.length;i+=8192)binary+=String.fromCharCode(...buffer.subarray(i,i+8192));
   window.artifacts.push({name:name+(without?'-without-letterhead':'-with-letterhead'),pdf:btoa(binary),pages:pages.length});
  }
 }
 window.result='passed';
}
run().catch(e=>window.result=e.stack);
` }, bundle:true, write:false, outdir:'browser-test', external:['/fonts/*'], define:{'import.meta.env.BASE_URL':'"/"'}, plugins:[{name:'fixture',setup(builder){
 builder.onResolve({filter:/\/(AppContext|api)$/},args=>({path:args.path,namespace:'mock'}));
 builder.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`export const useApp=()=>({currentUser:{role:'pathologist',laboratory:{id:'fixture-lab'}},testGroups:[],syncSavedReport:()=>{},workspaceLoading:Boolean(window.mockWorkspaceLoading),finalReports:[],reportPage:1,reportPages:1,setReportPage:()=>{},openReport:()=>{},collectPayment:()=>{},openInvoice:()=>{},data:{patients:[{id:'SYN-ONLY',name:'Synthetic Sample',age:35,gender:'Male'}],reports:[{id:'pending-1',backendId:'pending-1',number:'SYN-1',patientId:'SYN-ONLY',status:'Draft',tests:[{name:'Test',value:''}]}]}});export const api={reportFormulaPreviews:async()=>({}),recordPayment:async()=>{throw Error("Fixture payment rejected")},getInvoices:async params=>{(window.invoiceRequests??=[]).push(params);if(params.dueOnly && !window.releasedInvoices) await new Promise(resolve=>window.releaseInvoices=()=>{window.releasedInvoices=true;resolve()});return Object.assign([{_id:'invoice-1',invoiceNumber:'SKDC/INV/FIXTURE',issuedAt:'2026-12-29T06:00:00.000Z',reportId:{_id:'pending-1',reportNumber:'SYN-1'},patientId:{_id:'patient-1',name:'Synthetic Sample'},total:500,discount:0,paid:0,balance:500,status:'Pending'}],{pagination:{pages:1,total:1}})},getReport:()=>new Promise(()=>{}),getReportLayout:async()=>({layout:window.savedReportLayout??null}),updateReportLayout:async layout=>({layout:window.savedReportLayout=layout}),getCatalogueTest:async id=>({id,name:'Synthetic investigation',interpretations:[]}),updateCatalogueTest:async(id,payload)=>{window.savedCatalogueDefault=payload;return {id,...payload};}};`}));
}}] });
const files=new Map(bundle.outputFiles.map(f=>[f.path.split('.').pop(),f.contents]));
const assets = new Map(await Promise.all(['skdc-report-letterhead.jpeg','fonts/PlayfairDisplay-VariableFont_wght.ttf','signature.jpg.jpeg'].map(async p=>['/'+p,await readFile('public/'+p)])));
const server=createServer((req,res)=>{
 const ext=req.url.split('.').pop();res.setHeader('Content-Type',({js:'application/javascript',css:'text/css',ttf:'font/ttf',jpeg:'image/jpeg'})[ext]||'text/html');
 res.end(assets.get(req.url)||files.get(ext)||'<!doctype html><link rel="stylesheet" href="/test.css"><div id="app"></div><script src="/test.js"></script>');
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const profile=await mkdtemp(join(tmpdir(),'interpretation-browser-'));
const chrome=spawn(process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--disable-background-networking','--no-first-run','--user-data-dir='+profile,'--remote-debugging-pipe','about:blank'],{windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
let seq=0,buffer='';const pending=new Map();
chrome.stdio[4].on('data',chunk=>{const parts=(buffer+chunk).split('\0');buffer=parts.pop();for(const part of parts){const response=JSON.parse(part);pending.get(response.id)?.(response);pending.delete(response.id);}});
function send(method,params={},sessionId){const id=++seq;return new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(Error(method+' timeout')),30000);pending.set(id,msg=>{clearTimeout(timeout);msg.error?reject(Error(msg.error.message)):resolve(msg.result)});chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');});}
try {
 const {targetId}=await send('Target.createTarget',{url:'about:blank'});const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});const call=(method,params)=>send(method,params,sessionId);
 await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});
 let result;
 for(let i=0;i<600&&!result;i++){
   await new Promise(r=>setTimeout(r,150));
   const printPages=(await call('Runtime.evaluate',{expression:'window.layoutPrintPages'})).result.value;
   if(printPages){
     const printed=await call('Page.printToPDF',{preferCSSPageSize:true,printBackground:true});
     assert.equal(Buffer.from(printed.data,'base64').toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,printPages);
     await call('Runtime.evaluate',{expression:'window.layoutPrintPages=0'});
   }
   const tabReady=(await call('Runtime.evaluate',{expression:'window.tabCheck'})).result.value;
   if(tabReady==='ready'){
     await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,nativeVirtualKeyCode:9});
     await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9,nativeVirtualKeyCode:9});
     const forward=(await call('Runtime.evaluate',{expression:'document.activeElement?.dataset?.reportItemId || document.activeElement?.tagName'})).result.value;
     await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',modifiers:8,windowsVirtualKeyCode:9,nativeVirtualKeyCode:9});
     await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',modifiers:8,windowsVirtualKeyCode:9,nativeVirtualKeyCode:9});
     const backward=(await call('Runtime.evaluate',{expression:'document.activeElement?.dataset?.reportItemId || document.activeElement?.tagName'})).result.value;
     await call('Runtime.evaluate',{expression:`window.tabTargets=${JSON.stringify({forward,backward})};window.tabCheck='done';`});
   }
   result=(await call('Runtime.evaluate',{expression:'window.result'})).result.value;
 }
 assert.equal(result,'passed');
 console.log('Synthetic LFT baseline:', (await call('Runtime.evaluate',{expression:'window.lftBaseline',returnByValue:true})).result.value);
 const artifacts=(await call('Runtime.evaluate',{expression:'window.artifacts',returnByValue:true})).result.value;
 await mkdir('tmp/interpretations',{recursive:true});
 for(const artifact of artifacts) {await writeFile('tmp/interpretations/'+artifact.name+'.pdf',Buffer.from(artifact.pdf,'base64'));console.log(artifact.name+': '+artifact.pages+' pages');}
 await call('Emulation.setDeviceMetricsOverride',{width:1000,height:1450,deviceScaleFactor:1,mobile:false});
 const screenshot=await call('Page.captureScreenshot',{format:'png'});await writeFile('tmp/interpretations/mixed-without-letterhead.png',Buffer.from(screenshot.data,'base64'));
 console.log('Passed editor, table commands, source editing, Test Edit, Result Entry preview, explicit review, XSS and 4 PDF samples.');
} finally { server.close();await send('Browser.close').catch(()=>chrome.kill());await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300}); }
