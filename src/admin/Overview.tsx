import { db } from './db';
import { useState } from 'react';
import { ArrowUpRight, BarChart3, CalendarDays, Clock3, Inbox, Users, UserRound } from 'lucide-react';
import { availabilityLabel, date, statusLabel, unwrap, type Application, type Season, type Site } from '../api';
import { Dialog, Empty, Notice, useAction, useQuery } from './ui';

type Stats = {
  total: number; minor: number; adult: number; today: number; last_seven: number;
  in_group: number; individual: number; unique_groups: number; experienced: number; inexperienced: number;
  unknown_experience: number; group_pairs: number; within_hour: number; median_minutes: number | null;
  daily: { day: string; count: number }[];
  recent: Pick<Application, 'id' | 'full_name' | 'age' | 'status' | 'created_at'>[];
};

export function WaitingLists({ season, site, refresh }: { season: Season; site: Site; refresh: () => void }) {
  const action = useAction(refresh);
  const [toggle, setToggle] = useState(false);
  return <>
    <div className="waiting-grid">
      {(['minor', 'adult'] as const).map(category => {
        const open = season[category] === 'open';
        return <section className="panel waiting-panel" key={category}>
          <div className="metric-icon">{category === 'minor' ? <UserRound size={19} /> : <Users size={19} />}</div>
          <div><h3>{category === 'minor' ? 'Under 18 år' : '18 år og derover'}</h3>
            <span className={'badge ' + (open ? 'badge-good' : 'badge-warm')}>{availabilityLabel[season[category]]}</span></div>
          <button type="button" className="button secondary small" disabled={action.busy} onClick={() => void action.run(async () => {
            unwrap(await db.from('busbuds_seasons').update({ [category]: open ? 'full' : 'open' }).eq('year', season.year));
          }, 'Ventelisten er opdateret.')}>{open ? 'Markér fuld' : 'Markér åben'}</button>
        </section>;
      })}
    </div>
    <div className="accepting-row">
      <div><strong>Modtagelse på forsiden</strong><span>En fuld venteliste modtager stadig ansøgninger, når modtagelsen er åben.</span></div>
      <button className="button secondary small" disabled={action.busy || (!site.accepting && !site.live_version)} type="button" onClick={() => setToggle(true)}>
        {site.accepting ? 'Luk for ansøgninger' : 'Åbn for ansøgninger'}</button>
    </div>
    {!toggle && action.feedback()}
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

export default function Overview({ season, site, version, refresh, counter }: {
  season: Season; site: Site; version?: number; refresh: () => void; counter: number;
}) {
  const { data: stats, error, loading } = useQuery(async () =>
    unwrap(await db.rpc('busbuds_dashboard', { selected_year: season.year })) as Stats, [season.year, counter]);
  const cards = stats ? [
    { label: 'Ansøgninger', value: stats.total, detail: stats.minor + ' under 18 · ' + stats.adult + ' på 18+', icon: Inbox },
    { label: 'De seneste 7 dage', value: stats.last_seven, detail: stats.today + ' ansøgninger i dag', icon: CalendarDays },
    { label: 'Ansøgere i grupper', value: stats.in_group, detail: stats.unique_groups + ' grupper · ' + stats.individual + ' alene', icon: Users },
    { label: 'Med frivilligerfaring', value: stats.experienced, detail: stats.inexperienced + ' uden · ' + stats.unknown_experience + ' uoplyst', icon: UserRound },
  ] : [];
  const max = Math.max(1, ...(stats?.daily.map(item => item.count) ?? []));
  return <>
    <div className="page-heading"><div><h1>Overblik</h1><p>Ansøgninger til Roskilde Festival {season.year}.</p></div><a className="button secondary" href="./" target="_blank" rel="noreferrer">Se forsiden<ArrowUpRight size={16} /></a></div>
    {error && <Notice error>{error}</Notice>}
    {loading && !stats && <div role="status" className="empty">Henter statistik…</div>}
    {stats && <>
      <div className="metrics">{cards.map(({ label, value, detail, icon: Icon }) => <section className="panel metric" key={label}>
        <div className="metric-icon"><Icon size={18} aria-hidden /></div><h2>{label}</h2><strong>{value.toLocaleString('da-DK')}</strong><p>{detail}</p>
      </section>)}</div>
      <div className="dashboard-row">
        <section className="panel chart-panel"><div className="panel-heading"><span className="metric-icon"><BarChart3 size={18} aria-hidden /></span><div><h2>Besvarelser pr. dag</h2><p>De seneste 14 dage</p></div></div>
          <ol className="bar-chart" aria-label="Ansøgninger de seneste 14 dage">
            {stats.daily.map(item => <li key={item.day} title={item.day + ' · ' + item.count}>
              <span className="sr-only">{item.day}: {item.count} ansøgninger</span>
              <div className="bar-track" aria-hidden><span style={{ height: Math.max(2, item.count / max * 100) + '%' }} /></div>
              <time aria-hidden dateTime={item.day}>{Number(item.day.slice(-2))}</time>
            </li>)}
          </ol>
        </section>
        <section className="panel group-timing"><div className="panel-heading"><span className="metric-icon"><Clock3 size={18} aria-hidden /></span><div><h2>Gruppernes svartempo</h2><p>Tid mellem svar i samme gruppe</p></div></div>
          <dl><div><dt>Median mellem to svar</dt><dd>{stats.median_minutes === null ? '—' : stats.median_minutes.toLocaleString('da-DK') + ' min.'}</dd></div>
            <div><dt>Par med højst én time imellem</dt><dd>{stats.within_hour} / {stats.group_pairs}</dd></div></dl>
          <a href="#/admin/groups" className="text-link">Se grupper <ArrowUpRight size={15} /></a>
        </section>
      </div>
    </>}
    <section className="content-section"><div className="section-heading"><h2>Ventelister</h2>{version && <span>Forside · {version}</span>}</div><WaitingLists season={season} site={site} refresh={refresh} /></section>
    {stats && <section className="panel recent"><div className="panel-heading"><h2>Seneste ansøgninger</h2><a href="#/admin/applications" className="text-link">Se alle <ArrowUpRight size={15} /></a></div>
      {stats.recent.length ? <div className="table-scroll"><table><thead><tr><th>Navn</th><th>Alder</th><th>Status</th><th>Modtaget</th></tr></thead>
        <tbody>{stats.recent.map(item => <tr key={item.id}><td><a href={'#/admin/applications/' + item.id}>{item.full_name}</a></td><td>{item.age}</td>
          <td><span className="badge">{statusLabel[item.status]}</span></td><td>{date(item.created_at)}</td></tr>)}</tbody></table></div>
        : <Empty title="Ingen ansøgninger endnu">Nye ansøgninger vises her, når formularen er åben.</Empty>}
    </section>}
  </>;
}
