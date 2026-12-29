// Only the session identifier and deadlines are shared in storage. Bearers stay in memory.
const key = 'skdc-auth-session';
const deadlineKey = 'skdc-auth-deadline';
const pendingLogout = 'skdc-pending-logout';
const events = ['pointerdown', 'keydown', 'input', 'wheel', 'touchstart'];
const activityInterval = 15_000;
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const invalid = () => Object.assign(new Error('Session expired'), { status: 401 });

export function createAuthSession(base, parse) {
  let sid = localStorage.getItem(key);
  let token, refreshing, expiryTimer, activityTimer, lastSent = 0;
  const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel(key) : null;
  const listeners = new Set();
  const current = id => Boolean(id && id === sid && id === localStorage.getItem(key));
  const exclusive = task => navigator.locks ? navigator.locks.request(key, task) : task();
  const authPost = (path, body, headers = {}) => fetch(base + '/auth/' + path, {
    method: 'POST', credentials: 'include', cache: 'no-store', signal: AbortSignal.timeout(15000),
    keepalive: path === 'logout',
    headers: { 'Content-Type': 'application/json', 'X-SKDC-CSRF': '1', ...headers },
    body: JSON.stringify(body || {}),
  });

  for (const storage of [localStorage, sessionStorage]) {
    for (const name of ['skdc-token', 'skdc-session', 'skdc-user']) storage.removeItem(name);
  }

  function end(id) {
    if (!id || id !== sid) return;
    clearTimeout(expiryTimer);
    clearTimeout(activityTimer);
    activityTimer = undefined;
    lastSent = 0;
    token = sid = null;
    if (localStorage.getItem(key) === id) {
      localStorage.removeItem(deadlineKey);
      localStorage.removeItem(key);
    }
    sessionStorage.removeItem('skdc-user');
    listeners.forEach(fn => fn());
  }

  function schedule() {
    clearTimeout(expiryTimer);
    if (!current(sid)) return;
    const remaining = Number(localStorage.getItem(deadlineKey)) - Date.now();
    if (remaining <= 0) return end(sid);
    expiryTimer = setTimeout(schedule, remaining);
  }

  function updateDeadline(data) {
    const until = Date.now() + Math.min(data.idleUntil, data.expiresAt) - data.serverTime;
    localStorage.setItem(deadlineKey, String(Math.max(until, Number(localStorage.getItem(deadlineKey)))));
    schedule();
  }

  function accept(data) {
    if (!current(data.sessionId)) throw invalid();
    token = data.token;
    updateDeadline(data);
    channel?.postMessage({ sessionId: sid, token });
  }

  if (channel) channel.onmessage = ({ data }) => {
    if (current(data.sessionId)) token = data.token;
  };

  window.addEventListener('storage', event => {
    if (event.key === deadlineKey && event.newValue) schedule();
    if (event.key !== key && event.key !== null) return;
    const next = localStorage.getItem(key);
    if (next && next !== sid) window.location.replace('/'); // Start a new account at the app entry point.
    else if (!next) end(sid);
  });

  function refresh(id, failedToken) {
    if (!current(id)) return Promise.reject(invalid());
    if (refreshing) return refreshing;
    refreshing = exclusive(async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!current(id)) throw invalid();
        if (token && token !== failedToken) return;
        const response = await authPost('refresh', null, { 'X-Session-Id': id });
        if (response.status === 409 && !attempt) {
          await pause(300);
          continue;
        }
        if (response.status === 401) end(id);
        const data = await parse(response);
        accept(data);
        return;
      }
    }).finally(() => { refreshing = null; });
    return refreshing;
  }

  async function request(url, options = {}) {
    const id = sid;
    if (!current(id)) throw invalid();
    if (!token || refreshing) await refresh(id);
    const send = async () => {
      if (!current(id)) throw invalid();
      const response = await fetch(url, { ...options, credentials: 'omit',
        headers: { ...options.headers, Authorization: 'Bearer ' + token } });
      if (!current(id)) throw invalid();
      return response;
    };
    const sent = token;
    let response = await send();
    if (response.status === 401) {
      const code = (await response.clone().json().catch(() => null))?.error?.code;
      // Retry only explicit pre-handler authentication failures. All API bodies are JSON strings.
      if (code === 'ACCESS_EXPIRED' || code === 'ACCESS_INVALID') {
        options.signal?.throwIfAborted();
        await refresh(id, sent);
        response = await send();
      }
      if (response.status === 401 && (await response.clone().json().catch(() => null))?.error?.code === 'SESSION_INVALID') end(id);
    }
    return response;
  }

  async function activity() {
    const id = sid;
    if (!current(id) || !token || document.hidden) return;
    lastSent = Date.now();
    try {
      const data = await parse(await request(base + '/auth/activity', { method: 'POST' }));
      if (current(id)) updateDeadline(data);
    } catch { /* Background failures must not log out a valid session. */ }
  }

  function onInput(event) {
    if (!event.isTrusted || !current(sid) || !token || document.hidden) return;
    const remaining = activityInterval - (Date.now() - lastSent);
    if (remaining <= 0) {
      clearTimeout(activityTimer);
      activityTimer = undefined;
      activity();
    } else if (!activityTimer) {
      activityTimer = setTimeout(() => {
        activityTimer = undefined;
        activity();
      }, remaining);
    }
  }

  // Close the local workspace immediately. If offline, retry cookie revocation
  // on reconnect or page load, never against a replacement session.
  function finishLogout(bearer) {
    const id = localStorage.getItem(pendingLogout);
    if (!id) return;
    return exclusive(async () => {
      if (localStorage.getItem(key) || localStorage.getItem(pendingLogout) !== id) return;
      await parse(await authPost('logout', null, { 'X-Session-Id': id,
        ...(bearer ? { Authorization: 'Bearer ' + bearer } : {}) }));
      if (localStorage.getItem(pendingLogout) === id) localStorage.removeItem(pendingLogout);
    });
  }
  const reconnect = () => finishLogout()?.catch(() => {});
  window.addEventListener('online', reconnect);
  reconnect();

  return {
    request,
    watch(onEnd) {
      listeners.add(onEnd);
      events.forEach(type => window.addEventListener(type, onInput, { passive: true, capture: true }));
      window.addEventListener('pageshow', schedule);
      schedule();
      return () => {
        listeners.delete(onEnd);
        events.forEach(type => window.removeEventListener(type, onInput, true));
        window.removeEventListener('pageshow', schedule);
      };
    },
    async restore(getUser) {
      const id = sid;
      if (!current(id)) return null;
      await refresh(id);
      const user = await getUser();
      return current(id) ? user : null;
    },
    login(body) {
      return exclusive(async () => {
        const data = await parse(await authPost('login', body));
        if (!data.sessionId || !data.token || !data.user) throw new Error('Invalid login response');
        sid = data.sessionId;
        localStorage.removeItem(pendingLogout);
        localStorage.setItem(key, sid);
        localStorage.removeItem(deadlineKey);
        accept(data);
        return data;
      });
    },
    logout() {
      const id = sid;
      if (!current(id)) return;
      const bearer = token;
      localStorage.setItem(pendingLogout, id);
      end(id);
      return finishLogout(bearer);
    },
    invalidate: () => end(sid),
  };
}
