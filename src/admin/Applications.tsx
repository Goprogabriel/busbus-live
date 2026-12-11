import { db } from './db';
import { downloadAnswers, fileSafe } from './exportAnswers';
import { EditApplication } from './EditApplication';
import { useMemo, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Columns3, Download, Pencil, Search, SlidersHorizontal, Trash2, X } from 'lucide-react';
import { displayValue } from '../PublicForm';
import {
  calendarDate, categoryLabel, date, download, exportCsv, outcomeLabel, statusLabel, statuses, unwrap,
  type Application, type Group, type History, type Note, type Status, type Version,
} from '../api';
import { isBoolean, isChoice, isNumeric, say, type Step, type Value } from '../../supabase/functions/_shared/form.ts';
import { Dialog, Empty, Notice, StatusBadge, useAction, useQuery } from './ui';

type Column = { id: string; label: string; content: (value: Application) => ReactNode; csv: (value: Application) => unknown };
function column(id: string, label: string, csv: (value: Application) => unknown, content?: (value: Application) => ReactNode): Column {
  return { id, label, csv, content: content ?? (value => String(csv(value) ?? '—')) };
}
const standardColumns = [
  column('full_name', 'Navn', a => a.full_name, a => <a href={'#/admin/applications/' + a.id}>{a.full_name}</a>),
  column('email', 'E-mail', a => a.email),
  column('phone', 'Telefon', a => a.phone),
  column('age_today', 'Alder i dag', a => a.age_today),
  column('age_at_festival', 'Alder ved festivalstart', a => a.age_at_festival),
  column('category', 'Ventelistegruppe ved tilmelding', a => categoryLabel[a.category]),
  column('is_group', 'Gruppeansøger', a => a.is_group ? 'Ja' : 'Nej'),
  column('original_group_name', 'Gruppenavn', a => a.original_group_name),
  column('experienced', 'Erfaring', a => a.experienced === null ? '—' : a.experienced ? 'Ja' : 'Nej'),
  column('created_at', 'Modtaget', a => date(a.created_at)),
  column('status', 'Status', a => statusLabel[a.status], a => <StatusBadge status={a.status} />),
  column('outcome', 'Kvittering', a => outcomeLabel[a.outcome]),
];
const defaultColumns = ['full_name', 'status', 'age_today', 'age_at_festival', 'original_group_name', 'created_at'];
const pageSize = 30;
const filterLabels: Record<string, string> = {
  status: 'Status', category: 'Ventelistegruppe ved tilmelding', adultToday: 'Alder i dag', adultAtFestival: 'Alder ved festivalstart', outcome: 'Kvittering', group: 'Gruppe', isGroup: 'Gruppeansøger', experience: 'Erfaring',
  minAge: 'Registreret alder fra', maxAge: 'Registreret alder til', from: 'Dato fra', to: 'Dato til',
};
type DynamicRule = { id: string; op: string; value: Value };
type Filters = Record<string, string>;
type SearchResult = { rows: Application[]; total: number };

function StatusSelect({ value, onChange, blank = 'Alle statusser', disabled }: {
  value: string; onChange: (value: string) => void; blank?: string; disabled?: boolean;
}) {
  return <select value={value} onChange={event => onChange(event.target.value)} aria-label="Ansøgningsstatus" disabled={disabled}>
    <option value="">{blank}</option>{statuses.map(status => <option key={status} value={status}>{statusLabel[status]}</option>)}
  </select>;
}

export default function Applications({ year, revision, versions, group, refresh }: {
  year: number; revision: number; versions: Version[]; group: string; refresh: () => void;
}) {
  const [query, setQuery] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<Filters>(group ? { group } : {});
  const [dynamic, setDynamic] = useState<DynamicRule[]>([]);
  const [extraFilter, setExtraFilter] = useState('');
  const [visible, setVisible] = useState(defaultColumns);
  const [sort, setSort] = useState({ id: 'created_at', asc: false });
  const [page, setPage] = useState(0);
  const [selection, select] = useState<Set<string>>(new Set());
  const [bulkStatus, setBulkStatus] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [showColumns, setShowColumns] = useState(false);
  const action = useAction();
  const groupList = useQuery(async () => unwrap(await db.rpc('busbuds_group_report', { selected_year: year })) as Group[], [year, revision]);
  const steps = useMemo(() => {
    const seen = new Map<string, Step>();
    for (const version of versions.filter(item => item.season_year === year && item.published_at)) {
      for (const field of [...version.config.steps, ...version.config.contact]) if (field.filter && field.role !== 'age' && !seen.has(field.id)) seen.set(field.id, field);
    }
    return [...seen.values()];
  }, [year, versions]);
  const cols = [...standardColumns, ...steps.map(step => column('answer:' + step.id, say(step.title, 'da'), app => {
    const stored = versions.find(item => item.id === app.version_id)?.config;
    const historicalStep = stored && [...stored.steps, ...stored.contact].find(item => item.id === step.id);
    return app.answers[step.id] == null ? null : stored && historicalStep
      ? displayValue(historicalStep, app.answers[step.id], stored, app.language) : app.answers[step.id];
  }))];
  const visibleColumns = visible.map(id => cols.find(item => item.id === id)).filter(item => item !== undefined);
  const activeFilters = Object.values(filters).filter(Boolean).length + dynamic.filter(item => item.value !== '').length;
  const criteria = { ...filters, query: search, dynamic: dynamic.filter(item => item.value !== '') };
  const filterKey = JSON.stringify(criteria);
  const runSearch = async (size: number, offset: number, ids?: string[]) =>
    unwrap(await db.rpc('busbuds_search', {
      selected_year: year, filters: ids ? { ...criteria, ids } : criteria, page_size: size, page_offset: offset, sort_by: sort.id, ascending: sort.asc,
    })) as SearchResult;
  const { data, error, loading } = useQuery(() => runSearch(pageSize, page * pageSize), [year, revision, filterKey, sort.id, sort.asc, page]);
  const rows = data?.rows ?? [];
  const count = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(count / pageSize));

  function changeFilter(name: string, value: string) {
    setFilters(current => ({ ...current, [name]: value }));
    select(new Set());
    setPage(0);
  }
  function changeDynamic(next: DynamicRule[]) {
    setDynamic(next); select(new Set()); setPage(0);
  }
  function selectVisible(checked: boolean) {
    const next = new Set(selection);
    for (const row of rows) {
      if (checked) next.add(row.id);
      else next.delete(row.id);
    }
    select(next);
  }
  async function exportRows(everything = false) {
    await action.run(async () => {
      const ids = selection.size ? [...selection] : undefined;
      const all: Application[] = [];
      while (true) {
        const batch = await runSearch(250, all.length, ids);
        all.push(...batch.rows);
        if (!batch.rows.length || all.length >= batch.total) break;
      }
      if (everything) downloadAnswers('busbuds-alle-svar-' + year + '.csv', all, versions, year);
      else exportCsv('busbuds-ansogninger-' + year + '.csv', ['Reference', ...visibleColumns.map(item => item.label)],
        all.map(item => [item.reference, ...visibleColumns.map(col => col.csv(item))]));
      return true;
    }, 'CSV-filen er klar.');
  }
  return <>
    <div className="page-heading"><div><h1>Ansøgninger</h1><p>Søg, filtrér og behandl ansøgere fra {year}.</p></div>
      <div className="inline wrap">
        <button className="button secondary" onClick={() => void exportRows()} disabled={!count || action.busy}
          title="De kolonner, der vises i tabellen"><Download size={17} />{selection.size ? 'Eksportér valgte' : 'Eksportér tabel (CSV)'}</button>
        <button className="button secondary" onClick={() => void exportRows(true)} disabled={!count || action.busy}
          title="Alle spørgsmål og svar, én række pr. ansøger"><Download size={17} />{selection.size ? 'Alle svar for valgte (CSV)' : 'Alle svar (CSV)'}</button>
      </div>
    </div>
    {action.feedback()}{error && <Notice error>{error}</Notice>}
    <section className="panel application-table">
      <div className="toolbar">
        <form className="search-field" onSubmit={event => { event.preventDefault(); setSearch(query.trim()); setPage(0); select(new Set()); }}>
          <Search size={16} /><input type="search" aria-label="Søg ansøgninger" placeholder="Navn, e-mail eller reference…" value={query} onChange={event => {
            setQuery(event.target.value);
            if (!event.target.value) { setSearch(''); setPage(0); select(new Set()); }
          }} /><button className="button secondary small">Søg</button>
        </form>
        <div className="inline wrap">
          <button className="button secondary small" aria-expanded={showFilters} onClick={() => { setShowFilters(!showFilters); setShowColumns(false); }}><SlidersHorizontal size={15} />Filtre{activeFilters > 0 && <span className="filter-count">{activeFilters}</span>}</button>
          <button className="button secondary small" aria-expanded={showColumns} onClick={() => { setShowColumns(!showColumns); setShowFilters(false); }}><Columns3 size={15} />Kolonner</button>
        </div>
      </div>
      {showColumns && <div className="columns-grid"><p>De valgte kolonner kommer også med i CSV-filen.</p>{cols.map(item => <label className="check-row" key={item.id}>
        <input type="checkbox" checked={visibleColumns.some(value => value.id === item.id)} disabled={item.id === 'full_name'} onChange={event => {
          setVisible(current => event.target.checked ? [...current, item.id] : current.filter(id => id !== item.id));
        }} />{item.label}</label>)}</div>}
      {showFilters && <div className="filter-grid">
        <label>Status<StatusSelect value={filters.status ?? ''} onChange={value => changeFilter('status', value)} /></label>
        {(['adultToday', 'adultAtFestival'] as const).map(key => <label key={key}>{filterLabels[key]}<select value={filters[key] ?? ''} onChange={event => changeFilter(key, event.target.value)}>
          <option value="">Alle aldre</option><option value="false">Under 18</option><option value="true">18 år og derover</option>
        </select></label>)}
        <label>Ventelistegruppe ved tilmelding<select value={filters.category ?? ''} onChange={event => changeFilter('category', event.target.value)}>
          <option value="">Alle aldre</option>{Object.entries(categoryLabel).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Kvittering<select value={filters.outcome ?? ''} onChange={event => changeFilter('outcome', event.target.value)}>
          <option value="">Alle udfald</option>{Object.entries(outcomeLabel).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </select></label>
        <label>Gruppe<select value={filters.group ?? ''} onChange={event => changeFilter('group', event.target.value)}>
          <option value="">Alle grupper</option>{groupList.data?.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {(['isGroup', 'experience'] as const).map(item => <label key={item}>{filterLabels[item]}<select value={filters[item] ?? ''} onChange={event => changeFilter(item, event.target.value)}>
          <option value="">Alle</option><option value="true">Ja</option><option value="false">Nej</option></select></label>)}
        {(['minAge', 'maxAge', 'from', 'to'] as const).map((item, index) => <label key={item}>{filterLabels[item]}
          <input type={index < 2 ? 'number' : 'date'} min={index < 2 ? 0 : undefined} max={index < 2 ? 120 : undefined} value={filters[item] ?? ''} onChange={event => changeFilter(item, event.target.value)} /></label>)}
        {steps.length > 0 && <div className="dynamic-filters">
          {dynamic.map((rule, index) => {
            const step = steps.find(item => item.id === rule.id);
            return step && <div className="dynamic-filter" key={index}>
              <label>{say(step.title, 'da')}<select value={rule.op} onChange={event => changeDynamic(dynamic.map((item, position) => position === index ? { ...item, op: event.target.value, value: '' } : item))}>
                {isNumeric(step.type) ? <><option value="eq">Præcis</option><option value="gte">Mindst</option><option value="lte">Højst</option></>
                  : isChoice(step.type) || isBoolean(step.type) ? <option value={step.type === 'multiple' ? 'includes' : 'eq'}>{step.type === 'multiple' ? 'Inkluderer' : 'Er lig med'}</option>
                  : <><option value="contains">Indeholder</option><option value="eq">Er lig med</option></>}
              </select></label>
              <DynamicValue step={step} value={rule.value} update={value => changeDynamic(dynamic.map((item, position) => position === index ? { ...item, value } : item))} />
              <button className="icon-btn" type="button" aria-label="Fjern filter" onClick={() => changeDynamic(dynamic.filter((_, position) => position !== index))}><X size={15} /></button>
            </div>;
          })}
          <div className="inline"><select aria-label="Tilføj spørgsmålsfilter" value={extraFilter} onChange={event => setExtraFilter(event.target.value)}>
            <option value="">Vælg formspørgsmål</option>{steps.map(step => <option key={step.id} value={step.id}>{say(step.title, 'da')}</option>)}
          </select><button className="button secondary small" disabled={!extraFilter} onClick={() => {
            const step = steps.find(item => item.id === extraFilter);
            if (!step) return;
            changeDynamic([...dynamic, { id: step.id, op: step.type === 'multiple' ? 'includes' : isNumeric(step.type) || isBoolean(step.type) || isChoice(step.type) ? 'eq' : 'contains', value: '' }]);
            setExtraFilter('');
          }}>Tilføj filter</button></div>
        </div>}
      </div>}
      {(search || Object.values(filters).some(Boolean) || dynamic.length > 0) && <div className="filter-pills">
        {search && <button className="badge" onClick={() => { setSearch(''); setQuery(''); setPage(0); select(new Set()); }}>Søgning · {search}<X size={13} /></button>}
        {Object.entries(filters).filter(([, value]) => value).map(([id, value]) => <button key={id} className="badge" onClick={() => changeFilter(id, '')}>
          {filterLabels[id]} · {id === 'status' ? statusLabel[value as Status] : id === 'category' ? categoryLabel[value as keyof typeof categoryLabel] :
            id === 'outcome' ? outcomeLabel[value as keyof typeof outcomeLabel] : id === 'group' ? groupList.data?.find(item => item.id === value)?.name ?? 'Valgt' :
            id === 'adultToday' || id === 'adultAtFestival' ? categoryLabel[value === 'true' ? 'adult' : 'minor'] :
            value === 'true' ? 'Ja' : value === 'false' ? 'Nej' : value}<X size={13} /></button>)}
        {dynamic.filter(rule => rule.value !== '').map((rule, index) => <button className="badge" key={index} onClick={() => changeDynamic(dynamic.filter(item => item !== rule))}>
          {steps.find(item => item.id === rule.id)?.title.da} · {typeof rule.value === 'boolean' ? rule.value ? 'Ja' : 'Nej' :
            steps.find(item => item.id === rule.id)?.options.find(option => option.id === rule.value)?.label.da ?? String(rule.value)}<X size={13} /></button>)}
        <button className="text-link" onClick={() => { setQuery(''); setSearch(''); setFilters({}); changeDynamic([]); }}>Nulstil</button>
      </div>}
      {selection.size > 0 && <div className="bulk-bar"><strong>{selection.size} valgt</strong>
        <StatusSelect value={bulkStatus} onChange={setBulkStatus} blank="Skift status til…" />
        <button className="button primary small" disabled={!bulkStatus || action.busy} onClick={async () => {
          const success = await action.run(async () => {
            const ids = [...selection];
            unwrap(await db.rpc('busbuds_set_status', { target_ids: ids, target_status: bulkStatus, selected_year: year }));
            return true;
          }, 'Status er opdateret.');
          if (success) { select(new Set()); refresh(); }
        }}>Opdatér status</button>
        <button className="button secondary small" onClick={() => select(new Set())}>Ryd valg</button>
      </div>}
      {rows.length ? <div className="table-scroll">
        <div className="mobile-table-tools">
          <label className="check-row"><input type="checkbox" disabled={loading} checked={rows.every(row => selection.has(row.id))} onChange={event => selectVisible(event.target.checked)} />Vælg alle på siden</label>
          <div className="inline"><select aria-label="Sortér ansøgninger efter" value={sort.id} onChange={event => {
            setSort({ id: event.target.value, asc: event.target.value !== 'created_at' }); setPage(0);
          }}>{cols.map(item => <option key={item.id} value={item.id}>{item.label}</option>)}</select>
          <button className="icon-btn" type="button" aria-label={sort.asc ? 'Sortér faldende' : 'Sortér stigende'} onClick={() => { setSort({ ...sort, asc: !sort.asc }); setPage(0); }}>{sort.asc ? <ArrowUp size={17} /> : <ArrowDown size={17} />}</button></div>
        </div>
        <table className="responsive-table" role="table" aria-label="Ansøgninger">
        <thead role="rowgroup"><tr role="row"><th role="columnheader"><input type="checkbox" aria-label="Vælg alle på siden" disabled={loading} checked={rows.every(row => selection.has(row.id))} onChange={event => selectVisible(event.target.checked)} /></th>
          {visibleColumns.map(item => <th role="columnheader" key={item.id} aria-sort={sort.id === item.id ? sort.asc ? 'ascending' : 'descending' : undefined}>
            <button type="button" className="table-sort" onClick={() => { setSort({ id: item.id, asc: sort.id === item.id ? !sort.asc : true }); setPage(0); }}>
              {item.label}{sort.id === item.id && (sort.asc ? <ArrowUp size={14} /> : <ArrowDown size={14} />)}</button>
          </th>)}</tr></thead>
        <tbody role="rowgroup">{rows.map(item => <tr role="row" key={item.id}><td role="cell" className="select-cell"><input type="checkbox" aria-label={'Vælg ' + item.full_name} disabled={loading} checked={selection.has(item.id)} onChange={event => {
          const next = new Set(selection); if (event.target.checked) next.add(item.id); else next.delete(item.id); select(next);
        }} /></td>{visibleColumns.map(col => <td role="cell" className={col.id === 'full_name' ? 'name-cell' : undefined} key={col.id}>
          <span className="mobile-cell-label">{col.label}</span><div>{col.content(item)}</div>
        </td>)}</tr>)}</tbody>
      </table></div> : <Empty title={loading ? 'Henter ansøgninger…' : 'Ingen ansøgninger fundet'}>{loading ? undefined : 'Prøv at ændre søgningen eller filtrene.'}</Empty>}
      <div className="pagination">
        <span>{count ? (page * pageSize + 1) + '–' + Math.min((page + 1) * pageSize, count) + ' af ' + count : '0 ansøgninger'}</span>
        <div className="inline"><button className="icon-btn" aria-label="Forrige side" disabled={!page || loading} onClick={() => setPage(page - 1)}><ChevronLeft size={18} /></button>
          <span>{page + 1} / {pages}</span>
          <button className="icon-btn" aria-label="Næste side" disabled={page >= pages - 1 || loading} onClick={() => setPage(page + 1)}><ChevronRight size={18} /></button></div>
      </div>
    </section>
  </>;
}

function DynamicValue({ step, value, update }: { step: Step; value: Value; update: (value: Value) => void }) {
  if (isChoice(step.type) || isBoolean(step.type)) return <select value={String(value)} aria-label="Filterværdi" onChange={event =>
    update(isBoolean(step.type) && event.target.value !== '' ? event.target.value === 'true' : event.target.value)}>
    <option value="">Vælg svar</option>
    {isBoolean(step.type) ? <><option value="true">Ja</option><option value="false">Nej</option></> :
      step.options.map(item => <option key={item.id} value={item.id}>{item.label.da}</option>)}
  </select>;
  return <input aria-label="Filterværdi" type={isNumeric(step.type) ? 'number' : step.type === 'date' ? 'date' : 'text'} value={String(value)}
    onChange={event => update(isNumeric(step.type) && Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : event.target.value)} />;
}

export function ApplicationDetail({ id, revision, refresh }: { id: string; revision: number; refresh: () => void }) {
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [section, setSection] = useState<'answers' | 'notes' | 'history'>('answers');
  const [editing, setEditing] = useState(false);
  const action = useAction(refresh);
  const { data, error, loading } = useQuery(async () => {
    const [application, notes, history] = await Promise.all([
      db.from('busbuds_application_ages').select('*').eq('id', id).maybeSingle(),
      db.from('busbuds_notes').select('id,body,created_at').eq('application_id', id).order('created_at', { ascending: false }),
      db.from('busbuds_status_history').select('id,old_status,new_status,created_at').eq('application_id', id).order('created_at', { ascending: false }),
    ]);
    const item = unwrap(application) as Application | null;
    const version = item ? unwrap(await db.from('busbuds_versions').select('*').eq('id', item.version_id).single()) as Version : null;
    return { item, notes: unwrap(notes) as Note[], history: unwrap(history) as History[], version };
  }, [id, revision]);
  if (error) return <Notice error>{error}</Notice>;
  if (!data?.item) return <Empty title={loading ? 'Henter ansøgningen…' : 'Ansøgningen blev ikke fundet'}><a href="#/admin/applications">Tilbage til ansøgninger</a></Empty>;
  const { item, notes, history, version } = data;
  const answers = version ? [...version.config.steps, ...version.config.contact].filter(step => Object.hasOwn(item.answers, step.id)) : [];
  return <>
    <a className="text-link back-link" href="#/admin/applications"><ArrowLeft size={16} />Ansøgninger</a>
    <div className="page-heading"><div><h1>{item.full_name}</h1><p>{item.reference} · {date(item.created_at)}</p></div>
      <div className="inline wrap">
      <button className="button secondary" onClick={() => downloadAnswers(fileSafe(item.full_name) + '-' + item.reference + '.csv', [item], version ? [version] : [], item.season_year)}>
        <Download size={16} aria-hidden />Download CSV</button>
      <details className="record-actions"><summary className="button secondary">Flere handlinger <ChevronDown size={16} aria-hidden /></summary>
      <div className="panel"><button className="button secondary" onClick={() => download(item.reference + '.json', JSON.stringify({
        reference: item.reference, year: item.season_year, version: item.version_id, name: item.full_name, email: item.email, phone: item.phone, age: item.age, birthDate: item.birth_date, ageToday: item.age_today,
        ageAtFestival: item.age_at_festival, festivalStart: item.festival_starts_on, language: item.language,
        answers: Object.fromEntries((version ? [...version.config.steps, ...version.config.contact] : []).filter(step => Object.hasOwn(item.answers, step.id)).map(step => [
          step.id, { question: say(step.title, item.language), value: item.answers[step.id], display: displayValue(step, item.answers[step.id], version!.config, item.language) },
        ])), rawAnswers: item.answers, originalOutcome: item.outcome, status: item.status, submitted: item.created_at, notes, history,
      }, null, 2), 'application/json')}><Download size={16} />Eksportér persondata</button>
      <button className="button danger" onClick={() => setConfirm(true)}><Trash2 size={16} />Slet ansøgning</button></div></details>
      </div>
    </div>
    {!confirm && action.feedback()}
    <div className="detail-grid applicant-detail">
      <section className="panel detail-panel applicant-summary"><div className="section-heading"><h2>Ansøger</h2><StatusBadge status={item.status} /></div>
        <label>Ansøgningsstatus<StatusSelect value={item.status} disabled={action.busy} onChange={status => {
          if (status) void action.run(async () => unwrap(await db.from('busbuds_applications').update({ status }).eq('id', id)), 'Status er opdateret.');
        }} /></label>
        <dl className="applicant-ages">
          <div><dt>Alder i dag</dt><dd>{item.age_today == null ? '—' : item.age_today + ' år'}</dd></div>
          <div><dt>Alder ved festivalstart</dt><dd>{item.age_at_festival == null ? '—' : item.age_at_festival + ' år'}</dd>
            {item.festival_starts_on && <small>{calendarDate(item.festival_starts_on)}</small>}</div>
        </dl>
        <dl className="contact-details">
          <div><dt>E-mail</dt><dd><a href={'mailto:' + item.email}>{item.email}</a></dd></div>
          <div><dt>Telefon</dt><dd>{item.phone ? <a href={'tel:' + item.phone}>{item.phone}</a> : '—'}</dd></div>
          <div><dt>Fødselsdato</dt><dd>{item.birth_date ? calendarDate(item.birth_date) : 'Ingen fødselsdato registreret'}</dd></div>
          {item.birth_date == null && <div><dt>Alder ved tilmelding</dt><dd>{item.age} år</dd></div>}
          <div><dt>Ventelistegruppe ved tilmelding</dt><dd>{categoryLabel[item.category]}</dd></div>
          <div><dt>Gruppe</dt><dd>{item.original_group_name ?? '—'}</dd></div>
          <div><dt>Oprindelig kvittering</dt><dd>{outcomeLabel[item.outcome]}</dd></div>
          <div><dt>Formularversion</dt><dd>{item.season_year} · {version?.published_at ? date(version.published_at) : item.version_id}</dd></div>
        </dl>
      </section>
      <section className="panel detail-sections">
        <div className="detail-tabs" role="group" aria-label="Ansøgningens indhold">
          <button type="button" aria-pressed={section === 'answers'} onClick={() => setSection('answers')}>Svar</button>
          <button type="button" aria-pressed={section === 'notes'} onClick={() => setSection('notes')}>Noter {notes.length > 0 && <span>{notes.length}</span>}</button>
          <button type="button" aria-pressed={section === 'history'} onClick={() => setSection('history')}>Historik</button>
        </div>
        {section === 'answers' && <div className="detail-panel">
          <div className="section-heading"><h2>{editing ? 'Ret ansøgningen' : 'Indsendte svar'}</h2>
            {!editing && <button type="button" className="button secondary small" onClick={() => setEditing(true)}><Pencil size={15} aria-hidden />Ret svar</button>}</div>
        {editing ? <EditApplication item={item} version={version} cancel={() => setEditing(false)} done={() => { setEditing(false); refresh(); }} />
          : version && answers.length ? <dl className="answer-list">{answers.map(step => <div key={step.id}>
          <dt>{say(step.title, item.language)}</dt><dd>{displayValue(step, item.answers[step.id], version.config, item.language)}</dd>
        </div>)}</dl> : <p className="muted">Ingen svar at vise.</p>}
        </div>}
        {section === 'notes' && <div className="detail-panel"><h2>Interne noter</h2>
        <form className="admin-form" onSubmit={event => {
          event.preventDefault();
          void action.run(async () => {
            unwrap(await db.from('busbuds_notes').insert({ application_id: id, body: note.trim() }));
            setNote('');
          }, 'Noten er gemt.');
        }}>
          <label>Ny note<textarea value={note} maxLength={6000} onChange={event => setNote(event.target.value)} rows={3} /></label>
          <button className="button secondary" disabled={action.busy || !note.trim()}>Gem note</button>
        </form>
        {notes.map(item => <article className="record" key={item.id}><time>{date(item.created_at)}</time><p>{item.body}</p></article>)}
        </div>}
        {section === 'history' && <div className="detail-panel"><h2>Statushistorik</h2>
        {history.map(item => <article className="record" key={item.id}><time>{date(item.created_at)}</time>
          <p>{item.old_status ? statusLabel[item.old_status] + ' → ' : ''}{statusLabel[item.new_status]}</p></article>)}
        {!history.length && <p className="muted">Ingen statusændringer endnu.</p>}
        </div>}
      </section>
    </div>
    {confirm && <Dialog title="Slet personoplysninger" close={() => setConfirm(false)}>
      <p>Ansøgningen, de indsendte svar, statusforløbet og noterne slettes permanent.</p>
      {action.feedback()}<button className="button danger" disabled={action.busy} onClick={async () => {
        const result = await action.run(async () => { unwrap(await db.rpc('busbuds_delete_application', { application_id: id })); return true; }, 'Ansøgningen er slettet.');
        if (result) location.hash = '#/admin/applications';
      }}>Slet permanent</button>
    </Dialog>}
  </>;
}
