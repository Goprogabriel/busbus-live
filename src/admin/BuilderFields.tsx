import { ChevronDown, Plus, Trash2 } from 'lucide-react';
import type { ReactNode } from 'react';
import {
  bilingual, isBoolean, isChoice, isInfo, isNumeric, operators, roles, types,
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

export function QuestionContent({ step, language, onChange }: StepEditorProps) {
  const information = isInfo(step);
  const prompt = information ? bilingual('Skriv din overskrift', 'Write your heading') : bilingual('Skriv dit spørgsmål', 'Write your question');
  return <>
    <div className="question-copy">
      <CopyInput title={information ? 'Overskrift' : 'Spørgsmål'} language={language} value={step.title} placeholder={prompt[language]}
        change={value => onChange({ title: value })} className="question-title" heading />
      <CopyInput title={information ? 'Informationstekst' : 'Forklaring (valgfri)'} language={language} multiline
        value={step.description} change={value => onChange({ description: value })} />
    </div>
    {isChoice(step.type) && <div className="question-options"><h3>Svarmuligheder</h3>
      {step.options.map((option, index) => <div className="option-edit" key={option.id}>
        <CopyInput title={'Svarmulighed ' + (index + 1)} language={language} value={option.label} placeholder={language === 'da' ? 'Skriv en svarmulighed' : 'Enter an answer option'} hideLabel
          change={value => onChange({ options: step.options.map(item => item.id === option.id ? { ...item, label: value } : item) })} />
        <button className="icon-btn" aria-label={'Fjern svarmulighed ' + (index + 1)} onClick={() =>
          onChange({ options: step.options.filter(item => item.id !== option.id) })}><Trash2 size={16} aria-hidden /></button>
      </div>)}
      <button className="button secondary small" disabled={step.options.length >= 30} onClick={() =>
        onChange({ options: [...step.options, { id: crypto.randomUUID(), label: bilingual() }] })}><Plus size={14} aria-hidden />Tilføj svarmulighed</button>
    </div>}
  </>;
}

export function QuestionLogic({ step, dependencies, onChange }: Omit<StepEditorProps, 'language'> & { dependencies: Step[] }) {
  const setRule = (index: number, patch: Partial<Condition>) =>
    onChange({ conditions: step.conditions.map((rule, position) => position === index ? { ...rule, ...patch } : rule) });
  return (
    <section className="question-logic">
      <h3>Vis trinnet efter bestemte svar</h3>
      {!dependencies.length && !step.conditions.length && <p>Placér et andet spørgsmål før dette trin for at bruge dets svar i en regel.</p>}
      {dependencies.length > 0 && !step.conditions.length && <p>Trinnet vises for alle, indtil du tilføjer en regel.</p>}
      {step.conditions.length > 1 && <label>Vis trinnet når<select value={step.mode} onChange={event => onChange({ mode: event.target.value as Step['mode'] })}>
        <option value="and">Alle regler passer</option><option value="or">Mindst én regel passer</option>
      </select></label>}
      {step.conditions.map((rule, index) => <div className="rule-edit" key={index}>
        <label>Tidligere spørgsmål<select value={rule.source} onChange={event => setRule(index, { source: event.target.value, value: undefined })}>
          {dependencies.map(source => <option key={source.id} value={source.id}>{source.title.da || source.id}</option>)}
        </select></label>
        <label>Svaret<select value={rule.op} onChange={event => setRule(index, { op: event.target.value as Condition['op'] })}>
          {operators.map((operator, position) => <option key={operator} value={operator}>{operatorNames[position]}</option>)}
        </select></label>
        {!['empty', 'not_empty'].includes(rule.op) && <label>Svarværdi<RuleValue source={dependencies.find(source => source.id === rule.source)}
          value={rule.value} change={value => setRule(index, { value })} /></label>}
        <button className="button danger small" onClick={() => onChange({ conditions: step.conditions.filter((_, position) => index !== position) })}>
          <Trash2 size={14} aria-hidden />Fjern regel
        </button>
      </div>)}
      <button className="button secondary small" disabled={!dependencies.length} onClick={() =>
        onChange({ conditions: [...step.conditions, { source: dependencies[0].id, op: 'not_empty' }] })}><Plus size={14} aria-hidden />Tilføj regel</button>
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
