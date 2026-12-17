import test from 'node:test';
import assert from 'node:assert/strict';
import { createAuthSession } from '../src/authSession.js';

const response = (status, code) => Response.json({ error: { code } }, { status });
function setup(t) {
  const events = new EventTarget();
  const storage = new Map();
  const mock = { getItem: k => storage.get(k) ?? null, removeItem: k => storage.delete(k), setItem: (k,v) => storage.set(k,v) };
  let session;
  t.after(() => session?.invalidate());
  const globals = { window: events, document: { hidden: false }, BroadcastChannel: undefined,
    localStorage: mock, sessionStorage: mock };
  for (const [key, value] of Object.entries(globals)) {
    const before = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => before ? Object.defineProperty(globalThis, key, before) : delete globalThis[key]);
  }
  const parse = async res => {
    if (!res.ok) throw Object.assign(Error('Request failed'), { status: res.status });
    return res.json();
  };
  session = createAuthSession('/api/v1', parse);
  const credentials = token => Response.json({
    sessionId: 'test-session', user: { id: 'user' }, token,
    serverTime: Date.now(), idleUntil: Date.now() + 1800000, expiresAt: Date.now() + 604800000,
  });
  return { session, credentials, events, storage };
}

test('parallel expiry retries once, preserves JSON, and excludes permission and application failures', async t => {
  const { session, credentials } = setup(t);
  let rotations = 0, calls = 0;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/login')) return credentials('original');
    if (url.endsWith('/refresh')) {
      rotations++;
      assert.equal(options.credentials, 'include');
      return credentials('fresh');
    }
    calls++;
    if (url === '/restricted') return response(403, 'FORBIDDEN');
    if (url === '/business') return response(401, 'OTHER');
    if (url === '/persistent') return response(401, 'ACCESS_INVALID');
    assert.equal(options.body, '{"value":1}');
    assert.equal(options.credentials, 'omit');
    return options.headers.Authorization === 'Bearer fresh' ? response(200) : response(401, 'ACCESS_EXPIRED');
  });
  await session.login({});
  const requests = Array.from({ length: 10 }, () => session.request('/protected', { method: 'POST', body: '{"value":1}' }));
  assert.ok((await Promise.all(requests)).every(r => r.ok));
  assert.equal(calls, 20);
  assert.equal(rotations, 1);
  assert.equal((await session.request('/restricted')).status, 403);
  assert.equal((await session.request('/business')).status, 401);
  assert.equal(rotations, 1);
  assert.equal((await session.request('/persistent')).status, 401);
  assert.equal(rotations, 2);
  assert.equal(calls, 24);
});

test('transient refresh failure preserves session, logout retries on reconnect', async t => {
  const { session, credentials, storage, events } = setup(t);
  let online = false, ended = 0;
  session.watch(() => ended++);
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    if (url.endsWith('/login')) return credentials('old');
    if (url.endsWith('/refresh')) return online ? credentials('renewed') : response(503);
    if (url.endsWith('/logout')) {
      if (!online) throw Error('offline');
      return response(200);
    }
    return options.headers.Authorization === 'Bearer renewed' ? response(200) : response(401, 'ACCESS_EXPIRED');
  });
  await session.login({});
  await assert.rejects(session.request('/protected'), { status: 503 });
  assert.equal(ended, 0);
  online = true;
  assert.ok((await session.request('/protected')).ok);
  online = false;
  await assert.rejects(session.logout(), /offline/);
  assert.equal(ended, 1);
  assert.ok(storage.has('skdc-pending-logout'));
  online = true;
  events.dispatchEvent(new Event('online'));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(storage.has('skdc-pending-logout'), false);
});

test('idle timer signs out after 30 minutes and polling does not extend it', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now: 1000000000 });
  const { session, credentials } = setup(t);
  let ended = 0;
  session.watch(() => ended++);
  t.mock.method(globalThis, 'fetch', async url => url.endsWith('/login') ? credentials('token') : response(200));
  await session.login({});
  t.mock.timers.tick(1799999);
  await session.request('/poll');
  assert.equal(ended, 0);
  t.mock.timers.tick(1);
  assert.equal(ended, 1);
  await assert.rejects(session.request('/protected'), { status: 401 });
});
