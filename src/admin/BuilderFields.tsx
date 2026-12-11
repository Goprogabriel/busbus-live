import { ChevronDown, GitBranch, Plus, Trash2, X } from 'lucide-react';
import type { ReactNode } from 'react';
import { Dropdown } from '../Dropdown';
import {
  bilingual, isBoolean, isChoice, isInfo, isNumeric, operators, roles, say, types,
  type Completion, type Condition, type Copy, type CopyKey, type FieldType, type FormConfig, type Language, type Step, type Value,
} from '../../supabase/functions/_shared/form.ts';

export const typeNames: Record<FieldType, string> = {
  text: 'Kort tekst', long: 'Lang tekst', email: 'E-mail', phone: 'Telefon', number: 'Tal',
  age: 'Alder i hele år', birthdate: 'Fødselsdato', date: 'Dato', single: 'Ét valg', multiple: 'Flere valg',
  yesno: 'Ja / nej', select: 'Rullemenu', search: 'Søgbar rullemenu', slider: 'Skyder', rating: 'Skala',
  checkbox: 'Afkrydsning', consent: 'Samtykke', info: 'Information', section: 'Sektion',
};
export const operatorNames = ['Er lig med', 'Er forskellig fra', 'Er større end', 'Er mindre end', 'Indeholder', 'Indeholder ikke', 'Er tomt', 'Er udfyldt', 'Har valgt muligheden'];

const copyLabels: Record<CopyKey, string> = {
  brand: 'Navn i sidehoved', eyebrow: 'Overtitel', welcomeTitle: 'Velkomstoverskrift', welcomeDescription: 'Velkomsttekst', start: 'Startknap',
  next: 'Fortsætknap', back: 'Tilbageknap', contactTitle: 'Kontaktoverskrift', contactIntro: 'Kontaktintro',
  reviewTitle: 'Overskrift ved gennemgang', reviewIntro: 'Intro ved gennemgang',
  privacy: 'Privatlivstekst', acknowledge: 'Bekræftelse af privatlivstekst', submit: 'Sendeknap',
  closedTitle: 'Overskrift ved lukket formular', closedDescription: 'Tekst ved lukket formular', reference: 'Referencemærkat',
  edit: 'Ret svar', step: 'Trin', yes: 'Ja', no: 'Nej', choose: 'Vælg en mulighed', requiredError: 'Fejl ved tomt felt',
  invalidError: 'Fejl ved ugyldigt svar', submitError: 'Fejl ved indsendelse', expiredError: 'Fejl ved udløbet formular',
  limitedError: 'Fejl ved for mange forsøg', pending: 'Indsender', language: 'Sprogvælger', loading: 'Indlæser',
  loadError: 'Fejl ved indlæsning', retry: 'Prøv igen', humanCheck: 'Sikkerhedskontrol', optional: 'Valgfrit felt',
};


function CopyInput({ title, language, value, change, multiline = false, className = '', placeholder, hideLabel, heading }: {
  title: string; language: Language; value: Copy; change: (value: Copy) => void; multiline?: boolean;
  className?: string; placeholder?: string; hideLabel?: boolean; heading?: boolean;
}) {
  return <label className={'builder-text-input ' + className}><span className={hideLabel ? 'sr-only' : undefined}>{title}</span>
    {multiline || heading
      ? <textarea lang={language} placeholder={placeholder} rows={heading ? 2 : 3} maxLength={heading ? 300 : 4000} value={value[language]} onChange={event => change({ ...value, [language]: event.target.value })} />
      : <input lang={language} placeholder={placeholder} maxLength={300} value={value[language]} onChange={event => change({ ...value, [language]: event.target.value })} />}
  </label>;
}

function Section({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) {
  return <details className="editor-detail" open={open}>
    <summary>{title}<ChevronDown size={16} aria-hidden /></summary>
    <div>{children}</div>
  </details>;
}

export function CopyFields({ config, page, language, onChange }: {
  config: FormConfig; page: string; language: Language; onChange: (value: FormConfig['copy']) => void;
}) {
  const inputs = (keys: CopyKey[]) => keys.map(key => <CopyInput key={key} title={copyLabels[key]} language={language}
    multiline={/description|intro|privacy/i.test(key)} value={config.copy[key]} change={value => onChange({ ...config.copy, [key]: value })} />);
  switch (page) {
    case 'welcome': return <>
      {inputs(['welcomeTitle', 'welcomeDescription', 'start'])}
      <Section title="Sidehoved">{inputs(['brand', 'eyebrow'])}</Section>
    </>;
    case 'contact': return <>{inputs(['contactTitle', 'contactIntro', 'optional'])}</>;
    case 'review': return <>
      {inputs(['reviewTitle', 'reviewIntro', 'privacy', 'acknowledge'])}
      <Section title="Knaptekster">{inputs(['submit', 'edit'])}</Section>
    </>;
    default: return <>
      <Section title="Knapper og valg" open>{inputs(['next', 'back', 'yes', 'no', 'choose', 'retry', 'step', 'language'])}</Section>
      <Section title="Når formularen er lukket">{inputs(['closedTitle', 'closedDescription'])}</Section>
      <Section title="Beskeder til ansøgeren">{inputs(['reference', 'loading', 'pending', 'humanCheck', 'requiredError', 'invalidError', 'submitError', 'expiredError', 'limitedError', 'loadError'])}</Section>
    </>;
  }
}

export function CompletionFields({ value, language, onChange }: { value: Completion; language: Language; onChange: (value: Completion) => void }) {
  const input = (key: 'title' | 'description' | 'next' | 'extra' | 'contact' | 'linkLabel', title: string) =>
    <CopyInput title={title} language={language} multiline={key !== 'title' && key !== 'linkLabel'} value={value[key]}
      change={copy => onChange({ ...value, [key]: copy })} />;
  return <>
    {input('title', 'Overskrift')}
    {input('description', 'Beskrivelse')}
    {input('next', 'Næste skridt')}
    <Section title="Ekstra tekst, link og ikon">
      {input('extra', 'Ekstra information')}
      {input('contact', 'Kontaktoplysninger')}
      {input('linkLabel', 'Knaptekst')}
      <label>Link<input type="url" value={value.link} onChange={event => onChange({ ...value, link: event.target.value })} /></label>
      <label>Ikon<select value={value.icon} onChange={event => onChange({ ...value, icon: event.target.value as Completion['icon'] })}>
        <option value="check">Flueben</option><option value="clock">Ur</option><option value="heart">Hjerte</option>
      </select></label>
    </Section>
  </>;
}

function RuleValue({ source, value, change }: { source?: Step; value?: Value; change: (value?: Value) => void }) {
  if (source && isBoolean(source.type)) return <select value={value === undefined ? '' : String(value)} onChange={event =>
    change(event.target.value ? event.target.value === 'true' : undefined)}>
    <option value="">Vælg svar</option><option value="true">Ja</option><option value="false">Nej</option>
  </select>;
  if (source && isChoice(source.type)) return <select value={String(value ?? '')} onChange={event => change(event.target.value || undefined)}>
    <option value="">Vælg svar</option>{source.options.map(option => <option key={option.id} value={option.id}>{option.label.da || option.id}</option>)}
  </select>;
  return <input type={source && (isNumeric(source.type) || source.type === 'birthdate') ? 'number' : 'text'} value={String(value ?? '')}
    onChange={event => change(event.target.value === '' ? undefined : event.target.type === 'number' ? event.target.valueAsNumber : event.target.value)} />;
}

type StepEditorProps = {
  step: Step; language: Language; onChange: (patch: Partial<Step>) => void;
};

/** Short, readable description of one rule, e.g. “Søger du sammen med andre? er Ja”. */
export function describeRule(rule: Condition, steps: Step[], config?: FormConfig) {
  const source = steps.find(item => item.id === rule.source);
  const name = source ? source.title.da || typeNames[source.type] : 'Ukendt trin';
  const value = typeof rule.value === 'boolean' ? (config ? config.copy[rule.value ? 'yes' : 'no'].da : rule.value ? 'Ja' : 'Nej')
    : source?.options.find(option => option.id === rule.value)?.label.da ?? (rule.value === undefined ? '' : String(rule.value));
  const verb = { eq: 'er', neq: 'ikke er', gt: 'er over', lt: 'er under', contains: 'indeholder', not_contains: 'ikke indeholder', empty: 'er tomt', not_empty: 'er besvaret', includes: 'inkluderer' }[rule.op];
  return { name, verb, value };
}

/** The steps that are shown because this step got a particular answer. */
function branchesFor(step: Step, dependents: Step[], value: Value) {
  return dependents.filter(item => item.conditions.some(rule => rule.source === step.id && (rule.op === 'eq' || rule.op === 'includes') && rule.value === value));
}

function BranchTag({ steps, language }: { steps: Step[]; language: Language }) {
  if (!steps.length) return null;
  const names = steps.map(item => say(item.title, language) || typeNames[item.type]).join(', ');
  return <span className="canvas-branch" title={'Viser: ' + names}><GitBranch size={13} aria-hidden /><span>Viser {names}</span></span>;
}

export function QuestionCanvas({ step, number, config, dependents, language, onChange }: StepEditorProps & {
  number: string; config: FormConfig; dependents: Step[];
}) {
  const information = isInfo(step);
  const prompt = information ? bilingual('Skriv din overskrift…', 'Write your heading…') : bilingual('Skriv dit spørgsmål…', 'Write your question…');
  const copy = (key: CopyKey) => say(config.copy[key], language);
  const help = say(step.help, language);
  const placeholder = say(step.placeholder, language);
  const marker = step.type === 'multiple' ? 'canvas-marker square' : step.type === 'select' || step.type === 'search' ? 'canvas-marker number' : 'canvas-marker';
  let answer: ReactNode = null;
  if (isChoice(step.type)) answer = <div className="canvas-options">
    {step.options.map((option, index) => <div className="canvas-option" key={option.id}>
      <span className={marker} aria-hidden>{marker.endsWith('number') ? index + 1 : ''}</span>
      <CopyInput title={'Svarmulighed ' + (index + 1)} language={language} value={option.label} hideLabel
        placeholder={language === 'da' ? 'Svarmulighed ' + (index + 1) : 'Option ' + (index + 1)}
        change={value => onChange({ options: step.options.map(item => item.id === option.id ? { ...item, label: value } : item) })} />
      <BranchTag steps={branchesFor(step, dependents, option.id)} language={language} />
      <button className="icon-btn" aria-label={'Fjern svarmulighed ' + (index + 1)} onClick={() =>
        onChange({ options: step.options.filter(item => item.id !== option.id) })}><X size={16} aria-hidden /></button>
    </div>)}
    <button className="canvas-add-option" disabled={step.options.length >= 30} onClick={() =>
      onChange({ options: [...step.options, { id: crypto.randomUUID(), label: bilingual() }] })}><Plus size={15} aria-hidden />Tilføj svarmulighed</button>
  </div>;
  else if (step.type === 'yesno') answer = <div className="canvas-options">
    {([true, false] as const).map(value => <div className="canvas-option is-fixed" key={String(value)}>
      <span className="canvas-marker" aria-hidden /><span className="canvas-option-text">{copy(value ? 'yes' : 'no')}</span>
      <BranchTag steps={branchesFor(step, dependents, value)} language={language} />
    </div>)}
  </div>;
  else if (step.type === 'checkbox' || step.type === 'consent') answer = <div className="canvas-options">
    <div className="canvas-option is-fixed"><span className="canvas-marker square" aria-hidden /><span className="canvas-option-text">{say(step.title, language) || '…'}</span>
      <BranchTag steps={branchesFor(step, dependents, true)} language={language} /></div>
  </div>;
  else if (step.type === 'rating') answer = <div className="canvas-scale" aria-hidden>
    {Array.from({ length: Math.max(0, Math.min(21, (step.max ?? 5) - (step.min ?? 1) + 1)) }, (_, index) => <span key={index}>{(step.min ?? 1) + index}</span>)}
  </div>;
  else if (step.type === 'slider') answer = <div className="canvas-slider" aria-hidden><span /><div><small>{step.min ?? 0}</small><small>{step.max ?? 100}</small></div></div>;
  else if (!information) answer = <div className={'canvas-input' + (step.type === 'long' ? ' is-long' : '')} aria-hidden>
    {placeholder || { birthdate: 'dd/mm/åååå', date: 'dd/mm/åååå', email: 'navn@eksempel.dk', phone: '+45 12 34 56 78', number: '0', age: '0', long: 'Ansøgerens svar…' }[step.type as string] || 'Ansøgerens svar…'}
  </div>;
  return <div className={'question-canvas-card' + (information ? ' is-info' : '')}>
    <div className="canvas-meta"><span className="canvas-number">{number}</span>
      <span>{typeNames[step.type]}</span>{!information && step.required && <span className="canvas-required">Skal besvares</span>}</div>
    <div className="question-copy">
      <CopyInput title={information ? 'Overskrift' : 'Spørgsmål'} language={language} value={step.title} placeholder={prompt[language]} hideLabel
        change={value => onChange({ title: value })} className="question-title" heading />
      <CopyInput title={information ? 'Informationstekst' : 'Forklaring (valgfri)'} language={language} multiline hideLabel className="question-description"
        placeholder={information ? (language === 'da' ? 'Skriv teksten, ansøgeren skal læse…' : 'Write the text the applicant reads…') : (language === 'da' ? 'Tilføj en forklaring (valgfri)' : 'Add a description (optional)')}
        value={step.description} change={value => onChange({ description: value })} />
    </div>
    {answer}
    {help && <p className="canvas-help">{help}</p>}
    <span className="canvas-continue" aria-hidden>{(step.button && say(step.button, language)) || copy('next')}</span>
  </div>;
}

export function LogicSummary({ step, dependents, all, onSelect, hideDependents }: { step: Step; dependents: Step[]; all: Step[]; onSelect: (id: string) => void; hideDependents?: boolean }) {
  return <div className="logic-summary">
    {step.conditions.length ? <p><strong>Vises kun, hvis</strong>{step.conditions.map((rule, index) => {
      const text = describeRule(rule, all);
      return <span key={index}>{index > 0 && (step.mode === 'and' ? ' og ' : ' eller ')}svaret på “{text.name}” {text.verb} <b>{text.value}</b></span>;
    })}</p> : <p><strong>Vises for alle</strong>Alle ansøgere ser dette trin. Tilføj en betingelse, hvis det kun skal vises efter et bestemt svar.</p>}
    {!hideDependents && dependents.length > 0 && <div><strong>Andre trin, der afhænger af svaret</strong>
      <ul>{dependents.map(item => <li key={item.id}><button type="button" className="text-link" onClick={() => onSelect(item.id)}>{item.title.da || typeNames[item.type]}</button></li>)}</ul>
    </div>}
  </div>;
}

export function QuestionLogic({ step, dependencies, onChange }: Omit<StepEditorProps, 'language'> & { dependencies: Step[] }) {
  const setRule = (index: number, patch: Partial<Condition>) =>
    onChange({ conditions: step.conditions.map((rule, position) => position === index ? { ...rule, ...patch } : rule) });
  return (
    <section className="question-logic">
      {!dependencies.length && !step.conditions.length && <p>Placér et andet spørgsmål før dette trin for at bruge dets svar i en regel.</p>}
      {step.conditions.length > 1 && <label>Vis trinnet når<select value={step.mode} onChange={event => onChange({ mode: event.target.value as Step['mode'] })}>
        <option value="and">Alle regler passer</option><option value="or">Mindst én regel passer</option>
      </select></label>}
      {step.conditions.map((rule, index) => <div className="rule-edit" key={index}>
        <label>Hvis svaret på<select aria-label="Tidligere spørgsmål" value={rule.source} onChange={event => setRule(index, { source: event.target.value, value: undefined })}>
          {dependencies.map(source => <option key={source.id} value={source.id}>{source.title.da || source.id}</option>)}
        </select></label>
        <label>Betingelse<select aria-label="Svaret" value={rule.op} onChange={event => setRule(index, { op: event.target.value as Condition['op'] })}>
          {operators.map((operator, position) => <option key={operator} value={operator}>{operatorNames[position]}</option>)}
        </select></label>
        {!['empty', 'not_empty'].includes(rule.op) && <label>Svar<RuleValue source={dependencies.find(source => source.id === rule.source)}
          value={rule.value} change={value => setRule(index, { value })} /></label>}
        <button className="button danger small" onClick={() => onChange({ conditions: step.conditions.filter((_, position) => index !== position) })}>
          <Trash2 size={14} aria-hidden />Fjern regel
        </button>
      </div>)}
      <button className="button secondary small" disabled={!dependencies.length} onClick={() =>
        onChange({ conditions: [...step.conditions, { source: dependencies[0].id, op: 'not_empty' }] })}><Plus size={14} aria-hidden />Tilføj regel</button>
      {step.conditions.length > 0 && <p className="logic-hint">Reglen læses: vis trinnet, hvis svaret på det tidligere spørgsmål {step.conditions.length > 1 ? (step.mode === 'and' ? 'opfylder alle reglerne' : 'opfylder mindst én regel') : 'passer'}. Ellers springes det over.</p>}
    </section>
  );
}

export function QuestionSettings({ step, language, onChange, contact }: StepEditorProps & { contact: boolean }) {
  const information = isInfo(step);
  const supported = types.filter(type => type === step.type || (type !== 'age' && (!contact || (type !== 'info' && type !== 'section'))));
  function changeType(type: FieldType) {
    onChange({ type, default: undefined, min: undefined, max: undefined, increment: undefined,
      options: isChoice(type) && !step.options.length ? [{ id: crypto.randomUUID(), label: bilingual() }] : step.options });
  }
  return <>
    <label>Trintype<select value={step.type} onChange={event => changeType(event.target.value as FieldType)}>
      {supported.map(type => <option key={type} value={type}>{typeNames[type]}</option>)}
    </select></label>
    {!information && <label className="check-row"><input type="checkbox" checked={step.required} onChange={event =>
      onChange({ required: event.target.checked })} />Skal besvares</label>}
    <Section title="Flere indstillinger">
      {!information && <>
        <CopyInput title="Tekst inde i det tomme felt" language={language} value={step.placeholder} change={value => onChange({ placeholder: value })} />
        <CopyInput title="Hjælpetekst under feltet" language={language} multiline value={step.help} change={value => onChange({ help: value })} />
      </>}
      <CopyInput title="Tekst på fortsætknap" language={language} value={step.button ?? bilingual()} change={value => onChange({ button: value })} />
      {!information && <>
        <label className="check-row"><input type="checkbox" checked={step.auto ?? false} onChange={event => onChange({ auto: event.target.checked })}
          disabled={!['single', 'select', 'yesno', 'rating'].includes(step.type)} />Fortsæt automatisk ved valg</label>
        <label className="check-row"><input type="checkbox" disabled={step.type === 'birthdate'} checked={step.filter ?? false} onChange={event =>
          onChange({ filter: event.target.checked })} />Vis i ansøgningsfiltre</label>
        <label>Knyt svaret til<select value={step.role ?? ''} onChange={event => onChange({ role: (event.target.value || undefined) as Step['role'] })}>
          <option value="">Almindeligt spørgsmål</option>
          {roles.map((role, index) => <option key={role} value={role}>
            {['Fødselsdato (alder)', 'Søger som gruppe', 'Gruppenavn', 'Erfaring', 'Fulde navn', 'E-mail', 'Telefon'][index]}
          </option>)}
        </select></label>
        {(!isBoolean(step.type) && !['single', 'select', 'search', 'date'].includes(step.type)) && <div className="input-grid">
          {(['min', 'max', ...(step.type === 'slider' ? ['increment'] : [])] as ('min'|'max'|'increment')[]).map(key => <label key={key}>
            {({ min: step.type === 'birthdate' ? 'Mindste alder ved festivalstart' : 'Minimum', max: step.type === 'birthdate' ? 'Højeste alder ved festivalstart' : 'Maksimum', increment: 'Interval' })[key]}
            <input type="number" step="any" value={step[key] ?? ''} onChange={event =>
              onChange({ [key]: Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : undefined })} />
          </label>)}
        </div>}
        {step.type !== 'consent' && step.type !== 'birthdate' && <label>Standardsvar
          {step.type === 'multiple' ? <select multiple value={Array.isArray(step.default) ? step.default : []}
            onChange={event => onChange({ default: Array.from(event.target.selectedOptions, item => item.value) })}>
            {step.options.map(item => <option key={item.id} value={item.id}>{item.label.da}</option>)}
          </select> : <RuleValue source={step} value={step.default} change={value => onChange({ default: value })} />}
        </label>}
      </>}
    </Section>
  </>;
}

/** "If they answer X, show Y": edits the rules on later steps from the question whose answer decides. */
export function AnswerPaths({ step, later, config, onChangeStep, onSelect }: {
  step: Step; later: Step[]; config: FormConfig; onChangeStep: (id: string, patch: Partial<Step>) => void; onSelect: (id: string) => void;
}) {
  const answers: { value: Value; label: string }[] = step.type === 'yesno'
    ? [{ value: true, label: config.copy.yes.da || 'Ja' }, { value: false, label: config.copy.no.da || 'Nej' }]
    : isChoice(step.type) ? step.options.map((option, index) => ({ value: option.id, label: option.label.da || 'Svarmulighed ' + (index + 1) })) : [];
  if (!answers.length) return null;
  const op: Condition['op'] = step.type === 'multiple' ? 'includes' : 'eq';
  const opens = (rule: Condition, value: Value) => rule.source === step.id && rule.value === value && (rule.op === 'eq' || rule.op === 'includes');
  const name = (item: Step) => item.title.da || typeNames[item.type];
  const following = later.find(item => !item.conditions.length);
  return <div className="answer-paths">
    {answers.map(answer => {
      const targets = later.filter(item => item.conditions.some(rule => opens(rule, answer.value)));
      const free = later.filter(item => !targets.includes(item));
      return <div className="answer-path" key={String(answer.value)}>
        <p className="answer-path-head"><span>Hvis de svarer</span><strong>{answer.label}</strong></p>
        <div className="answer-path-body">
          {targets.length ? <ul>{targets.map(target => <li key={target.id}>
            <span>Vis</span><button type="button" className="text-link" onClick={() => onSelect(target.id)}>{name(target)}</button>
            <button type="button" className="icon-btn" aria-label={'Vis ikke “' + name(target) + '” ved svaret ' + answer.label}
              onClick={() => onChangeStep(target.id, { conditions: target.conditions.filter(rule => !opens(rule, answer.value)) })}><X size={14} /></button>
          </li>)}</ul> : <p className="answer-path-default">Fortsætter til {following ? '“' + name(following) + '”' : 'kontaktoplysninger'}</p>}
          {free.length > 0 && <Dropdown className="answer-path-add" label={'Vis et trin, når svaret er ' + answer.label} placeholder="+ Vis et bestemt trin" value=""
            options={free.map(item => ({ value: item.id, label: name(item), hint: item.conditions.length ? 'Har allerede andre betingelser' : undefined }))}
            onChange={id => {
              const target = later.find(item => item.id === id);
              if (!target) return;
              const sameSource = target.conditions.some(rule => rule.source === step.id);
              onChangeStep(id, { conditions: [...target.conditions, { source: step.id, op, value: answer.value }], mode: sameSource ? 'or' : target.mode });
            }} />}
        </div>
      </div>;
    })}
    <p className="logic-hint">Et trin, du vælger her, vises kun for dem, der giver det svar. Alle andre springer det over.</p>
  </div>;
}
