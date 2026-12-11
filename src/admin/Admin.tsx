import { db } from './db';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { Brand } from '../PublicForm';
import { date, unwrap, type Season, type Site, type Version } from '../api';
import Overview, { WaitingLists } from './Overview';
import Applications, { ApplicationDetail } from './Applications';
import Groups from './Groups';
import Responses from './Responses';
import { Builder } from './Builder';
import { AdminHeader, DrawerNavigation, pages, SubNav, YearMenu, type YearInfo } from './AdminHeader';
import { Dialog, Empty, Notice, useAction, useQuery } from './ui';
import './admin.css';

const fallbackSite: Site = { live_version: null, accepting: false, retention_days: 365, session_hours: 24 };
const fallbackSeason = { year: 2027, starts_on: null, minor: 'open', adult: 'open' } as const;

export default function Admin({ route }: { route: string }) {
  const [session, setSession] = useState<Session | null | undefined>();
  const [allowed, setAllowed] = useState<boolean | undefined>();
  const [error, setError] = useState('');
  useEffect(() => {
    document.documentElement.lang = 'da';
    let current = true;
    db.auth.getSession().then(result => { if (current) setSession(result.data.session); });
    const { data } = db.auth.onAuthStateChange((_event, value) => setSession(value));
    return () => { current = false; data.subscription.unsubscribe(); };
  }, []);
  useEffect(() => {
    let current = true;
    setAllowed(undefined);
    setError('');
    if (session) db.rpc('busbuds_is_admin').then(result => {
      if (!current) return;
      if (result.error) setError('Kunne ikke kontrollere administratoradgangen. Prøv at logge ind igen.');
      setAllowed(result.data === true);
    });
    return () => { current = false; };
  }, [session]);
  if (session === undefined || (session && allowed === undefined)) return <main className="center-state" role="status">Kontrollerer adgang…</main>;
  if (!session) return <Login />;
  if (!allowed) return <main className="auth-page"><section className="auth-panel"><Brand /><h1>Adgang kræver godkendelse</h1>
    <p>{error || 'Din konto står ikke på administratorlisten.'}</p><button className="button secondary" onClick={() => void db.auth.signOut()}>Log ud</button></section></main>;
  return <Workspace route={route} email={session.user.email ?? ''} />;
}

function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const action = useAction();
  function authenticate(event: FormEvent) {
    event.preventDefault();
    void action.run(async () => {
      const result = await db.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) throw new Error('Kunne ikke logge ind. Tjek e-mail og adgangskode.');
    });
  }
  return <main className="auth-page"><section className="auth-panel"><Brand /><h1>Log ind i Busbuds</h1><p>Administrér ansøgninger til Roskilde Festival.</p>
    <form className="admin-form" onSubmit={authenticate}>
      <label>E-mail<input type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></label>
      <label>Adgangskode<input type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></label>
      {action.feedback()}<button className="button primary" disabled={action.busy}>{action.busy ? 'Logger ind…' : 'Log ind'}</button>
    </form>
    <a className="text-link" href="./">Til ansøgningen <ArrowUpRight size={15} /></a>
  </section></main>;
}

function Workspace({ route, email }: { route: string; email: string }) {
  const [revision, bump] = useState(0);
  const [requestedYear, setYear] = useState(() => Number(localStorage.getItem('busbuds-admin-year')) || 2027);
  const [temporaryYear, setTemporaryYear] = useState<number>();
  const [builderVisit, resetBuilder] = useState(0);
  const builderDirty = useRef(false);
  const [hidden, setHidden] = useState(false);
  const [newYearRequest, requestNewYear] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const refresh = () => bump(value => value + 1);
  const rawPage = route.split('?')[0].split('/')[2];
  const id = route.split('?')[0].split('/')[3];
  const page = pages.find(item => item.id === rawPage) ?? pages[0];
  const editingForm = page.id === 'builder' || page.id === 'completion';
  const query = new URLSearchParams(route.split('?')[1] ?? '');
  const validId = /^[a-f0-9-]{36}$/i;
  const { data, error, loading } = useQuery(async () => {
    const [seasons, versions, site] = await Promise.all([
      db.from('busbuds_seasons').select('year,minor,adult,starts_on').order('year', { ascending: false }),
      db.from('busbuds_versions').select('*').order('created_at', { ascending: false }),
      db.from('busbuds_site').select('live_version,accepting,retention_days,session_hours').eq('id', true).single(),
    ]);
    return { seasons: unwrap(seasons) as Season[], versions: unwrap(versions) as Version[], site: unwrap(site) as Site };
  }, [revision]);
  const season = data?.seasons.find(item => item.year === requestedYear) ?? data?.seasons[0] ?? fallbackSeason;
  const site = data?.site ?? fallbackSite;
  const versions = data?.versions ?? [];
  const liveYear = versions.find(item => item.id === site.live_version)?.season_year;
  const years = data?.seasons.length ? data.seasons.map(item => item.year) : [2027];

  const selectYear = (year: number) => {
    setYear(year);
    localStorage.setItem('busbuds-admin-year', String(year));
  };
  const markBuilderDirty = useCallback((dirty: boolean) => { builderDirty.current = dirty; }, []);
  useEffect(() => {
    setDrawer(false);
    window.scrollTo(0, 0);
  }, [route]);
  useEffect(() => {
    // The header slides away while you scroll down and returns when you scroll up or point at the top edge.
    let last = window.scrollY;
    const busy = () => Boolean(document.querySelector('.admin-header:hover, .admin-header :focus-visible, .admin-header .popover.is-open'));
    const scroll = () => {
      const y = window.scrollY;
      if (y < 72) setHidden(false);
      else if (y > last + 6 && !busy()) setHidden(true);
      else if (y < last - 6) setHidden(false);
      if (Math.abs(y - last) > 6) last = y;
    };
    const pointer = (event: PointerEvent) => { if (event.clientY < 24) setHidden(false); };
    window.addEventListener('scroll', scroll, { passive: true });
    window.addEventListener('pointermove', pointer, { passive: true });
    return () => { window.removeEventListener('scroll', scroll); window.removeEventListener('pointermove', pointer); };
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const desktop = window.matchMedia('(min-width: 951px)');
    const closeOnDesktop = (event: MediaQueryListEvent) => { if (event.matches) setDrawer(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [drawer]);

  const live = versions.find(item => item.id === site.live_version);
  const yearInfo: YearInfo[] = years.map(year => {
    const own = versions.filter(item => item.season_year === year);
    const release = own.filter(item => item.published_at).sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!))[0];
    const draft = own.some(item => !item.published_at && !item.archived_at);
    return { year, live: live?.season_year === year,
      status: release ? 'Udgivet ' + date(release.published_at!).split(',')[0] + (draft ? ' · med ændringer i kladde' : '') : draft ? 'Kladde, ikke udgivet' : 'Ingen formular endnu' };
  });
  if (editingForm && temporaryYear && !years.includes(temporaryYear)) yearInfo.unshift({ year: temporaryYear, status: 'Ny kladde, ikke gemt', unsaved: true });
  const leaveForm = () => !(editingForm && builderDirty.current && !window.confirm('Skift festivalår, og kassér de ændringer, du ikke har gemt?'));
  const yearMenu = <YearMenu current={editingForm && temporaryYear ? temporaryYear : season.year} years={yearInfo} onSelect={year => {
    if (!leaveForm()) return;
    setTemporaryYear(undefined);
    if (editingForm) resetBuilder(value => value + 1);
    selectYear(year);
    if (page.id === 'applications' && (id || query.has('group'))) location.hash = '#/admin/applications';
  }} onCreate={() => {
    requestNewYear(true);
    if (page.id !== 'builder') location.hash = '#/admin/builder';
  }} />;

  return <div className={'admin-shell' + (hidden && !drawer ? ' header-hidden' : '')}>
    <AdminHeader page={page.id} email={email} year={yearMenu} onMenu={() => setDrawer(true)} signOut={() => void db.auth.signOut()} />
    {drawer && <Dialog title="Busbuds" className="admin-drawer" close={() => setDrawer(false)}>
      <DrawerNavigation page={page.id} close={() => setDrawer(false)} />
      <div className="sidebar-footer">
        <a href="./" target="_blank" rel="noreferrer"><ArrowUpRight size={18} aria-hidden /><span>Åbn ansøgningsformularen</span></a>
        <div className="sidebar-account"><div className="avatar" aria-hidden>{email.slice(0, 2).toUpperCase() || 'BB'}</div><small title={email}>{email}</small>
          <button type="button" className="button secondary small" onClick={() => void db.auth.signOut()}>Log ud</button></div>
      </div>
    </Dialog>}
    <div className="admin-main">
      <main className="workspace">
        <SubNav page={page.id} />
        {error ? <Notice error>{error}</Notice> : loading && !data ? <Empty title="Henter administrationen…" /> : (() => {
          switch (page.id) {
            case 'overview': return <Overview key={season.year} season={season} site={site} liveYear={liveYear} counter={revision} />;
            case 'waiting': return <WaitingLists key={season.year} season={season} site={site} liveYear={liveYear} refresh={refresh} />;
            case 'applications': {
              const group = query.get('group') ?? '';
              return id && validId.test(id) ? <ApplicationDetail key={id} id={id} revision={revision} refresh={refresh} /> :
                <Applications key={season.year + group} year={season.year} versions={versions} revision={revision} group={validId.test(group) ? group : ''} refresh={refresh} />;
            }
            case 'answers': return <Responses key={season.year} year={season.year} versions={versions} revision={revision} />;
            case 'groups': return <Groups key={season.year} year={season.year} revision={revision} refresh={refresh} />;
            case 'builder': case 'completion': return <Builder key={page.id + builderVisit} versions={versions} site={site} season={season.year}
              seasons={data?.seasons ?? []} mode={page.id} refresh={refresh} selectYear={selectYear}
              onDirty={markBuilderDirty} onTemporaryYear={setTemporaryYear}
              newYearRequest={newYearRequest} onNewYearHandled={() => requestNewYear(false)} />;
            case 'settings': return <SiteSettings site={site} versions={versions} season={season} refresh={refresh} />;
          }
        })()}
      </main>
    </div>
  </div>;
}

function SiteSettings({ site, versions, season, refresh }: { site: Site; versions: Version[]; season: Season; refresh: () => void }) {
  const [hours, setHours] = useState(String(site.session_hours));
  const [days, setDays] = useState(String(site.retention_days));
  const [confirm, setConfirm] = useState(false);
  const action = useAction(refresh);
  const live = versions.find(item => item.id === site.live_version);
  return <>
    <div className="page-heading"><div><h1>Indstillinger</h1><p>Styr festivaldato, modtagelse og opbevaring af ansøgninger.</p></div></div>
    {!confirm && action.feedback()}
    <div className="detail-grid settings-grid">
      <FestivalDateSetting key={season.year} season={season} refresh={refresh} />
      <section className="panel detail-panel"><h2>Offentlig formular</h2>
        <dl className="contact-details"><div><dt>Liveversion</dt><dd>{live ? live.season_year + (live.published_at ? ' · ' + date(live.published_at) : '') : 'Ingen version valgt'}</dd></div>
          <div><dt>Modtagelse</dt><dd>{site.accepting ? 'Åben' : 'Lukket'}</dd></div></dl>
        <div className="settings-links"><a className="text-link" href="#/admin/builder">Administrér versioner <ArrowUpRight size={15} /></a>
        <a className="text-link" href="#/admin/waiting">Åbning og ventelister <ArrowUpRight size={15} /></a></div>
      </section>
      <section className="panel detail-panel settings-data"><h2>Session og opbevaring</h2>
        <form className="admin-form" onSubmit={event => {
          event.preventDefault();
          void action.run(async () => unwrap(await db.from('busbuds_site').update({ session_hours: Number(hours), retention_days: Number(days) }).eq('id', true)), 'Indstillingerne er gemt.');
        }}>
          <div className="settings-fields"><label>Svartid pr. ansøgning (timer)<input type="number" min={1} max={168} value={hours} onChange={event => setHours(event.target.value)} required /></label>
          <label>Opbevaring af ansøgninger (dage)<input type="number" min={7} max={3650} value={days} onChange={event => setDays(event.target.value)} required /></label></div>
          <button className="button primary" disabled={action.busy || (Number(hours) === site.session_hours && Number(days) === site.retention_days)}>Gem indstillinger</button>
        </form>
        <details className="admin-disclosure">
          <summary>Sletning af udløbne ansøgninger</summary>
          <div className="admin-form"><p>Du kan slette ansøgninger, der har overskredet opbevaringsperioden.</p>
            <button type="button" className="button danger" onClick={() => setConfirm(true)}>Slet udløbne ansøgninger</button></div>
        </details>
      </section>
    </div>
    {confirm && <Dialog title="Slet udløbne ansøgninger" close={() => setConfirm(false)}>
      <p>Alle ansøgninger, der er ældre end {site.retention_days} dage, slettes permanent sammen med tilhørende noter og historik.</p>
      {action.feedback()}<button className="button danger" disabled={action.busy} onClick={async () => {
        await action.run(async () => {
          const number = unwrap(await db.rpc('busbuds_purge_expired'));
          setConfirm(false); return number;
        }, 'Udløbne oplysninger er slettet.');
      }}>Slet permanent</button>
    </Dialog>}
  </>;
}

function FestivalDateSetting({ season, refresh }: { season: Season; refresh: () => void }) {
  const [start, setStart] = useState(season.starts_on ?? '');
  const action = useAction(refresh);
  const changed = Boolean(start) && start !== season.starts_on;
  return <section className="panel detail-panel"><h2>Roskilde Festival {season.year}</h2>
    <p>Datoen bruges til at beregne alderen ved festivalstart og vælge venteliste for nye ansøgninger.</p>
    <form className="admin-form" onSubmit={event => {
      event.preventDefault();
      if (!changed) return;
      void action.run(async () => unwrap(await db.from('busbuds_seasons').update({ starts_on: start }).eq('year', season.year).select('year').single()), 'Festivaldatoen er gemt.');
    }}>
      <label>Festivalens første dag<input type="date" min={season.year + '-01-01'} max={season.year + '-12-31'}
        value={start} onChange={event => setStart(event.target.value)} required /></label>
      <button className="button primary" disabled={!changed || action.busy}>Gem festivaldato</button>
    </form>
    {action.feedback()}
  </section>;
}
