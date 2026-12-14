(() => {
  'use strict';
  const panel = document.getElementById('ledger');
  const amount = document.getElementById('ledger-amount');
  const status = document.getElementById('ledger-status');
  if (!panel || !amount || !status) return;
  const locale = document.documentElement.lang;
  const fr = locale.startsWith('fr');
  const price = new Intl.NumberFormat(locale, { style: 'currency', currency: 'CAD' });
  const clock = new Intl.DateTimeFormat(locale, {
    hour: '2-digit', minute: '2-digit', second: '2-digit', timeZoneName: 'short'
  });
  const feed = 'https://order.command.restaurant/promo-partners/ledger-stream';
  let last = Date.parse(amount.dataset.asOf) || 0;
  let stream, request, watchdog, pollTimer, reconnectTimer, staleTimer, hideTimer;
  let active = false, failures = 0;

  function label(mode, text) {
    status.dataset.mode = mode;
    status.textContent = text;
  }
  function stale() {
    clearTimeout(staleTimer);
    clearTimeout(hideTimer);
    if (!last || Date.now() - last >= 60000) {
      panel.hidden = true;
      label('offline', fr ? 'Registre indisponible' : 'Ledger unavailable');
      return;
    }
    label('stale', (fr ? 'Relevé de ' : 'As of ') + clock.format(last));
    hideTimer = setTimeout(stale, Math.max(1, last + 60000 - Date.now()));
  }
  function show(snapshot) {
    const time = Date.parse(snapshot.asOf);
    if (!Number.isSafeInteger(snapshot.totalCents) || !Number.isFinite(time)
        || Math.abs(Date.now() - time) > 12000 || time < last) return false;
    last = time;
    const formatted = price.format(snapshot.totalCents / 100);
    if (amount.textContent !== formatted) amount.textContent = formatted;
    amount.dataset.asOf = snapshot.asOf;
    amount.dataset.width = formatted.length > 13 ? 'long' : formatted.length > 11 ? 'medium' : 'normal';
    panel.hidden = false;
    clearTimeout(hideTimer);
    clearTimeout(staleTimer);
    staleTimer = setTimeout(stale, Math.max(1, time + 10000 - Date.now()));
    if (status.dataset.mode !== 'live') label('live', fr ? 'En direct' : 'Live');
    status.title = (fr ? 'Mis à jour à ' : 'Updated at ') + clock.format(time);
    return true;
  }

  // Snapshot requests never overlap. The server validates their age, and the
  // page ignores any old response that arrives after the stream reconnects.
  async function poll() {
    if (!active || request) return;
    const controller = new AbortController();
    request = controller;
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const response = await fetch('api/ledger-total', {
        credentials: 'omit', cache: 'no-store', redirect: 'error', signal: controller.signal
      });
      if (!response.ok) throw new Error();
      const snapshot = await response.json();
      if (request !== controller) return;
      if (!show(snapshot)) throw new Error();
      failures = 0;
    } catch {
      if (request !== controller) return;
      failures = Math.min(4, failures + 1);
      if (!last || Date.now() - last >= 10000) stale();
    } finally {
      clearTimeout(timeout);
      if (request === controller) {
        request = null;
        pollTimer = setTimeout(poll, Math.min(30000, 2500 * 2 ** failures));
      }
    }
  }
  function stopPolling() {
    clearTimeout(pollTimer);
    if (request) request.abort();
    request = null;
  }
  function fallback() {
    clearTimeout(watchdog);
    if (stream) stream.close();
    stream = null;
    clearTimeout(pollTimer);
    poll();
    clearTimeout(reconnectTimer);
    if (active && window.EventSource) reconnectTimer = setTimeout(connect, 20000);
  }
  function connect() {
    if (!active) return;
    if (!window.EventSource) return fallback();
    try {
      const source = new EventSource(feed, { withCredentials: false });
      stream = source;
      watchdog = setTimeout(fallback, 5500);
      source.onmessage = event => {
        if (source !== stream) return;
        try {
          if (!show(JSON.parse(event.data))) return;
        } catch { return; }
        stopPolling();
        failures = 0;
        clearTimeout(watchdog);
        watchdog = setTimeout(fallback, 6500);
      };
      source.onerror = () => { if (source === stream) fallback(); };
    } catch { fallback(); }
  }
  function pause() {
    active = false;
    if (stream) stream.close();
    stream = null;
    clearTimeout(watchdog);
    clearTimeout(reconnectTimer);
    stopPolling();
    stale();
  }
  function resume() {
    if (active || document.hidden || navigator.onLine === false) return;
    active = true;
    failures = 0;
    if (last && Date.now() - last > 10000) stale();
    connect();
  }
  document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
  window.addEventListener('offline', pause);
  window.addEventListener('online', resume);
  window.addEventListener('pagehide', pause);
  window.addEventListener('pageshow', resume);
  if (navigator.onLine === false) stale();
  else resume();
})();
