import { db } from './db';
import { useState } from 'react';
import { ArrowRight, ArrowUpRight, CalendarDays, ClipboardList, Globe, UserRound, Users } from 'lucide-react';
import { availabilityLabel, date, unwrap, type Application, type Season, type Site } from '../api';
import { Dialog, Empty, Notice, StatusBadge, useAction, useQuery } from './ui';

type Stats = {
  total: number; minor: number; adult: number; today: number; last_seven: number;
  in_group: number; individual: number; unique_groups: number; experienced: number; inexperienced: number;
  unknown_experience: number; group_pairs: number; within_hour: number; median_minutes: number | null;
  daily: { day: string; count: number }[];
  recent: Pick<Application, 'id' | 'full_name' | 'age' | 'status' | 'created_at'>[];
};

function IntakeSummary({ site, liveYear, children }: { site: Site; liveYear?: number; children: React.ReactNode }) {
  return <section className="panel intake-summary">
    <span className="intake-icon"><Globe size={23} aria-hidden /></span>
    <div><h2>{!site.live_version ? 'Ingen formular på forsiden' : site.accepting ? 'Forsiden modtager ansøgninger' : 'Forsiden er lukket for ansøgninger'}</h2>
      <p>{liveYear ? 'Offentlig formular for ' + liveYear : 'Udgiv en version i formularbyggeren, når den er klar.'}</p></div>
    <div className="summary-actions">{children}</div>
  </section>;
}

export function WaitingLists({ season, site, liveYear, refresh }: { season: Season; site: Site; liveYear?: number; refresh: () => void }) {
  const action = useAction(refresh);
  const [toggle, setToggle] = useState(false);
  return <>
    <div className="page-heading"><div><h1>Ventelister</h1><p>Styr modtagelsen på forsiden og pladserne for {season.year}.</p></div></div>
    <IntakeSummary site={site} liveYear={liveYear}>
      {site.live_version ? <button className="button secondary" disabled={action.busy} type="button" onClick={() => setToggle(true)}>
        {site.accepting ? 'Luk for ansøgninger' : 'Åbn for ansøgninger'}</button> :
        <a href="#/admin/builder" className="button primary">Åbn formularbygger <ArrowRight size={17} /></a>}
    </IntakeSummary>
    {!toggle && action.feedback()}
    <section className="content-section">
      <div className="section-heading"><div><h2>Pladser i {season.year}</h2><p>Når en kategori er fuld, kan ansøgere stadig skrive sig på ventelisten, hvis forsiden er åben.</p></div></div>
      <div className="waiting-grid">
        {(['minor', 'adult'] as const).map(category => {
          const open = season[category] === 'open';
          return <section className="panel waiting-panel" key={category}>
            <span className="metric-icon">{category === 'minor' ? <UserRound size={20} aria-hidden /> : <Users size={20} aria-hidden />}</span>
            <div><h3>{category === 'minor' ? 'Under 18 ved festivalstart' : '18 år og derover ved festivalstart'}</h3>
              <span className={'badge ' + (open ? 'badge-good' : 'badge-warm')}>{availabilityLabel[season[category]]}</span></div>
            <button type="button" className="button secondary small" disabled={action.busy} onClick={() => void action.run(async () => {
              unwrap(await db.from('busbuds_seasons').update({ [category]: open ? 'full' : 'open' }).eq('year', season.year));
            }, 'Ventelisten er opdateret.')}>{open ? 'Markér fuld' : 'Markér åben'}</button>
          </section>;
        })}
      </div>
    </section>
    {toggle && <Dialog title={site.accepting ? 'Luk for nye ansøgninger' : 'Åbn for nye ansøgninger'} close={() => setToggle(false)}>
      <p>{site.accepting ? 'Også ansøgere, der allerede er i gang, vil få besked om, at formularen er lukket.' : 'Den valgte liveversion modtager ansøgninger.'}</p>
      {action.feedback()}
      <button className="button primary" disabled={action.busy} onClick={async () => {
        const result = await action.run(async () => {
          unwrap(await db.from('busbuds_site').update({ accepting: !site.accepting }).eq('id', true)); return true;
        }, 'Modtagelsen er opdateret.');
        if (result) setToggle(false);
      }}>{site.accepting ? 'Bekræft lukning' : 'Bekræft åbning'}</button>
    </Dialog>}
  </>;
}

export default function Overview({ season, site, liveYear, counter }: {
  season: Season; site: Site; liveYear?: number; counter: number;
}) {
  const { data: stats, error, loading } = useQuery(async () =>
    unwrap(await db.rpc('busbuds_dashboard', { selected_year: season.year })) as Stats, [season.year, counter]);
  const cards = stats ? [
    { label: 'Ansøgninger i alt', value: stats.total, detail: stats.minor + ' under 18 · ' + stats.adult + ' på 18+', icon: ClipboardList },
    { label: 'De seneste 7 dage', value: stats.last_seven, detail: stats.today + ' ansøgninger i dag', icon: CalendarDays },
    { label: 'Ansøgere i grupper', value: stats.in_group, detail: stats.unique_groups + ' grupper · ' + stats.individual + ' alene', icon: Users },
    { label: 'Med frivilligerfaring', value: stats.experienced, detail: stats.inexperienced + ' uden · ' + stats.unknown_experience + ' uoplyst', icon: UserRound },
  ] : [];
  const max = Math.max(1, ...(stats?.daily.map(item => item.count) ?? []));
  return <>
    <div className="page-heading"><div><h1>Overblik</h1><p>Busbuds på Roskilde Festival {season.year}</p></div>
      <a className="button secondary" href="./" target="_blank" rel="noreferrer">Se forsiden <ArrowUpRight size={17} /></a></div>
    <IntakeSummary site={site} liveYear={liveYear}>
      {site.live_version ? <a className="button secondary" href="#/admin/waiting">Åbning og ventelister <ArrowRight size={17} /></a> :
        <a className="button primary" href="#/admin/builder">Åbn formularbygger <ArrowRight size={17} /></a>}
    </IntakeSummary>
    {error && <Notice error>{error}</Notice>}
    {loading && !stats && <div role="status" className="empty">Henter statistik…</div>}
    {stats && <>
      <div className="panel metrics">{cards.map(({ label, value, detail, icon: Icon }) => <section className="metric" key={label}>
        <h2><Icon size={17} aria-hidden />{label}</h2><strong>{value.toLocaleString('da-DK')}</strong><p>{detail}</p>
      </section>)}</div>
      <div className="dashboard-row">
        <section className="panel chart-panel"><div className="panel-heading"><div><h2>Besvarelser pr. dag</h2><p>De seneste 14 dage</p></div></div>
          <ol className="bar-chart" aria-label="Ansøgninger de seneste 14 dage" style={{ gridTemplateColumns: 'repeat(' + Math.max(1, stats.daily.length) + ', minmax(0, 1fr))' }}>
            {stats.daily.map(item => <li key={item.day} title={item.day + ' · ' + item.count}>
              <span className="sr-only">{item.day}: {item.count} ansøgninger</span>
              <div className="bar-track" aria-hidden>{item.count > 0 && <span style={{ height: Math.max(3, item.count / max * 100) + '%' }} />}</div>
              <time aria-hidden dateTime={item.day}>{Number(item.day.slice(-2))}</time>
            </li>)}
          </ol>
          {!stats.daily.some(item => item.count > 0) && <p className="chart-caption">Ingen besvarelser i perioden.</p>}
        </section>
        <section className="panel group-timing"><div className="panel-heading"><div><h2>Gruppernes svartempo</h2><p>Tid mellem svar i samme gruppe</p></div></div>
          <dl><div><dt>Median mellem to svar</dt><dd>{stats.median_minutes === null ? '—' : stats.median_minutes.toLocaleString('da-DK') + ' min.'}</dd></div>
            <div><dt>Par med højst én time imellem</dt><dd>{stats.within_hour} / {stats.group_pairs}</dd></div></dl>
          <a href="#/admin/groups" className="text-link">Se grupper <ArrowRight size={16} /></a>
        </section>
      </div>
      <section className="panel recent"><div className="panel-heading"><h2>Seneste ansøgninger</h2><a href="#/admin/applications" className="text-link">Se alle <ArrowRight size={16} /></a></div>
        {stats.recent.length ? <ul className="recent-list">{stats.recent.map(item => <li key={item.id}>
          <a href={'#/admin/applications/' + item.id}><span><strong>{item.full_name}</strong><small>{date(item.created_at)} · {item.age} år ved tilmelding</small></span><StatusBadge status={item.status} /><ArrowRight size={16} aria-hidden /></a>
        </li>)}</ul> : <Empty title="Ingen ansøgninger endnu">Nye ansøgninger vises her, når formularen er åben.</Empty>}
      </section>
    </>}
  </>;
}
