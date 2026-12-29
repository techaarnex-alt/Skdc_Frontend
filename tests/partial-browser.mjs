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
    import Billing from './src/components/billing/Billing';
    import BusinessReport from './src/components/business/BusinessReport';
    import TestCatalogue from './src/components/catalogue/TestCatalogue';
    import { api as catalogueApi, session } from './src/api.js';
    import { api as fixtures } from './src/api';
    import './src/components/results/ResultEntry.css';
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
      for(let i=0;i<240;i++){ if(predicate()) return; await new Promise(resolve=>setTimeout(resolve,25)); }
      throw Error('Timed out: '+predicate);
    };
    const check = (ok, label) => { if(!ok) throw Error(label); };
    async function run(){
      history.replaceState(null,'','/test-catalogue');
      // Exercise the real URL builder and response parser against the local fixture.
      session.request=(url,options)=>fetch(url,options);
      fixtures.getCatalogueCategories=catalogueApi.getCatalogueCategories;
      fixtures.getCatalogueTests=catalogueApi.getCatalogueTests;
      root.render(<React.StrictMode><TestCatalogue /></React.StrictMode>);
      await wait(()=>find('[title="Next page"]'));
      find('[title="Next page"]').click();
      await wait(()=>find('.catalogue-pagination-info').textContent.includes('26'));
      const search=find('.catalogue-search-input');
      for(const value of ['c','cb','cbc']){
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(search,value);
        search.dispatchEvent(new Event('input',{bubbles:true}));
        await new Promise(resolve=>setTimeout(resolve,20));
      }
      await wait(()=>find('.catalogue-pagination-info').textContent.includes('42 tests'));
      document.querySelectorAll('.category-nav-tab')[1].click();
      await wait(()=>find('.category-nav-tab.active .category-nav-label')?.textContent==='Haematology');
      await new Promise(resolve=>setTimeout(resolve,400));
      check(search.value==='', 'category change clears search');
      history.replaceState(null,'','/');
      for (const width of [1180, 820, 360]) {
        root.render(<div style={{width}}><BusinessReport /></div>);
        await wait(()=>find('.business-tabs') && find('.business-container').offsetWidth===width);
        const tabs = find('.business-tabs');
        const label = find('.business-page-head .eyebrow').getBoundingClientRect();
        const heading = find('.business-page-head h1').getBoundingClientRect();
        check(heading.top >= label.bottom && Math.abs(heading.left-label.left)<1,'business heading below label at '+width);
        const filters = find('.business-filter-bar');
        check(tabs.children.length===10 && tabs.scrollWidth<=tabs.clientWidth &&
          filters.scrollWidth<=filters.clientWidth,'compact business controls at '+width);
        if(width===1180) check(filters.offsetHeight<90 && tabs.offsetHeight<85,'compact desktop toolbar');
        tabs.children[1].click();
        await wait(()=>tabs.children[1].classList.contains('active'));
        tabs.children[2].click();
        await wait(()=>find('.business-mode-grid'));
        const grid = find('.business-mode-grid');
        const cards = [...grid.children];
        const columns = width > 800 ? 4 : 2;
        check(cards.length===8 && cards.filter(card=>card.offsetTop===cards[0].offsetTop).length===columns &&
          cards.every(card=>card.scrollWidth<=card.clientWidth && Math.abs(card.offsetWidth-grid.clientWidth/columns)<10),
          'full width payment cards at '+width);
        check(grid.querySelectorAll('.has-payments').length===1 && cards[0].querySelector('small').textContent==='1 transaction',
          'payment mode activity and count');
      }
      const bills = [100,40,0].map((paid,i)=>({id:'bill'+i,number:'INV-'+i,patientId:patient.id,fee:100,paid}));
      const renderBills = () => root.render(<Billing reports={[...bills]} patients={[patient]}
        onCollect={(bill,payment)=>{bill.paid=payment.received;renderBills();}} />);
      const pending = () => find('.billing-receipt-patient-select');
      renderBills();
      await wait(()=>pending());
      check(pending().options.length===2 && pending().value==='bill1' &&
        pending().selectedOptions[0].textContent.includes('60.00'),'only unpaid and partially paid bills');
      find('.billing-receipt-card button[type=submit]').click();
      await wait(()=>find('.billing-collected-banner'));
      check(!pending().querySelector('option[value="bill1"]') && pending().value==='', 'remove completed bill');
      bills[2].discount=100;
      renderBills();
      await wait(()=>pending().disabled);
      check(!find('.billing-receipt-card button[type=submit]') &&
        document.querySelectorAll('.billing-table tbody tr').length===3,'empty dues preserve register');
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
      const final = {...report,status:'Final',reportedOn:'18/12/2026',finalisedAt:'2026-12-18T05:57:00Z',
        isPartial:true,finalResultIds:report.tests.slice(0,5).map(row=>row.reportItemId)};
      root.render(<ReportDocument report={final} patient={patient} />);
      await wait(()=>find('[data-pagination-state=ready]'));
      const tag = find('.lab-results thead tr').getBoundingClientRect();
      const reportedDate = () => find('.lab-patient > div:last-child .lab-field:nth-child(2) > span:last-child').textContent;
      check(reportedDate()==='18-12-2026','date without finalisation time');
      check((find('.lab-title') || find('.lab-patient')).getBoundingClientRect().bottom <= tag.top &&
        tag.bottom <= find('.lab-results th').getBoundingClientRect().top, 'department between patient header and column headers');
      check(document.querySelectorAll('tr[data-report-item-id]').length===5 && document.querySelectorAll('.report-paper').length===1,'pagination');
      check((!find('.lab-title') || find('.lab-title').innerText.includes('PARTIAL LABORATORY RESULT')) &&
        !find('.lab-end') && !document.body.innerText.includes('Panel B'),'partial publication and end marker');
      const pdf = await createReportPdf(find('.report-stack'));
      check(find('.lab-incharge') && find('.lab-doctor img') && !find('.lab-end'), 'partial report footer');
      check(find('.lab-doctor img').src.endsWith('/signature.jpg.jpeg') && find('.lab-doctor img').naturalWidth > 0, 'signature image loaded');
      check(document.fonts.check('14px "Playfair Display"') && find('.lab-code svg rect'), 'local font and barcode');
      const rawPdf = await pdf.text();
      const box = rawPdf.split('/MediaBox [')[1].split(']')[0].split(' ').map(Number);
      check(Math.abs(box[2]-595.28)<0.01 && Math.abs(box[3]-841.89)<0.01,'A4 download');
      const normal = {...report,status:'Final',tests:[{name:'Normal',value:'3',range:'1-5',method:'Synthetic method'}]};
      root.render(<ReportDocument report={{...normal, reportedOn:'18-12-2026, 11:27'}} patient={patient} />);
      await wait(()=>find('.lab-end') && find('[data-pagination-state=ready]'));
      check(reportedDate()==='18-12-2026','remove embedded time');
      check(!find('.lab-abnormal') && find('.lab-results small'), 'normal method');
      const long = {...patient, name:'Long Name '.repeat(7), address:'Building 123 Road '.repeat(7)};
      const many = {...normal,tests:Array.from({length:13},(_,i)=>({
        name:'Analyte '+i, value:i?'0':'6', range:i===2?'First line\\nSecond line':'1-5',
        interpretation:i===3?'Example interpretation '.repeat(60):'', reportItemId:'test'+i
      }))};
      for(const without of [true,false]){
        root.render(<ReportDocument report={many} patient={long} withoutLetterhead={without} />);
        await wait(()=>find('.lab-interpretation') && !!find('.lab-art')!==without && find('[data-pagination-state=ready]'));
        const pages=[...document.querySelectorAll('.report-page')];
        check(pages.length>1 && pages.every(p=>p.querySelector('.lab-patient') &&
          p.querySelector('.lab-body').getBoundingClientRect().bottom < p.querySelector('.lab-signatures').getBoundingClientRect().top &&
          p.querySelectorAll('[data-report-item-id]').length<=15), 'pagination and signatures');
        check(document.querySelectorAll('[data-report-item-id]').length===13 && document.querySelectorAll('.lab-end').length===1,'all tests');
        const abnormal = [...document.querySelectorAll('.lab-abnormal td:nth-child(2)')];
        check(abnormal[0].textContent==='6' && abnormal[1].textContent==='0' &&
          abnormal.every(cell=>getComputedStyle(cell.querySelector('span')).fontWeight==='700'),
          'bold abnormal values without HIGH or LOW labels');
        check(document.body.innerText.includes('Second line'), 'multiline range');
        check(getComputedStyle(find('.lab-results thead td')).fontSize===(without?'10.5px':'11px'),'department font');
        window.printPages = pages.length;
        await wait(()=>!window.printPages);
        if(without) check((await createReportPdf(find('.report-stack'))).size>5000,'plain PDF');
      }
      check(pdf.size>5000 && (await pdf.slice(0,5).text())==='%PDF-', 'PDF capture');
      const narrative = 'Sample line of narrative text.\\n'.repeat(110);
      root.render(<ReportDocument patient={patient} report={{...normal,tests:[
        {name:'Extended',value:narrative,testType:'document',category:'A'},
        {name:'Second',value:'1',category:'B'}
      ]}} />);
      await wait(()=>find('.lab-note') && find('[data-pagination-state=ready]'));
      check([...document.querySelectorAll('.lab-note')].map(row=>row.textContent).join('')===narrative &&
        document.querySelectorAll('.lab-end').length===2,'oversized narrative and end per department');
      const note = {name:'General Blood Picture', reportItemId:'picture', bookedServiceId:'a',
        inputType:'text', optional:true, value:'First observation\\nSecond observation'};
      const mixed = {...report,tests:[note,report.tests[0]]};
      root.render(<ResultForm key="text" report={mixed} patient={patient} onFinalise={()=>{}} />);
      await wait(()=>[...document.querySelectorAll('.result-interpretation-card button')].find(button=>button.textContent==='Edit Interpretation'));
      [...document.querySelectorAll('.result-interpretation-card button')].find(button=>button.textContent==='Edit Interpretation').click();
      await wait(()=>find('.result-interpretation-card .tiptap'));
      const cell=find('.result-interpretation-card');
      check([...cell.querySelectorAll('.tiptap p')].map(p=>p.textContent).join('\\n')===note.value &&
        !cell.closest('tr') && !cell.querySelector('input[placeholder="Unit"],input[placeholder="Reference range"]') &&
        find('input[placeholder="Unit"]'),'one interpretation editor, ordinary units preserved');
      const visibility=cell.querySelector('.result-interpretation-visibility input[type=checkbox]');
      visibility.click();
      await wait(()=>!visibility.checked);
      check([...cell.querySelectorAll('.tiptap p')].map(p=>p.textContent).join('\\n')===note.value,'hide keeps text');
      root.render(<ReportDocument report={mixed} patient={patient}/>);
      await wait(()=>find('.lab-text-remark') && find('[data-pagination-state=ready]'));
      check(find('.lab-text-remark .interpretation-content').textContent===note.value,'text below parameters');
      check(getComputedStyle(find('.lab-text-remark .interpretation-content')).fontWeight==='400','interpretation preserves normal body weight');
      root.render(<ReportDocument report={{...mixed,tests:[{...note,showTextRemark:false},report.tests[0]]}} patient={patient}/>);
      await wait(()=>!find('.lab-text-remark') && find('[data-pagination-state=ready]'));
      check(!document.body.innerText.includes('First observation'),'hidden text absent');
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
  external:["/fonts/*"], bundle:true, write:false, outdir:'browser-test', define:{'import.meta.env.BASE_URL':'"/"', 'import.meta.env.VITE_API_BASE_URL':'"/api/v1"'},
  plugins:[{name:'fixtures',setup(builder){
    builder.onResolve({filter:/\/(AppContext|api)$/}, args=>({path:args.path.split('/').pop(),namespace:'mock'}));
    builder.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`
      const state={currentUser:{role:'pathologist'},testGroups:[],syncSavedReport:()=>{},finalise:(...args)=>window.calls.push(args)};
      export const useApp=()=>state;
      export const api={
        getBusinessReport:async()=>({invoices:[],overview:{},charts:{revenueTrend:[]},
        transactions:{rows:[]},paymentModes:[{method:'Cash',count:1,amount:12345678.90}]}),
        getReport:async()=>{window.reads=(window.reads||0)+1;return {...window.draft,status:"Final"}},applyApprovedFormulas:async()=>{window.writes=true;return {version:2}},reportFormulaPreviews:async()=>({r0:{pendingAssignment:true}})};
    `}));
  }}],
});
const files = new Map(outputFiles.map(f=>[f.path.split('.').pop(),f.contents]));
files.set('css',Buffer.concat([files.get('css'),await readFile('src/styles.css'),await readFile('src/demo-theme.css')]));
const logo = await readFile('public/skdc-report-letterhead.jpeg');
files.set('ttf',await readFile('public/fonts/PlayfairDisplay-VariableFont_wght.ttf'));
const signature = await readFile('public/signature.jpg.jpeg');
const catalogueReads = [];
const server = createServer((req,res)=>{
  if (req.url.startsWith('/api/v1/test-catalogue/')) {
    const path = req.url.slice('/api/v1/test-catalogue/'.length);
    catalogueReads.push(path);
    res.setHeader('Content-Type','application/json');
    const total = path.includes('search=cbc') ? 42 : 50;
    return res.end(JSON.stringify({data:path==='categories' ? {categories:[],totals:{}} :
      {tests:[],pagination:{total,pages:2}}}));
  }
  const ext=req.url.split('.').pop();
  res.setHeader('Content-Type',({ttf:'font/ttf',png:'image/png',js:'application/javascript',css:'text/css',jpg:'image/jpeg',jpeg:'image/jpeg'})[ext]||'text/html');
  if (req.url === '/signature.jpg.jpeg') return res.end(signature);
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
  for(let i=0;i<300 && !result;i++){
    await new Promise(resolve=>setTimeout(resolve,150));
    const expected=(await call('Runtime.evaluate',{expression:'window.printPages'})).result.value;
    if(expected){
      const printed=await call('Page.printToPDF',{preferCSSPageSize:true,printBackground:true});
      assert.equal(Buffer.from(printed.data,'base64').toString('latin1').match(/\/Type\s*\/Page\b/g)?.length,expected);
      await call('Runtime.evaluate',{expression:'window.printPages=0'});
    }
    result=(await call('Runtime.evaluate',{expression:'window.result'})).result.value;
  }
  assert.equal(result,'passed');
  assert.deepEqual(catalogueReads.slice(0,2).sort(),['categories','categories/All/tests?page=1&limit=25']);
  assert.deepEqual(catalogueReads.slice(2),[
    'categories/All/tests?page=2&limit=25',
    'categories/All/tests?page=1&limit=25&search=cbc',
    'categories/Haematology/tests?page=1&limit=25',
  ]);
  console.log('Catalogue HTTP requests verified',catalogueReads);
  const print=await call('Page.printToPDF',{preferCSSPageSize:true,printBackground:true});
  const pdf=Buffer.from(print.data,'base64').toString('latin1');
  assert.equal(pdf.match(/\/Type\s*\/Page\b/g)?.length,1);
  console.log('Passed cancellation, confirmation, 5/20 preview, PDF export, A4 Chrome print in both modes, extended narrative and 20-row reopen, Widal entry, edit and report PDF');
} finally {
  server.close();
  await send('Browser.close').catch(()=>chrome.kill());
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:300});
}
