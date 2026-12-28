/**
 * ANNAMALAIYAAR TEX: automatic stock.
 * When an online order is paid, this lowers the Stock number in Sheet1.
 * The number typed in the Stock column is always the base: type a new number at any time (offline sale, new pieces).
 * An empty Stock cell means "no limit" and is not changed.
 * It only accepts an order number and asks the website whether that order is really paid.
 */
const SITE = 'https://annamalaiyartex.pages.dev/api/pay';
const LOG = 'Stock log';

function doPost(e) {
  let order = '';
  try { order = String(JSON.parse(e.postData.contents).order || ''); } catch (x) { }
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

function sell_(items, id) {
  const ss = SpreadsheetApp.getActiveSpreadsheet(), sh = ss.getSheetByName('Sheet1');
  let log = ss.getSheetByName(LOG);
  if (!log) {
    log = ss.insertSheet(LOG, ss.getSheets().length);
    log.appendRow(['Date', 'Order', 'Code', 'Sold', 'Stock before', 'Stock now', 'Note']);
    log.setFrozenRows(1);
  }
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
