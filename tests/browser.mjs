import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { example, exampleFestivalDate } from '../src/example.ts';

const directory = resolve('dist');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.html': 'text/html' };
const root = '/busbus-live/';
const server = createServer(async (req, res) => {
  const request = new URL(req.url, 'http://localhost');
  const relative = request.pathname.slice(root.length);
  const target = resolve(join(directory, relative || 'index.html'));
  if (!request.pathname.startsWith(root) || !target.startsWith(directory + '/')) {
    res.writeHead(404).end();
    return;
  }
  try {
    const file = await readFile(target);
    res.writeHead(200, { 'Content-Type': mime[target.slice(target.lastIndexOf('.'))] ?? 'application/octet-stream' }).end(file);
  } catch {
    res.writeHead(404).end();
  }
});
server.listen(0, '127.0.0.1');
await once(server, 'listening');
const origin = 'http://127.0.0.1:' + server.address().port + root;
const browser = await chromium.launch({ headless: true });
const folder = process.env.BUSBUDS_SCREENSHOTS;
if (folder) await mkdir(folder, { recursive: true });

async function screenshot(page, name) {
  if (folder) await page.screenshot({ path: join(folder, name + '.png'), fullPage: true, animations: 'disabled' });
}
const viewport = [{ width: 1440, height: 900, tag: 'desktop' }, { width: 390, height: 844, tag: 'mobile' }];

try {
  for (const { width, height, tag } of viewport) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const faults = [];
    page.on('pageerror', error => faults.push(error.message));
    let submission;
    await page.route('**/functions/v1/apply', async route => {
      const body = route.request().postDataJSON();
      if (body.action === 'start') {
        return route.fulfill({ json: { token: 'a'.repeat(64), config: example, siteKey: '', year: 2027, festivalDate: exampleFestivalDate, receipt: submission } });
      }
      assert.equal(body.token, 'a'.repeat(64));
      assert.equal(body.acknowledgement, true);
      assert.equal(body.answers.participation, false);
      assert.equal(Object.hasOwn(body.answers, 'group-name'), false);
      assert.equal(body.language, 'en');
      assert.equal(body.answers.age, '2010-06-26');
      assert.equal(body.festivalDate, exampleFestivalDate);
      submission = { reference: 'BB-TEST', outcome: 'minor_full' };
      return route.fulfill({ json: submission });
    });
    await page.goto(origin);
    await page.getByRole('heading', { name: 'Skal du med på holdet?' }).waitFor();
    await screenshot(page, tag + '-public');
    await page.getByLabel('Sprog').selectOption('en');
    await page.getByRole('button', { name: 'Start application' }).click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('alert').getByText('Complete this field to continue.').waitFor();
    await page.getByLabel('What is your date of birth?').fill('2009-06-27');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('radio', { name: 'Yes', exact: true }).locator('..').click();
    await page.getByRole('textbox', { name: 'What is your group called?' }).fill('Fictional group');
    await screenshot(page, tag + '-question');
    await page.getByRole('button', { name: 'Back' }).click();
    await page.getByRole('radio', { name: 'No', exact: true }).locator('..').click();
    await page.getByRole('radio', { name: 'No', exact: true }).locator('..').click();
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('textbox', { name: 'Full name' }).fill('Example Volunteer');
    await page.getByRole('textbox', { name: 'Email' }).fill('example@example.invalid');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('heading', { name: 'Review your application' }).waitFor();
    assert.equal(await page.getByText('Fictional group').count(), 0);
    await page.getByRole('button', { name: 'Edit answer · What is your date of birth?' }).click();
    await page.getByLabel('What is your date of birth?').fill('2010-06-26');
    await page.getByRole('button', { name: 'Continue' }).click();
    await page.getByRole('checkbox', { name: 'I have read how my information is used.' }).check();
    await page.getByRole('button', { name: 'Submit application' }).click();
    await page.getByRole('heading', { name: 'You’re on the list' }).waitFor();
    assert.ok(await page.getByText('BB-TEST').isVisible());
    await page.reload();
    await page.getByText('BB-TEST').waitFor();
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    assert.deepEqual(faults, []);
    await page.close();
    process.stdout.write('PASS public application and receipt on ' + tag + '\n');
  }

  for (const { width, height, tag } of viewport) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    const api = 'https://ueiayippphyvkmshpyxi.supabase.co';
    const identity = { id: '18a0f1f8-3520-4670-8ff3-5fc146c28302', email: 'admin@example.invalid', aud: 'authenticated' };
    const encode = (item) => Buffer.from(JSON.stringify(item)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = encode({ alg: 'HS256' }) + '.' + encode({ sub: identity.id, aud: 'authenticated', exp }) + '.test';
    let allowAdmin = false;
    let liveVersion = null;
    const newDraftId = 'cc6a45e8-0ddc-4c79-9a72-598be78f9999';
    let season = { year: 2027, minor: 'open', adult: 'full', starts_on: exampleFestivalDate };
    let version = {
      id: 'cc6a45e8-0ddc-4c79-9a72-598be78f2027', season_year: 2027, config: structuredClone(example),
      revision: 1, published_at: null, created_at: '2026-12-11T08:30:00Z', updated_at: '2026-12-11T08:30:00Z',
    };
    await page.route(api + '/**', async route => {
      const url = new URL(route.request().url());
      const name = url.pathname.split('/').at(-1);
      const opts = { headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*' } };
      switch (name) {
        case 'token': return route.fulfill({ ...opts, json: { access_token: token, refresh_token: 'test-only', token_type: 'bearer', expires_in: 3600, expires_at: exp, user: identity } });
        case 'user': return route.fulfill({ ...opts, json: identity });
        case 'logout': return route.fulfill({ ...opts, status: 204 });
        case 'busbuds_is_admin': return route.fulfill({ ...opts, json: allowAdmin });
        case 'busbuds_seasons':
          if (route.request().method() === 'PATCH') {
            season = { ...season, ...route.request().postDataJSON() };
            return route.fulfill({ ...opts, json: { year: season.year } });
          }
          return route.fulfill({ ...opts, json: [season] });
        case 'busbuds_group_report': return route.fulfill({ ...opts, json: [] });
        case 'busbuds_search': return route.fulfill({ ...opts, json: { total: 1, rows: [{
          id: '20000000-0000-0000-0000-000000000001', full_name: 'Eksempel Ansøger',
          email: 'fictional@example.invalid', age_today: 17, age_at_festival: 18,
          category: 'adult', status: 'new', outcome: 'adult_open', created_at: '2026-12-11T08:30:00Z', answers: {},
        }] } });
        case 'busbuds_versions':
          if (route.request().method() === 'POST') {
            version = { ...version, ...route.request().postDataJSON(), id: newDraftId, revision: 1, published_at: null };
            return route.fulfill({ ...opts, json: { id: version.id } });
          }
          if (route.request().method() === 'PATCH') {
            version = { ...version, ...route.request().postDataJSON(), revision: version.revision + 1 };
            return route.fulfill({ ...opts, json: { revision: version.revision } });
          }
          return route.fulfill({ ...opts, json: [version] });
        case 'busbuds_publish': {
          const publication = route.request().postDataJSON();
          assert.deepEqual(publication, { version_id: newDraftId, expected_revision: 1, go_live: true });
          version = { ...version, published_at: '2026-12-11T09:30:00Z' };
          liveVersion = version.id;
          return route.fulfill({ ...opts, status: 204 });
        }
        case 'busbuds_site': return route.fulfill({ ...opts, json: { live_version: liveVersion, accepting: false, retention_days: 365, session_hours: 24 } });
        default: return route.fulfill({ ...opts, status: 404, json: { message: 'Unexpected API request ' + name } });
      }
    });
    await page.goto(origin + '#/admin/builder');
    await page.getByLabel('E-mail').fill(identity.email);
    await page.getByLabel('Adgangskode').fill('fixture-password');
    await page.getByRole('button', { name: 'Log ind', exact: true }).click();
    await page.getByRole('heading', { name: 'Adgang kræver godkendelse' }).waitFor();
    await page.getByRole('button', { name: 'Log ud', exact: true }).click();
    allowAdmin = true;
    await page.getByLabel('E-mail').fill(identity.email);
    await page.getByLabel('Adgangskode').fill('fixture-password');
    await page.getByRole('button', { name: 'Log ind', exact: true }).click();
    await page.getByRole('heading', { name: /^Formularbygger/ }).waitFor();
    await screenshot(page, tag + '-builder-steps');
    if (tag === 'desktop') {
      const first = page.locator('.flow-item').filter({ hasText: 'Hvornår er du født?' });
      const information = page.locator('.flow-item').filter({ hasText: 'Søger du sammen med andre?' }).filter({ hasNotText: 'Vis hvis' });
      await information.locator('.grip').scrollIntoViewIfNeeded();
      const from = await information.locator('.grip').boundingBox();
      const target = await first.boundingBox();
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(target.x + 25, target.y + target.height / 2, { steps: 20 });
      await page.mouse.move(target.x + 40, target.y + target.height / 2, { steps: 4 });
      await page.mouse.up();
      await page.locator('.flow-item').first().getByText('Søger du sammen med andre?').waitFor();
    }
    await page.getByRole('button', { name: 'Flyt op · Hvad hedder jeres gruppe?' }).click();
    if (tag === 'desktop') await page.getByRole('button', { name: 'Flyt op · Hvad hedder jeres gruppe?' }).click();
    await page.getByRole('alert').getByText('Trinnet skal blive efter de spørgsmål, som dets visning afhænger af.').waitFor();
    await page.getByRole('button', { name: 'Velkomst', exact: true }).click();
    const welcomeTitle = page.getByRole('textbox', { name: 'Velkomstoverskrift' });
    assert.equal(await welcomeTitle.inputValue(), example.copy.welcomeTitle.da);
    assert.equal(await welcomeTitle.count(), 1);
    assert.equal(await page.locator('.builder-preview').count(), 0);
    await screenshot(page, tag + '-builder-edit');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await welcomeTitle.fill('Join the crew in 2027');
    await page.getByRole('button', { name: 'Dansk', exact: true }).click();
    assert.equal(await welcomeTitle.inputValue(), example.copy.welcomeTitle.da);
    await page.getByRole('button', { name: 'Forhåndsvis', exact: true }).click();
    assert.equal(await welcomeTitle.count(), 0);
    await page.getByLabel('Sprog i forhåndsvisning').selectOption('en');
    await page.getByRole('heading', { name: 'Join the crew in 2027' }).waitFor();
    await page.getByRole('button', { name: 'Hele formularen', exact: true }).click();
    await page.getByRole('button', { name: 'Start application', exact: true }).click();
    if (tag === 'desktop') await page.getByRole('radio', { name: 'No', exact: true }).locator('..').click();
    await page.getByLabel('What is your date of birth?').waitFor();
    await page.getByLabel('Skærm').selectOption('phone');
    await screenshot(page, tag + '-builder-preview');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByRole('button', { name: 'Tilbage til redigering', exact: true }).click();
    if (tag === 'mobile') await page.getByRole('button', { name: 'Alle trin', exact: true }).click();
    await page.getByRole('button', { name: 'Kvitteringer', exact: true }).click();
    await page.getByLabel('Kvittering efter indsendelse').selectOption('adult_full');
    await page.getByRole('textbox', { name: 'Overskrift', exact: true }).fill('Du er på ventelisten');
    await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
    await page.getByText('Alle ændringer er gemt', { exact: true }).waitFor();
    assert.equal(version.config.copy.welcomeTitle.en, 'Join the crew in 2027');
    assert.equal(version.config.completion.adult_full.title.da, 'Du er på ventelisten');
    await page.goto(origin + '#/admin/settings');
    const festivalStart = page.getByLabel('Festivalens første dag');
    assert.equal(await festivalStart.inputValue(), exampleFestivalDate);
    await festivalStart.fill('2027-06-27');
    await page.getByRole('button', { name: 'Gem festivaldato' }).click();
    await page.getByText('Festivaldatoen er gemt.').waitFor();
    assert.equal(season.starts_on, '2027-06-27');
    await page.goto(origin + '#/admin/applications');
    await page.getByRole('columnheader', { name: 'Alder i dag' }).waitFor();
    await page.getByRole('columnheader', { name: 'Alder ved festivalstart' }).waitFor();
    await page.getByRole('cell', { name: '17', exact: true }).waitFor();
    await page.getByRole('cell', { name: '18', exact: true }).waitFor();
    await page.goto(origin + '#/admin/builder');
    await page.getByRole('button', { name: 'Ny kladde', exact: true }).click();
    const draftDialog = page.getByRole('dialog', { name: 'Opret en kladde' });
    await draftDialog.getByRole('button', { name: 'Opret kladde' }).click();
    await page.getByText('Kladden er oprettet.', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Udgiv', exact: true }).click();
    const publishDialog = page.getByRole('dialog', { name: 'Udgiv formular' });
    await publishDialog.getByRole('button', { name: 'Udgiv på forsiden' }).click();
    await page.getByText('På forsiden', { exact: true }).waitFor();
    assert.equal(liveVersion, newDraftId);
    await page.close();
    process.stdout.write('PASS admin authentication, form creation and publication on ' + tag + '\n');
  }
} finally {
  await browser.close();
  server.close();
}
