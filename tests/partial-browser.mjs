// Run from the frontend directory. No application API or database is used.
import { build } from 'esbuild';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const { outputFiles } = await build({
  stdin: { loader: 'jsx', resolveDir: process.cwd(), contents: `
    import React from 'react';
    import { createRoot } from 'react-dom/client';
    import EditReportModal from './src/components/reports/EditReportModal';
    import ResultForm from './src/components/results/ResultForm';
    import ReportDocument from './src/components/reports/ReportDocument';
    import { createReportPdf } from './src/utils/reportPdf';
    const root = createRoot(document.querySelector('#app'));
    const report = { id:'example', number:'SYN-1', status:'Draft', hasCustomItemOrder:true,
      bookedServices:[{serviceId:'a', name:'Panel A'}, {serviceId:'b',name:'Panel B'}],
      tests:Array.from({length:20}, (_,i)=>({reportItemId:'r'+i, name:'Test '+i,
        bookedServiceId:i<10?'a':'b', value:i<5?String(i):'', resultConfig:{control:'numeric'}})) };
    const patient = {name:'Synthetic', id:'SYN'};
    const calls = window.calls = [];
    const find = selector => document.querySelector(selector);
    const wait = async predicate => {
      for(let i=0;i<100;i++){ if(predicate()) return; await new Promise(resolve=>setTimeout(resolve,25)); }
      throw Error('Timed out: '+predicate);
    };
    const check = (ok, label) => { if(!ok) throw Error(label); };
    async function run(){
      root.render(<ResultForm report={report} patient={patient} onFinalise={(...args)=>calls.push(args)} />);
      await wait(()=>find('[role=switch]'));
      await wait(()=>find('[aria-label="Formula details"]'));
      check(find('input[data-report-item-id=r0]').closest('tr').textContent.includes('Manual'), 'formula preview keeps manual status');
      check(!find('input[data-report-item-id=r1]').closest('tr').textContent.includes('Manual'), 'no manual label on ordinary rows');
      const submit = find('button[type=submit]');
      check(!find('form').checkValidity(), 'incomplete normal submission');
      find('[role=switch]').click();
      submit.click();
      await wait(()=>find('dialog[open]'));
      check(document.querySelectorAll('.partial-warning li').length===15,'warning names');
      find('.finalise-dialog-cancel').click();
      await wait(()=>!find('dialog'));
      check(!calls.length && document.activeElement===submit && find('input[data-report-item-id=r0]').value==='0','cancel');
      submit.click();
      await wait(()=>find('dialog[open]'));
      check(!find('#finalise-reason') && document.activeElement===find('#finalise-password'),'password only');
      check(getComputedStyle(find('.finalise-password-star')).color==='rgb(220, 38, 38)','red password star');
      find('.finalise-dialog-confirm').click();
      await wait(()=>find('#password-error'));
      const password = find('#finalise-password');
      check(!calls.length && password.type==='password','missing password blocked');
      password.value='synthetic-password';
      find('.finalise-password-toggle').click();
      await wait(()=>password.type==='text');
      check(!calls.length && password.value==='synthetic-password','show password');
      find('.finalise-password-toggle').click();
      await wait(()=>password.type==='password');
      check(document.activeElement===password,'focus returns to password');
      password.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true,cancelable:true}));
      await wait(()=>calls.length);
      check(calls[0][4]==='synthetic-password','password passed separately');
      check(calls.length===1 && calls[0][2] && calls[0][3] && calls[0][0].tests.length===20,'confirmed payload');
      const final = {...report,status:'Final',isPartial:true,finalResultIds:report.tests.slice(0,5).map(row=>row.reportItemId)};
      root.render(<ReportDocument report={final} patient={patient} />);
      await wait(()=>find('[data-pagination-state=ready]'));
      const tag = find('.report-table thead .department').getBoundingClientRect();
      check(find('.report-title').getBoundingClientRect().bottom <= tag.top &&
        tag.bottom <= find('.report-table th').getBoundingClientRect().top, 'department between title and column headers');
      check(document.querySelectorAll('tr[data-report-item-id]').length===5 && document.querySelectorAll('.report-paper').length===1,'pagination');
      check(document.body.innerText.includes('Partial laboratory result') && !document.body.innerText.includes('Panel B'),'partial label');
      const pdf = await createReportPdf(find('.report-stack'));
      const checkedBy = find('.report-checked-by');
      check(checkedBy.textContent==='CHECKED BY' && getComputedStyle(checkedBy).color==='rgb(0, 0, 0)' &&
        checkedBy.getBoundingClientRect().right < find('.signature').getBoundingClientRect().left,'black checked by footer');
      check(pdf.size>5000 && (await pdf.slice(0,5).text())==='%PDF-', 'PDF capture');
      window.draft = {status:'Draft',version:2,bookedServices:report.bookedServices,items:report.tests.map(row=>({
        _id:row.reportItemId, testNameSnapshot:row.name, value:row.value, bookedServiceId:row.bookedServiceId,
      }))};
      root.render(<React.StrictMode><EditReportModal report={final} patient={patient} isOpen onClose={()=>{}} /></React.StrictMode>);
      await wait(()=>document.querySelectorAll('tr.result-row').length===20);
      check(window.reads===1,'read-only edit once');
      check(find('input[data-report-item-id=r0]').value==='0','reopen zero');
      const extra=find('input[data-report-item-id=r6]');
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(extra,'Negative');
      extra.dispatchEvent(new Event('input',{bubbles:true}));
      await new Promise(resolve=>setTimeout(resolve,30));
      find('[role=switch]').click();
      find('button[type=submit]').click();
      await wait(()=>find('dialog[open]'));
      check(document.querySelectorAll('.partial-warning li').length===14,'amendment warning');
      find('dialog').dispatchEvent(new Event('cancel',{cancelable:true}));
      await wait(()=>!find('dialog'));
      check(calls.length===1 && extra.value==='Negative','amendment cancel');
      const widal = { id:'widal', number:'SYN-2', status:'Draft',
        bookedServices:[{serviceId:'w', name:'Widal Test', categoryName:'Serology & Immunology'}],
        tests:['A, H (AH)','O (TO)','B, H (BH)','H (TH)'].map((suffix,i)=>({
          name:'Widal Salmonella typhi '+suffix, reportItemId:'w'+i, bookedServiceId:'w', value:''
        })) };
      root.render(<ResultForm key="widal" report={widal} patient={patient} onFinalise={(...args)=>calls.push(args)} />);
      const selects = () => [...document.querySelectorAll('.widal-entry select')];
      await wait(()=>selects().length===25);
      const choose = (el, val) => { el.value=val; el.dispatchEvent(new Event('change',{bubbles:true})); };
      choose(selects()[0], '+');
      find('button[type=submit]').click();
      await wait(()=>document.body.innerText.includes('Complete all Widal'));
      selects().forEach((el,i)=>choose(el, i===24?'Negative':i%2?'-':'+'));
      find('button[type=submit]').click();
      await wait(()=>find('dialog[open]'));
      find('#finalise-password').value='synthetic-password';
      find('.finalise-dialog-confirm').click();
      await wait(()=>calls.length===2);
      const saved = calls[1][0];
      check(saved.tests[1].widal.result==='Negative','result linked to TO');
      root.render(<EditReportModal report={saved} patient={patient} isOpen onClose={()=>{}} />);
      await wait(()=>find('.edit-report-table') && selects().length===25);
      check(selects()[1].value==='-' && selects()[24].value==='Negative','Widal edit selections');
      choose(selects()[1],'+');
      await wait(()=>selects()[1].value==='+');
      const published = {...saved,status:'Final',finalResultIds:saved.tests.map(t=>t.reportItemId)};
      window.draft = { status:'Draft', version:3, bookedServices:saved.bookedServices,
        items:saved.tests.map(t=>({ _id:t.reportItemId, testNameSnapshot:t.name,
          bookedServiceId:t.bookedServiceId, value:t.value, widal:t.widal })) };
      let editorClosed = false;
      root.render(<EditReportModal key="correction" report={published} patient={patient} isOpen onClose={()=>{editorClosed=true}} />);
      await wait(()=>find('.clinical-result-table') && selects().length===25);
      check(window.reads===2,"read-only Widal edit once");
      const close = find('button[aria-label="Close editor"]');
      const badge = find('.report-editor-status .status').getBoundingClientRect();
      const icon = close.getBoundingClientRect();
      check(close.querySelector('svg') && Math.abs(badge.right-icon.right)<1 && icon.bottom<badge.top &&
        getComputedStyle(close).backgroundColor==='rgb(227, 244, 241)', 'teal close icon above status');
      close.click();
      check(editorClosed && !window.writes, 'close without modifying report');
      check(selects().every((el,i)=>el.value===(i===24?'Negative':i%2?'-':'+')), 'Widal reopened values');
      root.render(<ReportDocument report={published} patient={patient} />);
      await wait(()=>find('.widal-print') && find('[data-pagination-state=ready]'));
      check(document.querySelectorAll('.widal-print [role=cell]').length===24 &&
        find('.widal-summary').textContent==='RESULT: NEGATIVE','Widal report table');
      const matrixPdf = await createReportPdf(find('.report-stack'));
      check(matrixPdf.size>5000, 'Widal PDF');
      window.result = 'passed';
    }
    window.onerror = msg=>{window.result=String(msg)};
    run().catch(e=>{window.result=e.stack});
  ` },
  bundle:true, write:false, outdir:'browser-test', define:{'import.meta.env.BASE_URL':'"/"'},
  plugins:[{name:'fixtures',setup(builder){
    builder.onResolve({filter:/\/(AppContext|api)$/}, args=>({path:args.path,namespace:'mock'}));
    builder.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`
      const state={currentUser:{role:'pathologist'},testGroups:[],syncSavedReport:()=>{},finalise:(...args)=>window.calls.push(args)};
      export const useApp=()=>state;
      export const api={getReport:async()=>{window.reads=(window.reads||0)+1;return {...window.draft,status:"Final"}},applyApprovedFormulas:async()=>{window.writes=true;return {version:2}},reportFormulaPreviews:async()=>({r0:{pendingAssignment:true}})};
    `}));
  }}],
});
const files = new Map(outputFiles.map(f=>[f.path.split('.').pop(),f.contents]));
const logo = await readFile('public/skdc-report-letterhead.jpeg');
const server = createServer((req,res)=>{
  const ext=req.url.split('.').pop();
  res.setHeader('Content-Type',({js:'application/javascript',css:'text/css',jpg:'image/jpeg',jpeg:'image/jpeg'})[ext]||'text/html');
  res.end(files.get(ext) || (['jpg','jpeg'].includes(ext)?logo:'<!doctype html><link rel="stylesheet" href="/test.css"><div id="app"></div><script src="/test.js"></script>'));
});
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const profile=await mkdtemp(join(tmpdir(),'partial-test-'));
const chrome=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  ['--headless=new','--disable-background-networking','--no-first-run','--user-data-dir='+profile,'--remote-debugging-pipe','about:blank'],
  {windowsHide:true,stdio:['ignore','ignore','ignore','pipe','pipe']});
let seq=0, buffer='';
const pending=new Map();
chrome.stdio[4].on('data',chunk=>{
  const parts=(buffer+chunk).split('\0');
  buffer=parts.pop();
  for(const part of parts){
    const response=JSON.parse(part);
    pending.get(response.id)?.(response);
    pending.delete(response.id);
  }
});
function send(method,params={},sessionId){
  const id=++seq;
  return new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>reject(Error(method+' timeout')),15000);
    pending.set(id,msg=>{clearTimeout(timeout);if(msg.error)reject(Error(msg.error.message));else resolve(msg.result)});
    chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0');
  });
}
try {
  const {targetId}=await send('Target.createTarget',{url:'about:blank'});
  const {sessionId}=await send('Target.attachToTarget',{targetId,flatten:true});
  const call=(method,params)=>send(method,params,sessionId);
  await call('Page.navigate',{url:'http://127.0.0.1:'+server.address().port});
  let result;
  for(let i=0;i<120 && !result;i++){
    await new Promise(resolve=>setTimeout(resolve,150));
    result=(await call('Runtime.evaluate',{expression:'window.result'})).result.value;
  }
  assert.equal(result,'passed');
  const print=await call('Page.printToPDF',{preferCSSPageSize:true,printBackground:true});
  const pdf=Buffer.from(print.data,'base64').toString('latin1');
  assert.equal(pdf.match(/\/Type\s*\/Page\b/g)?.length,1);
  console.log('Passed cancellation, confirmation, 5/20 preview, PDF export, one-page Chrome print and 20-row reopen, Widal entry, edit and report PDF');
} finally {
  server.close();
  await send('Browser.close').catch(()=>chrome.kill());
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300});
}
