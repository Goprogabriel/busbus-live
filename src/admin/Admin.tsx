import { db } from './db';
import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowDownToLine, ArrowUpRight, BarChart3, ClipboardList, GitBranch, Inbox, LayoutGrid, LogOut, Menu, Settings2, Users } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { Brand } from '../PublicForm';
import { date, unwrap, type Season, type Site, type Version } from '../api';
import Overview, { WaitingLists } from './Overview';
import Applications, { ApplicationDetail } from './Applications';
import Groups from './Groups';
import Responses from './Responses';
import { Builder } from './Builder';
import { Dialog, Empty, Notice, useAction, useQuery } from './ui';
import './admin.css';

const navigation = [
  { label: '', items: [{ id: 'overview', name: 'Overblik', icon: LayoutGrid }] },
  { label: 'Deltagere', items: [{ id: 'applications', name: 'Ansøgninger', icon: Inbox }, { id: 'answers', name: 'Svar', icon: BarChart3 }, { id: 'groups', name: 'Grupper', icon: Users }] },
  { label: 'Formular', items: [
    { id: 'builder', name: 'Formularbygger', icon: GitBranch },
    { id: 'completion', name: 'Kvitteringer', icon: ArrowDownToLine },
    { id: 'waiting', name: 'Ventelister', icon: ClipboardList },
  ] },
  { label: '', items: [{ id: 'settings', name: 'Indstillinger', icon: Settings2 }] },
] as const;
const tabs = navigation.flatMap(section => [...section.items]);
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

function AdminNavigation({ page, email, close }: { page: string; email: string; close?: () => void }) {
  return <>
    <nav className="admin-nav" aria-label="Administration">{navigation.map(section => <div className="nav-section" key={section.items[0].id}>
      {section.label && <p>{section.label}</p>}
      {section.items.map(tab => <a key={tab.id} href={'#/admin/' + tab.id} aria-current={tab.id === page ? 'page' : undefined} aria-label={tab.name} title={tab.name} onClick={close}>
        <tab.icon size={18} aria-hidden /><span>{tab.name}</span></a>)}
    </div>)}</nav>
    <div className="sidebar-footer">
      <a href="./" target="_blank" rel="noreferrer" aria-label="Offentlig formular" title="Offentlig formular"><ArrowUpRight size={18} aria-hidden /><span>Offentlig formular</span></a>
      <div className="sidebar-account">
        <div className="avatar" aria-hidden>{email.slice(0, 2).toUpperCase() || 'BB'}</div>
        <small title={email}>{email}</small>
        <button type="button" className="icon-btn" onClick={() => void db.auth.signOut()} aria-label="Log ud" title="Log ud"><LogOut size={17} aria-hidden /></button>
      </div>
    </div>
  </>;
}

function Workspace({ route, email }: { route: string; email: string }) {
  const [revision, bump] = useState(0);
  const [requestedYear, setYear] = useState(() => Number(localStorage.getItem('busbuds-admin-year')) || 2027);
  const [temporaryYear, setTemporaryYear] = useState<number>();
  const [builderVisit, resetBuilder] = useState(0);
  const builderDirty = useRef(false);
  const [folded, setFolded] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const refresh = () => bump(value => value + 1);
  const rawPage = route.split('?')[0].split('/')[2];
  const id = route.split('?')[0].split('/')[3];
  const page = tabs.find(item => item.id === rawPage) ?? tabs[0];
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
    const update = () => setFolded(current => current ? window.scrollY > 8 : window.scrollY > 56);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, []);
  useEffect(() => {
    if (!drawer) return;
    const desktop = window.matchMedia('(min-width: 951px)');
    const closeOnDesktop = (event: MediaQueryListEvent) => { if (event.matches) setDrawer(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, [drawer]);

  const yearSelect = <label className="year-select"><span>Festivalår</span><select aria-label="Festivalår" value={editingForm && temporaryYear ? temporaryYear : season.year} onChange={event => {
    if (editingForm && builderDirty.current && !window.confirm('Skift festivalår, og kassér de ændringer, du ikke har gemt?')) return;
    setTemporaryYear(undefined);
    if (editingForm) resetBuilder(value => value + 1);
    selectYear(Number(event.target.value));
    if (page.id === 'applications' && (id || query.has('group'))) location.hash = '#/admin/applications';
  }}>{years.map(year => <option key={year} value={year}>{year}</option>)}
    {editingForm && temporaryYear && !years.includes(temporaryYear) && <option value={temporaryYear}>{temporaryYear} (kladde)</option>}
  </select></label>;

  return <div className={'admin-shell' + (folded ? ' is-folded' : '')}>
    <header className="admin-header">
      <div className="admin-header-inner">
        <button className="icon-btn mobile-menu" type="button" aria-label="Åbn navigation" aria-haspopup="dialog" onClick={() => setDrawer(true)}><Menu size={22} /></button>
        <a href="#/admin" className="header-brand" aria-label="Busbuds overblik"><Brand /></a>
        <nav className="top-nav" aria-label="Administration">{navigation.map((section, index) => <div className="top-nav-group" key={section.items[0].id}>
          {index > 0 && <span className="top-nav-divider" aria-hidden />}
          {section.items.map(tab => <a key={tab.id} href={'#/admin/' + tab.id} aria-current={tab.id === page.id ? 'page' : undefined} title={tab.name}>
            <tab.icon size={17} aria-hidden /><span>{tab.name}</span></a>)}
        </div>)}</nav>
        <span className="mobile-title">{page.name}</span>
        <div className="header-tools">
          {data && <a className="intake-pill" href="#/admin/waiting" title="Åbning og ventelister"><span className={'status-dot' + (site.accepting ? ' is-open' : '')} /><span>{site.accepting ? 'Åben for ansøgninger' : 'Lukket for ansøgninger'}</span></a>}
          {yearSelect}
          <a className="header-icon" href="./" target="_blank" rel="noreferrer" aria-label="Offentlig formular" title="Offentlig formular"><ArrowUpRight size={18} aria-hidden /></a>
          <div className="header-account">
            <span className="avatar" title={email} aria-hidden>{email.slice(0, 2).toUpperCase() || 'BB'}</span>
            <button type="button" className="header-icon" onClick={() => void db.auth.signOut()} aria-label="Log ud" title="Log ud"><LogOut size={17} aria-hidden /></button>
          </div>
        </div>
      </div>
    </header>
    {drawer && <Dialog title="Busbuds" className="admin-drawer" close={() => setDrawer(false)}>
      <AdminNavigation page={page.id} email={email} close={() => setDrawer(false)} />
    </Dialog>}
    <div className="admin-main">
      <main className="workspace">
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
              onDirty={markBuilderDirty} onTemporaryYear={setTemporaryYear} />;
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
