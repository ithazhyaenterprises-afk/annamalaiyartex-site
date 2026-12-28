/**
 * ANNAMALAIYAAR TEX: automatic stock, and changes made on the Orders page.
 * 1. When an online order is paid, this lowers the Stock number in Sheet1.
 * 2. Stock, price, discount and names changed on the Orders page (owner's password) are written here.
 * The number typed in the Stock column is always the base: type a new number at any time (offline sale, new pieces).
 * An empty Stock cell means "no limit" and is not changed.
 * It never trusts the caller: it asks the website whether the order is really paid, or whether the change really came from the owner.
 */
const SITE = 'https://annamalaiyartex.pages.dev/api/pay';
const LOG = 'Stock log';

function doPost(e) {
  let b = {};
  try { b = JSON.parse(e.postData.contents); } catch (x) { }
  if (b.edit) return edit_(String(b.edit), String(b.sig || ''));
  const order = String(b.order || '');
  if (!/^order_\w{6,40}$/.test(order)) return out_({ ok: false, why: 'input' });
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) return out_({ ok: false, why: 'busy' });
  try {
    const props = PropertiesService.getScriptProperties();
    if (props.getProperty(order)) return out_({ ok: true, again: true });
    const r = UrlFetchApp.fetch(SITE, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ action: 'sold', order: order }), muteHttpExceptions: true });
    const j = JSON.parse(r.getContentText());
    if (!j.paid) return out_({ ok: false, why: 'not paid' });
    sell_(j.items || [], j.id || '');
    props.setProperty(order, String(Date.now()));
    return out_({ ok: true, items: (j.items || []).length });
  } catch (x) {
    return out_({ ok: false, why: 'error' });
  } finally { lock.releaseLock(); }
}

function doGet() { return out_({ ok: true, ready: true }); }

function out_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }

const COLS = { code: ['code'], g: ['collection'], n: ['saree name', 'name'], ta: ['tamil'], price: ['price'], stock: ['stock', 'inventory'], disc: ['discount', 'offer'] };

function edit_(text, sig) {
  const lock = LockService.getScriptLock();
  try {
    const r = UrlFetchApp.fetch(SITE, { method: 'post', contentType: 'application/json', payload: JSON.stringify({ action: 'check', edit: text, sig: sig }), muteHttpExceptions: true });
    if (!JSON.parse(r.getContentText()).ok) return out_({ ok: false, why: 'not allowed' });
    if (!lock.tryLock(25000)) return out_({ ok: false, why: 'busy' });
    const e = JSON.parse(text), ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Sheet1'), w = sh.getLastColumn(), n = sh.getLastRow();
    const all = sh.getRange(1, 1, n, w).getValues(), fmt = sh.getRange(1, 1, n, w).getNumberFormats();
    const head = all[0].map(function (x) { return String(x).trim().toLowerCase(); }), C = {};
    Object.keys(COLS).forEach(function (k) { C[k] = head.findIndex(function (x) { return COLS[k].some(function (y) { return x === y || x.indexOf(y) === 0; }); }); });
    if (C.code < 0 || C.stock < 0 || C.price < 0) return out_({ ok: false, why: 'columns' });
    const codes = all.map(function (r) { return String(r[C.code]).trim().toUpperCase(); }), clash = [], lines = [];
    let done = 0;
    (e.rows || []).forEach(function (r) {
      let i = codes.indexOf(r.c);
      if (i < 0) {
        const row = head.map(function () { return ''; });
        row[C.code] = r.c; if (C.g >= 0) row[C.g] = r.add.g; if (C.n >= 0) row[C.n] = r.n || r.add.n;
        sh.appendRow(row); i = sh.getLastRow() - 1; codes[i] = r.c; all[i] = row; fmt[i] = row.map(function () { return ''; });
      }
      ['price', 'disc', 'n', 'ta', 'stock'].forEach(function (k) {
        if (r[k] === undefined || C[k] < 0) return;
        const cell = sh.getRange(i + 1, C[k] + 1);
        if (k === 'stock') {
          const now = String(all[i][C.stock]).trim();
          if (now !== String(r.was).trim()) { clash.push({ c: r.c, stock: now }); return; }
          lines.push([new Date(), 'Orders page', r.c, '', now, r.stock, 'Changed by hand']);
        }
        if (r[k] === '') cell.clearContent(); else cell.setValue(k === 'disc' && fmt[i][C.disc].indexOf('%') >= 0 ? r[k] / 100 : r[k]);
        done++;
      });
    });
    const st = ss.getSheetByName('Settings'), set = e.set || {};
    if (st && (set.s !== undefined || set.v !== undefined)) {
      const rg = st.getRange(1, 1, st.getLastRow(), 2), V = rg.getValues(), F = rg.getNumberFormats();
      V.forEach(function (x, i) {
        const k = String(x[0]).toLowerCase(); if (!/discount/.test(k)) return;
        const v = /vesti|dhoti|shirt/.test(k) ? set.v : /saree/.test(k) ? set.s : undefined;
        if (v !== undefined) { st.getRange(i + 1, 2).setValue(v === '' ? 0 : F[i][1].indexOf('%') >= 0 ? v / 100 : v); done++; }
      });
    }
    if (lines.length) {
      const log = log_(ss), at = log.getLastRow() + 1, more = at + lines.length - 1 - log.getMaxRows();
      if (more > 0) log.insertRowsAfter(log.getMaxRows(), more);
      log.getRange(at, 1, lines.length, 7).setValues(lines);
    }
    SpreadsheetApp.flush();
    return out_({ ok: true, done: done, clash: clash });
  } catch (x) {
    return out_({ ok: false, why: 'error' });
  } finally { lock.releaseLock(); }
}

function log_(ss) {
  let log = ss.getSheetByName(LOG);
  if (!log) {
    log = ss.insertSheet(LOG, ss.getSheets().length);
    log.appendRow(['Date', 'Order', 'Code', 'Sold', 'Stock before', 'Stock now', 'Note']);
    log.setFrozenRows(1);
  }
  return log;
}

function sell_(items, id) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Sheet1'), log = log_(ss);
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim().toLowerCase(); });
  const cc = head.indexOf('code') + 1, cs = head.findIndex(function (x) { return x.indexOf('stock') === 0; }) + 1;
  if (!cc || !cs) throw new Error('columns');
  const codes = sh.getRange(1, cc, sh.getLastRow(), 1).getValues().map(function (r) { return String(r[0]).trim().toUpperCase(); });
  const sum = {};
  items.forEach(function (i) { sum[i.c] = (sum[i.c] || 0) + Number(i.q); });
  const short = id.replace(/^(AT)\d+(\d{4})$/, '$1...$2');
  Object.keys(sum).forEach(function (code) {
    const row = codes.indexOf(code) + 1, q = sum[code];
    let before = '', now = '', note = '';
    if (!row) note = 'Not in Sheet1';
    else {
      const cell = sh.getRange(row, cs), v = cell.getValue();
      if (v === '' || isNaN(Number(v))) note = 'No stock number typed';
      else { before = Number(v); now = Math.max(0, before - q); cell.setValue(now); if (before < q) note = 'Sold more than stock'; }
    }
    log.appendRow([new Date(), short, code, q, before, now, note]);
  });
  SpreadsheetApp.flush();
}

/** Run once from the editor: gives permission and checks the stock change on one code, then puts it back. */
function setup() {
  UrlFetchApp.fetch(SITE, { muteHttpExceptions: true });
  const sh = SpreadsheetApp.getActiveSpreadsheet().getSheetByName('Sheet1');
  const head = sh.getRange(1, 1, 1, sh.getLastColumn()).getValues()[0].map(function (x) { return String(x).trim().toLowerCase(); });
  const cs = head.findIndex(function (x) { return x.indexOf('stock') === 0; }) + 1, cell = sh.getRange(2, cs), code = String(sh.getRange(2, head.indexOf('code') + 1).getValue()).trim();
  const old = cell.getValue();
  cell.setValue(5); sell_([{ c: code, q: 1 }], 'TEST');
  const got = cell.getValue();
  if (old === '') cell.clearContent(); else cell.setValue(old);
  SpreadsheetApp.flush();
  console.log('Test on ' + code + ': 5 -> ' + got + (got === 4 ? ' OK' : ' WRONG'));
}
