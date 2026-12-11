import { db } from './db';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowDownToLine, ArrowUp, ChevronDown, Copy, GitBranch, GripVertical, Monitor, Plus, Smartphone, Trash2 } from 'lucide-react';
import { FormExperience } from '../PublicForm';
import { date, outcomeLabel, unwrap, type Site, type Version } from '../api';
import { example, typeDemo } from '../example';
import {
  bilingual, configIssues, withBirthDates, copyKeys, isBoolean, isChoice, isInfo, isNumeric, makeStep, operators, outcomes, roles, say, types,
  type Completion, type Condition, type Copy as Text, type FieldType, type FormConfig, type Language, type Outcome, type Step, type Value,
} from '../../supabase/functions/_shared/form.ts';
import { Dialog, Empty, Notice, useAction } from './ui';

const typeNames: Record<FieldType, string> = {
  text: 'Kort tekst', long: 'Lang tekst', email: 'E-mail', phone: 'Telefon', number: 'Tal', age: 'Alder i hele år', birthdate: 'Fødselsdato', date: 'Dato',
  single: 'Ét valg', multiple: 'Flere valg', yesno: 'Ja / nej', select: 'Rullemenu', search: 'Søgbar rullemenu',
  slider: 'Skyder', rating: 'Skala', checkbox: 'Afkrydsning', consent: 'Samtykke', info: 'Information', section: 'Sektion',
};
const operatorNames = ['Er lig med', 'Er forskellig fra', 'Er større end', 'Er mindre end', 'Indeholder', 'Indeholder ikke', 'Er tomt', 'Er udfyldt', 'Har valgt muligheden'];
const copyLabels = [
  'Navn i sidehoved', 'Overtitel', 'Velkomstoverskrift', 'Velkomsttekst', 'Startknap', 'Fortsætknap', 'Tilbageknap',
  'Kontaktoverskrift', 'Kontaktintro', 'Overskrift ved gennemgang', 'Intro ved gennemgang', 'Privatlivstekst', 'Bekræftelse af privatlivstekst',
  'Sendeknap', 'Overskrift ved lukket formular', 'Tekst ved lukket formular', 'Referencemærkat', 'Ret svar', 'Trin', 'Ja', 'Nej',
  'Vælg en mulighed', 'Fejl ved tomt felt', 'Fejl ved ugyldigt svar', 'Fejl ved indsendelse', 'Fejl ved udløbet formular', 'Fejl ved for mange forsøg',
  'Indsender', 'Sprogvælger', 'Indlæser', 'Fejl ved indlæsning', 'Prøv igen', 'Sikkerhedskontrol', 'Valgfrit felt',
];

export function Builder({ versions, site, season, festivalDate, mode, refresh }: {
  versions: Version[]; site: Site; season: number; festivalDate?: string; mode: 'builder' | 'completion'; refresh: () => void;
}) {
  const relevant = versions.filter(version => version.season_year === season);
  const newestDraft = relevant.find(version => !version.published_at);
  const displayed = newestDraft ?? relevant.find(version => version.id === site.live_version) ?? relevant[0];
  const [selectedVersion, setSelectedVersion] = useState(displayed?.id);
  const [copyDialog, showCopy] = useState(false);
  const [copyYear, setCopyYear] = useState(String(season));
  const [source, setSource] = useState(displayed?.id ?? 'example');
  const action = useAction(refresh);
  const version = relevant.find(item => item.id === selectedVersion) ?? displayed;

  async function copy() {
    const year = Number(copyYear);
    const original = versions.find(item => item.id === source);
    if (!Number.isInteger(year) || year < 2020 || year > 2200) return;
    const created = await action.run(async () => {
      if (!versions.some(item => item.season_year === year)) {
        const insert = await db.from('busbuds_seasons').insert({ year });
        if (insert.error && insert.error.code !== '23505') throw new Error(insert.error.message);
      }
      return unwrap(await db.from('busbuds_versions').insert({
        season_year: year, config: withBirthDates(original?.config ?? (source === 'all-types' ? typeDemo : example)),
      }).select('id').single()) as { id: string };
    }, 'Kladden er oprettet.');
    if (created) {
      localStorage.setItem('busbuds-admin-year', String(year));
      setSelectedVersion(created.id);
      showCopy(false);
      window.dispatchEvent(new CustomEvent('busbuds-season', { detail: year }));
    }
  }

  return <>
    <div className="page-heading"><div><h1>{mode === 'builder' ? 'Formularbygger' : 'Kvitteringer'}</h1>
      <p>{mode === 'builder' ? 'Rediger årets ansøgning, og følg reglerne mellem trinnene.' : 'Tilpas den kvittering, ansøgeren får for hver ventelistestatus.'}</p></div>
      <button className="button secondary" onClick={() => { setCopyYear(String(season)); setSource(version?.id ?? 'example'); showCopy(true); }}>
        <Copy size={17} />{version ? 'Kopiér til kladde' : 'Opret kladde'}</button>
    </div>
    {!copyDialog && action.feedback()}
    {version ? <>
      <div className="version-strip">
        <label>Version <select value={version.id} onChange={event => setSelectedVersion(event.target.value)}>{relevant.map(item => <option key={item.id} value={item.id}>
          {item.id === site.live_version ? 'Live' : item.published_at ? 'Udgivet' : 'Kladde'} · {date(item.created_at)}
        </option>)}</select></label>
        <span className={'badge' + (version.id === site.live_version ? ' badge-good' : '')}>{version.id === site.live_version ? 'På forsiden' : version.published_at ? 'Udgivet' : 'Kladde'}</span>
      </div>
      <Editor key={version.id} version={version} site={site} festivalDate={festivalDate} mode={mode} refresh={refresh} />
    </> : <Empty title="Der er ingen versioner for dette år">Opret en kladde fra Busbuds-formularen eller kopiér en tidligere udgave.</Empty>}
    {copyDialog && <Dialog title="Opret en kladde" close={() => showCopy(false)}>
      <form className="admin-form" onSubmit={event => { event.preventDefault(); void copy(); }}>
        <label>Festivalår<input required type="number" min={2020} max={2200} value={copyYear} onChange={event => setCopyYear(event.target.value)} /></label>
        <label>Kopiér fra<select value={source} onChange={event => setSource(event.target.value)}>
          <option value="example">Busbuds-eksempel</option><option value="all-types">Eksempel med alle felttyper</option>
          {versions.map(item => <option key={item.id} value={item.id}>{item.season_year} · {item.published_at ? 'Udgivet' : 'Kladde'} · {date(item.created_at)}</option>)}
        </select></label>
        {action.feedback()}<button className="button primary" disabled={action.busy}><Plus size={17} />Opret kladde</button>
      </form>
    </Dialog>}
  </>;
}

function Editor({ version, site, festivalDate, mode, refresh }: { version: Version; site: Site; festivalDate?: string; mode: 'builder' | 'completion'; refresh: () => void }) {
  const [config, setConfig] = useState(version.config);
  const [saved, setSaved] = useState(version.config);
  const [revision, setRevision] = useState(version.revision);
  const [selected, setSelected] = useState('welcome');
  const [mobilePanel, setMobilePanel] = useState<'structure' | 'configuration' | 'preview'>('structure');
  const [completion, setCompletion] = useState<Outcome>('adult_open');
  const [language, setLanguage] = useState<Language>('da');
  const [phone, setPhone] = useState(false);
  const [play, setPlay] = useState(false);
  const [issueList, setIssueList] = useState<string[]>([]);
  const drag = useRef<string | null>(null);
  const [drop, setDrop] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<null | 'publish' | 'live'>(null);
  const action = useAction(refresh);
  const dirty = JSON.stringify(config) !== JSON.stringify(saved);
  const locked = Boolean(version.published_at);
  const all = [...config.steps, ...config.contact];
  const current = all.find(step => step.id === selected);
  const isContact = config.contact.some(step => step.id === selected);
  const sectionName = isContact ? 'contact' : 'steps';
  const dependencies = current ? all.slice(0, all.indexOf(current)).filter(step => !isInfo(step)) : [];

  useEffect(() => {
    if (!dirty) return;
    const check = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', check);
    return () => window.removeEventListener('beforeunload', check);
  }, [dirty]);
  useEffect(() => {
    if (!dirty && version.revision !== revision) {
      setConfig(version.config); setSaved(version.config); setRevision(version.revision);
    }
  }, [dirty, revision, version.config, version.revision]);

  function update(patch: Partial<Step>) {
    if (!current) return;
    setConfig({ ...config, [sectionName]: config[sectionName].map(step => step.id === current.id ? { ...step, ...patch } : step) });
  }

  function arrange(source: string, destination: string) {
    if (locked || source === destination) return;
    const list = config.contact.some(item => item.id === source) ? 'contact' : 'steps';
    const currentItems = config[list];
    const from = currentItems.findIndex(step => step.id === source);
    const to = currentItems.findIndex(step => step.id === destination);
    if (from < 0 || to < 0) return;
    const items = [...currentItems];
    items.splice(to, 0, items.splice(from, 1)[0]);
    const next = { ...config, [list]: items };
    const seen = new Set<string>();
    for (const step of [...next.steps, ...next.contact]) {
      if (step.conditions.some(rule => !seen.has(rule.source))) {
        setIssueList(['Trinnet skal blive efter de spørgsmål, som dets visning afhænger af.']);
        return;
      }
      seen.add(step.id);
    }
    setConfig(next);
    setIssueList([]);
  }

  function editStep(id: string) {
    setSelected(id);
    setPlay(false);
    setIssueList([]);
    setMobilePanel('configuration');
  }

  function add(type: FieldType, list: 'steps' | 'contact' = 'steps') {
    const step = makeStep(crypto.randomUUID(), type, bilingual());
    setConfig({ ...config, [list]: [...config[list], step] });
    editStep(step.id);
  }

  function duplicate() {
    if (!current) return;
    const cloned = { ...structuredClone(current), id: crypto.randomUUID(), role: undefined };
    const items = [...config[sectionName]];
    items.splice(items.indexOf(current) + 1, 0, cloned);
    setConfig({ ...config, [sectionName]: items });
    editStep(cloned.id);
  }

  function remove() {
    if (!current) return;
    if (all.some(step => step.conditions.some(rule => rule.source === current.id))) {
      setIssueList(['Fjern først reglerne på de trin, der bruger dette svar.']);
      return;
    }
    setConfig({ ...config, [sectionName]: config[sectionName].filter(step => step.id !== current.id) });
    setSelected(isContact ? 'contact' : 'welcome');
    setIssueList([]);
  }

  async function save(): Promise<number> {
    const updated = unwrap(await db.from('busbuds_versions').update({ config }).eq('id', version.id)
      .eq('revision', revision).is('published_at', null).select('revision').maybeSingle());
    if (!updated) throw new Error('Kladden er ændret i en anden fane. Genindlæs siden før du gemmer.');
    setSaved(config); setRevision(updated.revision);
    return updated.revision;
  }

  function publish(live: boolean) {
    const issues = configIssues(config);
    setIssueList(issues);
    if (!issues.length) setConfirm(live ? 'live' : 'publish');
  }
  async function commit() {
    const changed = await action.run(async () => {
      const writtenRevision = dirty ? await save() : revision;
      unwrap(await db.rpc('busbuds_publish', { version_id: version.id, expected_revision: writtenRevision, go_live: confirm === 'live' }));
      return true;
    }, confirm === 'live' ? 'Versionen er valgt til forsiden.' : 'Versionen er udgivet.');
    if (changed) setConfirm(null);
  }

  function structure(step: Step, items: Step[], index: number) {
    return <li key={step.id} data-step-id={step.id} className={'flow-item' + (selected === step.id ? ' current' : '') + (drop === step.id ? ' drop' : '')}
>
      {!locked && <span className="grip" aria-hidden
        onPointerDown={event => {
          if (event.button !== 0) return;
          event.preventDefault();
          drag.current = step.id;
          event.currentTarget.setPointerCapture(event.pointerId);
          setDrop(step.id);
        }}
        onPointerMove={event => {
          if (drag.current !== step.id) return;
          const destination = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-step-id]')?.dataset.stepId;
          setDrop(items.some(item => item.id === destination) ? destination ?? null : null);
          const edge = 50;
          if (event.clientY < edge) window.scrollBy(0, -18);
          else if (event.clientY > window.innerHeight - edge) window.scrollBy(0, 18);
        }}
        onPointerUp={event => {
          if (drag.current !== step.id) return;
          const destination = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-step-id]')?.dataset.stepId;
          if (destination) arrange(step.id, destination);
          drag.current = null; setDrop(null);
        }}
        onPointerCancel={() => { drag.current = null; setDrop(null); }}><GripVertical size={17} /></span>}
      <button className="flow-select" aria-pressed={selected === step.id} onClick={() => editStep(step.id)}>
        <span className="flow-type">{step.conditions.length ? <GitBranch size={13} aria-hidden /> : null}{typeNames[step.type]}</span>
        <strong>{say(step.title, 'da') || 'Uden titel'}</strong>
      </button>
      {!locked && <div className="move-controls">
        <button className="icon-btn" type="button" disabled={!index} aria-label={'Flyt op · ' + (step.title.da || typeNames[step.type])} onClick={() => arrange(step.id, items[index - 1].id)}><ArrowUp size={14} /></button>
        <button className="icon-btn" type="button" disabled={index >= items.length - 1} aria-label={'Flyt ned · ' + (step.title.da || typeNames[step.type])} onClick={() => arrange(step.id, items[index + 1].id)}><ArrowDown size={14} /></button>
      </div>}
      {step.conditions.length > 0 && <div className="flow-rule">
        {step.conditions.map((rule, ruleIndex) => {
          const earlier = all.find(item => item.id === rule.source);
          const expected = earlier?.options.find(option => option.id === rule.value)?.label.da ??
            (typeof rule.value === 'boolean' ? rule.value ? 'Ja' : 'Nej' : rule.value);
          return <div key={ruleIndex}><span aria-hidden>↳</span> {ruleIndex === 0 ? 'Vis hvis' : step.mode === 'and' ? 'og' : 'eller'} <strong>{earlier?.title.da || 'Ukendt trin'}</strong> {operatorNames[operators.indexOf(rule.op)]?.toLowerCase()} {expected}</div>;
        })}
      </div>}
    </li>;
  }

  const previewControls = <div className="editor-toolrow">
    <select aria-label="Sprog i forhåndsvisning" value={language} onChange={event => setLanguage(event.target.value as Language)}><option value="da">Dansk</option><option value="en">English</option></select>
    <div className="inline">
      <button className="icon-btn" aria-pressed={!phone} aria-label="Computer" onClick={() => setPhone(false)}><Monitor size={17} /></button>
      <button className="icon-btn" aria-pressed={phone} aria-label="Mobil" onClick={() => setPhone(true)}><Smartphone size={17} /></button>
    </div>
    {mode === 'builder' && <button className="button secondary small" aria-pressed={play} onClick={() => setPlay(!play)}>{play ? 'Vis valgt trin' : 'Test flowet'}</button>}
  </div>;

  return <div className="editor">
    <div className="toolbar editor-status">
      <span>{locked ? 'Denne udgave er låst til sine indsendte ansøgninger.' : dirty ? 'Ændringer er ikke gemt' : 'Alle ændringer er gemt'}</span>
      <div className="inline">
        {!locked && <><button className="button secondary" disabled={!dirty || action.busy} onClick={() => void action.run(save, 'Kladden er gemt.')}>Gem kladde</button>
          <button className="button secondary" disabled={action.busy} onClick={() => publish(false)}>Udgiv version</button></>}
        {site.live_version !== version.id && <button className="button primary" disabled={action.busy} onClick={() => publish(true)}>{locked ? 'Vælg til forsiden' : 'Udgiv på forsiden'}</button>}
      </div>
    </div>
    {!confirm && action.feedback()}
    {issueList.length > 0 && <Notice error><ul>{issueList.map((item, index) => <li key={index}>{item}</li>)}</ul></Notice>}
    <div className="mobile-editor-tabs" role="group" aria-label="Panel i formularbyggeren">
      <button className="button secondary small" aria-pressed={mobilePanel === 'structure'} onClick={() => setMobilePanel('structure')}>{mode === 'completion' ? 'Udfald' : 'Forløb'}</button>
      <button className="button secondary small" aria-pressed={mobilePanel === 'configuration'} onClick={() => setMobilePanel('configuration')}>Redigér</button>
      <button className="button secondary small" aria-pressed={mobilePanel === 'preview'} onClick={() => setMobilePanel('preview')}>Forhåndsvisning</button>
    </div>
    <div className={'editor-grid' + (mode === 'completion' ? ' completion-grid' : '')} data-active-panel={mobilePanel}>
      <section className="editor-panel structure">
        <header><h2>{mode === 'builder' ? 'Forløb' : 'Udfald'}</h2></header>
        {mode === 'completion' ? <div className="structure-list">{outcomes.map(item => <button className="flow-select" aria-pressed={completion === item} key={item} onClick={() => { setCompletion(item); setMobilePanel('configuration'); }}><strong>{outcomeLabel[item]}</strong></button>)}</div> :
          <div className="structure-list">
            <button className="flow-select" aria-pressed={selected === 'welcome'} onClick={() => editStep('welcome')}><strong>Velkomst</strong></button>
            {config.steps.length > 0 && <ArrowDownToLine className="flow-arrow" size={14} aria-hidden />}
            <ol>{config.steps.map((step, index) => <li className="flow-line" key={step.id}><ol>{structure(step, config.steps, index)}</ol>{index !== config.steps.length - 1 && <ArrowDown className="flow-arrow" size={14} aria-hidden />}</li>)}</ol>
            {!locked && <div className="inline wrap"><button className="button secondary small" onClick={() => add('text')}><Plus size={14} />Spørgsmål</button>
              <button className="button secondary small" onClick={() => add('info')}><Plus size={14} />Information</button></div>}
            <ArrowDown className="flow-arrow" size={14} aria-hidden />
            <button className="flow-select" aria-pressed={selected === 'contact'} onClick={() => editStep('contact')}><strong>Kontakt</strong></button>
            <ol className="contact-structure">{config.contact.map((step, index) => structure(step, config.contact, index))}</ol>
            {!locked && <button className="button secondary small" onClick={() => add('text', 'contact')}><Plus size={14} />Kontaktfelt</button>}
            <ArrowDown className="flow-arrow" size={14} aria-hidden />
            <button className="flow-select" aria-pressed={selected === 'review'} onClick={() => editStep('review')}><strong>Gennemgang</strong></button>
            <ArrowDown className="flow-arrow" size={14} aria-hidden />
            <a className="flow-select" href="#/admin/completion"><strong>Kvittering</strong></a>
            <button className="flow-select" aria-pressed={selected === 'copy'} onClick={() => editStep('copy')}><strong>Fælles tekster</strong></button>
          </div>}
      </section>
      <section className="editor-panel preview-panel">
        <header><h2>Forhåndsvisning</h2></header>
        {previewControls}
        <div className={'preview-wrap' + (phone ? ' phone' : '')}>
          <FormExperience key={mode + ':' + (play ? 'play' : selected)} config={config} year={version.season_year} festivalDate={festivalDate} initialLanguage={language}
            preview={{ screen: play ? 'welcome' : isContact ? 'contact' : selected === 'copy' ? 'welcome' : selected, compact: phone,
              navigation: play, outcome: mode === 'completion' ? completion : undefined }} />
        </div>
      </section>
      <section className="editor-panel config-panel">
        <header><h2>{mode === 'completion' ? 'Kvitteringstekster' : 'Indstillinger'}</h2></header>
        <fieldset className="editor-fields" disabled={locked}>
          {mode === 'completion' ? <CompletionFields value={config.completion[completion]} onChange={value => setConfig({ ...config, completion: { ...config.completion, [completion]: value } })} />
            : current ? <>
              <div className="inline"><button className="button secondary small" onClick={duplicate}><Copy size={14} />Duplikér</button><button className="button danger small" onClick={remove}><Trash2 size={14} />Slet trin</button></div>
              <StepFields step={current} dependencies={dependencies} onChange={update} />
            </> : <CopyFields config={config} page={selected} onChange={copy => setConfig({ ...config, copy })} />}
        </fieldset>
      </section>
    </div>
    {confirm && <Dialog title={confirm === 'live' ? 'Vis denne version på forsiden' : 'Udgiv denne version'} close={() => setConfirm(null)}>
      <p>{confirm === 'live' ? 'Der linkes til denne udgave på forsiden, når modtagelse af ansøgninger er slået til.' : 'Den udgivne udgave gemmes som et historisk øjebliksbillede. Lav en ny kladde for at lave flere ændringer.'}</p>
      {action.feedback()}<button className="button primary" disabled={action.busy} onClick={() => void commit()}>{confirm === 'live' ? 'Vælg til forsiden' : 'Udgiv nu'}</button>
    </Dialog>}
  </div>;
}

function TextPair({ title, value, change, multiline = false }: { title: string; value: Text; change: (value: Text) => void; multiline?: boolean }) {
  return <div className="text-pair"><strong>{title}</strong>{(['da', 'en'] as const).map(language => <label key={language}>
    <span>{language === 'da' ? 'Dansk' : 'English'}</span>
    {multiline ? <textarea aria-label={title + ' · ' + language} rows={2} maxLength={4000} value={value[language]} onChange={event => change({ ...value, [language]: event.target.value })} />
      : <input aria-label={title + ' · ' + language} maxLength={300} value={value[language]} onChange={event => change({ ...value, [language]: event.target.value })} />}
  </label>)}</div>;
}

function Section({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return <details className="editor-detail" open={open}><summary>{title}<ChevronDown size={16} aria-hidden /></summary><div>{children}</div></details>;
}

function CopyFields({ config, page, onChange }: { config: FormConfig; page: string; onChange: (value: FormConfig['copy']) => void }) {
  const keys = page === 'welcome' ? ['brand', 'eyebrow', 'welcomeTitle', 'welcomeDescription', 'start'] :
    page === 'contact' ? ['contactTitle', 'contactIntro', 'optional'] : page === 'review' ? ['reviewTitle', 'reviewIntro', 'privacy', 'acknowledge', 'submit', 'edit'] : copyKeys;
  return <>{copyKeys.filter(key => keys.includes(key)).map(key => <TextPair key={key} title={copyLabels[copyKeys.indexOf(key)]}
    multiline={/description|intro|privacy/i.test(key)} value={config.copy[key]} change={value => onChange({ ...config.copy, [key]: value })} />)}</>;
}

function CompletionFields({ value, onChange }: { value: Completion; onChange: (value: Completion) => void }) {
  const fields = [['title', 'Overskrift'], ['description', 'Beskrivelse'], ['extra', 'Ekstra information'], ['next', 'Næste skridt'], ['contact', 'Kontaktoplysninger'], ['linkLabel', 'Knaptekst']] as const;
  return <>
    {fields.map(([key, title]) => <TextPair key={key} title={title} multiline={key !== 'title' && key !== 'linkLabel'} value={value[key]} change={copy => onChange({ ...value, [key]: copy })} />)}
    <label>Link<input type="url" value={value.link} onChange={event => onChange({ ...value, link: event.target.value })} /></label>
    <label>Ikon<select value={value.icon} onChange={event => onChange({ ...value, icon: event.target.value as Completion['icon'] })}>
      <option value="check">Flueben</option><option value="clock">Ur</option><option value="heart">Hjerte</option>
    </select></label>
  </>;
}

function RuleValue({ source, value, change }: { source?: Step; value?: Value; change: (value?: Value) => void }) {
  if (source && isBoolean(source.type)) return <select aria-label="Regelværdi" value={value === undefined ? '' : String(value)} onChange={event => change(event.target.value ? event.target.value === 'true' : undefined)}>
    <option value="">Vælg svar</option><option value="true">Ja</option><option value="false">Nej</option></select>;
  if (source && isChoice(source.type)) return <select aria-label="Regelværdi" value={String(value ?? '')} onChange={event => change(event.target.value || undefined)}>
    <option value="">Vælg svar</option>{source.options.map(option => <option key={option.id} value={option.id}>{option.label.da || option.id}</option>)}</select>;
  return <input aria-label="Regelværdi" type={source && (isNumeric(source.type) || source.type === 'birthdate') ? 'number' : 'text'} value={String(value ?? '')}
    onChange={event => change(event.target.value === '' ? undefined : event.target.type === 'number' ? event.target.valueAsNumber : event.target.value)} />;
}

function StepFields({ step, dependencies, onChange }: { step: Step; dependencies: Step[]; onChange: (patch: Partial<Step>) => void }) {
  const textFields = [['title', 'Titel'], ['description', 'Beskrivelse'], ['placeholder', 'Pladsholder'], ['help', 'Hjælpetekst'], ['button', 'Tekst på fortsætknap']] as const;
  const setRule = (index: number, patch: Partial<Condition>) => onChange({ conditions: step.conditions.map((rule, position) => position === index ? { ...rule, ...patch } : rule) });
  return <>
    <label>Felttype<select value={step.type} onChange={event => onChange({ type: event.target.value as FieldType, default: undefined, min: undefined, max: undefined, increment: undefined })}>
      {types.map(type => <option key={type} value={type}>{typeNames[type]}</option>)}
    </select></label>
    <Section title="Tekst og oversættelse" open>
      {textFields.filter(([key]) => !isInfo(step) || key === 'title' || key === 'description' || key === 'button').map(([key, title]) => <TextPair key={key} title={title} multiline={key === 'description' || key === 'help'}
        value={step[key] ?? bilingual()} change={value => onChange({ [key]: value })} />)}
    </Section>
    {!isInfo(step) && <>
      {isChoice(step.type) && <Section title="Svarmuligheder" open>
        {step.options.map((option, index) => <div className="option-edit" key={option.id}>
          <TextPair title={'Mulighed ' + (index + 1)} value={option.label} change={value => onChange({ options: step.options.map(item => item.id === option.id ? { ...item, label: value } : item) })} />
          <button className="icon-btn" aria-label={'Fjern mulighed ' + (index + 1)} onClick={() => onChange({ options: step.options.filter(item => item.id !== option.id) })}><Trash2 size={15} /></button>
        </div>)}
        <button className="button secondary small" onClick={() => onChange({ options: [...step.options, { id: crypto.randomUUID(), label: bilingual() }] })}><Plus size={14} />Tilføj mulighed</button>
      </Section>}
      <Section title="Svar og validering">
        <label className="check-row"><input type="checkbox" checked={step.required} onChange={event => onChange({ required: event.target.checked })} />Påkrævet</label>
        <label className="check-row"><input type="checkbox" checked={step.auto ?? false} onChange={event => onChange({ auto: event.target.checked })} disabled={!['single','select','yesno','rating'].includes(step.type)} />Fortsæt ved valg</label>
        <label className="check-row"><input type="checkbox" disabled={step.type === 'birthdate'} checked={step.filter ?? false} onChange={event => onChange({ filter: event.target.checked })} />Vis i ansøgningsfiltre</label>
        <label>Datafelt<select value={step.role ?? ''} onChange={event => onChange({ role: (event.target.value || undefined) as Step['role'] })}><option value="">Almindeligt spørgsmål</option>
          {roles.map((role, index) => <option key={role} value={role}>{['Fødselsdato (alder)','Søger som gruppe','Gruppenavn','Erfaring','Fulde navn','E-mail','Telefon'][index]}</option>)}
        </select></label>
        {(!isBoolean(step.type) && !['single','select','search','date'].includes(step.type)) && <div className="input-grid">
          {(['min', 'max', ...(step.type === 'slider' ? ['increment'] : [])] as ('min'|'max'|'increment')[]).map(key => <label key={key}>{({ min: step.type === 'birthdate' ? 'Mindste alder ved festivalstart' : 'Minimum', max: step.type === 'birthdate' ? 'Højeste alder ved festivalstart' : 'Maksimum', increment: 'Interval' })[key]}<input type="number" step="any"
            value={step[key] ?? ''} onChange={event => onChange({ [key]: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : undefined })} /></label>)}
        </div>}
        {step.type !== 'consent' && step.type !== 'birthdate' && <label>Standardsvar{step.type === 'multiple' ? <select aria-label="Standardsvar" multiple value={Array.isArray(step.default) ? step.default : []}
          onChange={event => onChange({ default: Array.from(event.target.selectedOptions, item => item.value) })}>{step.options.map(item => <option key={item.id} value={item.id}>{item.label.da}</option>)}</select>
          : <RuleValue source={step} value={step.default} change={value => onChange({ default: value })} />}</label>}
      </Section>
    </>}
    <Section title="Regler for visning" open={step.conditions.length > 0 || undefined}>
      <label>Vis trinnet når<select value={step.mode} onChange={event => onChange({ mode: event.target.value as Step['mode'] })}>
        <option value="and">Alle regler matcher (OG)</option><option value="or">Mindst én regel matcher (ELLER)</option>
      </select></label>
      {step.conditions.map((rule, index) => <div className="rule-edit" key={index}>
        <label>Spørgsmål<select value={rule.source} onChange={event => setRule(index, { source: event.target.value, value: undefined })}>
          {dependencies.map(source => <option key={source.id} value={source.id}>{source.title.da || source.id}</option>)}
        </select></label>
        <label>Betingelse<select value={rule.op} onChange={event => setRule(index, { op: event.target.value as Condition['op'] })}>
          {operators.map((operator, position) => <option key={operator} value={operator}>{operatorNames[position]}</option>)}
        </select></label>
        {!['empty', 'not_empty'].includes(rule.op) && <RuleValue source={dependencies.find(source => source.id === rule.source)} value={rule.value} change={value => setRule(index, { value })} />}
        <button className="button danger small" onClick={() => onChange({ conditions: step.conditions.filter((_, position) => index !== position) })}><Trash2 size={14} />Fjern regel</button>
      </div>)}
      <button className="button secondary small" disabled={!dependencies.length} onClick={() => onChange({ conditions: [...step.conditions, { source: dependencies[0].id, op: 'not_empty' }] })}><Plus size={14} />Tilføj regel</button>
      {!dependencies.length && <small>Regler bruger svar fra spørgsmål tidligere i forløbet.</small>}
    </Section>
  </>;
}
