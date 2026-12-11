import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';

const origin = process.env.BUSBUDS_TEST_ORIGIN ?? 'https://goprogabriel.github.io';
const url = process.env.BUSBUDS_TEST_SUPABASE_URL;
const key = process.env.BUSBUDS_TEST_PUBLISHABLE_KEY;
const email = process.env.BUSBUDS_TEST_FIXTURE_EMAIL;
assert.ok(url && key && /^busbuds-qa-[a-z0-9-]+@example\.invalid$/.test(email ?? ''), 'Set the test URL, publishable key and a unique fictional fixture address.');
const headers = { origin, apikey: key, 'content-type': 'application/json' };

async function apply(data) {
  const response = await fetch(url + '/functions/v1/apply', { method: 'POST', headers, body: JSON.stringify(data), signal: AbortSignal.timeout(15000) });
  return { status: response.status, body: await response.json() };
}

const start = await apply({ action: 'start' });
assert.equal(start.status, 200);
assert.match(start.body.config.copy.welcomeTitle.en, /crew/i);
assert.match(start.body.token, /^[a-f0-9]{64}$/);
assert.match(start.body.challenge, /^[a-f0-9]{64}$/);
let nonce = 0;
while (!createHash('sha256').update(start.body.challenge + ':' + nonce).digest('hex').startsWith('0000')) nonce++;
const payload = {
  action: 'submit', token: start.body.token, acknowledgement: true, language: 'en', proof: String(nonce),
  answers: { age: '2009-06-27', participation: false, experience: false, 'full-name': 'Busbuds QA Fictional', email, 'group-name': 'Hidden branch' },
};
assert.equal((await apply({ ...payload, answers: { ...payload.answers, age: '2009-02-30' } })).status, 422);
assert.equal((await apply({ ...payload, proof: '' })).body.code, 'challenge');
const submitted = await apply(payload);
assert.equal(submitted.status, 200);
assert.match(submitted.body.reference, /^BB-[A-Z0-9]{32}$/);
assert.equal(submitted.body.outcome, 'minor_open');
assert.deepEqual((await apply({ ...payload, proof: '' })).body, submitted.body);
assert.deepEqual((await apply({ action: 'start', token: start.body.token })).body.receipt, submitted.body);

for (const table of ['busbuds_applications', 'busbuds_notes', 'busbuds_versions', 'admin_users']) {
  const response = await fetch(url + '/rest/v1/' + table + '?select=*', { headers, signal: AbortSignal.timeout(10000) });
  assert.equal(response.status, 401, 'Anonymous direct read denied for ' + table);
}
const submission = await fetch(url + '/rest/v1/rpc/busbuds_submit', {
  method: 'POST', headers, body: JSON.stringify({ hash: '0'.repeat(64), payload: {} }), signal: AbortSignal.timeout(10000),
});
assert.equal(submission.status, 401, 'Only the Edge Function may invoke the trusted submission RPC');
process.stdout.write('PASS deployed submission, bot check, validation, receipt replay and anonymous access controls\n');
