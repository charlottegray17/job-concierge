const assert = require('assert');
const fs = require('fs');
const vm = require('vm');
const src = fs.readFileSync(require('path').join(__dirname, '..', 'Code.gs'), 'utf8');
const sandbox = { module: { exports: {} } };
vm.createContext(sandbox);
vm.runInContext(src, sandbox);
const J = sandbox.module.exports;
let n = 0; const t = (name, fn) => { fn(); n++; };

t('detect boards', () => {
  const d = u => JSON.stringify(J.detectBoard(u));
  assert.equal(d('https://job-boards.eu.greenhouse.io/nscaleoperationsukltd/jobs/4996366101'), '{"type":"greenhouse","id":"nscaleoperationsukltd"}');
  assert.equal(d('https://boards.greenhouse.io/trustpilot'), '{"type":"greenhouse","id":"trustpilot"}');
  assert.equal(d('https://boards.greenhouse.io/embed/job_board?for=airbnb'), '{"type":"greenhouse","id":"airbnb"}');
  assert.equal(d('https://jobs.lever.co/epoch-ai/72778f6d'), '{"type":"lever","id":"epoch-ai"}');
  assert.equal(d('https://jobs.eu.lever.co/foo'), '{"type":"lever-eu","id":"foo"}');
  assert.equal(d('https://jobs.ashbyhq.com/elevenlabs/abc'), '{"type":"ashby","id":"elevenlabs"}');
  assert.equal(d('https://apply.workable.com/xr/j/123'), '{"type":"workable","id":"xr"}');
  assert.equal(d('https://jobs.netflix.com'), 'null');
  assert.equal(d(''), 'null');
});

t('detect embedded board', () => {
  const html = '<script src="https://boards.greenhouse.io/embed/job_board/js?for=canva"></script>';
  assert.equal(JSON.stringify(J.detectBoardInHtml(html)), '{"type":"greenhouse","id":"canva"}');
  assert.equal(JSON.stringify(J.detectBoardInHtml('<a href="https://jobs.ashbyhq.com/Kairos">')), '{"type":"ashby","id":"Kairos"}');
  assert.equal(J.detectBoardInHtml('<p>nothing</p>'), null);
});

t('company lines', () => {
  const c = J.parseCompanyLines('Netflix, https://jobs.netflix.com\nCanva - https://www.lifeatcanva.com/en/jobs\nhttps://jobs.ashbyhq.com/elevenlabs\nA24\n\n');
  assert.equal(c.length, 4);
  assert.equal(c[0].name, 'Netflix'); assert.equal(c[0].url, 'https://jobs.netflix.com');
  assert.equal(c[1].name, 'Canva');
  assert.equal(c[2].name, 'elevenlabs');
  assert.equal(c[3].name, 'A24'); assert.equal(c[3].url, '');
  assert.deepEqual(Array.from(J.slugGuesses('Working Title Films Ltd')), ['workingtitlefilms', 'working-title-films']);
  assert.deepEqual(Array.from(J.slugGuesses('Trustpilot')), ['trustpilot']);
});

t('salary', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(J.parseSalary('£45,000 – £55,000'))), { min: 45000, max: 55000, currency: 'GBP' });
  assert.deepEqual(JSON.parse(JSON.stringify(J.parseSalary('$120k-150k'))), { min: 120000, max: 150000, currency: 'USD' });
  assert.equal(J.parseSalary('£25 per hour'), null);
  assert.equal(J.parseSalary(''), null);
  assert.equal(J.salaryFromText('The salary is £50,000 - £60,000 plus bonus'), '£50,000 - £60,000');
  assert.equal(J.salaryFromText('No numbers here'), '');
});

t('location', () => {
  const uk = ['remote', 'uk'];
  assert.equal(J.locationFit('London', uk), 'yes');
  assert.equal(J.locationFit('London; UK', uk), 'yes');
  assert.equal(J.locationFit('Remote', uk), 'yes');
  assert.equal(J.locationFit('Remote - United Kingdom; United States', uk), 'yes');
  assert.equal(J.locationFit('Remote (EMEA)', uk), 'yes');
  assert.equal(J.locationFit('Remote - US', uk), 'no');
  assert.equal(J.locationFit('New York', uk), 'no');
  assert.equal(J.locationFit('Berlin', uk), 'no');
  assert.equal(J.locationFit('Remote - Worldwide', uk), 'yes');
  assert.equal(J.locationFit('', uk), 'unknown');
  assert.equal(J.locationFit('Remote', ['london']), 'no');
  assert.equal(J.locationFit('Edinburgh', ['uk']), 'yes');
});

const crit = J.normaliseCriteria({
  titles: 'Operations Manager\nExecutive Assistant\nProduction Coordinator',
  mustHave: 'automation, Notion, onboarding', niceToHave: 'film, travel',
  avoid: 'sales quota, commission, director', locations: 'Remote, UK',
  salaryFloor: '45000', currency: 'GBP', minScore: '40'
});

t('criteria', () => {
  assert.equal(crit.titles.length, 3);
  assert.equal(crit.salaryFloor, 45000);
  assert.deepEqual(Array.from(crit.locations), ['remote', 'uk']);
});

t('scoring', () => {
  const good = J.scoreJob({ title: 'Business Operations Manager', location: 'London', description: 'Build automation in Notion, own onboarding. Film industry.', salaryText: '£50,000 - £60,000' }, crit);
  assert.ok(good.keep, JSON.stringify(good)); assert.ok(good.score >= 75, good.score);
  assert.equal(J.stars(good.score), '★★★★★');
  const us = J.scoreJob({ title: 'Operations Manager', location: 'Remote - US', description: '' }, crit);
  assert.equal(us.keep, false);
  const off = J.scoreJob({ title: 'Software Engineer', location: 'London', description: 'automation' }, crit);
  assert.equal(off.keep, false);
  const dir = J.scoreJob({ title: 'Director of Operations', location: 'London', description: '' }, crit);
  assert.equal(dir.keep, false);
  const low = J.scoreJob({ title: 'Executive Assistant', location: 'London', description: '', salaryText: '£28,000 - £32,000' }, crit);
  assert.ok(low.warnings.includes('Pay below your floor'));
  const kw = J.scoreJob({ title: 'Notion Automation Specialist', location: 'Remote', description: 'onboarding' }, crit);
  assert.ok(kw.keep, JSON.stringify(kw));
});

t('parse boards', () => {
  const gh = J.parseBoard({ type: 'greenhouse', id: 'trustpilot', company: 'Trustpilot' }, { jobs: [{ id: 8419618, title: 'Product & Engineering Operations Manager', location: { name: 'London' }, absolute_url: 'https://x', content: '&lt;p&gt;Pay £60,000 - £70,000&lt;/p&gt;' }] });
  assert.equal(gh[0].key, 'greenhouse:trustpilot|8419618');
  assert.equal(gh[0].description, 'Pay £60,000 - £70,000');
  assert.equal(gh[0].salaryText, '£60,000 - £70,000');
  const lv = J.parseBoard({ type: 'lever', id: 'acme', company: 'Acme' }, [{ id: 'a1', text: 'Ops Lead', categories: { location: 'London' }, workplaceType: 'hybrid', hostedUrl: 'https://l', descriptionPlain: 'hello', salaryRange: { min: 50000, max: 60000, currency: 'GBP' } }]);
  assert.equal(lv[0].location, 'London · hybrid'); assert.equal(lv[0].salaryText, '£50,000–£60,000');
  const ab = J.parseBoard({ type: 'ashby', id: 'k', company: 'K' }, { jobs: [{ id: 'z', title: 'Generalist', location: 'Remote', isRemote: true, jobUrl: 'https://a', descriptionPlain: 'x', compensation: { compensationTierSummary: '$105K – $145K' } }] });
  assert.equal(ab[0].location, 'Remote'); assert.equal(ab[0].salaryText, '$105K – $145K');
  const wk = J.parseBoard({ type: 'workable', id: 'xr', company: 'XR' }, { name: 'XR', jobs: [{ shortcode: 'S1', title: 'AI Ops', city: 'London', country: 'United Kingdom', url: 'https://w' }] });
  assert.equal(wk[0].key, 'workable:xr|S1');
  const az = J.parseAdzuna({ results: [{ id: 9, title: '<strong>Ops</strong> Manager', company: { display_name: 'Foo' }, location: { display_name: 'London' }, redirect_url: 'https://z', description: 'd', salary_min: 45000, salary_max: 50000, salary_is_predicted: '1' }] });
  assert.equal(az[0].title, 'Ops Manager'); assert.equal(az[0].salaryText, '45,000–50,000 (estimate)');
});

console.log(n + ' test groups passed');
