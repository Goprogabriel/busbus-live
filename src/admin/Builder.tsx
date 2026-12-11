import { db } from './db';
import { useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowUp, ChevronDown, Copy, Eye, GitBranch, GripVertical, Plus, Trash2 } from 'lucide-react';
import { FormExperience } from '../PublicForm';
import { date, outcomeLabel, unwrap, type Site, type Version } from '../api';
import { example, typeDemo } from '../example';
import {
  bilingual, configIssues, isChoice, isInfo, makeStep, operators, outcomes, say, withBirthDates,
  type FieldType, type Language, type Outcome, type Step,
} from '../../supabase/functions/_shared/form.ts';
import { CompletionFields, CopyFields, QuestionContent, QuestionLogic, QuestionSettings, operatorNames, typeNames } from './BuilderFields';
import { ContentPicker, StepTypeIcon } from './BuilderPicker';
import { Dialog, Empty, Notice, useAction } from './ui';
import './builder.css';

const fixedSteps = {
  welcome: 'Velkomst',
  contact: 'Kontaktoplysninger',
  review: 'Gennemgang',
  receipts: 'Kvitteringer',
  copy: 'Fælles tekster',
} as const;

export function Builder({ versions, site, season, festivalDate, mode, refresh }: {
  versions: Version[]; site: Site; season: number; festivalDate?: string; mode: 'builder' | 'completion'; refresh: () => void;
}) {
  const relevant = versions.filter(version => version.season_year === season);
  const newestDraft = relevant.find(version => !version.published_at);
  const displayed = newestDraft ?? relevant.find(version => version.id === site.live_version) ?? relevant[0];
  const [selectedVersion, setSelectedVersion] = useState(displayed?.id);
  const [hasEdits, setHasEdits] = useState(false);
  const [copyDialog, showCopy] = useState(false);
  const [copyYear, setCopyYear] = useState(String(season));
  const [source, setSource] = useState(displayed?.id ?? 'example');
  const action = useAction(refresh);
  const version = relevant.find(item => item.id === selectedVersion) ?? displayed;

  function openCopy() {
    setCopyYear(String(season));
    setSource(version?.id ?? 'example');
    showCopy(true);
  }

  async function copy() {
    const year = Number(copyYear);
    const original = versions.find(item => item.id === source);
    if (!Number.isInteger(year) || year < 2020 || year > 2200) return;
    if (hasEdits && !window.confirm('Opret en ny kladde fra den gemte version, og kassér de ændringer, du ikke har gemt?')) return;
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
      setHasEdits(false);
      showCopy(false);
      window.dispatchEvent(new CustomEvent('busbuds-season', { detail: year }));
    }
  }

  return <div className="builder-page">
    <header className="builder-page-heading">
      <div><h1>{mode === 'builder' ? 'Formularbygger' : 'Kvitteringer'} <span>{season}</span></h1>
        <p>{mode === 'builder' ? 'Redigér spørgsmål, tekster og rækkefølge.' : 'Redigér det, ansøgeren ser efter indsendelse.'}</p></div>
      <div className="builder-page-actions">
        {version && relevant.length > 1 && <label className="builder-version">
          <span>Version</span>
          <select value={version.id} onChange={event => {
            if (hasEdits && !window.confirm('Skift version, og kassér de ændringer, du ikke har gemt?')) return;
            setHasEdits(false);
            setSelectedVersion(event.target.value);
          }}>{relevant.map(item => <option key={item.id} value={item.id}>
            {item.id === site.live_version ? 'På forsiden' : item.published_at ? 'Udgivet' : 'Kladde'} · {date(item.created_at)}
          </option>)}</select>
        </label>}
        <button className="button secondary" onClick={openCopy}>
          <Plus size={16} aria-hidden />Ny kladde
        </button>
      </div>
    </header>
    {!copyDialog && action.feedback()}
    {version ? <Editor key={version.id} version={version} site={site} festivalDate={festivalDate} mode={mode} refresh={refresh} onDirty={setHasEdits} onEditPublished={openCopy} />
      : <Empty title="Ingen formular for dette år">Brug Ny kladde til at vælge en skabelon eller kopiere en tidligere formular.</Empty>}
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
  </div>;
}

function Editor({ version, site, festivalDate, mode, refresh, onDirty, onEditPublished }: {
  version: Version; site: Site; festivalDate?: string; mode: 'builder' | 'completion'; refresh: () => void;
  onDirty: (dirty: boolean) => void; onEditPublished: () => void;
}) {
  const [config, setConfig] = useState(version.config);
  const [saved, setSaved] = useState(version.config);
  const [revision, setRevision] = useState(version.revision);
  const [selected, setSelected] = useState(mode === 'completion' ? 'receipts' : 'welcome');
  const [panel, setPanel] = useState<'steps' | 'edit' | 'preview'>(mode === 'completion' ? 'edit' : 'steps');
  const [contactOpen, setContactOpen] = useState(false);
  const [completion, setCompletion] = useState<Outcome>('adult_open');
  const [language, setLanguage] = useState<Language>('da');
  const [previewLanguage, setPreviewLanguage] = useState<Language>('da');
  const [phone, setPhone] = useState(false);
  const [play, setPlay] = useState(false);
  const [issueList, setIssueList] = useState<string[]>([]);
  const [addTo, setAddTo] = useState<'steps' | 'contact'>();
  const [showLogic, setShowLogic] = useState(false);
  const drag = useRef<string | null>(null);
  const workHeader = useRef<HTMLElement>(null);
  const focusNewTitle = useRef(false);
  const [drop, setDrop] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [goLive, setGoLive] = useState(true);
  const action = useAction(refresh);
  const dirty = JSON.stringify(config) !== JSON.stringify(saved);
  const locked = Boolean(version.published_at);
  const live = site.live_version === version.id;
  const isReceipt = selected === 'receipts';
  const all = [...config.steps, ...config.contact];
  const current = all.find(step => step.id === selected);
  const isContact = config.contact.some(step => step.id === selected);
  const sectionName = isContact ? 'contact' : 'steps';
  const dependencies = current ? all.slice(0, all.indexOf(current)).filter(step => !isInfo(step)) : [];
  const stepTitle = current ? typeNames[current.type]
    : fixedSteps[selected as keyof typeof fixedSteps] ?? 'Velkomst';
  const missingText = current && (['da', 'en'] as const).filter(lang => !current.title[lang].trim() ||
    (isChoice(current.type) && current.options.some(option => !option.label[lang].trim())));

  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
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

  function editStep(id: string, stayInPreview = false) {
    setSelected(id);
    setPlay(false);
    setShowLogic(false);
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

  async function save(): Promise<number> {
    const updated = unwrap(await db.from('busbuds_versions').update({ config }).eq('id', version.id)
      .eq('revision', revision).is('published_at', null).select('revision').maybeSingle());
    if (!updated) throw new Error('Kladden er ændret i en anden fane. Genindlæs siden før du gemmer.');
    setSaved(config); setRevision(updated.revision);
    return updated.revision;
  }

  function publish() {
    const issues = configIssues(config);
    setIssueList(issues);
    if (!issues.length) {
      setGoLive(Boolean(festivalDate) || locked);
      setConfirm(true);
    }
  }

  async function commit() {
    const changed = await action.run(async () => {
      const writtenRevision = dirty ? await save() : revision;
      unwrap(await db.rpc('busbuds_publish', { version_id: version.id, expected_revision: writtenRevision, go_live: goLive }));
      return true;
    }, goLive ? 'Formularen er valgt til forsiden.' : 'Versionen er udgivet.');
    if (changed) setConfirm(false);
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
        <span className="flow-type-icon"><StepTypeIcon type={step.type} size={15} /></span>
        <span><strong>{say(step.title, language) || (isInfo(step) ? 'Ny informationsside' : 'Nyt spørgsmål')}</strong>
          <small className="flow-type">{typeNames[step.type]}</small></span>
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
        <span className={'badge' + (live ? ' badge-good' : '')}>{live ? 'På forsiden' : locked ? 'Udgivet' : 'Kladde'}</span>
        {!locked && <span>{dirty ? 'Ændringer er ikke gemt' : 'Alle ændringer er gemt'}</span>}
      </div>
      <div className="builder-save-actions">
        {!locked && <button className="button secondary" disabled={!dirty || action.busy} onClick={() => void action.run(save, 'Kladden er gemt.')}>Gem kladde</button>}
        {!live && <button className={'button ' + (locked ? 'secondary' : 'primary')} disabled={action.busy} onClick={publish}>{locked ? 'Vælg til forsiden' : 'Udgiv'}</button>}
        {locked && <button className="button primary" onClick={onEditPublished}>Redigér som kladde</button>}
      </div>
    </div>
    {!confirm && action.feedback()}
    {issueList.length > 0 && <Notice error><ul>{issueList.map((item, index) => <li key={index}>{item}</li>)}</ul></Notice>}

    <div className="builder-layout" data-panel={panel}>
      <nav className="builder-steps" aria-label="Trin i formularen">
        <h2>{mode === 'completion' ? 'Vælg udfald' : 'Trin i formularen'}</h2>
        {mode === 'completion' ? <div className="builder-step-group">
          {outcomes.map(item => <button className="flow-select" aria-pressed={completion === item} key={item} onClick={() => { setCompletion(item); editStep('receipts', true); }}>
            <strong>{outcomeLabel[item]}</strong>
          </button>)}
        </div> : <>
          {!locked && <button type="button" className="button primary builder-add-content" disabled={config.steps.length >= 100} onClick={() => setAddTo('steps')}><Plus size={17} aria-hidden />Tilføj indhold</button>}
          <button className="flow-select" aria-pressed={selected === 'welcome'} onClick={() => editStep('welcome', true)}><strong>Velkomst</strong></button>
          <div className="builder-step-group">
            <h3>Spørgsmål og information</h3>
            <ol className="flow-list">{config.steps.map((step, index) => structure(step, config.steps, index))}</ol>
          </div>
          <div className="builder-step-group">
            <div className="builder-contact-row">
              <button className="flow-select" aria-pressed={selected === 'contact'} onClick={() => editStep('contact', true)}><strong>Kontaktoplysninger</strong></button>
              <button className="icon-btn" type="button" aria-expanded={contactOpen} aria-label="Kontaktfelter" onClick={() => setContactOpen(!contactOpen)}><ChevronDown size={16} aria-hidden /></button>
            </div>
            {contactOpen && <div className="contact-structure">
              <ol className="flow-list">{config.contact.map((step, index) => structure(step, config.contact, index))}</ol>
              {!locked && <button className="button secondary small" disabled={config.contact.length >= 15} onClick={() => setAddTo('contact')}><Plus size={14} aria-hidden />Tilføj kontaktfelt</button>}
            </div>}
            <button className="flow-select" aria-pressed={selected === 'review'} onClick={() => editStep('review', true)}><strong>Gennemgang</strong></button>
            <button className="flow-select" aria-pressed={isReceipt} onClick={() => editStep('receipts', true)}><strong>Kvitteringer</strong></button>
            <button className="flow-select builder-shared" aria-pressed={selected === 'copy'} onClick={() => editStep('copy', true)}><strong>Fælles tekster</strong></button>
          </div>
        </>}
      </nav>

      <section className="builder-work">
        <header className="builder-work-header" ref={workHeader}>
          <button className="builder-back text-link" onClick={() => setPanel('steps')}><ArrowLeft size={16} aria-hidden />Alle trin</button>
          <div className="builder-work-heading">
            <h2>{current && panel !== 'preview' && <StepTypeIcon type={current.type} />}{panel === 'preview' ? 'Forhåndsvisning' : stepTitle}</h2>
            <div className="builder-work-actions">
              {current && !locked && panel !== 'preview' && <button type="button" className="button secondary" disabled={config[sectionName].length >= (isContact ? 15 : 100)}
                onClick={() => setAddTo(sectionName)}><Plus size={16} aria-hidden />Tilføj næste trin</button>}
              <button className="button secondary" aria-pressed={panel === 'preview'} onClick={() => panel === 'preview' ? setPanel('edit') : showPreview()}>
                {panel === 'preview' ? <ArrowLeft size={16} aria-hidden /> : <Eye size={16} aria-hidden />}
                {panel === 'preview' ? 'Tilbage til redigering' : 'Forhåndsvis'}
              </button>
            </div>
          </div>
          {panel !== 'preview' && <div className="builder-edit-tools">
            {current && <div className="builder-switch" role="group" aria-label="Redigér trin">
              <button type="button" aria-pressed={!showLogic} onClick={() => setShowLogic(false)}>Indhold</button>
              <button type="button" aria-pressed={showLogic} onClick={() => setShowLogic(true)}><GitBranch size={15} aria-hidden />Logik{current.conditions.length > 0 && <span className="logic-count">{current.conditions.length}</span>}</button>
            </div>}
            <div className="builder-switch" role="group" aria-label="Sprog for de tekster du redigerer">
              <button type="button" aria-pressed={language === 'da'} onClick={() => setLanguage('da')}>Dansk</button>
              <button type="button" aria-pressed={language === 'en'} onClick={() => setLanguage('en')}>English</button>
            </div>
          </div>}
        </header>

        {panel === 'preview' ? <>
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
            <FormExperience key={play ? 'play' : selected} config={config} year={version.season_year} festivalDate={festivalDate} initialLanguage={previewLanguage}
              preview={{ screen: play ? 'welcome' : isContact ? 'contact' : selected === 'copy' ? 'welcome' : selected, compact: phone,
                navigation: play, outcome: isReceipt ? completion : undefined }} />
          </div>
        </> : current ? <div className="question-workspace" key={current.id}>
          <fieldset className="editor-fields question-canvas" disabled={locked}>
            {showLogic ? <QuestionLogic step={current} dependencies={dependencies} onChange={update} />
              : <QuestionContent step={current} language={language} onChange={update} />}
          </fieldset>
          <fieldset className="editor-fields question-settings" disabled={locked}>
            <h3>Trinindstillinger</h3>
            <QuestionSettings step={current} language={language} onChange={update} contact={isContact} />
            {!!missingText?.length && <p className="question-language-note">
              Udfyld teksten på {missingText.map(lang => lang === 'da' ? 'dansk' : 'engelsk').join(' og ')} før udgivelse.
            </p>}
            {!locked && <div className="builder-step-actions">
              <button type="button" className="button secondary small" disabled={config[sectionName].length >= (isContact ? 15 : 100)} onClick={duplicate}><Copy size={14} aria-hidden />Kopiér trin</button>
              <button type="button" className="button danger small" onClick={remove}><Trash2 size={14} aria-hidden />Slet trin</button>
            </div>}
          </fieldset>
        </div> : <div className="builder-form">
          {isReceipt && <ReceiptSelect outcome={completion} change={setCompletion} />}
          <fieldset className="editor-fields" disabled={locked}>
            {isReceipt ? <CompletionFields key={completion} language={language} value={config.completion[completion]}
              onChange={value => setConfig({ ...config, completion: { ...config.completion, [completion]: value } })} />
              : <CopyFields key={selected} config={config} page={selected} language={language} onChange={copy => setConfig({ ...config, copy })} />}
          </fieldset>
        </div>}
      </section>
    </div>

    {addTo && <ContentPicker contact={addTo === 'contact'} select={add} close={() => setAddTo(undefined)}
      position={addAfter ? 'Indsættes efter “' + (say(addAfter.title, language) || typeNames[addAfter.type]) + '”.'
        : addTo === 'contact' ? 'Indsættes først under Kontaktoplysninger.' : 'Indsættes lige efter velkomsten.'} />}

    {confirm && <Dialog title={locked ? 'Vælg formular til forsiden' : 'Udgiv formular'} close={() => setConfirm(false)}>
      <div className="builder-publish">
        {!locked && <label className="check-row"><input type="checkbox" checked={goLive} disabled={!festivalDate} onChange={event => setGoLive(event.target.checked)} />
          Vælg også denne version til forsiden
        </label>}
        {!festivalDate && <p>Sæt festivaldatoen under <a className="text-link" href="#/admin/settings" target="_blank" rel="noreferrer">Indstillinger</a> før formularen vises på forsiden.</p>}
        {goLive && festivalDate && <p>Åbn eller luk for nye ansøgninger under Ventelister.</p>}
        {action.feedback()}
        <button className="button primary" disabled={action.busy || (goLive && !festivalDate)} onClick={() => void commit()}>
          {locked ? 'Vælg til forsiden' : goLive ? 'Udgiv på forsiden' : 'Udgiv version'}
        </button>
      </div>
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
