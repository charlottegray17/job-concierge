/**
 * Job Concierge — no-Claude edition
 * ---------------------------------
 * Runs inside a Google Sheet. Every morning it reads the job boards of the
 * companies on your Watchlist (and, optionally, searches Adzuna for roles at
 * companies you haven't heard of), scores each role against your answers to
 * the setup questionnaire, adds the matches to "Job Matches", marks roles that
 * have disappeared as Closed, and emails you a short digest.
 *
 * It never applies, messages or signs up for anything. It researches; you decide.
 *
 * Setup: paste this file into Extensions → Apps Script, save, reload the sheet,
 * then use the "Job Concierge" menu → "1. Set up". Full guide: SETUP.md.
 *
 * MIT licence · Designed by Charlotte Gray (github.com/charlottegray17), built with Claude.
 */

// ───────────────────────────── Settings ─────────────────────────────

var TABS = {
  start: 'Start here',
  criteria: 'My Criteria',
  watchlist: 'Watchlist',
  matches: 'Job Matches'
};

var MATCH_HEADERS = ['Date found', 'Role', 'Company', 'Where', 'Salary', 'Fit',
  'Matched on', 'Watch-outs', 'Link', 'Status', 'Notes', 'Source', 'Key'];
var WATCH_HEADERS = ['Company', 'Careers link', 'Job board', 'Board ID',
  'Status', 'Open roles', 'Last checked', 'Added'];

var STATUSES = ['To review', 'Applying', 'Applied', 'Interviewing', 'Offer',
  'Not for me', 'Closed'];
// Rows with these statuses are yours — the script never changes them.
var KEEP_STATUSES = ['Applying', 'Applied', 'Interviewing', 'Offer', 'Not for me', 'Closed'];

var COLOURS = {
  ink: '#1f2430', paper: '#fbfaf7', accent: '#3d5afe', soft: '#eef1ff',
  band: '#f6f5f1', muted: '#8a8f98'
};

// Criteria keys, in the order they appear on the My Criteria tab.
var CRITERIA_FIELDS = [
  ['email', 'Email for your daily digest'],
  ['titles', 'Role titles you want (one per line)'],
  ['mustHave', 'Keywords that make a role a strong match'],
  ['niceToHave', 'Keywords that are a bonus'],
  ['avoid', 'Words that rule a role out'],
  ['locations', 'Where you can work from (e.g. Remote, UK, London, EMEA)'],
  ['salaryFloor', 'Lowest salary you would take (number, e.g. 45000)'],
  ['currency', 'Currency for your salary floor (GBP, USD or EUR)'],
  ['minScore', 'Only add roles scoring at least (0-100, default 40)'],
  ['places', 'Places you usually look (reminders in your digest)']
];

// Regions the script recognises in "Remote — <region>" style locations.
var KNOWN_REGIONS = ['united states', 'usa', 'us', 'canada', 'mexico', 'brazil',
  'latam', 'latin america', 'americas', 'north america', 'apac', 'asia', 'india',
  'singapore', 'japan', 'australia', 'new zealand', 'emea', 'europe', 'eu',
  'uk', 'united kingdom', 'ireland', 'germany', 'france', 'spain', 'portugal',
  'netherlands', 'poland', 'italy', 'sweden', 'denmark', 'norway', 'finland',
  'switzerland', 'israel', 'south africa', 'nigeria', 'kenya', 'uae', 'dubai',
  'worldwide', 'global', 'anywhere'];

// Words that mean "you can be anywhere".
var ANYWHERE_WORDS = ['worldwide', 'global', 'anywhere'];

// Location terms that cover other terms (so "UK" also accepts "London").
var LOCATION_ALIASES = {
  'uk': ['united kingdom', 'england', 'scotland', 'wales', 'northern ireland', 'london',
    'manchester', 'edinburgh', 'glasgow', 'bristol', 'birmingham', 'leeds', 'cambridge',
    'oxford', 'brighton', 'belfast', 'cardiff', 'gb', 'great britain'],
  'united kingdom': ['uk'],
  'emea': ['europe', 'uk', 'united kingdom', 'ireland', 'eu', 'germany', 'france', 'spain',
    'netherlands', 'portugal', 'poland', 'italy', 'london'],
  'europe': ['eu', 'uk', 'united kingdom', 'ireland', 'germany', 'france', 'spain',
    'netherlands', 'portugal', 'poland', 'italy', 'london'],
  'us': ['united states', 'usa', 'new york', 'san francisco', 'remote us'],
  'usa': ['united states', 'us'],
  'united states': ['us', 'usa']
};

var FETCH_BATCH = 15;           // requests sent in parallel
var MAX_NEW_PER_RUN = 40;       // keeps the sheet readable if a big board is added

// ───────────────────────────── Menu ─────────────────────────────

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Job Concierge')
    .addItem('1. Set up', 'setUp')
    .addItem('2. Open my setup questionnaire', 'showSetupForm')
    .addItem('Add a company…', 'showAddCompanyForm')
    .addSeparator()
    .addItem('Run search now', 'runSearchFromMenu')
    .addItem('Turn daily search on', 'turnOnDaily')
    .addItem('Turn daily search off', 'turnOffDaily')
    .addSeparator()
    .addItem('Optional: add an Adzuna key (finds new companies)', 'addAdzunaKey')
    .addToUi();
}

// ───────────────────────────── Setup ─────────────────────────────

function setUp() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var ui = SpreadsheetApp.getUi();
  buildStartTab_(ss);
  buildCriteriaTab_(ss);
  buildWatchlistTab_(ss);
  buildMatchesTab_(ss);
  removeDefaultSheet_(ss);

  var props = PropertiesService.getDocumentProperties();
  if (!props.getProperty('SETUP_FORM_ID')) createSetupForm_(ss);
  if (!props.getProperty('ADD_FORM_ID')) createAddCompanyForm_(ss);
  linkFormsOnStartTab_(ss);
  turnOnDaily(true);

  ss.setActiveSheet(ss.getSheetByName(TABS.start));
  ui.alert('You\'re set up!',
    'Next: Job Concierge → "2. Open my setup questionnaire" and fill it in. ' +
    'Your answers appear on the My Criteria tab and the companies you list go on the Watchlist.\n\n' +
    'The search runs every morning. To try it straight away, use Job Concierge → Run search now.',
    ui.ButtonSet.OK);
}

function buildStartTab_(ss) {
  var sh = ss.getSheetByName(TABS.start) || ss.insertSheet(TABS.start, 0);
  sh.clear();
  var rows = [
    ['Job Concierge'],
    ['Your job search, delivered. Every morning this sheet checks the companies you care about, keeps the roles that fit you and emails you what\'s new.'],
    [''],
    ['How to use it'],
    ['1. Fill in your setup questionnaire (link below). You can submit it again any time to change your answers.'],
    ['2. Add companies whenever you spot one: use the "Add a company" form, or paste a careers link into a new row on the Watchlist tab.'],
    ['3. Check Job Matches (or your digest email). Change the Status as you go: To review → Applying → Applied → Interviewing → Offer, or Not for me.'],
    ['4. Want roles from companies you\'ve never heard of? Add a free Adzuna key from the menu. It searches job ads from every company.'],
    [''],
    ['Your links'],
    ['Setup questionnaire', ''],
    ['Add a company form', ''],
    [''],
    ['Good to know'],
    ['• It reads public job boards on Greenhouse, Lever, Ashby and Workable. If a company uses something else, the Watchlist says so and you\'ll need to check that one yourself.'],
    ['• Roles that disappear from a board are marked Closed, unless you\'ve set your own status.'],
    ['• It never applies or contacts anyone for you.']
  ];
  rows.forEach(function (r, i) { sh.getRange(i + 1, 1, 1, r.length).setValues([r]); });
  sh.setColumnWidth(1, 220); sh.setColumnWidth(2, 520);
  sh.getRange('A1:B30').setFontFamily('Inter').setFontColor(COLOURS.ink).setWrap(true)
    .setVerticalAlignment('top');
  sh.getRange('A2:B2').merge(); for (var r = 5; r <= 8; r++) sh.getRange(r, 1, 1, 2).merge();
  for (var r2 = 15; r2 <= 17; r2++) sh.getRange(r2, 1, 1, 2).merge();
  sh.getRange('A1').setFontSize(22).setFontWeight('bold');
  sh.getRange('A2').setFontColor(COLOURS.muted).setFontSize(11);
  ['A4', 'A10', 'A14'].forEach(function (a) {
    sh.getRange(a).setFontWeight('bold').setFontSize(12).setFontColor(COLOURS.accent);
  });
  sh.getRange('A11:A12').setFontWeight('bold');
  sh.setRowHeight(2, 42);
  sh.setHiddenGridlines(true);
  sh.setTabColor(COLOURS.accent);
}

function buildCriteriaTab_(ss) {
  var sh = ss.getSheetByName(TABS.criteria) || ss.insertSheet(TABS.criteria);
  if (sh.getLastRow() > 1) return; // keep existing answers
  sh.clear();
  sh.getRange(1, 1, 1, 3).setValues([['Setting', 'Your answer', 'key']]);
  var rows = CRITERIA_FIELDS.map(function (f) {
    var def = f[0] === 'minScore' ? 40 : (f[0] === 'currency' ? 'GBP' : '');
    return [f[1], def, f[0]];
  });
  sh.getRange(2, 1, rows.length, 3).setValues(rows);
  styleHeader_(sh, 3);
  sh.hideColumns(3);
  sh.setColumnWidth(1, 340); sh.setColumnWidth(2, 520);
  sh.getRange(2, 1, rows.length, 2).setWrap(true).setVerticalAlignment('top')
    .setFontFamily('Inter');
  sh.getRange(2, 1, rows.length, 1).setFontColor(COLOURS.muted);
  sh.setFrozenRows(1);
  sh.setTabColor('#7c4dff');
}

function buildWatchlistTab_(ss) {
  var sh = ss.getSheetByName(TABS.watchlist) || ss.insertSheet(TABS.watchlist);
  if (sh.getLastRow() < 1) sh.getRange(1, 1, 1, WATCH_HEADERS.length).setValues([WATCH_HEADERS]);
  styleHeader_(sh, WATCH_HEADERS.length);
  var widths = [180, 320, 110, 160, 230, 90, 120, 110];
  widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.getRange('A:H').setFontFamily('Inter');
  sh.getRange('C:D').setFontColor(COLOURS.muted);
  sh.setFrozenRows(1);
  sh.setTabColor('#00a884');
  var note = 'Paste a company name and its careers page link in a new row. ' +
    'The script fills in the rest on its next run.';
  sh.getRange('A1').setNote(note);
  sh.getRange('B1').setNote(note);
}

function buildMatchesTab_(ss) {
  var sh = ss.getSheetByName(TABS.matches) || ss.insertSheet(TABS.matches, 1);
  if (sh.getLastRow() < 1) sh.getRange(1, 1, 1, MATCH_HEADERS.length).setValues([MATCH_HEADERS]);
  styleHeader_(sh, MATCH_HEADERS.length);
  var widths = [95, 230, 190, 150, 140, 85, 260, 260, 70, 115, 200, 90, 60];
  widths.forEach(function (w, i) { sh.setColumnWidth(i + 1, w); });
  sh.hideColumns(13);
  sh.getRange('A:L').setFontFamily('Inter').setVerticalAlignment('top');
  sh.getRange('G:H').setWrap(true);
  sh.getRange('F:F').setFontColor('#f5a623');
  sh.setFrozenRows(1);
  sh.setTabColor('#f5a623');

  var statusRange = sh.getRange(2, 10, 1000, 1);
  statusRange.setDataValidation(SpreadsheetApp.newDataValidation()
    .requireValueInList(STATUSES, true).setAllowInvalid(false).build());
  var colours = {
    'To review': ['#eef1ff', '#3d5afe'], 'Applying': ['#fff4e0', '#b26a00'],
    'Applied': ['#e6f6ee', '#16794a'], 'Interviewing': ['#e8f4fd', '#0b63a8'],
    'Offer': ['#d4f5df', '#0a6b2e'], 'Not for me': ['#f1f1f1', '#8a8f98'],
    'Closed': ['#fbe9e9', '#a33a3a']
  };
  var rules = Object.keys(colours).map(function (s) {
    return SpreadsheetApp.newConditionalFormatRule().whenTextEqualTo(s)
      .setBackground(colours[s][0]).setFontColor(colours[s][1])
      .setRanges([statusRange]).build();
  });
  var band = SpreadsheetApp.newConditionalFormatRule()
    .whenFormulaSatisfied('=AND($B2<>"",ISEVEN(ROW()))').setBackground(COLOURS.band)
    .setRanges([sh.getRange(2, 1, 1000, 12)]).build();
  sh.setConditionalFormatRules(rules.concat([band]));
}

function styleHeader_(sh, n) {
  sh.getRange(1, 1, 1, n).setBackground(COLOURS.ink).setFontColor('#ffffff')
    .setFontWeight('bold').setFontFamily('Inter');
  sh.setRowHeight(1, 32);
  sh.getRange(1, 1, 1, n).setVerticalAlignment('middle');
}

function removeDefaultSheet_(ss) {
  var s = ss.getSheetByName('Sheet1');
  if (s && s.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(s);
}

// ───────────────────────────── Forms ─────────────────────────────

function createSetupForm_(ss) {
  var form = FormApp.create('Job Concierge — setup questionnaire');
  form.setDescription('Tell the Job Concierge what you\'re looking for. ' +
    'Submit again any time to change your answers. Only you see this.');
  form.setCollectEmail(false);
  form.addTextItem().setTitle('Email for your daily digest')
    .setRequired(true).setValidation(FormApp.createTextValidation()
      .requireTextIsEmail().build());
  form.addParagraphTextItem().setTitle('Role titles you want')
    .setHelpText('One per line, e.g.\nOperations Manager\nExecutive Assistant\nProduction Coordinator')
    .setRequired(true);
  form.addParagraphTextItem().setTitle('Keywords that make a role a strong match')
    .setHelpText('Separate with commas, e.g. automation, Notion, onboarding, events');
  form.addParagraphTextItem().setTitle('Keywords that are a bonus')
    .setHelpText('Separate with commas, e.g. film, travel, start-up, four-day week');
  form.addParagraphTextItem().setTitle('Words that rule a role out')
    .setHelpText('Separate with commas, e.g. sales quota, commission, senior director, on call');
  form.addCheckboxItem().setTitle('Where can you work from?')
    .setChoiceValues(['Fully remote', 'Hybrid', 'In an office'])
    .setRequired(true);
  form.addParagraphTextItem().setTitle('Which places are OK?')
    .setHelpText('Countries, regions or cities, separated by commas, e.g. UK, London, EMEA, Europe')
    .setRequired(true);
  form.addTextItem().setTitle('Lowest salary you would take')
    .setHelpText('Just the number, e.g. 45000. Leave blank to skip.')
    .setValidation(FormApp.createTextValidation().requireNumber().build());
  form.addMultipleChoiceItem().setTitle('Currency').setChoiceValues(['GBP', 'USD', 'EUR']);
  form.addParagraphTextItem().setTitle('Companies to watch')
    .setHelpText('One per line: company name, then its careers page link.\n' +
      'e.g. Netflix, https://jobs.netflix.com\nCanva, https://www.lifeatcanva.com/en/jobs\n' +
      'A name on its own works too; the script will try to find the board.');
  form.addParagraphTextItem().setTitle('Places you usually look')
    .setHelpText('Job boards, newsletters or communities you check, e.g. LinkedIn, Otta, ProductionBase. ' +
      'Your digest will remind you to check these.');
  form.setConfirmationMessage('Saved! Your criteria are in the sheet. The next search will use them.');

  PropertiesService.getDocumentProperties().setProperty('SETUP_FORM_ID', form.getId());
  ScriptApp.newTrigger('onSetupSubmit').forForm(form).onFormSubmit().create();
  moveFormNextToSheet_(form, ss);
  return form;
}

function createAddCompanyForm_(ss) {
  var form = FormApp.create('Job Concierge — add a company');
  form.setDescription('Spotted a company you\'d love to work for? Add it here and it joins your watchlist.');
  form.addTextItem().setTitle('Company name').setRequired(true);
  form.addTextItem().setTitle('Careers page link')
    .setHelpText('Their jobs page, or any job ad from them. Leave blank if you don\'t have it.');
  form.addParagraphTextItem().setTitle('Why are you interested? (optional)');
  form.setConfirmationMessage('Added to your watchlist. 🎉');
  PropertiesService.getDocumentProperties().setProperty('ADD_FORM_ID', form.getId());
  ScriptApp.newTrigger('onAddCompanySubmit').forForm(form).onFormSubmit().create();
  moveFormNextToSheet_(form, ss);
  return form;
}

function moveFormNextToSheet_(form, ss) {
  try {
    var file = DriveApp.getFileById(form.getId());
    var parents = DriveApp.getFileById(ss.getId()).getParents();
    if (parents.hasNext()) file.moveTo(parents.next());
  } catch (e) { /* not essential */ }
}

function linkFormsOnStartTab_(ss) {
  var props = PropertiesService.getDocumentProperties();
  var sh = ss.getSheetByName(TABS.start);
  var ids = [props.getProperty('SETUP_FORM_ID'), props.getProperty('ADD_FORM_ID')];
  ids.forEach(function (id, i) {
    if (!id) return;
    var url = FormApp.openById(id).getPublishedUrl();
    sh.getRange(11 + i, 2).setFormula('=HYPERLINK("' + url + '","Open ↗")')
      .setFontColor(COLOURS.accent);
  });
}

function showSetupForm() { showFormLink_('SETUP_FORM_ID', 'Your setup questionnaire'); }
function showAddCompanyForm() { showFormLink_('ADD_FORM_ID', 'Add a company'); }

function showFormLink_(key, title) {
  var id = PropertiesService.getDocumentProperties().getProperty(key);
  if (!id) { SpreadsheetApp.getUi().alert('Run Job Concierge → 1. Set up first.'); return; }
  var url = FormApp.openById(id).getPublishedUrl();
  var html = HtmlService.createHtmlOutput(
    '<div style="font-family:Inter,Arial,sans-serif;padding:8px 4px">' +
    '<p><a href="' + url + '" target="_blank" style="font-size:16px;color:#3d5afe">Open the form ↗</a></p>' +
    '<p style="color:#8a8f98;font-size:12px">Tip: bookmark it on your phone so you can add companies on the go.</p></div>')
    .setWidth(340).setHeight(130);
  SpreadsheetApp.getUi().showModalDialog(html, title);
}

/** Form trigger: saves questionnaire answers to My Criteria and companies to the Watchlist. */
function onSetupSubmit(e) {
  var answers = {};
  e.response.getItemResponses().forEach(function (ir) {
    var v = ir.getResponse();
    answers[ir.getItem().getTitle()] = Array.isArray(v) ? v.join(', ') : v;
  });
  var workModes = (answers['Where can you work from?'] || '').toLowerCase();
  var places = answers['Which places are OK?'] || '';
  if (workModes.indexOf('remote') > -1 && !/\bremote\b/i.test(places)) places = 'Remote, ' + places;

  var values = {
    email: answers['Email for your daily digest'] || '',
    titles: answers['Role titles you want'] || '',
    mustHave: answers['Keywords that make a role a strong match'] || '',
    niceToHave: answers['Keywords that are a bonus'] || '',
    avoid: answers['Words that rule a role out'] || '',
    locations: places,
    salaryFloor: answers['Lowest salary you would take'] || '',
    currency: answers['Currency'] || 'GBP',
    places: answers['Places you usually look'] || ''
  };
  var ss = SpreadsheetApp.getActiveSpreadsheet() || openOwnSpreadsheet_();
  writeCriteria_(ss, values);

  var companies = parseCompanyLines(answers['Companies to watch'] || '');
  companies.forEach(function (c) { addToWatchlist_(ss, c.name, c.url); });
}

/** Form trigger: adds one company to the Watchlist. */
function onAddCompanySubmit(e) {
  var a = {};
  e.response.getItemResponses().forEach(function (ir) { a[ir.getItem().getTitle()] = ir.getResponse(); });
  var ss = SpreadsheetApp.getActiveSpreadsheet() || openOwnSpreadsheet_();
  addToWatchlist_(ss, a['Company name'], a['Careers page link'] || '');
}

function openOwnSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty('SHEET_ID');
  return SpreadsheetApp.openById(id);
}

function writeCriteria_(ss, values) {
  var sh = ss.getSheetByName(TABS.criteria);
  var data = sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues();
  data.forEach(function (row, i) {
    var key = row[2];
    if (values.hasOwnProperty(key) && values[key] !== '') sh.getRange(i + 2, 2).setValue(values[key]);
  });
}

function addToWatchlist_(ss, name, url) {
  if (!name && !url) return;
  var sh = ss.getSheetByName(TABS.watchlist);
  var existing = sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues() : [];
  var dupe = existing.some(function (r) {
    return (name && String(r[0]).toLowerCase().trim() === String(name).toLowerCase().trim()) ||
      (url && String(r[1]).trim() === String(url).trim());
  });
  if (dupe) return;
  sh.appendRow([name || '', url || '', '', '', 'New — checked on next run', '', '',
    Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd')]);
}

// ───────────────────────────── Triggers ─────────────────────────────

function turnOnDaily(silent) {
  PropertiesService.getScriptProperties()
    .setProperty('SHEET_ID', SpreadsheetApp.getActiveSpreadsheet().getId());
  var exists = ScriptApp.getProjectTriggers().some(function (t) {
    return t.getHandlerFunction() === 'runSearch';
  });
  if (!exists) ScriptApp.newTrigger('runSearch').timeBased().everyDays(1).atHour(8).create();
  if (silent !== true) SpreadsheetApp.getUi().alert('Daily search is on. It runs between 8 and 9 am.');
}

function turnOffDaily() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runSearch') ScriptApp.deleteTrigger(t);
  });
  SpreadsheetApp.getUi().alert('Daily search is off. Turn it back on from the menu any time.');
}

function addAdzunaKey() {
  var ui = SpreadsheetApp.getUi();
  var id = ui.prompt('Adzuna App ID',
    'Get a free key at developer.adzuna.com (Register → Dashboard). Paste the App ID:',
    ui.ButtonSet.OK_CANCEL);
  if (id.getSelectedButton() !== ui.Button.OK) return;
  var key = ui.prompt('Adzuna App Key', 'Now paste the App Key:', ui.ButtonSet.OK_CANCEL);
  if (key.getSelectedButton() !== ui.Button.OK) return;
  var country = ui.prompt('Country',
    'Two-letter country code for the job ads to search (gb, us, de, fr, nl, au, ca…). Default: gb',
    ui.ButtonSet.OK_CANCEL);
  var props = PropertiesService.getUserProperties();
  props.setProperty('ADZUNA_ID', id.getResponseText().trim());
  props.setProperty('ADZUNA_KEY', key.getResponseText().trim());
  props.setProperty('ADZUNA_COUNTRY', (country.getResponseText().trim() || 'gb').toLowerCase());
  ui.alert('Saved. Your next search will also look for matching roles at companies across Adzuna.');
}

// ───────────────────────────── The search ─────────────────────────────

function runSearchFromMenu() {
  var summary = runSearch();
  SpreadsheetApp.getUi().alert('Search finished',
    summary.added + ' new match(es) added, ' + summary.closed + ' marked closed.\n' +
    summary.boards + ' company board(s) read' + (summary.unreadable ? ', ' + summary.unreadable +
      ' couldn\'t be read (see Watchlist)' : '') + '.', SpreadsheetApp.getUi().ButtonSet.OK);
}

function runSearch() {
  var ss = SpreadsheetApp.getActiveSpreadsheet() || openOwnSpreadsheet_();
  var criteria = readCriteria_(ss);
  if (!criteria.titles.length) throw new Error('Fill in your setup questionnaire first: no role titles yet.');

  var watch = ss.getSheetByName(TABS.watchlist);
  var matches = ss.getSheetByName(TABS.matches);
  var today = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd');

  // 1. Work out which job board each watched company uses.
  var wRows = watch.getLastRow() > 1 ? watch.getRange(2, 1, watch.getLastRow() - 1, 8).getValues() : [];
  wRows.forEach(function (r, i) {
    if (r[4] === 'Paused') return;
    if (!r[2] || !r[3]) {
      var found = resolveBoard_(r[0], r[1]);
      r[2] = found ? found.type : '';
      r[3] = found ? found.id : '';
      r[4] = found ? 'Reading' : 'Can\'t read this board — check it yourself';
    }
  });

  // 2. Fetch every readable board in parallel batches.
  var boards = wRows.filter(function (r) { return r[2] && r[3] && r[4] !== 'Paused'; });
  var results = fetchBoards_(boards.map(function (r) { return { type: r[2], id: r[3], company: r[0] }; }));

  // 3. Existing rows, for duplicates and closed detection.
  var last = matches.getLastRow();
  var existing = last > 1 ? matches.getRange(2, 1, last - 1, MATCH_HEADERS.length).getValues() : [];
  var seenKeys = {};
  existing.forEach(function (r) { if (r[12]) seenKeys[r[12]] = true; });

  var liveKeys = {}, fetchedBoards = {}, newRows = [], unreadable = 0;
  boards.forEach(function (r, i) {
    var res = results[i];
    r[6] = today;
    if (!res.ok) { r[4] = 'Couldn\'t load today (' + res.error + ')'; unreadable++; return; }
    r[4] = 'Reading'; r[5] = res.jobs.length;
    fetchedBoards[r[2] + ':' + r[3]] = true;
    res.jobs.forEach(function (job) {
      liveKeys[job.key] = true;
      if (seenKeys[job.key]) return;
      var s = scoreJob(job, criteria);
      if (s.keep) { newRows.push(toRow_(job, s, today)); seenKeys[job.key] = true; }
    });
  });

  // 4. Optional discovery: Adzuna searches every company's ads.
  var adzuna = searchAdzuna_(criteria);
  adzuna.forEach(function (job) {
    if (seenKeys[job.key]) return;
    if (sameRoleLogged_(job, existing, newRows)) return;
    var s = scoreJob(job, criteria);
    if (s.keep) { newRows.push(toRow_(job, s, today)); seenKeys[job.key] = true; }
  });

  // 5. Mark roles that vanished from a board we read today as Closed.
  var closed = 0;
  existing.forEach(function (r, i) {
    var key = String(r[12] || '');
    var boardKey = key.split('|')[0];
    if (!key || !fetchedBoards[boardKey]) return;
    if (KEEP_STATUSES.indexOf(r[9]) > -1) return;
    if (!liveKeys[key]) {
      matches.getRange(i + 2, 10).setValue('Closed');
      matches.getRange(i + 2, 11).setValue('Gone from their job board on ' + today);
      closed++;
    }
  });

  // 6. Write new matches, best first, and save the Watchlist.
  newRows.sort(function (a, b) { return b[13] - a[13]; });
  newRows = newRows.slice(0, MAX_NEW_PER_RUN).map(function (r) { return r.slice(0, 13); });
  if (newRows.length) {
    matches.getRange(matches.getLastRow() + 1, 1, newRows.length, MATCH_HEADERS.length).setValues(newRows);
  }
  if (wRows.length) watch.getRange(2, 1, wRows.length, 8).setValues(wRows);

  // 7. Digest email.
  unreadable += wRows.filter(function (r) { return /^Can't read/.test(r[4]); }).length;
  sendDigest_(ss, criteria, newRows, closed, unreadable);
  var failedToday = boards.filter(function (r) { return /^Couldn't load/.test(r[4]); }).length;
  return { added: newRows.length, closed: closed, boards: boards.length - failedToday, unreadable: unreadable };
}

function readCriteria_(ss) {
  var sh = ss.getSheetByName(TABS.criteria);
  var raw = {};
  sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues().forEach(function (r) { raw[r[2]] = r[1]; });
  return normaliseCriteria(raw);
}

function toRow_(job, s, today) {
  var link = job.url ? '=HYPERLINK("' + String(job.url).replace(/"/g, '%22') + '","Open ↗")' : '';
  return [today, job.title, job.company, job.location || '', job.salaryText || '',
    stars(s.score), s.reasons.join(' · '), s.warnings.join(' · '), link, 'To review', '',
    job.source, job.key, s.score];
}

function sameRoleLogged_(job, existing, newRows) {
  var t = (job.title + '|' + job.company).toLowerCase();
  return existing.concat(newRows).some(function (r) {
    return (String(r[1]) + '|' + String(r[2])).toLowerCase() === t;
  });
}

// ───────────────────────────── Job boards ─────────────────────────────

/** Finds the board for a company from its careers link, page contents, or name. */
function resolveBoard_(name, url) {
  var direct = detectBoard(url);
  if (direct) return direct;
  if (url) {
    try {
      var html = UrlFetchApp.fetch(url, { muteHttpExceptions: true, followRedirects: true }).getContentText();
      var embedded = detectBoardInHtml(html);
      if (embedded) return embedded;
    } catch (e) { /* fall through to guessing */ }
  }
  var guesses = slugGuesses(name);
  for (var i = 0; i < guesses.length; i++) {
    var types = ['greenhouse', 'ashby', 'lever'];
    for (var j = 0; j < types.length; j++) {
      var res = fetchBoards_([{ type: types[j], id: guesses[i], company: name }])[0];
      if (res.ok && res.jobs.length) return { type: types[j], id: guesses[i] };
    }
  }
  return null;
}

function boardRequest_(b) {
  var id = encodeURIComponent(b.id);
  switch (b.type) {
    case 'greenhouse': return 'https://boards-api.greenhouse.io/v1/boards/' + id + '/jobs?content=true';
    case 'lever': return 'https://api.lever.co/v0/postings/' + id + '?mode=json';
    case 'lever-eu': return 'https://api.eu.lever.co/v0/postings/' + id + '?mode=json';
    case 'ashby': return 'https://api.ashbyhq.com/posting-api/job-board/' + id + '?includeCompensation=true';
    case 'workable': return 'https://apply.workable.com/api/v1/widget/accounts/' + id;
  }
  return null;
}

function fetchBoards_(boards) {
  var out = [];
  for (var i = 0; i < boards.length; i += FETCH_BATCH) {
    var slice = boards.slice(i, i + FETCH_BATCH);
    var reqs = slice.map(function (b) {
      return { url: boardRequest_(b), muteHttpExceptions: true, headers: { Accept: 'application/json' } };
    });
    var resps;
    try { resps = UrlFetchApp.fetchAll(reqs); } catch (e) {
      slice.forEach(function () { out.push({ ok: false, error: 'network error', jobs: [] }); });
      continue;
    }
    resps.forEach(function (r, k) {
      var code = r.getResponseCode();
      if (code !== 200) { out.push({ ok: false, error: 'HTTP ' + code, jobs: [] }); return; }
      try {
        out.push({ ok: true, jobs: parseBoard(slice[k], JSON.parse(r.getContentText())) });
      } catch (e) { out.push({ ok: false, error: 'unreadable reply', jobs: [] }); }
    });
  }
  return out;
}

function searchAdzuna_(criteria) {
  var p = PropertiesService.getUserProperties();
  var id = p.getProperty('ADZUNA_ID'), key = p.getProperty('ADZUNA_KEY');
  if (!id || !key) return [];
  var country = p.getProperty('ADZUNA_COUNTRY') || 'gb';
  var reqs = criteria.titles.slice(0, 8).map(function (t) {
    var q = 'app_id=' + encodeURIComponent(id) + '&app_key=' + encodeURIComponent(key) +
      '&results_per_page=25&max_days_old=7&sort_by=date&what_phrase=' + encodeURIComponent(t) +
      '&content-type=application/json';
    if (criteria.salaryFloor) q += '&salary_min=' + Math.round(criteria.salaryFloor * 0.85);
    return { url: 'https://api.adzuna.com/v1/api/jobs/' + country + '/search/1?' + q, muteHttpExceptions: true };
  });
  var jobs = [];
  try {
    UrlFetchApp.fetchAll(reqs).forEach(function (r) {
      if (r.getResponseCode() !== 200) return;
      jobs = jobs.concat(parseAdzuna(JSON.parse(r.getContentText())));
    });
  } catch (e) { /* discovery is a bonus; ignore failures */ }
  return jobs;
}

// ───────────────────────────── Digest ─────────────────────────────

function sendDigest_(ss, criteria, rows, closed, unreadable) {
  if (!criteria.email) return;
  if (!rows.length && !closed) return; // no news, no email
  var url = ss.getUrl();
  var items = rows.map(function (r) {
    var link = (String(r[8]).match(/HYPERLINK\("([^"]+)"/) || [])[1] || url;
    return '<tr><td style="padding:10px 0;border-bottom:1px solid #eee">' +
      '<a href="' + link + '" style="color:#1f2430;font-weight:600;text-decoration:none">' + esc_(r[1]) + '</a>' +
      '<div style="color:#8a8f98;font-size:13px">' + esc_(r[2]) + ' · ' + esc_(r[3]) +
      (r[4] ? ' · ' + esc_(r[4]) : '') + '</div>' +
      '<div style="font-size:13px;margin-top:4px"><span style="color:#f5a623">' + r[5] + '</span> ' +
      esc_(r[6]) + '</div>' +
      (r[7] ? '<div style="font-size:12px;color:#a33a3a;margin-top:2px">' + esc_(r[7]) + '</div>' : '') +
      '</td></tr>';
  }).join('');
  var reminder = criteria.places ? '<p style="font-size:13px;color:#8a8f98">Don\'t forget your usual spots: ' +
    esc_(criteria.places) + '</p>' : '';
  var html = '<div style="font-family:Inter,Arial,sans-serif;max-width:560px;color:#1f2430">' +
    '<h2 style="margin:0 0 4px">Your job matches</h2>' +
    '<p style="color:#8a8f98;margin:0 0 16px">' + rows.length + ' new · ' + closed + ' closed' +
    (unreadable ? ' · ' + unreadable + ' board(s) couldn\'t be read' : '') + '</p>' +
    (rows.length ? '<table style="width:100%;border-collapse:collapse">' + items + '</table>' :
      '<p>No new matches today.</p>') + reminder +
    '<p><a href="' + url + '" style="color:#3d5afe">Open your sheet ↗</a></p>' +
    '<p style="font-size:11px;color:#b0b4ba">Job Concierge never applies for you. Every role is a suggestion to review.</p></div>';
  MailApp.sendEmail({ to: criteria.email, subject: 'Job Concierge: ' + rows.length + ' new match' +
    (rows.length === 1 ? '' : 'es'), htmlBody: html });
}

function esc_(s) {
  return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// ═════════════════ Pure helpers (no Google services; tested in Node) ═════════════════

function splitList(text) {
  return String(text || '').split(/[\n,;]+/).map(function (s) { return s.trim(); })
    .filter(function (s) { return s.length; });
}

function normaliseCriteria(raw) {
  var floor = parseFloat(String(raw.salaryFloor || '').replace(/[^0-9.]/g, ''));
  var min = parseFloat(raw.minScore);
  return {
    email: String(raw.email || '').trim(),
    // One title per line; a single line can also be comma-separated.
    titles: /\n/.test(String(raw.titles || ''))
      ? String(raw.titles).split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean)
      : splitList(raw.titles),
    mustHave: splitList(raw.mustHave),
    niceToHave: splitList(raw.niceToHave),
    avoid: splitList(raw.avoid),
    locations: splitList(raw.locations).map(function (s) { return s.toLowerCase(); }),
    salaryFloor: isNaN(floor) ? 0 : floor,
    currency: String(raw.currency || 'GBP').toUpperCase().trim() || 'GBP',
    minScore: isNaN(min) ? 40 : min,
    places: String(raw.places || '').trim()
  };
}

/** One company per line: "Name, link", "Name - link", a bare link or a bare name. */
function parseCompanyLines(text) {
  return String(text || '').split(/\n+/).map(function (line) {
    line = line.trim();
    if (!line) return null;
    var m = line.match(/https?:\/\/\S+/);
    var url = m ? m[0].replace(/[),.]+$/, '') : '';
    var name = line.replace(/https?:\/\/\S+/, '').replace(/[\s,;:\-–—|]+$/, '').replace(/^[\s,;:\-–—|]+/, '').trim();
    if (!name && url) name = nameFromUrl(url);
    return { name: name, url: url };
  }).filter(Boolean);
}

function nameFromUrl(url) {
  var b = detectBoard(url);
  if (b) return b.id;
  var host = String(url).replace(/^https?:\/\//, '').split('/')[0].replace(/^(www|jobs|careers|apply)\./, '');
  var part = host.split('.')[0];
  return part.charAt(0).toUpperCase() + part.slice(1);
}

/** Recognises a job-board link and returns {type, id}, or null. */
function detectBoard(url) {
  url = String(url || '').trim();
  if (!url) return null;
  var m;
  if ((m = url.match(/greenhouse\.io\/(?:embed\/job_board\?for=|v1\/boards\/)?([A-Za-z0-9_-]+)/i)) &&
    !/^(embed|v1)$/i.test(m[1])) return { type: 'greenhouse', id: m[1] };
  if ((m = url.match(/[?&]for=([A-Za-z0-9_-]+)/)) && /greenhouse/i.test(url)) return { type: 'greenhouse', id: m[1] };
  if ((m = url.match(/jobs\.eu\.lever\.co\/([A-Za-z0-9_.-]+)/i))) return { type: 'lever-eu', id: m[1] };
  if ((m = url.match(/jobs\.lever\.co\/([A-Za-z0-9_.-]+)/i))) return { type: 'lever', id: m[1] };
  if ((m = url.match(/(?:jobs\.ashbyhq\.com|api\.ashbyhq\.com\/posting-api\/job-board)\/([A-Za-z0-9_.%-]+)/i)))
    return { type: 'ashby', id: decodeURIComponent(m[1]) };
  if ((m = url.match(/apply\.workable\.com\/(?:api\/v\d\/widget\/accounts\/)?([A-Za-z0-9_-]+)/i)) && m[1] !== 'api')
    return { type: 'workable', id: m[1] };
  if ((m = url.match(/^https?:\/\/([A-Za-z0-9-]+)\.workable\.com/i)) && !/^(apply|www)$/i.test(m[1]))
    return { type: 'workable', id: m[1] };
  return null;
}

/** Looks inside a careers page for an embedded board link. */
function detectBoardInHtml(html) {
  html = String(html || '');
  var patterns = [
    /https?:\/\/(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/embed\/job_board(?:\/js)?\?for=[A-Za-z0-9_-]+/i,
    /https?:\/\/(?:boards|job-boards)(?:\.eu)?\.greenhouse\.io\/[A-Za-z0-9_-]+/i,
    /https?:\/\/jobs(?:\.eu)?\.lever\.co\/[A-Za-z0-9_.-]+/i,
    /https?:\/\/jobs\.ashbyhq\.com\/[A-Za-z0-9_.%-]+/i,
    /https?:\/\/apply\.workable\.com\/[A-Za-z0-9_-]+/i
  ];
  for (var i = 0; i < patterns.length; i++) {
    var m = html.match(patterns[i]);
    if (m) { var b = detectBoard(m[0]); if (b) return b; }
  }
  return null;
}

function slugGuesses(name) {
  var n = String(name || '').toLowerCase().replace(/&/g, 'and')
    .replace(/\b(ltd|limited|inc|plc|llc|group|studios?|the)\b/g, '').trim();
  if (!n) return [];
  var squashed = n.replace(/[^a-z0-9]/g, '');
  var dashed = n.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return squashed === dashed ? [squashed] : [squashed, dashed];
}

function stripHtml(s) {
  return String(s || '')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ').trim();
}

/** Turns a board's JSON into a common job shape. */
function parseBoard(board, data) {
  var key = function (id) { return board.type + ':' + board.id + '|' + id; };
  if (board.type === 'greenhouse') {
    return (data.jobs || []).map(function (j) {
      var desc = stripHtml(j.content);
      return { key: key(j.id), title: j.title, company: board.company,
        location: j.location ? j.location.name : '', url: j.absolute_url, description: desc,
        salaryText: salaryFromText(desc), source: 'Greenhouse' };
    });
  }
  if (board.type === 'lever' || board.type === 'lever-eu') {
    return (data || []).map(function (j) {
      var c = j.categories || {};
      var loc = [c.location, j.workplaceType && j.workplaceType !== 'unspecified' ? j.workplaceType : '']
        .filter(Boolean).join(' · ');
      var sal = j.salaryRange ? formatRange(j.salaryRange.min, j.salaryRange.max, j.salaryRange.currency) : '';
      var desc = (j.descriptionPlain || '') + ' ' + (j.additionalPlain || '') + ' ' +
        (j.lists || []).map(function (l) { return l.text + ' ' + stripHtml(l.content); }).join(' ');
      return { key: key(j.id), title: j.text, company: board.company, location: loc, url: j.hostedUrl,
        description: desc, salaryText: sal || salaryFromText(desc), source: 'Lever' };
    });
  }
  if (board.type === 'ashby') {
    return (data.jobs || []).filter(function (j) { return j.isListed !== false; }).map(function (j) {
      var loc = [j.location, j.isRemote ? 'Remote' : '', j.workplaceType || ''].filter(Boolean)
        .filter(function (v, i, a) { return a.indexOf(v) === i; }).join(' · ');
      var comp = j.compensation && (j.compensation.compensationTierSummary || j.compensation.scrapeableCompensationSalarySummary);
      var desc = j.descriptionPlain || stripHtml(j.descriptionHtml);
      return { key: key(j.id), title: j.title, company: board.company, location: loc, url: j.jobUrl,
        description: desc, salaryText: comp || salaryFromText(desc), source: 'Ashby' };
    });
  }
  if (board.type === 'workable') {
    return (data.jobs || []).map(function (j) {
      var loc = [j.city, j.country, j.telecommuting ? 'Remote' : ''].filter(Boolean).join(', ');
      return { key: key(j.shortcode || j.id), title: j.title, company: board.company || data.name,
        location: loc, url: j.url || j.shortlink, description: '', salaryText: '', source: 'Workable' };
    });
  }
  return [];
}

function parseAdzuna(data) {
  return (data.results || []).map(function (j) {
    return { key: 'adzuna|' + j.id, title: stripHtml(j.title),
      company: j.company ? j.company.display_name : 'Unknown company',
      location: j.location ? j.location.display_name : '', url: j.redirect_url,
      description: stripHtml(j.description),
      salaryText: j.salary_min ? formatRange(j.salary_min, j.salary_max, '') +
        (j.salary_is_predicted === '1' ? ' (estimate)' : '') : '',
      source: 'Adzuna' };
  });
}

function formatRange(min, max, currency) {
  var sym = { GBP: '£', USD: '$', EUR: '€' }[String(currency || '').toUpperCase()] || '';
  var f = function (n) { return sym + Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ','); };
  if (min && max && min !== max) return f(min) + '–' + f(max);
  return min || max ? f(min || max) : '';
}

/** Finds the first salary-looking figure in a description, e.g. "£45,000 - £55,000" or "$120k–150k". */
function salaryFromText(text) {
  var m = String(text || '').match(
    /([£$€])\s?(\d{2,3}(?:[,.]\d{3})+|\d{2,3}(?:\.\d)?\s?[kK])(?:\s*(?:-|–|—|to)\s*([£$€])?\s?(\d{2,3}(?:[,.]\d{3})+|\d{2,3}(?:\.\d)?\s?[kK]))?/);
  return m ? m[0].replace(/\s+/g, ' ').trim() : '';
}

/** Returns {min, max, currency} in whole units from a salary string, or null. */
function parseSalary(text) {
  var s = String(text || '');
  var cur = /£|GBP/i.test(s) ? 'GBP' : /€|EUR/i.test(s) ? 'EUR' : /\$|USD/i.test(s) ? 'USD' : '';
  var nums = [];
  var re = /(\d{1,3}(?:[,.]\d{3})+|\d+(?:\.\d+)?)\s?([kK])?/g, m;
  while ((m = re.exec(s))) {
    var n = parseFloat(m[1].replace(/[,.](?=\d{3}\b)/g, ''));
    if (m[2]) n *= 1000;
    if (n >= 10000 && n < 2000000) nums.push(n);
  }
  if (!nums.length) return null;
  if (/hour|\/hr|per hr|day rate|per day|\/day/i.test(s)) return null; // not annual — don't judge
  return { min: Math.min.apply(null, nums), max: Math.max.apply(null, nums), currency: cur };
}

function containsWord(text, word) {
  var w = String(word).toLowerCase().trim();
  if (!w) return false;
  var esc = w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s+');
  return new RegExp('(^|[^a-z0-9])' + esc + '($|[^a-z0-9])', 'i').test(String(text || ''));
}

function expandLocations(locs) {
  var out = [];
  locs.forEach(function (l) {
    out.push(l);
    (LOCATION_ALIASES[l] || []).forEach(function (a) { out.push(a); });
  });
  return out.filter(function (v, i, a) { return a.indexOf(v) === i; });
}

/** Can this person work where the job is? Returns 'yes', 'no' or 'unknown'. */
function locationFit(jobLocation, acceptedLocs) {
  var loc = String(jobLocation || '').toLowerCase();
  if (!loc.trim()) return 'unknown';
  var accepted = expandLocations(acceptedLocs);
  var acceptsRemote = accepted.indexOf('remote') > -1;
  var places = accepted.filter(function (l) { return l !== 'remote'; });
  // A region is fine if it is one of your places, or contains one (EMEA contains the UK).
  var regionOk = function (r) {
    return ANYWHERE_WORDS.indexOf(r) > -1 || places.indexOf(r) > -1 ||
      (LOCATION_ALIASES[r] || []).some(function (a) { return places.indexOf(a) > -1; });
  };
  if (places.some(function (p) { return containsWord(loc, p); })) return 'yes';
  var regions = KNOWN_REGIONS.filter(function (r) { return containsWord(loc, r); });
  var isRemote = /remote|anywhere|distributed|work from home|wfh/.test(loc);
  if (isRemote) {
    if (!acceptsRemote) return 'no';
    return regions.some(function (r) { return !regionOk(r); }) ? 'no' : 'yes';
  }
  if (regions.length && regions.some(function (r) { return ANYWHERE_WORDS.indexOf(r) === -1 && regionOk(r); }))
    return 'yes';
  return 'no';
}

function titleFit(title, wanted) {
  var t = String(title || '').toLowerCase();
  var best = 0;
  wanted.forEach(function (w) {
    var wl = w.toLowerCase();
    if (containsWord(t, wl)) { best = Math.max(best, 1); return; }
    var words = wl.split(/\s+/).filter(function (x) { return x.length > 2 && ['and', 'the', 'for'].indexOf(x) === -1; });
    if (!words.length) return;
    var hit = words.filter(function (x) { return containsWord(t, x); }).length;
    if (hit / words.length >= 0.5) best = Math.max(best, hit === words.length ? 0.8 : 0.5);
  });
  return best;
}

/** Scores a job 0–100 against the criteria and explains why. */
function scoreJob(job, c) {
  var reasons = [], warnings = [], score = 0;
  var title = job.title || '', text = title + ' ' + (job.description || '');

  var avoidedTitle = c.avoid.filter(function (w) { return containsWord(title, w); });
  if (avoidedTitle.length) return { keep: false, score: 0, reasons: [], warnings: ['Avoid word in title'] };

  var tf = titleFit(title, c.titles);
  var mustInTitle = c.mustHave.filter(function (k) { return containsWord(title, k); });
  if (tf === 0 && !mustInTitle.length) return { keep: false, score: 0, reasons: [], warnings: [] };
  if (tf >= 1) { score += 40; reasons.push('Title matches'); }
  else if (tf > 0) { score += Math.round(40 * tf); reasons.push('Title close to what you want'); }
  else { score += 15; reasons.push('Title mentions ' + mustInTitle[0]); }

  var lf = locationFit(job.location, c.locations);
  if (lf === 'no') return { keep: false, score: 0, reasons: [], warnings: ['Location'] };
  if (lf === 'yes') { score += 20; reasons.push('Location works'); }
  else { score += 5; warnings.push('Location not stated'); }

  var must = c.mustHave.filter(function (k) { return containsWord(text, k); });
  if (must.length) { score += Math.min(24, must.length * 8); reasons.push('Mentions ' + must.slice(0, 4).join(', ')); }
  var nice = c.niceToHave.filter(function (k) { return containsWord(text, k); });
  if (nice.length) { score += Math.min(12, nice.length * 4); reasons.push('Bonus: ' + nice.slice(0, 3).join(', ')); }

  var avoidedBody = c.avoid.filter(function (w) { return containsWord(job.description, w); });
  if (avoidedBody.length) { score -= 15; warnings.push('Mentions ' + avoidedBody.slice(0, 2).join(', ')); }

  var sal = parseSalary(job.salaryText);
  if (c.salaryFloor) {
    if (!sal) warnings.push('No salary listed');
    else if (sal.currency && sal.currency !== c.currency) warnings.push('Pay in ' + sal.currency);
    else if (sal.max < c.salaryFloor) { score -= 20; warnings.push('Pay below your floor'); }
    else if (sal.min >= c.salaryFloor) { score += 10; reasons.push('Pay meets your floor'); }
    else { score += 4; warnings.push('Bottom of range is under your floor'); }
  }

  score = Math.max(0, Math.min(100, score));
  return { keep: score >= c.minScore, score: score, reasons: reasons, warnings: warnings };
}

function stars(score) {
  var n = score >= 75 ? 5 : score >= 60 ? 4 : score >= 45 ? 3 : score >= 30 ? 2 : 1;
  return new Array(n + 1).join('★');
}

// Lets the Node tests load this file. Apps Script ignores it.
if (typeof module !== 'undefined') {
  module.exports = { splitList: splitList, normaliseCriteria: normaliseCriteria,
    parseCompanyLines: parseCompanyLines, detectBoard: detectBoard, detectBoardInHtml: detectBoardInHtml,
    slugGuesses: slugGuesses, parseBoard: parseBoard, parseAdzuna: parseAdzuna, parseSalary: parseSalary,
    salaryFromText: salaryFromText, locationFit: locationFit, titleFit: titleFit, scoreJob: scoreJob,
    stars: stars, stripHtml: stripHtml };
}
