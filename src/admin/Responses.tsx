import { db } from './db';
import { useMemo, useState } from 'react';
import { ArrowRight, Download, GitBranch } from 'lucide-react';
import { downloadAnswers } from './exportAnswers';
import { displayValue } from '../PublicForm';
import { date, statusLabel, statuses, unwrap, type Application, type Version } from '../api';
import { isBoolean, isChoice, isInfo, isNumeric, say, type Step } from '../../supabase/functions/_shared/form.ts';
import { StepTypeIcon } from './BuilderPicker';
import { describeRule, typeNames } from './BuilderFields';
import { Empty, Notice, useQuery } from './ui';

type SearchResult = { rows: Application[]; total: number };
const percent = (part: number, whole: number) => whole ? Math.round(part / whole * 100) : 0;

function Bars({ rows, base }: { rows: { label: string; count: number; branch?: boolean }[]; base: number }) {
  const max = Math.max(1, ...rows.map(row => row.count));
  return <ul className="answer-bars">{rows.map(row => <li key={row.label} className={row.count === max && row.count > 0 ? 'is-top' : undefined}>
    <div className="answer-bar-label"><span>{row.branch && <GitBranch size={12} aria-label="Åbner en forgrening" />}{row.label}</span>
      <span><strong>{percent(row.count, base)}%</strong><small>{row.count}</small></span></div>
    <div className="answer-bar-track" aria-hidden><span style={{ width: percent(row.count, max) + '%' }} /></div>
  </li>)}</ul>;
}

function Summary({ step, versions, applications, all, position }: {
  step: Step; versions: Version[]; applications: Application[]; all: Step[]; position: number;
}) {
  const [expanded, setExpanded] = useState(false);
  const answered = applications.filter(app => app.answers[step.id] != null && app.answers[step.id] !== '');
  const opens = (value: unknown) => all.some(item => item.conditions.some(rule => rule.source === step.id && rule.value === value && (rule.op === 'eq' || rule.op === 'includes')));
  let body;
  if (step.type === 'yesno' || isBoolean(step.type)) {
    const yes = answered.filter(app => app.answers[step.id] === true).length;
    body = <Bars base={answered.length} rows={[
      { label: 'Ja', count: yes, branch: opens(true) },
      { label: 'Nej', count: answered.length - yes, branch: opens(false) },
    ]} />;
  } else if (isChoice(step.type)) {
    const counts = new Map<string, number>();
    for (const app of answered) for (const value of [app.answers[step.id]].flat()) counts.set(String(value), (counts.get(String(value)) ?? 0) + 1);
    const known = step.options.map(option => ({ label: option.label.da || option.id, count: counts.get(option.id) ?? 0, branch: opens(option.id) }));
    const other = [...counts.entries()].filter(([id]) => !step.options.some(option => option.id === id)).reduce((sum, [, count]) => sum + count, 0);
    body = <>
      <Bars base={answered.length} rows={other ? [...known, { label: 'Tidligere svarmuligheder', count: other }] : known} />
      {step.type === 'multiple' && <p className="answer-note">Ansøgerne kunne vælge flere svar, så procenterne kan give mere end 100.</p>}
    </>;
  } else if (step.type === 'birthdate') {
    const ages = applications.map(app => app.age_at_festival).filter((age): age is number => typeof age === 'number');
    const buckets = [['Under 16', (a: number) => a < 16], ['16–17', (a: number) => a >= 16 && a < 18], ['18–20', (a: number) => a >= 18 && a <= 20],
      ['21–25', (a: number) => a >= 21 && a <= 25], ['26–35', (a: number) => a >= 26 && a <= 35], ['36 og derover', (a: number) => a >= 36]] as const;
    const sorted = [...ages].sort((a, b) => a - b);
    body = <>
      <div className="answer-stats"><div><span>Gennemsnit ved festivalstart</span><strong>{ages.length ? (ages.reduce((a, b) => a + b, 0) / ages.length).toLocaleString('da-DK', { maximumFractionDigits: 1 }) + ' år' : '—'}</strong></div>
        <div><span>Yngste</span><strong>{sorted[0] ?? '—'}</strong></div><div><span>Ældste</span><strong>{sorted.at(-1) ?? '—'}</strong></div></div>
      <Bars base={ages.length} rows={buckets.map(([label, test]) => ({ label, count: ages.filter(test).length }))} />
    </>;
  } else if (isNumeric(step.type)) {
    const values = answered.map(app => app.answers[step.id]).filter((value): value is number => typeof value === 'number').sort((a, b) => a - b);
    const average = values.length ? values.reduce((a, b) => a + b, 0) / values.length : undefined;
    const distinct = [...new Set(values)];
    body = <>
      <div className="answer-stats"><div><span>Gennemsnit</span><strong>{average === undefined ? '—' : average.toLocaleString('da-DK', { maximumFractionDigits: 1 })}</strong></div>
        <div><span>Median</span><strong>{values.length ? values[Math.floor(values.length / 2)].toLocaleString('da-DK') : '—'}</strong></div>
        <div><span>Spænd</span><strong>{values.length ? values[0] + '–' + values.at(-1) : '—'}</strong></div></div>
      {distinct.length > 0 && distinct.length <= 21 && <Bars base={values.length} rows={distinct.map(value => ({ label: String(value), count: values.filter(item => item === value).length }))} />}
    </>;
  } else {
    const list = expanded ? answered : answered.slice(0, 5);
    body = answered.length ? <>
      <ul className="answer-texts">{list.map(app => {
        const stored = versions.find(item => item.id === app.version_id)?.config;
        const original = stored && [...stored.steps, ...stored.contact].find(item => item.id === step.id);
        return <li key={app.id}><p>{original && stored ? displayValue(original, app.answers[step.id], stored, app.language) : String(app.answers[step.id])}</p>
          <a href={'#/admin/applications/' + app.id}>{app.full_name}<span>· {date(app.created_at)}</span></a></li>;
      })}</ul>
      {answered.length > 5 && <button type="button" className="text-link answer-more" onClick={() => setExpanded(!expanded)}>
        {expanded ? 'Vis færre' : 'Vis alle ' + answered.length + ' svar'}</button>}
    </> : null;
  }
  return <section className="panel answer-card">
    <header>
      <span className="answer-number">{position}</span>
      <div><h2>{say(step.title, 'da') || typeNames[step.type]}</h2>
        <p><StepTypeIcon type={step.type} size={13} />{typeNames[step.type]}<span aria-hidden>·</span>
          {step.type === 'birthdate' ? applications.length : answered.length} af {applications.length} har svaret</p>
        {step.conditions.length > 0 && <p className="answer-condition"><GitBranch size={12} aria-hidden />Kun vist når {step.conditions.map(rule => {
          const text = describeRule(rule, all);
          return '“' + text.name + '” ' + text.verb + ' ' + text.value;
        }).join(step.mode === 'and' ? ' og ' : ' eller ')}</p>}
      </div>
    </header>
    {answered.length || step.type === 'birthdate' ? body : <p className="answer-empty">Ingen svar endnu.</p>}
  </section>;
}

export default function Responses({ year, versions, revision }: { year: number; versions: Version[]; revision: number }) {
  const [status, setStatus] = useState('');
  const { data, error, loading } = useQuery(async () => {
    const all: Application[] = [];
    while (true) {
      const batch = unwrap(await db.rpc('busbuds_search', {
        selected_year: year, filters: { query: '', dynamic: [], ...(status ? { status } : {}) }, page_size: 250, page_offset: all.length, sort_by: 'created_at', ascending: false,
      })) as SearchResult;
      all.push(...batch.rows);
      if (!batch.rows.length || all.length >= batch.total) break;
    }
    return all;
  }, [year, revision, status]);
  const applications = useMemo(() => data ?? [], [data]);
  const questions = useMemo(() => {
    const used = new Set(applications.map(item => item.version_id));
    const relevant = versions.filter(item => item.season_year === year && (item.published_at || used.has(item.id)))
      .sort((a, b) => Date.parse(b.published_at ?? b.created_at) - Date.parse(a.published_at ?? a.created_at));
    const seen = new Map<string, Step>();
    for (const version of relevant) for (const step of version.config.steps) if (!isInfo(step) && !seen.has(step.id)) seen.set(step.id, step);
    return [...seen.values()];
  }, [applications, versions, year]);
  return <>
    <div className="page-heading"><div><h1>Svar</h1><p>Se hvad ansøgerne har svaret på hvert spørgsmål i {year}.</p></div>
      <label className="answer-filter">Status<select value={status} onChange={event => setStatus(event.target.value)}>
        <option value="">Alle ansøgninger</option>{statuses.map(item => <option key={item} value={item}>{statusLabel[item]}</option>)}
      </select></label>
    </div>
    {error && <Notice error>{error}</Notice>}
    {loading && !data ? <div className="panel"><Empty title="Henter svar…" /></div>
      : !questions.length ? <div className="panel"><Empty title={'Ingen udgivet formular for ' + year}>Svar vises her, når en formular er udgivet og har modtaget ansøgninger.</Empty></div>
      : <>
        <div className="answer-overview">
          <div><span>Ansøgninger</span><strong>{applications.length.toLocaleString('da-DK')}</strong></div>
          <div><span>Spørgsmål</span><strong>{questions.length}</strong></div>
          <div><span>Seneste svar</span><strong>{applications[0] ? date(applications[0].created_at) : '—'}</strong></div>
          <div className="answer-overview-actions">
            <button type="button" className="button secondary" disabled={!applications.length}
              onClick={() => downloadAnswers('busbuds-svar-' + year + (status ? '-' + status : '') + '.csv', applications, versions, year)}>
              <Download size={16} aria-hidden />Download alle svar (CSV)</button>
            <a className="button secondary" href="#/admin/applications">Se ansøgninger <ArrowRight size={16} aria-hidden /></a>
          </div>
        </div>
        <div className="answer-grid">{questions.map((step, index) => <Summary key={step.id} step={step} position={index + 1}
          versions={versions} applications={applications} all={questions} />)}</div>
      </>}
  </>;
}
