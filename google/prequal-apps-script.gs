/**
 * Fresh Coast Baking — project questionnaire receiver (Google Apps Script, bound to a Google Sheet).
 * The website's /api/prequal function POSTs each request here as JSON.
 * This script: checks the shared secret, appends one row to the "Requests" tab, and emails the team.
 *
 * Setup: see google/SETUP.md. Script properties needed:
 *   SECRET     – the same long random string as PREQUAL_WEBHOOK_SECRET on Vercel
 *   NOTIFY_TO  – who gets the email (comma-separated), e.g. franz@freshcoastbaking.com
 */
const COLUMNS = [
  ['submitted_at', 'Submitted'], ['company', 'Brand / company'], ['first_name', 'First name'], ['last_name', 'Last name'],
  ['email', 'Email'], ['phone', 'Phone'], ['product_type', 'Product type'], ['products', 'Products / SKUs'],
  ['monthly_volume', 'Monthly volume'], ['volume_unit', 'Unit'], ['storage', 'Storage'], ['shelf_life', 'Shelf life'],
  ['packaging', 'Packaging'], ['development', 'Development / scale-up'], ['machinery', 'Special machinery'],
  ['launch', 'Target launch'], ['notes', 'Notes'], ['status', 'Status'],
];

function doPost(e) {
  const props = PropertiesService.getScriptProperties();
  let data;
  try { data = JSON.parse(e.postData.contents); } catch (err) { return reply({ ok: false, error: 'bad_json' }); }
  if (!props.getProperty('SECRET') || data.secret !== props.getProperty('SECRET')) return reply({ ok: false, error: 'forbidden' });

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getSheet();
    const row = COLUMNS.map(([key]) => {
      if (key === 'status') return 'New';
      const v = data[key];
      const text = Array.isArray(v) ? v.join(', ') : (v == null ? '' : String(v));
      return /^[=+\-@]/.test(text) ? "'" + text : text;   // never let a value run as a formula
    });
    sheet.appendRow(row);
  } finally {
    lock.releaseLock();
  }

  const to = props.getProperty('NOTIFY_TO');
  if (to) {
    const name = `${data.first_name || ''} ${data.last_name || ''}`.trim();
    const lines = COLUMNS.filter(([k]) => k !== 'status' && k !== 'submitted_at').map(([k, label]) => {
      const v = Array.isArray(data[k]) ? data[k].join(', ') : (data[k] || '—');
      return `${label}: ${v}`;
    });
    MailApp.sendEmail({
      to,
      replyTo: data.email,
      subject: `New project request: ${data.company || name} (${(data.product_type || []).join(', ')})`,
      body: `A new project request came in from freshcoastbaking.com.\n\n${lines.join('\n')}\n\nAll requests: ${SpreadsheetApp.getActive().getUrl()}`,
    });
  }
  return reply({ ok: true });
}

function getSheet() {
  const ss = SpreadsheetApp.getActive();
  let sheet = ss.getSheetByName('Requests');
  if (!sheet) {
    sheet = ss.insertSheet('Requests');
    sheet.appendRow(COLUMNS.map(([, label]) => label));
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, COLUMNS.length).setFontWeight('bold');
  }
  return sheet;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** Run once from the editor to grant permissions and create the tab. */
function setup() { getSheet(); }
