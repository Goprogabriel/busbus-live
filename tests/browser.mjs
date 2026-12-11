import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { once } from 'node:events';
import { chromium } from 'playwright';
import { example, exampleFestivalDate } from '../src/example.ts';

const directory = resolve('dist');
const mime = { '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.html': 'text/html', '.woff2': 'font/woff2' };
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
const englishMonths = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
async function pickBirthDate(page, title, iso) {
  const group = page.getByRole('group', { name: title });
  const [year, month, day] = iso.split('-');
  for (const [label, value] of [['Year', year], ['Month', englishMonths[Number(month) - 1]], ['Day', String(Number(day))]]) {
    await group.getByRole('combobox', { name: label }).click();
    await page.getByRole('option', { name: value, exact: true }).click();
  }
}
const folder = process.env.BUSBUDS_SCREENSHOTS;
if (folder) await mkdir(folder, { recursive: true });

async function screenshot(page, name) {
  if (folder) await page.screenshot({ path: join(folder, name + '.png'), fullPage: true, animations: 'disabled' });
}
const viewport = [{ width: 1440, height: 900, tag: 'desktop' }, { width: 390, height: 844, tag: 'mobile' }];

const sectionOf = { Ansøgninger: 'Ansøgere', Svar: 'Ansøgere', Grupper: 'Ansøgere', Ventelister: 'Ansøgere', Opbygning: 'Formular', Kvitteringer: 'Formular' };
async function openAdminPage(page, name, mobile) {
  if (mobile) {
    await page.evaluate(() => window.scrollBy(0, -160));
    await page.locator('.admin-shell:not(.header-hidden)').waitFor();
    await page.getByRole('button', { name: 'Åbn navigation' }).click();
    await page.getByRole('dialog', { name: 'Busbuds' }).getByRole('link', { name, exact: true }).click();
  } else {
    const section = sectionOf[name];
    await page.mouse.move(300, 4);
    await page.locator('.admin-shell:not(.header-hidden)').waitFor();
    await page.getByRole('navigation', { name: 'Administration' }).getByRole('link', { name: section ?? name, exact: true }).click();
    if (section) await page.getByRole('navigation', { name: 'Undersider' }).getByRole('link', { name, exact: true }).click();
  }
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
}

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
    await page.getByRole('group', { name: 'What is your date of birth?' }).getByRole('combobox', { name: 'Month' }).click();
    await page.getByRole('option', { name: 'June', exact: true }).waitFor();
    await screenshot(page, tag + '-birthdate');
    await page.keyboard.press('Escape');
    await pickBirthDate(page, 'What is your date of birth?', '2009-06-27');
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
    await pickBirthDate(page, 'What is your date of birth?', '2010-06-26');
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
    const faults = [];
    page.on('pageerror', error => faults.push(error.message));
    const identity = { id: '18a0f1f8-3520-4670-8ff3-5fc146c28302', email: 'admin@example.invalid', aud: 'authenticated' };
    const encode = (item) => Buffer.from(JSON.stringify(item)).toString('base64url');
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = encode({ alg: 'HS256' }) + '.' + encode({ sub: identity.id, aud: 'authenticated', exp }) + '.test';
    let allowAdmin = false;
    let liveVersion = null;
    let accepting = false;
    const newDraftId = 'cc6a45e8-0ddc-4c79-9a72-598be78f9999';
    const season = { year: 2027, minor: 'open', adult: 'full', starts_on: exampleFestivalDate };
    const version = {
      id: 'cc6a45e8-0ddc-4c79-9a72-598be78f2027', season_year: 2027, config: structuredClone(example),
      revision: 1, published_at: null, created_at: '2026-12-11T08:30:00Z', updated_at: '2026-12-11T08:30:00Z',
    };
    const seasons = [season];
    const versions = [version];
    const publishRequests = [];
    let draftCreates = 0;
    let draftUpdates = 0;
    const group = {
      id: '20000000-0000-0000-0000-000000000002', season_year: 2027, name: 'Orange Hold', notes: '',
      count: 2, minors: 1, experienced: 1, unknown_experience: 0, fastest_minutes: 24, within_hour: 1,
    };
    const application = {
      id: '20000000-0000-0000-0000-000000000001', reference: 'BB-2027-101', full_name: 'Eksempel Ansøger',
      email: 'fictional@example.invalid', phone: null, age: 18, age_today: 17, age_at_festival: 18, birth_date: '2009-06-26',
      language: 'da', season_year: 2027, version_id: version.id, original_group_name: group.name, group_id: group.id,
      category: 'adult', status: 'new', outcome: 'adult_open', created_at: '2026-12-11T08:30:00Z',
      answers: { age: '2009-06-26', participation: true, 'group-name': 'Orange Hold', experience: true, 'experience-details': 'Tre år som frivillig på campingområdet.' },
    };
    const notes = [];
    let searchRequest;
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
            const selected = seasons.find(item => 'eq.' + item.year === url.searchParams.get('year'));
            Object.assign(selected, route.request().postDataJSON());
            return route.fulfill({ ...opts, json: { year: selected.year } });
          }
          return route.fulfill({ ...opts, json: seasons });
        case 'busbuds_group_report': return route.fulfill({ ...opts, json: [group] });
        case 'busbuds_dashboard': return route.fulfill({ ...opts, json: {
          total: 26, minor: 8, adult: 18, today: 2, last_seven: 11,
          in_group: 14, individual: 12, unique_groups: 5, experienced: 17, inexperienced: 7, unknown_experience: 2,
          group_pairs: 9, within_hour: 4, median_minutes: 43.5,
          daily: [0, 0, 1, 0, 4, 0, 2, 0, 1, 3, 0, 5, 0, 2].map((count, index) => ({ day: '2026-12-' + String(index + 1).padStart(2, '0'), count })),
          recent: [application, { ...application, id: group.id, full_name: 'Eksempel Frivillig', age: 17, status: 'waitlisted' }],
        } });
        case 'busbuds_edit_application': {
          const edit = route.request().postDataJSON();
          assert.equal(edit.target_id, application.id);
          assert.equal(edit.expected_updated_at, application.updated_at);
          Object.assign(application, { full_name: edit.new_name, email: edit.new_email, answers: edit.new_answers, updated_at: '2026-12-11T10:00:00Z' });
          notes.push({ id: notes.length + 1, body: edit.change_note, created_at: application.created_at });
          return route.fulfill({ ...opts, json: application.updated_at });
        }
        case 'busbuds_search':
          searchRequest = route.request().postDataJSON();
          return route.fulfill({ ...opts, json: { total: 1, rows: [application] } });
        case 'busbuds_application_ages':
          return route.fulfill({ ...opts, json: { ...application, festival_starts_on: season.starts_on } });
        case 'busbuds_applications':
          Object.assign(application, route.request().postDataJSON());
          return route.fulfill({ ...opts, status: 204 });
        case 'busbuds_notes':
          if (route.request().method() === 'POST') {
            notes.push({ id: notes.length + 1, body: route.request().postDataJSON().body, created_at: application.created_at });
            return route.fulfill({ ...opts, status: 201 });
          }
          return route.fulfill({ ...opts, json: notes });
        case 'busbuds_status_history':
          return route.fulfill({ ...opts, json: [{ id: 1, old_status: null, new_status: application.status, created_at: application.created_at }] });
        case 'busbuds_versions':
          if (route.request().method() === 'PATCH') {
            const selected = versions.find(item => 'eq.' + item.id === url.searchParams.get('id'));
            assert.equal(url.searchParams.get('revision'), 'eq.' + selected.revision);
            assert.equal(selected.published_at, null);
            draftUpdates++;
            Object.assign(selected, route.request().postDataJSON(), { revision: selected.revision + 1 });
            return route.fulfill({ ...opts, json: { revision: selected.revision } });
          }
          return route.fulfill({ ...opts, json: url.searchParams.has('id') ? versions.find(item => 'eq.' + item.id === url.searchParams.get('id')) : versions });
        case 'busbuds_create_draft': {
          draftCreates++;
          const created = route.request().postDataJSON();
          assert.equal(created.selected_year, 2028);
          assert.equal(created.festival_start, '2028-07-01');
          assert.equal(created.draft_config.copy.welcomeTitle.da, 'Velkommen til 2028');
          assert.equal(created.draft_config.completion.adult_full.title.da, 'Du er på ventelisten');
          seasons.unshift({ year: 2028, minor: 'open', adult: 'open', starts_on: created.festival_start });
          versions.unshift({
            id: newDraftId, season_year: 2028, config: created.draft_config, revision: 1,
            created_at: '2026-12-11T09:30:00Z', updated_at: '2026-12-11T09:30:00Z', published_at: null,
          });
          return route.fulfill({ ...opts, json: { id: newDraftId, revision: 1 } });
        }
        case 'busbuds_publish': {
          const publication = route.request().postDataJSON();
          publishRequests.push(publication);
          const selected = versions.find(item => item.id === publication.version_id);
          assert.equal(publication.expected_revision, selected.revision);
          if (!selected.published_at) Object.assign(selected, { published_at: selected.created_at, revision: selected.revision + 1 });
          if (publication.go_live) liveVersion = selected.id;
          return route.fulfill({ ...opts, status: 204 });
        }
        case 'busbuds_site':
          if (route.request().method() === 'PATCH') {
            accepting = route.request().postDataJSON().accepting;
            return route.fulfill({ ...opts, status: 204 });
          }
          return route.fulfill({ ...opts, json: { live_version: liveVersion, accepting, retention_days: 365, session_hours: 24 } });
        default: return route.fulfill({ ...opts, status: 404, json: { message: 'Unexpected API request ' + name } });
      }
    });
    await page.goto(origin + '#/admin/builder');
    await page.getByRole('heading', { name: 'Log ind i Busbuds' }).waitFor();
    await screenshot(page, tag + '-login');
    await page.getByLabel('E-mail').fill(identity.email);
    await page.getByLabel('Adgangskode').fill('fixture-password');
    await page.getByRole('button', { name: 'Log ind', exact: true }).click();
    await page.getByRole('heading', { name: 'Adgang kræver godkendelse' }).waitFor();
    await page.getByRole('button', { name: 'Log ud', exact: true }).click();
    allowAdmin = true;
    await page.getByLabel('E-mail').fill(identity.email);
    await page.getByLabel('Adgangskode').fill('fixture-password');
    await page.getByRole('button', { name: 'Log ind', exact: true }).click();
    await page.getByRole('heading', { name: /^Formularen for/ }).waitFor();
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
    await page.getByRole('group', { name: 'What is your date of birth?' }).waitFor();
    await page.getByLabel('Skærm').selectOption('phone');
    await screenshot(page, tag + '-builder-preview');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
    await page.getByRole('button', { name: 'Byg', exact: true }).click();
    if (tag === 'mobile') await page.getByRole('button', { name: 'Alle trin', exact: true }).click();
    const formSteps = page.getByRole('navigation', { name: 'Trin i formularen' });
    await formSteps.getByRole('button', { name: /^\d+\s*Søger du sammen med andre/ }).click();
    await page.getByRole('button', { name: 'Tilføj næste trin' }).click();
    const addContent = page.getByRole('dialog', { name: 'Tilføj indhold' });
    await addContent.getByText('Indsættes efter “Søger du sammen med andre?”.', { exact: true }).waitFor();
    await screenshot(page, tag + '-builder-add');
    await addContent.getByRole('searchbox').fill('ét valg');
    await addContent.getByRole('button', { name: 'Ét valg', exact: true }).click();
    const newQuestion = page.getByRole('textbox', { name: 'Spørgsmål', exact: true });
    await newQuestion.fill('Hvilken vagt foretrækker du?');
    await page.getByRole('textbox', { name: 'Svarmulighed 1' }).fill('Morgen');
    await page.getByRole('button', { name: 'Tilføj svarmulighed' }).click();
    await page.getByRole('textbox', { name: 'Svarmulighed 2' }).fill('Aften');
    await screenshot(page, tag + '-builder-question');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await newQuestion.fill('Which shift do you prefer?');
    await page.getByRole('textbox', { name: 'Svarmulighed 1' }).fill('Morning');
    await page.getByRole('textbox', { name: 'Svarmulighed 2' }).fill('Evening');
    await page.getByRole('button', { name: 'Dansk', exact: true }).click();
    await page.getByRole('button', { name: 'Tilføj regel' }).click();
    await page.getByLabel('Tidligere spørgsmål').selectOption({ label: 'Søger du sammen med andre?' });
    await screenshot(page, tag + '-builder-logic');
    await page.getByRole('button', { name: 'Flow', exact: true }).click();
    await page.getByRole('heading', { name: 'Formularens flow' }).waitFor();
    const flowMap = page.locator('.flow-map');
    await flowMap.getByRole('button', { name: /^Fjern regel: Hvis “Søger du sammen med andre\?” er Ja/ }).waitFor();
    await screenshot(page, tag + '-builder-flow');
    const flowCard = name => flowMap.locator('[data-flow-step]').filter({ has: page.getByRole('button', { name, exact: true }) });
    if (tag === 'desktop') {
      const target = flowCard('Din ansøgning giver os et overblik');
      await target.scrollIntoViewIfNeeded();
      const from = await flowCard('Har du været frivillig før?').getByRole('button', { name: 'Træk til et senere trin for at vise det, når svaret er “Nej”' }).boundingBox();
      const to = await target.locator('.fm-card').boundingBox();
      await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(to.x + to.width / 2, to.y + 20, { steps: 12 });
      await page.mouse.up();
      const unlink = flowMap.getByRole('button', { name: 'Fjern regel: Hvis “Har du været frivillig før?” er Nej → vis “Din ansøgning giver os et overblik”' });
      await unlink.waitFor();
      await screenshot(page, tag + '-builder-flow-linked');
      await unlink.click();
      await unlink.waitFor({ state: 'detached' });
      const grip = flowCard('Din ansøgning giver os et overblik').getByRole('button', { name: /^Flyt/ });
      const before = await flowMap.locator('[data-flow-step]').evaluateAll(items => items.map(item => item.dataset.flowStep));
      await grip.focus();
      await page.keyboard.press('ArrowLeft');
      const moved = await flowMap.locator('[data-flow-step]').evaluateAll(items => items.map(item => item.dataset.flowStep));
      assert.notDeepEqual(moved, before);
      await page.keyboard.press('ArrowRight');
      assert.deepEqual(await flowMap.locator('[data-flow-step]').evaluateAll(items => items.map(item => item.dataset.flowStep)), before);
    }
    await flowMap.getByRole('button', { name: 'Hvilken vagt foretrækker du?', exact: true }).click();
    await newQuestion.waitFor();
    await page.getByRole('button', { name: 'Forhåndsvis', exact: true }).click();
    await page.getByRole('radio', { name: 'Morgen', exact: true }).waitFor();
    await page.getByLabel('Sprog i forhåndsvisning').selectOption('en');
    await page.getByRole('radio', { name: 'Morning', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Byg', exact: true }).click();
    await page.getByRole('button', { name: 'Kopiér trin', exact: true }).click();
    await newQuestion.fill('Kopi der slettes');
    await page.getByRole('button', { name: 'Slet trin', exact: true }).click();
    if (tag === 'mobile') await page.getByRole('button', { name: 'Alle trin', exact: true }).click();
    await formSteps.getByRole('button', { name: /^\d+\s*Hvilken vagt foretrækker du/ }).click();
    await page.getByRole('button', { name: 'Tilføj næste trin' }).click();
    await addContent.getByRole('button', { name: 'Information', exact: true }).click();
    await page.getByRole('textbox', { name: 'Overskrift', exact: true }).fill('Mødested');
    await page.getByRole('textbox', { name: 'Informationstekst' }).fill('Mød på stationen.');
    await page.getByRole('button', { name: 'English', exact: true }).click();
    await page.getByRole('textbox', { name: 'Overskrift', exact: true }).fill('Meeting point');
    await page.getByRole('textbox', { name: 'Informationstekst' }).fill('Meet at the station.');
    await page.getByRole('button', { name: 'Dansk', exact: true }).click();
    if (tag === 'mobile') await page.getByRole('button', { name: 'Alle trin', exact: true }).click();
    await page.getByRole('button', { name: 'Kvitteringer', exact: true }).click();
    await page.getByRole('button', { name: /^18 år og derover, venteliste fuld/ }).click();
    await page.getByText('Vises til ansøgere på 18 år eller derover, når ventelisten er fuld.').waitFor();
    await page.getByRole('textbox', { name: 'Overskrift', exact: true }).fill('Du er på ventelisten');
    await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
    await page.getByText('Alle ændringer er gemt', { exact: true }).waitFor();
    assert.equal(version.config.copy.welcomeTitle.en, 'Join the crew in 2027');
    assert.equal(version.config.completion.adult_full.title.da, 'Du er på ventelisten');
    const newIndex = version.config.steps.findIndex(step => step.title.da === 'Hvilken vagt foretrækker du?');
    assert.ok(newIndex > 0);
    assert.equal(version.config.steps[newIndex - 1].title.da, 'Søger du sammen med andre?');
    assert.equal(version.config.steps[newIndex + 1].title.en, 'Meeting point');
    assert.equal(version.config.steps[newIndex].conditions[0].source, version.config.steps[newIndex - 1].id);
    assert.equal(version.config.steps[newIndex].options[0].label.en, 'Morning');
    assert.ok(!version.config.steps.some(step => step.title.da === 'Kopi der slettes'));
    if (tag === 'mobile') {
      const menu = page.getByRole('button', { name: 'Åbn navigation' });
      await page.evaluate(() => window.scrollTo(0, 0));
      await page.locator('.admin-shell:not(.header-hidden)').waitFor();
      await menu.click();
      await page.getByRole('dialog', { name: 'Busbuds' }).waitFor();
      await screenshot(page, tag + '-navigation');
      await page.keyboard.press('Escape');
      await page.getByRole('dialog', { name: 'Busbuds' }).waitFor({ state: 'hidden' });
    }
    await openAdminPage(page, 'Overblik', tag === 'mobile');
    await page.getByRole('heading', { name: 'Gruppernes svartempo' }).waitFor();
    await page.getByRole('link', { name: /Eksempel Ansøger/ }).waitFor();
    await screenshot(page, tag + '-overview');
    await openAdminPage(page, 'Svar', tag === 'mobile');
    await page.getByRole('heading', { name: 'Svar', level: 1 }).waitFor();
    await page.locator('.answer-card').filter({ hasText: 'Søger du sammen med andre?' }).getByText('100%').first().waitFor();
    await screenshot(page, tag + '-answers');
    await openAdminPage(page, 'Indstillinger', tag === 'mobile');
    const festivalStart = page.getByLabel('Festivalens første dag');
    assert.equal(await festivalStart.inputValue(), exampleFestivalDate);
    await screenshot(page, tag + '-settings');
    await festivalStart.fill('2027-06-27');
    await page.getByRole('button', { name: 'Gem festivaldato' }).click();
    await page.getByText('Festivaldatoen er gemt.').waitFor();
    assert.equal(season.starts_on, '2027-06-27');
    await openAdminPage(page, 'Grupper', tag === 'mobile');
    const groupLink = page.getByRole('button', { name: group.name });
    await groupLink.waitFor();
    await screenshot(page, tag + '-groups');
    await page.getByRole('searchbox', { name: 'Søg grupper' }).fill('andre');
    await page.getByText('Ingen grupper fundet').waitFor();
    await page.getByRole('searchbox', { name: 'Søg grupper' }).fill('orange');
    await groupLink.click();
    const groupDialog = page.getByRole('dialog', { name: group.name });
    await groupDialog.getByText('Flet med en anden gruppe').click();
    await groupDialog.getByLabel('Flyt ansøgerne til').waitFor();
    await groupDialog.getByRole('link', { name: 'Se ansøgninger (2)' }).click();
    const table = page.getByRole('table', { name: 'Ansøgninger' });
    if (tag === 'desktop') {
      await table.getByRole('columnheader', { name: 'Alder i dag' }).waitFor();
      await table.getByRole('columnheader', { name: 'Alder ved festivalstart' }).waitFor();
    }
    await table.getByRole('cell', { name: /^(Alder i dag )?17$/ }).waitFor();
    await table.getByRole('cell', { name: /^(Alder ved festivalstart )?18$/ }).waitFor();
    assert.equal(searchRequest.filters.group, group.id);
    await page.getByRole('button', { name: 'Nulstil', exact: true }).click();
    await screenshot(page, tag + '-applications');
    await page.getByRole('button', { name: 'Filtre' }).click();
    await Promise.all([
      page.waitForResponse(response => response.url().endsWith('/busbuds_search')),
      page.locator('.filter-grid').getByLabel('Alder ved festivalstart').selectOption('true'),
    ]);
    assert.equal(searchRequest.filters.adultAtFestival, 'true');
    await page.getByRole('button', { name: 'Nulstil', exact: true }).click();
    await page.getByRole('button', { name: 'Kolonner' }).click();
    await page.getByRole('checkbox', { name: 'Telefon', exact: true }).check();
    await table.getByText('Telefon', { exact: true }).filter({ visible: true }).waitFor();
    await table.getByRole('link', { name: application.full_name, exact: true }).click();
    await page.getByRole('heading', { name: 'Indsendte svar' }).waitFor();
    await screenshot(page, tag + '-applicant');
    await page.getByRole('button', { name: 'Ret svar' }).click();
    await page.getByLabel('Navn', { exact: true }).fill('Eksempel Rettet');
    await page.locator('.answer-editor').getByRole('textbox', { name: 'Fortæl lidt om din erfaring' }).fill('Fire år på campingområdet.');
    await screenshot(page, tag + '-applicant-edit');
    await page.getByRole('button', { name: 'Gem ændringer' }).click();
    await page.getByRole('heading', { name: 'Indsendte svar' }).waitFor();
    assert.equal(application.full_name, 'Eksempel Rettet');
    assert.equal(application.answers['experience-details'], 'Fire år på campingområdet.');
    assert.match(notes.at(-1).body, /^Rettet manuelt: navn, “Fortæl lidt om din erfaring”/);
    await page.getByLabel('Ansøgningsstatus').selectOption('review');
    await page.getByText('Status er opdateret.').waitFor();
    assert.equal(application.status, 'review');
    await page.getByRole('button', { name: 'Noter' }).click();
    await page.getByLabel('Ny note').fill('Kontaktet om vagter');
    await page.getByRole('button', { name: 'Gem note' }).click();
    await page.getByText('Kontaktet om vagter', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Historik' }).click();
    await page.getByRole('heading', { name: 'Statushistorik' }).waitFor();
    await openAdminPage(page, 'Opbygning', tag === 'mobile');
    await page.getByRole('button', { name: 'Udgiv kladde', exact: true }).click();
    const publishDialog = page.getByRole('dialog', { name: /^Udgiv kladde for/ });
    await publishDialog.getByRole('button', { name: 'Bekræft udgivelse' }).click();
    await page.getByRole('button', { name: 'Udgivet version' }).and(page.locator('[aria-pressed="true"]')).waitFor();
    assert.equal(liveVersion, null);
    const selectLive = page.getByRole('button', { name: 'Skift år på forsiden' });
    const liveDialog = page.getByRole('dialog', { name: 'Vælg år på forsiden' });
    await selectLive.click();
    await liveDialog.getByRole('button', { name: 'Vis på forsiden' }).click();
    await page.getByRole('heading', { name: 'Forsiden viser formularen for 2027' }).waitFor();
    assert.equal(liveVersion, version.id);
    await page.getByRole('button', { name: 'Redigér som kladde' }).click();
    await page.getByRole('button', { name: 'Afprøv kladde' }).waitFor();
    await page.getByRole('button', { name: 'Nyt festivalår' }).click();
    const yearDialog = page.getByRole('dialog', { name: 'Nyt festivalår' });
    await yearDialog.waitFor();
    await screenshot(page, tag + '-new-year');
    assert.equal(await yearDialog.getByLabel('Nyt år', { exact: true }).inputValue(), '2028');
    assert.equal(await yearDialog.getByLabel('Kopiér fra').inputValue(), version.id);
    await yearDialog.getByLabel('Festivalens første dag (valgfri)').fill('2028-07-01');
    await yearDialog.getByRole('button', { name: 'Åbn kladde' }).click();
    await page.getByRole('heading', { name: 'Formularen for 2028' }).waitFor();
    await page.getByRole('button', { name: 'Festivalår 2028' }).waitFor();
    await page.getByRole('button', { name: 'Velkomst', exact: true }).click();
    await welcomeTitle.fill('Velkommen til 2028');
    await page.getByRole('button', { name: 'Udgivet version' }).click();
    await page.getByText('Ingen udgivet formular for 2028').waitFor();
    await page.getByRole('button', { name: 'Gå til kladden' }).click();
    assert.equal(await welcomeTitle.inputValue(), 'Velkommen til 2028');
    const updatesBeforePreview = draftUpdates;
    await page.getByRole('button', { name: 'Afprøv kladde' }).click();
    await page.getByRole('heading', { name: 'Velkommen til 2028' }).waitFor();
    assert.equal(await page.getByRole('button', { name: 'Start ansøgning' }).isEnabled(), true);
    await screenshot(page, tag + '-unsaved-preview');
    assert.equal(draftCreates, 0);
    assert.equal(draftUpdates, updatesBeforePreview);
    assert.equal(versions.length, 1);
    assert.equal(liveVersion, version.id);
    await page.getByRole('button', { name: 'Gem kladde', exact: true }).click();
    await page.getByText('Alle ændringer er gemt', { exact: true }).waitFor();
    assert.equal(draftCreates, 1);
    await page.reload();
    await page.getByRole('heading', { name: 'Formularen for 2028' }).waitFor();
    await page.getByRole('button', { name: 'Velkomst', exact: true }).click();
    assert.equal(await welcomeTitle.inputValue(), 'Velkommen til 2028');
    await page.getByRole('button', { name: 'Udgiv kladde' }).click();
    await publishDialog.getByRole('button', { name: 'Bekræft udgivelse' }).click();
    await page.getByRole('button', { name: 'Redigér som kladde' }).waitFor();
    assert.equal(liveVersion, version.id);
    await selectLive.click();
    await screenshot(page, tag + '-live-picker');
    await liveDialog.getByRole('button', { name: 'Vis på forsiden' }).click();
    await page.getByRole('heading', { name: 'Forsiden viser formularen for 2028' }).waitFor();
    assert.equal(liveVersion, newDraftId);
    assert.deepEqual(publishRequests.map(item => item.go_live), [false, true, false, true]);
    await page.evaluate(() => window.scrollBy(0, -160));
    await page.locator('.admin-shell:not(.header-hidden)').waitFor();
    await page.getByRole('button', { name: 'Festivalår 2028' }).click();
    await page.getByRole('menuitemradio', { name: /^2027/ }).waitFor();
    await screenshot(page, tag + '-year-menu');
    await page.getByRole('menuitemradio', { name: /^2027/ }).click();
    await page.getByRole('button', { name: 'Festivalår 2027' }).waitFor();
    await openAdminPage(page, 'Ventelister', tag === 'mobile');
    await page.getByRole('heading', { name: 'Forsiden er lukket for ansøgninger' }).waitFor();
    await screenshot(page, tag + '-waiting');
    await page.getByRole('button', { name: 'Markér fuld' }).click();
    await page.getByText('Ventelisten er opdateret.').waitFor();
    assert.equal(season.minor, 'full');
    await page.getByRole('button', { name: 'Åbn for ansøgninger' }).click();
    await page.getByRole('button', { name: 'Bekræft åbning' }).click();
    await page.getByRole('heading', { name: 'Forsiden modtager ansøgninger' }).waitFor();
    assert.equal(accepting, true);
    await openAdminPage(page, 'Kvitteringer', tag === 'mobile');
    await page.getByRole('heading', { name: /^Kvitteringer/, level: 1 }).waitFor();
    if (tag === 'mobile') await page.getByRole('button', { name: 'Alle trin', exact: true }).click();
    await page.getByRole('button', { name: /\(vises nu\)$/ }).first().waitFor();
    await screenshot(page, tag + '-receipts');
    await page.getByRole('button', { name: /^Under 18, venteliste fuld/ }).click();
    await page.getByText('Vises til ansøgere under 18 år, når ventelisten er fuld.').waitFor();
    assert.deepEqual(faults, []);
    await page.close();
    process.stdout.write('PASS admin navigation, applications, groups, waitlists, settings and publication on ' + tag + '\n');
  }
} finally {
  await browser.close();
  server.close();
}
