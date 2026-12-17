// Run after building .partial-build. Uses the sibling backend's isolated MongoDB fixture.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import fixture from '../../Skdc_Backend/tests/authFixture.js';
const require = createRequire(new URL('../../Skdc_Backend/package.json', import.meta.url));
const express = require('express');
const jwt = require('jsonwebtoken');

await fixture(async ({ app, credentials, Session, user }) => {
  user.role = 'pathologist';
  await user.save();
  process.env.REPORT_FINALISE_HASH = require('bcryptjs').hashSync('synthetic', 4);
  const Report = require('./src/models/Report');
  const widal = await Report.create({
    laboratoryId:user.laboratoryId, patientId:user._id, reportNumber:'SYN-WIDAL',
    patientSnapshot:{ name:'Synthetic', patientNumber:'TEST-01', age:30, gender:'Female' },
    bookedServices:[{ serviceId:'w', bookableTestId:'widal', name:'Widal Test', rateSnapshot:0 }],
    items:['O (TO)','H (TH)','A, H (AH)','B, H (BH)'].map(suffix => ({
      bookedServiceId:'w', testNameSnapshot:'Widal Salmonella typhi ' + suffix, inputType:'numeric'
    }))
  });
  const host = express();
  let logins = 0, refreshes = 0, activities = 0, expired = 0;
  const seen = new Set();
  const stale = new Set();
  let delayEditor = false;
  host.use((req, res, next) => {
    if (delayEditor && req.url === '/api/v1/reports/' + widal.id) {
      delayEditor = false;
      return setTimeout(next, 600);
    }
    if (req.url === '/api/v1/auth/login') logins++;
    if (req.url === '/api/v1/auth/refresh') refreshes++;
    if (req.url === '/api/v1/auth/activity') activities++;
    const bearer = req.headers.authorization;
    if (bearer) seen.add(bearer);
    if (stale.has(bearer)) {
      expired++;
      const { id, sid } = jwt.decode(bearer.slice(7));
      req.headers.authorization = 'Bearer ' + jwt.sign({ id, sid }, process.env.JWT_SECRET, { expiresIn: -1 });
    }
    next();
  });
  host.use(express.static('.partial-build'));
  host.get('/reports', (req, res) => res.sendFile('index.html', {root:'.partial-build'}));
  host.use(app);
  const server = host.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  require('./src/config/env').CLIENT_URL.push(origin);
  const profile=await mkdtemp(join(tmpdir(),'auth-test-'));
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
  async function tab() {
    const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
    const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
    const call = (method, params) => send(method, params, sessionId);
    const evaluate = async expression => {
      const { result, exceptionDetails } = await call('Runtime.evaluate', { expression, returnByValue: true });
      if (exceptionDetails) throw Error(exceptionDetails.text);
      return result.value;
    };
    await call('Network.enable');
    await call('Network.setBlockedURLs', { urls: ['https://*'] });
    await call('Page.navigate', { url: origin });
    return { call, evaluate, async wait(selector) {
      for (let i = 0; i < 120; i++) {
        if (await evaluate('!!document.querySelector(' + JSON.stringify(selector) + ')')) return;
        await delay(80);
      }
      throw Error('Timeout: ' + selector + ' ' + await evaluate('document.body.innerText.slice(0,120)'));
    }};
  }

  try {
    const a = await tab();
    const login = async () => {
      await a.wait('[name=password]');
      await a.evaluate('document.querySelector("[name=username]").value="sessiontest";' +
        'document.querySelector("[name=password]").value=' + JSON.stringify(credentials.password) +
        ';document.querySelector("[name=password]").form.requestSubmit()');
      await a.wait('.sidebar-footer');
    };
    await login();
    assert.equal(await a.evaluate('document.cookie.includes("skdc-refresh") || !!localStorage.getItem("skdc-token") || !!sessionStorage.getItem("skdc-token")'), false);
    await a.call('Page.reload');
    await delay(350);
    await a.wait('.sidebar-footer');
    const b = await tab();
    await b.wait('.sidebar-footer');
    await delay(400);
    assert.equal(logins, 1);
    assert.equal(refreshes, 2);
    assert.equal(activities, 0);
    await b.evaluate('document.querySelectorAll(".sidebar-nav button")[9].click()');
    await b.wait('.profile-edit-btn');
    await b.evaluate('document.querySelector(".profile-edit-btn").click()');
    await b.wait('#profile-name');
    await b.evaluate('document.querySelector("#profile-name").focus()');
    for (const value of seen) stale.add(value);
    await Promise.all([
      a.evaluate('document.querySelectorAll(".sidebar-nav button")[1].click()'),
      b.call('Input.insertText', { text: 'Draft' }),
    ]);
    await delay(1500);
    assert.ok(activities > 0 && expired >= 2);
    assert.equal(refreshes, 3, 'only one rotation across both tabs for the expired bearer');
    assert.match(await b.evaluate('document.querySelector("#profile-name").value'), /Draft/);
    await a.evaluate('document.querySelectorAll(".sidebar-nav button")[4].click()');
    await a.wait('[title="Enter results"]');
    await a.evaluate('document.querySelector("[title^=Enter]").click()');
    await a.wait('.widal-entry select');
    await a.evaluate(`document.querySelectorAll('.widal-entry select').forEach((el,i)=>{
      el.value=i===24?'Negative':i%2?'-':'+';
      el.dispatchEvent(new Event('change',{bubbles:true}));
    })`);
    await a.wait('.result-entry-container button[type=submit]:enabled');
    await a.evaluate('document.querySelector(".result-entry-container button[type=submit]").click()');
    await a.wait('#finalise-password');
    await a.evaluate('document.querySelector("#finalise-password").value="synthetic";document.querySelector(".finalise-dialog-confirm").click()');
    await a.wait('.widal-print');
    await a.evaluate('document.querySelector(".preview-head button").click()');
    await a.wait('.report-edit-btn');
    assert.ok(await a.evaluate(`[...document.querySelectorAll('.reports-container .report-actions-cell')].every(cell =>
      getComputedStyle(cell).display === 'table-cell' &&
      cell.getBoundingClientRect().bottom === cell.previousElementSibling.getBoundingClientRect().bottom)`),
      'Actions and Status share the same row border');
    delayEditor = true;
    await a.evaluate('document.querySelector(".report-edit-btn").click()');
    await a.wait('.report-editor-loader span');
    assert.ok(await a.evaluate(`(() => {
      const spinner = document.querySelector('.report-editor-loader span');
      const box = spinner.getBoundingClientRect();
      return Math.abs(box.x + box.width/2 - innerWidth/2) < 2 &&
        Math.abs(box.y + box.height/2 - innerHeight/2) < 2 &&
        getComputedStyle(spinner).animationName !== 'none' &&
        getComputedStyle(spinner.parentElement).backgroundColor === 'rgba(0, 0, 0, 0)' &&
        getComputedStyle(spinner.parentElement).boxShadow === 'none';
    })()`));
    await a.wait('.report-editor-toolbar button');
    assert.ok(await a.evaluate('!document.querySelector(".report-editor-loader")'));
    await a.evaluate('document.querySelector(".report-editor-toolbar button").click()');
    await a.evaluate('document.querySelector("[title^=Preview]").click()');
    await a.wait('.widal-print');
    await a.evaluate('localStorage.removeItem("skdc-pathology-workflow-v1")');
    await a.call('Page.reload');
    await delay(400);
    await a.wait('.reports-container [title^=Preview]');
    assert.equal((await Report.findById(widal.id)).status, 'Final');
    await a.evaluate('document.querySelector("[title^=Preview]").click()');
    await a.wait('.widal-print');
    assert.equal(await a.evaluate('document.querySelector(".widal-summary").textContent'), 'RESULT: NEGATIVE');
    console.log('Passed Widal entry, finalise, edit/close, preview, reload without cache and preview again');
    await a.evaluate('document.querySelector(".sidebar-footer button").click()');
    await Promise.all([a.wait('[name=password]'), b.wait('[name=password]')]);
    await delay(200);
    assert.equal(await Session.countDocuments({ revokedAt: null }), 0);
    await login();
    await b.wait('.sidebar-footer');
    await Session.updateMany({ revokedAt: null }, { idleUntil: new Date(0) });
    await a.evaluate('document.querySelectorAll(".sidebar-nav button")[1].click()');
    await Promise.all([a.wait('[name=password]'), b.wait('[name=password]')]);
    console.log('Passed Chrome login, reload, two tabs, concurrent refresh, draft retention, activity, logout and idle expiry');
  } finally {
    server.close();
    await send('Browser.close').catch(() => chrome.kill());
    await rm(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
  }
});
