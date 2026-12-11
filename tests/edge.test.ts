import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { example, exampleFestivalDate } from '../src/example.ts';

test('Edge challenge, server-side validation, filtered payload and idempotent retry', async context => {
  const values: Record<string, string> = {
    SUPABASE_URL: 'https://database.example.invalid',
    SUPABASE_SERVICE_ROLE_KEY: 'test-server-key',
    BUSBUDS_CHALLENGE_MODE: 'proof',
    BUSBUDS_ALLOWED_ORIGINS: 'https://application.example.invalid',
  };
  let handle: (request: Request) => Promise<Response>;
  Object.defineProperty(globalThis, 'Deno', {
    configurable: true,
    value: {
      env: { get: (name: string) => values[name] },
      serve: (callback: typeof handle) => { handle = callback; },
    },
  });
  const receipt = { reference: 'BB-TEST', outcome: 'minor_full' };
  let saved: { answers: Record<string, unknown>; age: number } | undefined;
  let reducedLimit = false;
  context.mock.method(globalThis, 'fetch', async (input: string, init: RequestInit) => {
    assert.equal(new Headers(init.headers).get('apikey'), 'test-server-key');
    const body = JSON.parse(String(init.body));
    const rpc = input.split('_').at(-1);
    switch (rpc) {
      case 'limit': return Response.json(!reducedLimit);
      case 'start': return Response.json({ config: example, year: 2027, festivalDate: exampleFestivalDate, receipt: saved ? receipt : undefined });
      case 'session': return Response.json({ config: example, festivalDate: exampleFestivalDate, ...(saved ? receipt : {}) });
      case 'submit':
        saved = body.payload;
        return Response.json(receipt);
      default: throw new Error('Unexpected RPC ' + rpc);
    }
  });
  await import('../supabase/functions/apply/index.ts');
  const origin = 'https://application.example.invalid';
  function request(body: object, from = origin) {
    return handle(new Request('https://api.example.invalid/apply', {
      method: 'POST', headers: { origin: from, 'content-type': 'application/json' }, body: JSON.stringify(body),
    }));
  }
  assert.equal((await request({ action: 'start' }, 'https://other.example.invalid')).status, 403);
  const started = await (await request({ action: 'start' })).json();
  assert.equal(started.year, 2027);
  assert.match(started.token, /^[a-f0-9]{64}$/);
  assert.match(started.challenge, /^[a-f0-9]{64}$/);
  let candidate = 0;
  while (!createHash('sha256').update(started.challenge + ':' + candidate).digest('hex').startsWith('0000')) candidate++;
  const submission = {
    action: 'submit', token: started.token, language: 'en', acknowledgement: true, proof: String(candidate),
    answers: { age: '2009-06-26', 'full-name': 'Example Volunteer', email: 'fictional@example.invalid', participation: false, 'group-name': 'Hidden answer' },
  };
  assert.equal((await request(submission)).status, 422, 'Missing required visible question');
  submission.answers = { ...submission.answers, ...{ experience: false } };
  assert.equal((await request({ ...submission, proof: '' })).status, 422, 'Missing bot proof');
  assert.equal((await request({ ...submission, acknowledgement: false })).status, 422, 'Missing privacy acknowledgement');
  assert.equal((await request({ ...submission, festivalDate: '2027-06-28' })).status, 410);
  assert.deepEqual(await (await request(submission)).json(), receipt);
  assert.equal((saved as { age?: number } | undefined)?.age, 18);
  assert.equal((saved as { answers?: Record<string, unknown> } | undefined)?.answers?.['group-name'], undefined);
  assert.deepEqual(await (await request({ ...submission, proof: '' })).json(), receipt);
  reducedLimit = true;
  assert.equal((await request({ action: 'start' })).status, 429);
});
