/* Site Monitor for VitoDeploy — runs on Vito's own pages.
 *
 * It adds an entry "Site Monitor" to Vito's main navigation, with the number of sites that are down. The entry
 * opens the plugin's page inside Vito's layout, in place of the page's content; Vito's header and navigation stay
 * where they are. The page itself runs in a frame of its own address, so neither side's styles or scripts can
 * disturb the other.
 *
 * From Vito 4.4 on, Vito shows the entry itself (data-native): it leads to the plugin's own page, and this script
 * only adds the icon, the number and the frame. If the script fails, the entry still works.
 *
 * Up to Vito 4.3 there is no place for plugins in the navigation. The entry is then put in place after each render
 * and borrows the markup of Vito's own entries to look native. If Vito's markup
 * changes and the navigation is not found, nothing happens: the page stays reachable at its own address and from
 * the Features of every server. */
(() => {
  'use strict';

  const me = document.currentScript;
  if (!me || window.__siteMonitor) return;
  window.__siteMonitor = true;

  const OVERVIEW = me.dataset.overview;
  const SUMMARY = me.dataset.summary;
  const PAGE = me.dataset.page;
  const NATIVE = me.hasAttribute('data-native');
  const PARAM = 'site-monitor';
  // The pages of the WordPress, the Docker and the SSH Access plugin open the same way. Only one can be shown.
  const SIBLINGS = ['wordpress-overview', 'docker-overview', 'ssh-access'];
  const SIBLING_ITEMS = '[data-wordpress-overview-item], [data-docker-overview-item], [data-ssh-access-item]';
  const ITEM = 'data-site-monitor-item';
  const HOST = 'site-monitor-host';
  const OPEN = 'site-monitor-open';
  const ALL = 'all';
  let summary = null; // {sites, down} once known
  let summaryAt = 0;
  let scheduled = false;

  // A pulse, drawn for this plugin in the manner of Vito's outlined icons.
  const ICON =
    '<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12h4l3-8 5 16 3-8h5"/></svg>';

  const STYLE = `
html.${OPEN} main[data-slot="sidebar-inset"] > :not(header):not(#${HOST}) { display: none !important; }
#${HOST} { display: flex; flex: 1 1 auto; min-height: 0; }
#${HOST} > iframe { flex: 1 1 auto; width: 100%; height: calc(100svh - 3rem); border: 0; background: transparent; }
[${ITEM}] a { position: relative; }
[${ITEM}] svg { width: 1rem !important; height: 1rem !important; flex: none; }
[${ITEM}="main"] [data-label] { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
[${ITEM}="main"] [data-count] { position: absolute; top: 1px; right: 1px; min-width: 14px; height: 14px; padding: 0 3px; border-radius: 999px;
  background: #dc2626; color: #fff; font: 600 9px/14px ui-sans-serif, system-ui, sans-serif; text-align: center; pointer-events: none; }
[${ITEM}] [data-count]:empty { display: none; }`;

  /** What is open: "all" or null. */
  function opened() {
    return new URLSearchParams(location.search).get(PARAM) === null ? null : ALL;
  }

  function path(link) {
    return new URL(link.href, location.href).pathname.replace(/\/+$/, '');
  }

  /** The entry of Vito's navigation whose address is the wanted one; ours goes right after it. */
  function entry(wanted) {
    for (const link of document.querySelectorAll('ul[data-slot="sidebar-menu"] a[data-slot="sidebar-menu-button"]')) {
      if (path(link) === wanted && !link.closest(`[${ITEM}]`) && !link.closest(SIBLING_ITEMS)) {
        return link.closest('li');
      }
    }
    return null;
  }

  function withParam(value) {
    const url = new URL(location.href);
    value === null ? url.searchParams.delete(PARAM) : url.searchParams.set(PARAM, value);
    if (value !== null) SIBLINGS.forEach((other) => url.searchParams.delete(other));
    return url.pathname + url.search + url.hash;
  }

  function onClick(event) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    open(event.currentTarget.dataset.opens);
  }

  /** The entry Vito shows for the plugin (from 4.4 on), with our icon, the number and the click that opens the frame. */
  function nativeItem(kind, wanted) {
    let item = null;
    for (const link of document.querySelectorAll('ul[data-slot="sidebar-menu"] a[href]')) {
      if (path(link) === wanted) item = link.closest('li');
    }
    const link = item && item.querySelector('a');
    if (!link) return null;
    if (item.getAttribute(ITEM) !== kind) item.setAttribute(ITEM, kind);
    // Vito offers plugins only Lucide icons: ours takes the place of the stand-in.
    if (!link.querySelector('svg[data-site-monitor-icon]')) {
      const standIn = link.querySelector('svg');
      if (standIn) standIn.outerHTML = ICON.replace('<svg ', '<svg data-site-monitor-icon ');
    }
    if (!link.querySelector('[data-count]')) link.insertAdjacentHTML('beforeend', '<span data-count></span>');
    // React may put a new element in its place; that one gets the click, too.
    if (!link.__siteMonitor) {
      link.__siteMonitor = true;
      link.addEventListener('click', onClick);
    }
    return item;
  }

  /** Put the entry after one of Vito's (up to 4.3) or take Vito's own (from 4.4 on) and keep it up to date. value: what the entry opens. */
  function addEntry(kind, after, value) {
    let item = NATIVE ? nativeItem(kind, PAGE) : null;
    if (NATIVE && !item) return;
    if (!NATIVE && (!after || !after.parentElement)) return;

    const list = NATIVE ? item.parentElement : after.parentElement;
    if (!list) return;
    item = item || list.querySelector(`[${ITEM}="${kind}"]`);

    if (!item) {
      item = after.cloneNode(true);
      item.setAttribute(ITEM, kind);
      item.hidden = false;
      const link = item.querySelector('a');
      if (!link) return;
      link.removeAttribute('data-state');
      link.title = 'Site Monitor';
      link.setAttribute('aria-label', 'Site Monitor');
      // Only the icon takes up room, as in Vito's own entries.
      link.innerHTML = `${ICON}<span data-label>Site Monitor</span><span data-count></span>`;
      link.addEventListener('click', onClick);
      after.after(item);
    }

    // Only real changes are written: this runs after every change to the page, and writing would be one.
    const link = item.querySelector('a');
    if (!link) return;
    const active = String(opened() === value);
    if (link.dataset.opens !== value) link.dataset.opens = value;
    // Vito's own entry keeps its address: it is where the link leads when this script is not there.
    if (!NATIVE && link.getAttribute('href') !== withParam(value)) link.setAttribute('href', withParam(value));
    if (link.dataset.active !== active) link.dataset.active = active;

    const count = item.querySelector('[data-count]');
    const number = summary && summary.down > 0 ? String(summary.down) : '';
    if (count && count.textContent !== number) count.textContent = number;

    // While the overview is open, the entry of the page underneath is not the active one.
    if (opened() === value) {
      for (const other of list.querySelectorAll('a[data-active="true"]')) {
        if (other !== link) {
          other.dataset.active = 'false';
          other.dataset.siteMonitorWasActive = '';
        }
      }
    } else {
      for (const other of list.querySelectorAll('a[data-site-monitor-was-active]')) {
        other.dataset.active = 'true';
        delete other.dataset.siteMonitorWasActive;
      }
    }
  }

  function addEntries() {
    addEntry('main', entry('/sites'), ALL);
  }

  function open(value) {
    if (opened() !== value) history.pushState(history.state, '', withParam(value));
    render();
  }

  /** Show or remove the frame, depending on the address. */
  function render() {
    const main = document.querySelector('main[data-slot="sidebar-inset"]');
    let host = document.getElementById(HOST);
    const value = opened();

    if (value !== null && main) {
      const src = OVERVIEW;
      if (host && host.dataset.src !== src) {
        host.remove();
        host = null;
      }
      if (!host) {
        host = document.createElement('div');
        host.id = HOST;
        host.dataset.src = src;
        const frame = document.createElement('iframe');
        frame.title = 'Site Monitor';
        frame.src = src;
        host.append(frame);
        const header = main.querySelector(':scope > header');
        header ? header.after(host) : main.prepend(host);
      }
      document.documentElement.classList.add(OPEN);
    } else {
      if (host) host.remove();
      document.documentElement.classList.remove(OPEN);
    }

    addEntries();
  }

  async function loadSummary() {
    if (Date.now() - summaryAt < 60000) return;
    summaryAt = Date.now();
    try {
      const response = await fetch(SUMMARY, { headers: { Accept: 'application/json' }, credentials: 'same-origin' });
      if (!response.ok || !(response.headers.get('content-type') || '').includes('json')) return;
      summary = await response.json();
      addEntries();
    } catch {
      // Not signed in, or offline: the entry simply has no number.
    }
  }

  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      try {
        render();
        if (NATIVE ? document.querySelector(`[${ITEM}]`) : entry('/sites')) loadSummary();
      } catch {
        // Vito's markup is not what this script expects. It stays out of the way.
      }
    });
  }

  const style = document.createElement('style');
  style.textContent = STYLE;
  document.head.append(style);

  window.addEventListener('message', (event) => {
    if (event.origin !== location.origin) return;
    // The frame reports every time it was loaded, so the number in the navigation follows what it shows.
    if (event.data === 'site-monitor:changed') {
      summaryAt = 0;
      loadSummary();
    }
  });
  // The other overviews are opened by a click on their entry, which keeps the rest of the address. Ours leaves first.
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target.closest(SIBLING_ITEMS) : null;
      if (target && opened() !== null) history.replaceState(history.state, '', withParam(null));
    },
    true,
  );
  window.addEventListener('popstate', schedule);
  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', schedule) : schedule();
})();
