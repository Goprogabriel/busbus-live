import { useState } from 'react';
import { ArrowRight, Globe } from 'lucide-react';
import { date, unwrap, type Season, type Site, type Version } from '../api';
import { example } from '../example';
import { withBirthDates, type FormConfig } from '../../supabase/functions/_shared/form.ts';
import { db } from './db';
import { Dialog, useAction } from './ui';

export function NewYearDialog({ year, seasons, versions, live, create, close }: {
  year: number; seasons: Season[]; versions: Version[]; live?: Version;
  create: (plan: { year: number; config: FormConfig; startsOn: string }) => void; close: () => void;
}) {
  const sources = [...versions].filter(item => !item.archived_at).sort((a, b) => b.season_year - a.season_year);
  const preferred = sources.find(item => item.season_year === year && item.published_at) ??
    sources.find(item => item.season_year === year) ?? live ?? sources[0];
  const [nextYear, setNextYear] = useState(String(Math.min(2200, Math.max(year, ...seasons.map(item => item.year)) + 1)));
  const [startsOn, setStartsOn] = useState('');
  const [sourceId, setSource] = useState(preferred?.id ?? 'example');
  const existing = seasons.some(item => item.year === Number(nextYear));

  return <Dialog title="Nyt festivalår" close={close}>
    <p>Vælg en formular at kopiere. Du kan redigere og afprøve kladden, før du gemmer det nye år.</p>
    <form className="admin-form" onSubmit={event => {
      event.preventDefault();
      const chosen = Number(nextYear);
      if (existing || !Number.isInteger(chosen) || chosen < 2020 || chosen > 2200) return;
      create({ year: chosen, startsOn, config: withBirthDates(sources.find(item => item.id === sourceId)?.config ?? example) });
    }}>
      <label>Nyt år<input type="number" min={2020} max={2200} required value={nextYear} onChange={event => {
        setNextYear(event.target.value);
        if (!startsOn.startsWith(event.target.value + '-')) setStartsOn('');
      }} /></label>
      {existing && <p className="muted" role="status">Det år findes allerede. Vælg et andet år her, eller åbn det fra festivalårsvælgeren.</p>}
      <label>Kopiér fra<select value={sourceId} onChange={event => setSource(event.target.value)}>
        <option value="example">Busbuds-skabelon</option>
        {sources.map(item => <option key={item.id} value={item.id}>{item.season_year} · {item.published_at ? 'Udgivet ' + date(item.published_at) : 'Kladde'}{item.id === live?.id ? ' · På forsiden' : ''}</option>)}
      </select></label>
      <label>Festivalens første dag (valgfri)<input type="date" value={startsOn} min={nextYear + '-01-01'} max={nextYear + '-12-31'}
        onChange={event => setStartsOn(event.target.value)} /></label>
      <button className="button primary" disabled={existing}>Åbn kladde <ArrowRight size={17} aria-hidden /></button>
    </form>
  </Dialog>;
}

export function LiveFormDialog({ seasons, releases, live, site, selectedYear, refresh, close }: {
  seasons: Season[]; releases: Version[]; live?: Version; site: Site; selectedYear: number; refresh: () => void; close: () => void;
}) {
  // One form per year: the latest release of each year is that year's form.
  const latest = new Map<number, Version>();
  for (const version of [...releases].sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!))) {
    if (!latest.has(version.season_year)) latest.set(version.season_year, version);
  }
  const forms = [...latest.values()].sort((a, b) => b.season_year - a.season_year);
  const eligible = (version: Version) => seasons.some(season => season.year === version.season_year && season.starts_on);
  const liveYear = live?.season_year;
  const isCurrent = (version: Version) => version.id === live?.id;
  const [selected, setSelected] = useState(String((forms.find(item => item.season_year === selectedYear && eligible(item)) ?? live ?? forms[0])?.season_year ?? ''));
  const target = forms.find(item => String(item.season_year) === selected);
  const action = useAction(refresh);
  return <Dialog title="Vælg år på forsiden" close={close}>
    <p>{live ? 'Forsiden viser lige nu formularen for ' + liveYear + '.' : 'Der er endnu ingen formular på forsiden.'} Nye ansøgere ser altid den seneste udgivelse af det valgte års formular.</p>
    {forms.length ? <form className="admin-form" onSubmit={event => {
      event.preventDefault();
      if (!target || isCurrent(target) || !eligible(target)) return;
      void action.run(async () => {
        unwrap(await db.rpc('busbuds_publish', { version_id: target.id, expected_revision: target.revision, go_live: true }));
        close();
      });
    }}>
      <fieldset className="year-choices"><legend className="sr-only">Festivalår</legend>
        {forms.map(item => <label key={item.id} className={'year-choice' + (eligible(item) ? '' : ' is-disabled')}>
          <input type="radio" name="live-year" value={item.season_year} checked={selected === String(item.season_year)} disabled={!eligible(item)}
            onChange={() => setSelected(String(item.season_year))} />
          <span><strong>{item.season_year}</strong><small>{eligible(item) ? 'Udgivet ' + date(item.published_at!) : 'Mangler festivalens første dag'}</small></span>
          {isCurrent(item) ? <span className="badge badge-good">På forsiden</span> : item.season_year === liveYear && <span className="badge badge-warm">Nyere udgivelse</span>}
        </label>)}
      </fieldset>
      {forms.some(item => !eligible(item)) && <a className="text-link" href="#/admin/settings" onClick={close}>Sæt festivaldato under Indstillinger</a>}
      {site.accepting && target && !isCurrent(target) && <p className="muted">Nye ansøgere ser den valgte formular, så snart du skifter.</p>}
      {action.feedback()}
      <button className="button primary" disabled={!target || isCurrent(target) || !eligible(target) || action.busy}>
        <Globe size={17} aria-hidden />Vis på forsiden
      </button>
    </form> : <p>Udgiv først en formular, så den kan vælges her.</p>}
  </Dialog>;
}
