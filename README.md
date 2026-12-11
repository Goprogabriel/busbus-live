# Busbuds · Roskilde Festival

A bilingual application and waiting-list platform for the Busbuds volunteer team. The public form runs one screen at a time. Administrators edit and publish a new edition for each festival year, manage applications, and review group and waiting-list activity.

- [Public application](https://goprogabriel.github.io/busbus-live/)
- [Administration](https://goprogabriel.github.io/busbus-live/#/admin)

## Local development

Use Node.js 24 and the Supabase CLI. A local Supabase stack uses Docker.

```sh
npm ci
cp .env.example .env.local
supabase start
supabase status
supabase db reset
BUSBUDS_LOCAL_TEST=true supabase functions serve apply --no-verify-jwt
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` in `.env.local` to the local API URL and the local publishable or legacy anon key. The server-side test override is effective only on a recognized local Supabase URL. If needed, put `BUSBUDS_LOCAL_TEST=true` into an ignored file and pass it with `supabase functions serve … --env-file PATH`, so it is available inside the runtime. Never use hosted secrets or real applicant data in a local test.

The local seed creates a 2027 published sample and a 2028 draft with all question types. Rebuild `supabase/seed.sql` after updating those examples.

```sh
node supabase/create-seed.ts > supabase/seed.sql
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:browser
```

The automated suite also drives the Edge handler against a simulated Data API, including its work challenge, server-side validation and retry behavior.

For SQL integration tests, provision an empty, disposable vanilla PostgreSQL 17+ database. The test runner adds test roles, applies migrations and exercises authorization, all four results, the age boundary, published snapshots, live switches, status changes, dynamic filters, group matching and deletion.

```sh
BUSBUDS_TEST_DB='postgresql://…/disposable_test_db' bash tests/postgres.sh
```

The optional `tests/live-api.mjs` runs against an explicitly supplied API with proof mode, submissions open and the under-18 list open. Set `BUSBUDS_TEST_SUPABASE_URL`, `BUSBUDS_TEST_PUBLISHABLE_KEY`, and a unique `BUSBUDS_TEST_FIXTURE_EMAIL` in the form `busbuds-qa-…@example.invalid`. The test writes one fictional row. Remove it through the administration detail view after the run. Browser verification writes no applicant data.

## Supabase setup

The Vite build uses the Supabase project origin, without `/rest/v1/`, and a publishable key. It sends applicants to the `apply` Edge Function. Administrators use Supabase Auth and PostgREST with their own user token.

Install the database and Edge Function on your own project. With a linked project, Supabase CLI 3 accepts the following syntax.

```sh
supabase link YOUR_PROJECT_REF
supabase db push --remote --skip-vault
supabase functions deploy apply --no-verify-jwt --use-api
```

For a fresh deployment, create the initial sample with `node supabase/create-seed.ts --initial` and run the resulting SQL in the project SQL editor. It selects a bilingual 2027 version and leaves new submissions closed. Production should use the initial form or an administrator-authored edition, without loading the local development seed.

### First administrator

In Supabase Authentication, disable **Allow new users to sign up** and set **Site URL** to the public site. In the Busbuds project, open [Authentication → Users](https://supabase.com/dashboard/project/ueiayippphyvkmshpyxi/auth/users), choose **Add user → Create new user**, and create your account with an email and password. Confirm the email when creating the account. Then open the [SQL Editor](https://supabase.com/dashboard/project/ueiayippphyvkmshpyxi/sql/new) and run this statement with the same email address.

```sql
insert into public.admin_users (user_id)
select id from auth.users
where lower(email) = lower('administrator@example.invalid')
on conflict do nothing;
```

Sign in to [Busbuds Admin](https://goprogabriel.github.io/busbus-live/#/admin) with that email and password. In **Formularbygger**, create a draft, edit it and choose **Udgiv på forsiden**. Open intake separately under **Ventelister → Åbn for ansøgninger** when the published form is ready.

Removing a membership immediately removes application and administration access at the database.

### Application intake and protection

Set `BUSBUDS_ALLOWED_ORIGINS` to a comma-separated list of trusted HTTPS origins such as `https://goprogabriel.github.io`, without path or trailing slash. The Edge Function uses the server-only Supabase secret key injected by the platform. Keep private keys in Supabase settings, outside Vite and Git.

Configure Cloudflare Turnstile with the public hostname. Set `BUSBUDS_TURNSTILE_SITE_KEY` and `BUSBUDS_TURNSTILE_SECRET` as Edge Function secrets. The site key is sent to the browser. The server checks the action and hostname with Siteverify before accepting an application. Alternatively, set `BUSBUDS_CHALLENGE_MODE=proof` for the built-in session-bound work challenge. Both modes use database-backed request limits. When neither mode is available, the hosted endpoint keeps intake closed. [Turnstile verification](https://developers.cloudflare.com/turnstile/get-started/server-side-validation/)

Applicants enter a date of birth. SQL uses the configured festival opening day to decide whether an applicant is under 18, then checks the waiting-list availability and writes the application in the same transaction. The admin application list and details show age today in the Copenhagen time zone and age on the season's configured first day. Earlier applications that only collected a numeric age retain their age at submission. An opaque session token pins the published version and allows safe retries. Refreshing after submission restores the receipt during the configured session lifetime. Before submission, answers are held in memory. Refreshing before submission requires filling in the answers again.

### Retention

Set the intake session lifetime and data retention in **Indstillinger**. The detail page supports export and permanent deletion of one person's data. The settings page can remove expired applications. On Supabase with pg_cron available, the migrations schedule daily cleanup of expired session hashes and rate-limit buckets. To also automate applicant deletion, enable Supabase Cron and schedule the database cleanup with the SQL below. It also removes expired session hashes, old rate limits and orphaned group records. [Supabase Cron](https://supabase.com/docs/guides/cron/quickstart)

```sql
select cron.schedule('busbuds-daily-retention', '15 3 * * *',
  'select busbuds_private.maintenance()');
```

Replace the example privacy notice and review the configured retention with Busbuds before collecting real applicants' information. Configured text is rendered as text and external receipt URLs use an allowed HTTP, HTTPS or mailto scheme. The application includes no third-party analytics.

## Annual workflow

1. Open **Formularbygger** and choose **Kopiér til kladde**. Pick a source version and enter the new festival year.
2. Fill in Danish and English copy on the draft. The content editor has separate text inputs for each language. Configure contact fields, front-page copy, review copy and all four outcomes in the draft. Use the preview language menu, choose the phone or desktop layout, or select **Test flowet** to answer the draft.
3. Drag the handle to reorder steps. Arrow buttons offer keyboard and touch reordering. The flow list shows the source question for every branch. A step that depends on an earlier answer stays after its source.
4. In **Indstillinger**, set **Festivalens første dag** for the selected year. The 2027 default is 26 June.
5. Save the draft, publish a version, or publish and select it for the front page. To restore an old version, copy it into a new draft and publish the copy.
6. On **Ventelister**, verify the two age categories and use **Åbn for ansøgninger**. A full category still accepts applications and gives its own receipt. Administrative applicant statuses are separate from availability.

Forms use stable field and option IDs. Published snapshots are immutable and existing applications retain their version. Existing sessions keep their version until the session expires. Dates and the dashboard's chart use Europe/Copenhagen. Group names match by case and whitespace. Other variations are merged manually while retaining the submitted names. The group timing metric measures elapsed time between successive applications within a group.

## Hosting

### GitHub Pages

In the repository's **Settings → Pages**, select **GitHub Actions**. The included workflow installs the lockfile, checks the code and publishes the contents of `dist` on pushes to `main`. The original repository has Busbuds' Supabase defaults in source and can optionally set repository variables `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` to override them.

The default Vite base is relative. The same build works at a repository path or the root of a domain. Set `BUSBUDS_BASE_PATH` at build time for an explicit base. Admin routes use URL fragments, so direct navigation and refresh need no special server rewrites. [GitHub Pages workflows](https://docs.github.com/en/pages/getting-started-with-github-pages/using-custom-workflows-with-github-pages), [Vite static deployment](https://vite.dev/guide/static-deploy.html)

### Cloudflare Pages or a custom domain

Connect the repository to a Cloudflare Pages project, select `main`, set build command `npm run build` and output directory `dist`. Alternatively upload `dist` as a static site. Set the same Vite variables for the target Supabase project. For a custom domain, follow the provider's domain setup, update Supabase Auth **Site URL**, add the new origin to `BUSBUDS_ALLOWED_ORIGINS`, and register the hostname with Turnstile if used. The application code, database and Edge Function can stay in place. [Cloudflare Pages build configuration](https://developers.cloudflare.com/pages/configuration/build-configuration/), [Cloudflare custom domains](https://developers.cloudflare.com/pages/configuration/custom-domains/)

## Layout

- `src/` contains the React application, public form renderer and lazy-loaded admin workspace.
- `supabase/functions/_shared/form.ts` defines the shared validation and branching model.
- `supabase/functions/apply/` handles scoped public sessions and validated submissions.
- `supabase/migrations/` contains the versioned schema and permission model.
- The form uses [Source Sans 3](https://github.com/adobe-fonts/source-sans) under the [SIL Open Font License](public/source-sans-3-OFL.txt).
- The welcome photo is [Orange Stage (2012)](https://commons.wikimedia.org/wiki/File:Orange_Stage_(2012).jpg) by Bill Ebbesen, licensed [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/). The WebP is resized and cropped in the public layout.
