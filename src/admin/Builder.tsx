import { db } from './db';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, CheckCircle2, ChevronDown, ClipboardCheck, Copy, Eye, Flag, GitBranch, GripVertical, Languages, PenLine, Plus, Trash2, UserRound, Workflow } from 'lucide-react';
import { FormExperience } from '../PublicForm';
import { date, outcomeLabel, unwrap, type Season, type Site, type Version } from '../api';
import { example } from '../example';
import {
  bilingual, configIssues, isChoice, isInfo, makeStep, operators, outcomes, say, withBirthDates,
  type FieldType, type FormConfig, type Language, type Outcome, type Step,
} from '../../supabase/functions/_shared/form.ts';
import { AnswerPaths, CompletionFields, CopyFields, LogicSummary, QuestionCanvas, QuestionLogic, QuestionSettings, operatorNames, typeNames } from './BuilderFields';
import { FlowMap } from './BuilderFlow';
import { ContentPicker, StepTypeIcon } from './BuilderPicker';
import { LiveFormDialog, NewYearDialog } from './BuilderVersions';
import { Dialog, Empty, Notice, useAction } from './ui';
import './builder.css';

const fixedSteps = {
  welcome: 'Velkomst',
  contact: 'Kontaktoplysninger',
  review: 'Gennemgang',
  receipts: 'Kvitteringer',
  copy: 'Fælles tekster',
} as const;

type NewYear = { year: number; config: FormConfig; startsOn: string };
type DraftRecord = Pick<Version, 'id' | 'revision'>;

export function Builder({ versions, site, season, seasons, mode, refresh, selectYear, onDirty, onTemporaryYear, newYearRequest, onNewYearHandled }: {
  versions: Version[]; site: Site; season: number; seasons: Season[]; mode: 'builder' | 'completion';
  refresh: () => void; selectYear: (year: number) => void; onDirty: (dirty: boolean) => void;
  onTemporaryYear: (year?: number) => void; newYearRequest?: boolean; onNewYearHandled?: () => void;
}) {
  const [plan, setPlan] = useState<NewYear>();
  const [view, setView] = useState<'draft' | 'published'>('draft');
  const [historyId, setHistoryId] = useState('');
  const [releaseId, setReleaseId] = useState('');
  const [draftEpoch, resetDraft] = useState(0);
  const [restore, setRestore] = useState<{ config: FormConfig; key: number }>();
  const [draftChanged, setDraftChanged] = useState(false);
  const [newYearOpen, setNewYearOpen] = useState(false);
  const [liveOpen, setLiveOpen] = useState(false);
  const year = plan?.year ?? season;
  const seasonInfo = seasons.find(item => item.year === year);
  const festivalDate = seasonInfo?.starts_on ?? (plan?.startsOn || undefined);
  const relevant = versions.filter(item => item.season_year === year);
  const draft = relevant.find(item => !item.published_at && !item.archived_at);
  const releases = relevant.filter(item => item.published_at).sort((a, b) => Date.parse(b.published_at!) - Date.parse(a.published_at!));
  const latest = releases[0];
  const published = releases.find(item => item.id === historyId) ?? latest;
  const live = versions.find(item => item.id === site.live_version);
  const seed = restore?.config ?? plan?.config ?? draft?.config ?? (latest ? withBirthDates(latest.config) : example);
  const released = releaseId && releases.some(item => item.id === releaseId);
  const activeView = released ? 'published' : view;
  const activeRelease = released ? latest : published;

  useEffect(() => {
    onDirty(draftChanged || Boolean(plan));
  }, [draftChanged, plan, onDirty]);
  useEffect(() => () => { onDirty(false); onTemporaryYear(); }, [onDirty, onTemporaryYear]);
  useEffect(() => {
    if (!newYearRequest) return;
    setNewYearOpen(true);
    onNewYearHandled?.();
  }, [newYearRequest, onNewYearHandled]);
  useEffect(() => {
    if (plan && season === plan.year && seasonInfo) {
      setPlan(undefined);
      onTemporaryYear();
    }
  }, [plan, season, seasonInfo, onTemporaryYear]);
  useEffect(() => {
    if (released) {
      setView('published');
      setHistoryId('');
      setRestore(undefined);
      resetDraft(value => value + 1);
      setReleaseId('');
    }
  }, [released]);

  function startYear(newYear: NewYear) {
    if ((draftChanged || plan) && !window.confirm('Start det nye år, og kassér de ændringer, du ikke har gemt?')) return;
    setPlan(newYear);
    onTemporaryYear(newYear.year);
    setRestore(undefined);
    setHistoryId('');
    setView('draft');
    setNewYearOpen(false);
  }

  function editPublished(snapshot: Version) {
    if (snapshot.id !== latest?.id) {
      if ((draft || draftChanged) && !window.confirm('Indlæs denne udgave i kladden? Kladden i databasen ændres først, når du gemmer.')) return;
      setRestore(current => ({ config: withBirthDates(snapshot.config), key: (current?.key ?? 0) + 1 }));
    }
    setView('draft');
  }

  function createdDraft() {
    if (!plan) return;
    selectYear(plan.year);
  }

  return <div className="builder-page">
    <header className="builder-page-heading">
      <div><h1>{mode === 'builder' ? 'Formularen for ' + year : 'Kvitteringer ' + year}</h1>
        <p>{mode === 'builder' ? 'Hvert festivalår har én formular. Du redigerer i en kladde og udgiver, når den er klar.' : 'Det, ansøgeren ser efter indsendelse.'}</p></div>
      {mode === 'builder' && <button className="button secondary" onClick={() => setNewYearOpen(true)} disabled={Boolean(releaseId)}>
        <Plus size={17} aria-hidden />Nyt festivalår
      </button>}
    </header>
    <section className="panel builder-live-summary" aria-label="Aktiv formular">
      <span className={'status-dot' + (live && site.accepting ? ' is-open' : '')} aria-hidden />
      <div><h2>{live ? 'Forsiden viser formularen for ' + live.season_year : 'Ingen formular på forsiden'}</h2>
        <p>{live?.published_at ? 'Senest udgivet ' + date(live.published_at) + ' · ' + (site.accepting ? 'Modtager ansøgninger' : 'Lukket for ansøgninger')
          : 'Udgiv formularen og vælg derefter, hvilket år forsiden viser.'}</p></div>
      <button className="button secondary" onClick={() => setLiveOpen(true)}>Skift år på forsiden</button>
    </section>
    <div className="builder-version-tabs" role="group" aria-label={'Formularen for ' + year}>
      <button type="button" aria-pressed={activeView === 'draft'} onClick={() => setView('draft')}>Kladde</button>
      <button type="button" aria-pressed={activeView === 'published'} onClick={() => setView('published')}>Udgivet version</button>
    </div>

    <div hidden={activeView !== 'draft'}>
      <Editor key={'draft-' + year + '-' + draftEpoch + '-' + (restore?.key ?? 0)} version={draft} initialConfig={seed} year={year}
        festivalDate={festivalDate ?? undefined} mode={mode} refresh={refresh} onDirty={setDraftChanged} onCreated={createdDraft}
        onPublished={setReleaseId} pendingRelease={Boolean(releaseId)} />
    </div>
    {activeView === 'published' && (activeRelease ? <>
      {releases.length > 1 && <details className="builder-history">
        <summary>Tidligere udgivelser af {year}-formularen</summary>
        <label>Vælg udgave<select value={activeRelease.id} onChange={event => setHistoryId(event.target.value)}>
          {releases.map(item => <option key={item.id} value={item.id}>
            {date(item.published_at!)}{item.id === latest?.id ? ' · Nyeste' : ''}{item.id === live?.id ? ' · På forsiden' : ''}
          </option>)}
        </select></label>
      </details>}
      <Editor key={activeRelease.id} version={activeRelease} initialConfig={activeRelease.config} year={year}
        festivalDate={festivalDate ?? undefined} mode={mode} refresh={refresh}
        isLive={activeRelease.id === live?.id} isHistorical={activeRelease.id !== latest?.id} onEditPublished={() => editPublished(activeRelease)} />
    </> : <div className="panel"><Empty title={'Ingen udgivet formular for ' + year}>
      <button type="button" className="text-link" onClick={() => setView('draft')}>Gå til kladden</button>
    </Empty></div>)}
    {newYearOpen && <NewYearDialog year={year} seasons={seasons} versions={versions} live={live}
      create={startYear} close={() => setNewYearOpen(false)} />}
    {liveOpen && <LiveFormDialog seasons={seasons} releases={versions.filter(item => item.published_at)} live={live} site={site}
      selectedYear={year} refresh={refresh} close={() => setLiveOpen(false)} />}
  </div>;
}

function Editor({ version, initialConfig, year, festivalDate, mode, refresh, onDirty, onCreated, onPublished, pendingRelease, isLive, isHistorical, onEditPublished }: {
  version?: Version; initialConfig: FormConfig; year: number; festivalDate?: string; mode: 'builder' | 'completion';
  refresh: () => void; onDirty?: (dirty: boolean) => void; onCreated?: () => void;
  onPublished?: (id: string) => void; pendingRelease?: boolean; isLive?: boolean; isHistorical?: boolean; onEditPublished?: () => void;
}) {
  const [config, setConfig] = useState(initialConfig);
  const [saved, setSaved] = useState(version?.config ?? initialConfig);
  const [record, setRecord] = useState<DraftRecord | undefined>(version ? { id: version.id, revision: version.revision } : undefined);
  const [selected, setSelected] = useState(mode === 'completion' ? 'receipts' : 'welcome');
  const [panel, setPanel] = useState<'steps' | 'edit' | 'preview' | 'flow'>(mode === 'completion' ? 'edit' : 'steps');
  const [contactOpen, setContactOpen] = useState(false);
  const [completion, setCompletion] = useState<Outcome>('adult_open');
  const [language, setLanguage] = useState<Language>('da');
  const [previewLanguage, setPreviewLanguage] = useState<Language>('da');
  const [phone, setPhone] = useState(false);
  const [play, setPlay] = useState(false);
  const [issueList, setIssueList] = useState<string[]>([]);
  const [addTo, setAddTo] = useState<'steps' | 'contact'>();
  const drag = useRef<string | null>(null);
  const workHeader = useRef<HTMLElement>(null);
  const focusNewTitle = useRef(false);
  const [drop, setDrop] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const action = useAction(refresh);
  const dirty = JSON.stringify(config) !== JSON.stringify(saved);
  const locked = Boolean(version?.published_at);
  const isReceipt = selected === 'receipts';
  const all = [...config.steps, ...config.contact];
  const current = all.find(step => step.id === selected);
  const isContact = config.contact.some(step => step.id === selected);
  const sectionName = isContact ? 'contact' : 'steps';
  const dependencies = current ? all.slice(0, all.indexOf(current)).filter(step => !isInfo(step)) : [];
  const dependents = current ? all.filter(step => step.conditions.some(rule => rule.source === current.id)) : [];
  const paths = Boolean(current && (current.type === 'yesno' || isChoice(current.type)) && all.indexOf(current) < all.length - 1);
  const stepTitle = current ? typeNames[current.type]
    : fixedSteps[selected as keyof typeof fixedSteps] ?? 'Velkomst';
  const missingText = current && (['da', 'en'] as const).filter(lang => !current.title[lang].trim() ||
    (isChoice(current.type) && current.options.some(option => !option.label[lang].trim())));

  useEffect(() => { onDirty?.(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    if (panel === 'steps') return;
    if (window.matchMedia('(max-width: 720px)').matches) workHeader.current?.scrollIntoView({ block: 'nearest' });
    else workHeader.current?.parentElement?.scrollTo({ top: 0 });
    if (focusNewTitle.current) {
      focusNewTitle.current = false;
      const frame = requestAnimationFrame(() => workHeader.current?.parentElement?.querySelector<HTMLTextAreaElement>('.question-title textarea')?.focus());
      return () => cancelAnimationFrame(frame);
    }
  }, [panel, selected]);

  useEffect(() => {
    if (!dirty) return;
    const check = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', check);
    return () => window.removeEventListener('beforeunload', check);
  }, [dirty]);
  useEffect(() => {
    if (!dirty && version && (!record || (version.id === record.id && version.revision > record.revision))) {
      setConfig(version.config);
      setSaved(version.config);
      setRecord({ id: version.id, revision: version.revision });
    }
  }, [dirty, record, version]);

  function update(patch: Partial<Step>) {
    if (!current) return;
    setConfig({ ...config, [sectionName]: config[sectionName].map(step => step.id === current.id ? { ...step, ...patch } : step) });
  }

  function updateStep(id: string, patch: Partial<Step>) {
    if (locked) return;
    const change = (items: Step[]) => items.map(step => step.id === id ? { ...step, ...patch } : step);
    setConfig({ ...config, steps: change(config.steps), contact: change(config.contact) });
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

  function editStep(id: string, stayInPreview = false) {
    setSelected(id);
    setPlay(false);
    setIssueList([]);
    if (id === 'contact' || config.contact.some(step => step.id === id)) setContactOpen(true);
    setPanel(previous => stayInPreview && previous === 'preview' ? 'preview' : 'edit');
  }

  function showPreview() {
    setPreviewLanguage(language);
    setPanel('preview');
  }

  const addIndex = addTo ? config[addTo].findIndex(step => step.id === selected) : -1;
  const addPosition = addTo ? addIndex >= 0 ? addIndex + 1 : addTo === 'steps' && selected === 'welcome' ? 0 : config[addTo].length : 0;
  const addAfter = addTo && addPosition > 0 ? config[addTo][addPosition - 1] : undefined;

  function add(type: FieldType) {
    if (!addTo || locked) return;
    const step = makeStep(crypto.randomUUID(), type, bilingual());
    if (isChoice(type)) step.options = [{ id: crypto.randomUUID(), label: bilingual() }];
    const items = [...config[addTo]];
    items.splice(addPosition, 0, step);
    setConfig({ ...config, [addTo]: items });
    if (addTo === 'contact') setContactOpen(true);
    setAddTo(undefined);
    focusNewTitle.current = true;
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
    const siblings = config[sectionName];
    const index = siblings.indexOf(current);
    editStep(siblings[index + 1]?.id ?? siblings[index - 1]?.id ?? (isContact ? 'contact' : 'welcome'));
  }

  async function save(): Promise<DraftRecord> {
    let written: DraftRecord;
    if (record) {
      const updated = unwrap(await db.from('busbuds_versions').update({ config }).eq('id', record.id)
        .eq('revision', record.revision).is('published_at', null).is('archived_at', null).select('revision').maybeSingle());
      if (!updated) throw new Error('Kladden er ændret i en anden fane. Genindlæs siden før du gemmer.');
      written = { id: record.id, revision: updated.revision };
    } else {
      written = unwrap(await db.rpc('busbuds_create_draft', {
        selected_year: year, draft_config: config, festival_start: festivalDate ?? null,
      }).single()) as DraftRecord;
      onCreated?.();
    }
    setSaved(config);
    setRecord(written);
    return written;
  }

  function publish() {
    const issues = configIssues(config);
    setIssueList(issues);
    if (!issues.length) setConfirm(true);
  }

  async function commit() {
    const published = await action.run(async () => {
      const written = !record || dirty ? await save() : record;
      try {
        unwrap(await db.rpc('busbuds_publish', { version_id: written.id, expected_revision: written.revision, go_live: false }));
      } catch (failure) {
        if (!record) refresh();
        throw failure;
      }
      return written.id;
    }, 'Kladden er udgivet.');
    if (published) {
      setConfirm(false);
      onPublished?.(published);
    }
  }

  function structure(step: Step, items: Step[], index: number) {
    return <li key={step.id} data-step-id={step.id} className={'flow-item' + (selected === step.id ? ' current' : '') + (drop === step.id ? ' drop' : '')}>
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
      <button className="flow-select" aria-pressed={selected === step.id} onClick={() => editStep(step.id, true)}>
        <span className={'flow-number' + (isInfo(step) ? ' is-info' : '')}>{items === config.contact ? 'K' + (index + 1) : index + 1}</span>
        <span><strong>{say(step.title, language) || (isInfo(step) ? 'Ny informationsside' : 'Nyt spørgsmål')}</strong>
          <small className="flow-type"><StepTypeIcon type={step.type} size={12} />{typeNames[step.type]}{!isInfo(step) && step.required && <span className="flow-required" title="Skal besvares">*</span>}</small></span>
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

  return <div className="builder-editor">
    <div className="builder-status">
      <div className="builder-status-copy">
        <span className={'badge' + (isLive ? ' badge-good' : '')}>{isLive ? 'På forsiden' : locked ? 'Udgivet' : 'Kladde'}</span>
        {locked && version?.published_at && <span>Udgivet {date(version.published_at)}</span>}
        {!locked && <span>{pendingRelease ? 'Opdaterer den udgivne udgave…' : dirty ? 'Ændringer er ikke gemt'
          : record ? 'Alle ændringer er gemt' : 'Kladden er endnu ikke gemt'}</span>}
      </div>
      <div className="builder-save-actions">
        <button type="button" className="button secondary" onClick={() => { setPlay(true); showPreview(); }}>
          <Eye size={16} aria-hidden />{locked ? 'Afprøv udgave' : 'Afprøv kladde'}
        </button>
        {!locked && <button className="button secondary" disabled={Boolean(record && !dirty) || action.busy || pendingRelease}
          onClick={() => void action.run(save, 'Kladden er gemt.')}>Gem kladde</button>}
        {!locked && <button className="button primary" disabled={action.busy || pendingRelease} onClick={publish}>Udgiv kladde</button>}
        {locked && <button className="button primary" onClick={onEditPublished}>{isHistorical ? 'Indlæs som kladde' : 'Redigér som kladde'}</button>}
      </div>
    </div>
    {!confirm && action.feedback()}
    {issueList.length > 0 && <Notice error><ul>{issueList.map((item, index) => <li key={index}>{item}</li>)}</ul></Notice>}

    <div className="builder-modes" role="group" aria-label="Visning">
      <button type="button" aria-pressed={panel === 'steps' || panel === 'edit'} onClick={() => setPanel('edit')}><PenLine size={15} aria-hidden />Byg</button>
      {mode === 'builder' && <button type="button" aria-pressed={panel === 'flow'} onClick={() => setPanel('flow')}><Workflow size={15} aria-hidden />Flow</button>}
      <button type="button" aria-pressed={panel === 'preview'} onClick={() => panel === 'preview' ? setPanel('edit') : showPreview()}><Eye size={15} aria-hidden />Forhåndsvis</button>
    </div>

    <div className="builder-layout" data-panel={panel}>
      <nav className="builder-steps" aria-label="Trin i formularen">
        {mode === 'completion' ? <>
          <h2>Vælg udfald</h2>
          <div className="builder-step-group">
            {outcomes.map(item => <button className="flow-select" aria-pressed={completion === item} key={item} onClick={() => { setCompletion(item); editStep('receipts', true); }}>
              <strong>{outcomeLabel[item]}</strong><small className="flow-type">{say(config.completion[item].title, language)}</small>
            </button>)}
          </div>
        </> : <>
          {!locked && <button type="button" className="button primary builder-add-content" disabled={config.steps.length >= 100} onClick={() => setAddTo('steps')}><Plus size={17} aria-hidden />Tilføj indhold</button>}
          <button className="flow-select flow-fixed" aria-pressed={selected === 'welcome'} onClick={() => editStep('welcome', true)}>
            <span className="flow-type-icon"><Flag size={14} aria-hidden /></span><strong>Velkomst</strong></button>
          <div className="builder-step-group">
            <h3>Spørgsmål og information</h3>
            <ol className="flow-list">{config.steps.map((step, index) => structure(step, config.steps, index))}</ol>
            {!locked && <button type="button" className="flow-add" disabled={config.steps.length >= 100} onClick={() => { setSelected(config.steps.at(-1)?.id ?? 'welcome'); setAddTo('steps'); }}>
              <Plus size={15} aria-hidden />Tilføj trin</button>}
          </div>
          <div className="builder-step-group">
            <h3>Afslutning</h3>
            <div className="builder-contact-row">
              <button className="flow-select flow-fixed" aria-pressed={selected === 'contact'} onClick={() => editStep('contact', true)}>
                <span className="flow-type-icon"><UserRound size={14} aria-hidden /></span><strong>Kontaktoplysninger</strong></button>
              <button className="icon-btn" type="button" aria-expanded={contactOpen} aria-label="Kontaktfelter" onClick={() => setContactOpen(!contactOpen)}><ChevronDown size={16} aria-hidden /></button>
            </div>
            {contactOpen && <div className="contact-structure">
              <ol className="flow-list">{config.contact.map((step, index) => structure(step, config.contact, index))}</ol>
              {!locked && <button className="button secondary small" disabled={config.contact.length >= 15} onClick={() => setAddTo('contact')}><Plus size={14} aria-hidden />Tilføj kontaktfelt</button>}
            </div>}
            <button className="flow-select flow-fixed" aria-pressed={selected === 'review'} onClick={() => editStep('review', true)}>
              <span className="flow-type-icon"><ClipboardCheck size={14} aria-hidden /></span><strong>Gennemgang</strong></button>
            <button className="flow-select flow-fixed" aria-pressed={isReceipt} onClick={() => editStep('receipts', true)}>
              <span className="flow-type-icon"><CheckCircle2 size={14} aria-hidden /></span><strong>Kvitteringer</strong></button>
            <button className="flow-select flow-fixed builder-shared" aria-pressed={selected === 'copy'} onClick={() => editStep('copy', true)}>
              <span className="flow-type-icon"><Languages size={14} aria-hidden /></span><strong>Fælles tekster</strong></button>
          </div>
        </>}
      </nav>

      <section className="builder-work">
        <header className="builder-work-header" ref={workHeader}>
          <button className="builder-back text-link" onClick={() => setPanel('steps')}><ArrowLeft size={16} aria-hidden />Alle trin</button>
          <div className="builder-work-heading">
            <h2>{panel === 'flow' ? 'Formularens flow' : panel === 'preview' ? 'Forhåndsvisning' : stepTitle}</h2>
            {panel !== 'preview' && panel !== 'flow' && <div className="builder-switch" role="group" aria-label="Sprog for de tekster du redigerer">
              <button type="button" aria-pressed={language === 'da'} onClick={() => setLanguage('da')}>Dansk</button>
              <button type="button" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
            </div>}
          </div>
        </header>

        {panel === 'flow' ? <FlowMap config={config} selected={isReceipt ? 'receipt:' + completion : selected} onSelect={id => {
          if (id.startsWith('receipt:')) { setCompletion(id.slice(8) as Outcome); editStep('receipts'); }
          else editStep(id);
        }} /> : panel === 'preview' ? <>
          <div className="builder-preview-controls">
            {!isReceipt && selected !== 'copy' && <div className="builder-switch" role="group" aria-label="Hvad vil du se?">
              <button aria-pressed={!play} onClick={() => setPlay(false)}>Valgt trin</button>
              <button aria-pressed={play} onClick={() => setPlay(true)}>Hele formularen</button>
            </div>}
            {isReceipt && <ReceiptSelect outcome={completion} change={setCompletion} />}
            <label>Sprog<select aria-label="Sprog i forhåndsvisning" value={previewLanguage} onChange={event => setPreviewLanguage(event.target.value as Language)}>
              <option value="da">Dansk</option><option value="en">English</option>
            </select></label>
            <label>Skærm<select value={phone ? 'phone' : 'desktop'} onChange={event => setPhone(event.target.value === 'phone')}>
              <option value="desktop">Computer</option><option value="phone">Mobil</option>
            </select></label>
          </div>
          <div className={'builder-preview' + (phone ? ' phone' : '')}>
            <FormExperience key={play ? 'play' : selected} config={config} year={year} festivalDate={festivalDate} initialLanguage={previewLanguage}
              preview={{ screen: play ? 'welcome' : isContact ? 'contact' : selected === 'copy' ? 'welcome' : selected, compact: phone,
                navigation: play, outcome: isReceipt ? completion : undefined }} />
          </div>
        </> : current ? <div className="question-workspace" key={current.id}>
          <div className="question-stage">
            <fieldset className="editor-fields question-canvas" disabled={locked}>
              <QuestionCanvas step={current} number={isContact ? 'K' + (config.contact.indexOf(current) + 1) : String(config.steps.indexOf(current) + 1)}
                config={config} dependents={dependents} language={language} onChange={update} />
            </fieldset>
            {!locked && <button type="button" className="stage-add" disabled={config[sectionName].length >= (isContact ? 15 : 100)}
              onClick={() => setAddTo(sectionName)}><Plus size={16} aria-hidden />Tilføj næste trin</button>}
          </div>
          <fieldset className="editor-fields question-settings" disabled={locked}>
            <section className="settings-block">
              <h3>Spørgsmål</h3>
              <QuestionSettings step={current} language={language} onChange={update} contact={isContact} />
            </section>
            <section className="settings-block">
              <h3><GitBranch size={15} aria-hidden />Hvornår vises trinnet?{current.conditions.length > 0 && <span className="logic-count">{current.conditions.length}</span>}</h3>
              <LogicSummary step={current} dependents={dependents} all={all} onSelect={id => editStep(id)} hideDependents={paths} />
              <QuestionLogic step={current} dependencies={dependencies} onChange={update} />
            </section>
            {paths && <section className="settings-block">
              <h3><Workflow size={15} aria-hidden />Hvad sker der efter svaret?</h3>
              <AnswerPaths step={current} later={all.slice(all.indexOf(current) + 1)} config={config} onChangeStep={updateStep} onSelect={id => editStep(id)} />
            </section>}
            {!!missingText?.length && <p className="question-language-note">
              Udfyld teksten på {missingText.map(lang => lang === 'da' ? 'dansk' : 'engelsk').join(' og ')} før udgivelse.
            </p>}
            {!locked && <div className="builder-step-actions">
              <button type="button" className="button secondary small" disabled={config[sectionName].length >= (isContact ? 15 : 100)} onClick={duplicate}><Copy size={14} aria-hidden />Kopiér trin</button>
              <button type="button" className="button danger small" onClick={remove}><Trash2 size={14} aria-hidden />Slet trin</button>
            </div>}
          </fieldset>
        </div> : <div className="question-workspace is-page">
          <div className="question-stage">
            <div className="builder-form">
              {isReceipt && <ReceiptSelect outcome={completion} change={setCompletion} />}
              <fieldset className="editor-fields" disabled={locked}>
                {isReceipt ? <CompletionFields key={completion} language={language} value={config.completion[completion]}
                  onChange={value => setConfig({ ...config, completion: { ...config.completion, [completion]: value } })} />
                  : <CopyFields key={selected} config={config} page={selected} language={language} onChange={copy => setConfig({ ...config, copy })} />}
              </fieldset>
            </div>
            {!locked && selected === 'welcome' && mode === 'builder' && <button type="button" className="stage-add" disabled={config.steps.length >= 100}
              onClick={() => setAddTo('steps')}><Plus size={16} aria-hidden />Tilføj første spørgsmål</button>}
          </div>
        </div>}
      </section>
    </div>
    {addTo && <ContentPicker contact={addTo === 'contact'} select={add} close={() => setAddTo(undefined)}
      position={addAfter ? 'Indsættes efter “' + (say(addAfter.title, language) || typeNames[addAfter.type]) + '”.'
        : addTo === 'contact' ? 'Indsættes først under Kontaktoplysninger.' : 'Indsættes lige efter velkomsten.'} />}

    {confirm && <Dialog title={'Udgiv kladde for ' + year} close={() => setConfirm(false)}>
      <p>Kladden bliver den nyeste udgivne udgave for {year}. Du vælger bagefter, hvilken udgave forsiden skal vise.</p>
      {action.feedback()}
      <button className="button primary" disabled={action.busy} onClick={() => void commit()}>Bekræft udgivelse</button>
    </Dialog>}
  </div>;
}

function ReceiptSelect({ outcome, change }: { outcome: Outcome; change: (outcome: Outcome) => void }) {
  return <label className="builder-receipt">Kvittering efter indsendelse
    <select value={outcome} onChange={event => change(event.target.value as Outcome)}>
      {outcomes.map(id => <option key={id} value={id}>{outcomeLabel[id]}</option>)}
    </select>
  </label>;
}
