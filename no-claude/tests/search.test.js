// Runs runSearch() end to end against fake Google services.
const fs = require('fs'), vm = require('vm'), assert = require('assert');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'Code.gs'), 'utf8');

function Sheet(name, rows) {
  this.name = name; this.rows = rows;
  const self = this;
  this.getLastRow = () => self.rows.length;
  this.getRange = (r, c, nr = 1, nc = 1) => ({
    getValues: () => self.rows.slice(r - 1, r - 1 + nr).map(row => { const o = []; for (let i = 0; i < nc; i++) o.push(row[c - 1 + i] === undefined ? '' : row[c - 1 + i]); return o; }),
    setValues: (v) => { v.forEach((row, i) => { while (self.rows.length < r + i) self.rows.push([]); row.forEach((x, j) => { self.rows[r - 1 + i][c - 1 + j] = x; }); }); },
    setValue: (x) => { while (self.rows.length < r) self.rows.push([]); self.rows[r - 1][c - 1] = x; }
  });
}
const criteria = new Sheet('My Criteria', [['Setting', 'Your answer', 'key'],
  ['', 'me@example.com', 'email'], ['', 'Operations Manager\nExecutive Assistant', 'titles'],
  ['', 'automation, Notion', 'mustHave'], ['', 'film', 'niceToHave'], ['', 'sales, director', 'avoid'],
  ['', 'Remote, UK', 'locations'], ['', '45000', 'salaryFloor'], ['', 'GBP', 'currency'], ['', '40', 'minScore'],
  ['', 'LinkedIn, Otta', 'places']]);
const watch = new Sheet('Watchlist', [['Company', 'Careers link', 'Job board', 'Board ID', 'Status', 'Open roles', 'Last checked', 'Added'],
  ['Acme', 'https://boards.greenhouse.io/acme', '', '', 'New', '', '', '2026-12-17'],
  ['Mystery Co', 'https://mystery.example/careers', '', '', 'New', '', '', '2026-12-17']]);
const matches = new Sheet('Job Matches', [['Date found', 'Role', 'Company', 'Where', 'Salary', 'Fit', 'Matched on', 'Watch-outs', 'Link', 'Status', 'Notes', 'Source', 'Key'],
  ['2026-12-10', 'Old Ops Manager', 'Acme', 'London', '', '★★★', '', '', '', 'To review', '', 'Greenhouse', 'greenhouse:acme|1'],
  ['2026-12-10', 'Applied Role', 'Acme', 'London', '', '★★★', '', '', '', 'Applied', '', 'Greenhouse', 'greenhouse:acme|2']]);
const sheets = { 'My Criteria': criteria, 'Watchlist': watch, 'Job Matches': matches };
let mail = null;
const resp = (code, body) => ({ getResponseCode: () => code, getContentText: () => typeof body === 'string' ? body : JSON.stringify(body) });
const acmeJobs = { jobs: [
  { id: 3, title: 'Business Operations Manager', location: { name: 'London' }, absolute_url: 'https://acme/3', content: 'Automation in Notion. £50,000 - £60,000. Film.' },
  { id: 4, title: 'Sales Director', location: { name: 'London' }, absolute_url: 'https://acme/4', content: '' },
  { id: 5, title: 'Executive Assistant', location: { name: 'Remote - US' }, absolute_url: 'https://acme/5', content: '' }
] };
const ctx = {
  SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: n => sheets[n], getUrl: () => 'https://sheet' }) },
  PropertiesService: { getUserProperties: () => ({ getProperty: () => null }), getScriptProperties: () => ({ getProperty: () => null }) },
  Utilities: { formatDate: () => '2026-12-17' }, Session: { getScriptTimeZone: () => 'Europe/London' },
  UrlFetchApp: {
    fetch: (url) => resp(200, '<html>We use a custom careers system</html>'),
    fetchAll: (reqs) => reqs.map(r => r.url.includes('/boards/acme/') ? resp(200, acmeJobs) : resp(404, 'nope'))
  },
  MailApp: { sendEmail: (m) => { mail = m; } },
  module: { exports: {} }, console
};
vm.createContext(ctx); vm.runInContext(src, ctx);
const summary = vm.runInContext('runSearch()', ctx);
console.log(summary);
console.log(watch.rows.slice(1).map(r => r.slice(0, 7).join(' | ')).join('\n'));
console.log(matches.rows.slice(1).map(r => [r[1], r[5], r[6], r[7], r[9], r[10]].join(' | ')).join('\n'));
assert.equal(summary.added, 1);
assert.equal(summary.closed, 1); assert.equal(summary.unreadable, 1); assert.equal(summary.boards, 1);
assert.equal(matches.rows[1][9], 'Closed');     // vanished, was To review
assert.equal(matches.rows[2][9], 'Applied');    // vanished but yours — untouched
assert.equal(matches.rows[3][1], 'Business Operations Manager');
assert.ok(String(matches.rows[3][8]).startsWith('=HYPERLINK("https://acme/3"'));
assert.equal(watch.rows[1][2], 'greenhouse'); assert.equal(watch.rows[1][5], 3);
assert.ok(/check it yourself/.test(watch.rows[2][4]));
assert.ok(mail && mail.to === 'me@example.com' && /Business Operations Manager/.test(mail.htmlBody) && /LinkedIn, Otta/.test(mail.htmlBody));
// Second run: nothing new, nothing re-closed, no email.
mail = null;
const s2 = vm.runInContext('runSearch()', ctx);
assert.equal(s2.added, 0); assert.equal(s2.closed, 0); assert.equal(mail, null);
console.log('smoke test passed');
