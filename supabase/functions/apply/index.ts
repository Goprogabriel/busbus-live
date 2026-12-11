import { configIssues, resolve, type FormConfig } from '../_shared/form.ts';

const databaseUrl = Deno.env.get('SUPABASE_URL') ?? '';
const secretKeys = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') || '{}');
const legacyKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
const secretKey = secretKeys.default || legacyKey;
const turnstileSecret = Deno.env.get('BUSBUDS_TURNSTILE_SECRET') ?? '';
const siteKey = Deno.env.get('BUSBUDS_TURNSTILE_SITE_KEY') ?? '';
const allowedOrigins = (Deno.env.get('BUSBUDS_ALLOWED_ORIGINS') ??
  'https://goprogabriel.github.io').split(',').map(origin => origin.trim()).filter(Boolean);
const local = Deno.env.get('BUSBUDS_LOCAL_TEST') === 'true'
  && /^(?:http:\/\/(?:kong|supabase_kong_busbuds|127\.0\.0\.1|localhost)(?::\d+)?)(?:\/|$)/.test(databaseUrl);
const tokenPattern = /^[a-f0-9]{64}$/;
const useTurnstile = Boolean(turnstileSecret && siteKey && !/^1x0{9}/.test(siteKey));
const useProof = !useTurnstile && Deno.env.get('BUSBUDS_CHALLENGE_MODE') === 'proof';
const configured = local || useTurnstile || useProof;

function hex(bytes: Uint8Array) {
  return Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}

async function digest(text: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return hex(new Uint8Array(bytes));
}

async function rpc<T>(name: string, args: object): Promise<T> {
  const response = await fetch(databaseUrl + '/rest/v1/rpc/busbuds_' + name, {
    method: 'POST',
    headers: {
      apikey: secretKey,
      ...(secretKey.startsWith('ey') ? { authorization: 'Bearer ' + secretKey } : {}),
      'content-type': 'application/json',
    },
    body: JSON.stringify(args),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error('RPC ' + name + ' returned ' + response.status);
  return response.json();
}

async function readJson(request: Request) {
  if (!request.body) throw new Error('Empty request');
  const reader = request.body.getReader();
  let length = 0;
  let input = '';
  const decoder = new TextDecoder();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    length += value.byteLength;
    if (length > 96000) {
      await reader.cancel();
      throw new Error('Request too large');
    }
    input += decoder.decode(value, { stream: true });
  }
  return JSON.parse(input + decoder.decode());
}

const challengeFor = (hash: string) => digest('busbuds-proof-v1:' + secretKey + ':' + hash);

async function verify(proof: string, origin: string | null, hash: string) {
  if (local) return true;
  if (typeof proof !== 'string') return false;
  if (useProof) {
    return /^\d{1,10}$/.test(proof) && (await digest(await challengeFor(hash) + ':' + proof)).startsWith('0000');
  }
  if (!useTurnstile || typeof proof !== 'string' || proof.length > 2048 || !proof) return false;
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    body: new URLSearchParams({ secret: turnstileSecret, response: proof }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) return false;
  const result = await response.json();
  return result.success === true && result.action === 'apply' &&
    (origin ? result.hostname === new URL(origin).hostname
      : allowedOrigins.some(item => result.hostname === new URL(item).hostname));
}

Deno.serve(async request => {
  const origin = request.headers.get('origin');
  const allowed = !origin || allowedOrigins.includes(origin) ||
    (local && /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin));
  const respond = (body: object, status = 200) => Response.json(body, {
    status,
    headers: {
      ...(origin && allowed ? { 'Access-Control-Allow-Origin': origin } : {}),
      'Access-Control-Allow-Headers': 'apikey, content-type',
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      Vary: 'Origin',
    },
  });
  if (!allowed) return respond({ code: 'forbidden' }, 403);
  if (request.method === 'OPTIONS') return respond({});
  if (request.method !== 'POST') return respond({ code: 'method' }, 405);
  let body;
  try { body = await readJson(request); } catch { return respond({ code: 'invalid' }, 400); }
  if (!body || (body.action !== 'start' && body.action !== 'submit')) return respond({ code: 'invalid' }, 400);
  const isStart = body.action === 'start';
  const token = typeof body.token === 'string' && tokenPattern.test(body.token) ? body.token : null;
  if (!isStart && !token) return respond({ code: 'invalid' }, 400);
  try {
    let sessionToken = token ?? hex(crypto.getRandomValues(new Uint8Array(32)));
    const hash = await digest(sessionToken);
    const gatewayIp = request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-real-ip') || request.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim() || 'unknown';
    const rateHash = await digest(secretKey + '|' + gatewayIp);
    if (!await rpc<boolean>('limit', { identifier_hash: rateHash, endpoint: body.action })) {
      return respond({ code: 'limited' }, 429);
    }
    if (isStart) {
      type Start = { config?: FormConfig; festivalDate?: string; closed?: boolean; receipt?: object; stale?: boolean };
      let session = await rpc<Start>('start', { hash, resume: Boolean(token) });
      if (session.stale) {
        sessionToken = hex(crypto.getRandomValues(new Uint8Array(32)));
        session = await rpc<Start>('start', { hash: await digest(sessionToken) });
      }
      if (session.closed || (!configured && !session.receipt)) {
        return respond({ closed: true, config: session.config });
      }
      return respond({ ...session, token: sessionToken, siteKey: useTurnstile ? siteKey : '',
        challenge: useProof && !session.receipt ? await challengeFor(await digest(sessionToken)) : '' });
    }
    const session = await rpc<{ config: FormConfig; festivalDate?: string; reference?: string; outcome?: string } | null>('session', { hash });
    if (!session) return respond({ code: 'expired' }, 410);
    if (session.reference) return respond({ reference: session.reference, outcome: session.outcome });
    if (!configured) return respond({ code: 'closed' }, 409);
    if (body.acknowledgement !== true || !['da', 'en'].includes(body.language) ||
      !body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) return respond({ code: 'invalid' }, 422);
    if (configIssues(session.config).length) return respond({ code: 'unavailable' }, 503);
    const usesBirthDate = [...session.config.steps, ...session.config.contact].some(step => step.role === 'age' && step.type === 'birthdate');
    if (usesBirthDate && !session.festivalDate) return respond({ code: 'closed' }, 409);
    if (usesBirthDate && body.festivalDate != null && body.festivalDate !== session.festivalDate) {
      return respond({ code: 'expired' }, 410);
    }
    const { answers, fields, errors } = resolve(session.config, body.answers, false, session.festivalDate ?? undefined);
    if (Object.keys(errors).length || typeof fields.age !== 'number' || typeof fields.name !== 'string' ||
      typeof fields.email !== 'string') return respond({ code: 'invalid' }, 422);
    if (!await verify(body.proof, origin, hash)) return respond({ code: 'challenge' }, 422);

    const saved = await rpc<{ code?: 'closed' | 'expired' | 'invalid'; reference?: string; outcome?: string }>('submit', {
      hash,
      payload: {
        answers, age: fields.age, festivalDate: session.festivalDate, name: fields.name, email: fields.email, phone: fields.phone,
        isGroup: fields.participation === true, group: fields.group, experience: fields.experience,
        language: body.language,
      },
    });
    if (saved.code) return respond({ code: saved.code }, saved.code === 'expired' ? 410 : saved.code === 'invalid' ? 422 : 409);
    if (!saved.reference) throw new Error('Missing receipt');
    return respond(saved);
  } catch (error) {
    const message = error instanceof Error && /^RPC [a-z]+ returned \d+$/.test(error.message) ? error.message : 'Unexpected apply error';
    console.error(message);
    return respond({ code: 'unavailable' }, 503);
  }
});
