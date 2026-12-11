import { useEffect, useId, useMemo, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BusFront, Check, ChevronDown, Clock3, Heart, Pencil } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import { ApplyError, calendarDate, startApplication, submitApplication, type PublicSession, type Submission } from './api';
import { example } from './example';
import { Dropdown } from './Dropdown';
import orangeStage from './assets/orange-stage.webp';
import { copenhagenDate, fieldError, isCalendarDate, isInfo, isNumeric, resolve, safeLink, say, type Answers, type FormConfig, type Language, type Outcome, type Step, type Value } from '../supabase/functions/_shared/form.ts';

export function Brand({ name = 'Busbuds' }: { name?: string }) {
  return <div className="brand"><span className="brand-mark"><BusFront size={21} strokeWidth={2.2} aria-hidden /></span><span>{name}</span></div>;
}

function FormHeader({ name, language, onChange, label }: {
  name?: string; language: Language; onChange: (language: Language) => void; label: string;
}) {
  return <header className="apply-header"><div className="apply-frame apply-header-inner">
    <Brand name={name} />
    <label className="language-select"><span className="sr-only">{label}</span>
    <select value={language} onChange={event => onChange(event.target.value as Language)}>
      <option value="da" lang="da">Dansk</option><option value="en" lang="en">English</option>
    </select><ChevronDown size={13} aria-hidden />
    </label>
  </div></header>;
}

function FestivalPhoto({ language }: { language: Language }) {
  return <figure className="festival-image">
    <img src={orangeStage} alt={language === 'da' ? 'Publikum foran Orange Scene på Roskilde Festival' : 'Crowd in front of Orange Stage at Roskilde Festival'}
      width="1120" height="542" fetchPriority="high" />
    <figcaption>{language === 'da' ? 'Foto' : 'Photo'}{' '}
      <a href="https://commons.wikimedia.org/wiki/File:Orange_Stage_(2012).jpg">Bill Ebbesen</a>{' · '}
      <a href="https://creativecommons.org/licenses/by-sa/3.0/">CC BY-SA 3.0</a>
    </figcaption>
  </figure>;
}

export function displayValue(step: Step, value: Value, config: FormConfig, language: Language): string {
  const option = (raw: string) => {
    const found = step.options.find(item => item.id === raw);
    return found ? say(found.label, language) : raw;
  };
  if (step.type === 'birthdate' && isCalendarDate(value)) return calendarDate(value, language === 'da' ? 'da-DK' : 'en-GB');
  if (typeof value === 'boolean') return say(config.copy[value ? 'yes' : 'no'], language);
  if (Array.isArray(value)) return value.map(option).join(', ');
  return typeof value === 'string' ? option(value) : String(value);
}

export function Field({ step, value, config, language, onChange, error, festivalDate, compact = false }: {
  step: Step; value?: Value; config: FormConfig; language: Language; onChange: (value: Value) => void;
  error?: string; festivalDate?: string; compact?: boolean;
}) {
  const id = useId();
  const t = (text: keyof FormConfig['copy']) => say(config.copy[text], language);
  const title = say(step.title, language);
  const help = say(step.help, language);
  const placeholder = say(step.placeholder, language);
  const label = compact ? title : '';
  const descriptionId = help || error ? id + '-description' : undefined;
  const inputProps = { id, 'aria-label': title, 'aria-describedby': descriptionId, 'aria-invalid': Boolean(error), 'aria-required': step.required };
  const ratingMin = step.min ?? 1;
  const ratingMax = step.max ?? 5;
  let control;
  switch (step.type) {
    case 'info': case 'section': return null;
    case 'yesno': case 'single': case 'multiple': case 'rating': {
      const choices = step.type === 'yesno' ? [{ id: true, label: t('yes') }, { id: false, label: t('no') }]
        : step.type === 'rating' ? Array.from({ length: Math.max(0, Math.min(21, ratingMax - ratingMin + 1)) }, (_, index) => ({ id: ratingMin + index, label: String(ratingMin + index) }))
        : step.options.map(option => ({ id: option.id, label: say(option.label, language) }));
      control = <fieldset className={step.type === 'rating' ? 'choices rating-choices' : 'choices'} aria-describedby={descriptionId}>
        <legend className="sr-only">{title}</legend>
        {choices.map(choice => {
          const selected = Array.isArray(value) ? value.includes(String(choice.id)) : value === choice.id;
          return <label className="choice" key={String(choice.id)}>
            <input type={step.type === 'multiple' ? 'checkbox' : 'radio'} name={id} checked={selected} onChange={() => {
              if (step.type !== 'multiple') onChange(choice.id);
              else {
                const before = Array.isArray(value) ? value : [];
                onChange(selected ? before.filter(item => item !== choice.id) : [...before, String(choice.id)]);
              }
            }} />
            <span>{choice.label}</span>
          </label>;
        })}
      </fieldset>;
      break;
    }
    case 'select':
      control = <Dropdown id={id} label={title} describedBy={descriptionId} invalid={Boolean(error)} placeholder={placeholder || t('choose')}
        value={typeof value === 'string' ? value : ''} onChange={onChange}
        options={step.options.map(option => ({ value: option.id, label: say(option.label, language) }))} />;
      break;
    case 'search':
      control = <SearchChoice key={step.id + language} step={step} value={value} inputProps={inputProps} language={language} placeholder={placeholder || t('choose')} onChange={onChange} />;
      break;
    case 'slider': {
      const current = typeof value === 'number' ? value : step.min ?? 0;
      control = <div className="slider-control"><output htmlFor={id}>{value ?? '—'}</output>
        <input {...inputProps} type="range" min={step.min ?? 0} max={step.max ?? 100} step={step.increment ?? 1} value={current}
          onClick={() => { if (typeof value !== 'number') onChange(current); }} onChange={event => onChange(event.target.valueAsNumber)} />
        <div><span>{step.min ?? 0}</span><span>{step.max ?? 100}</span></div>
      </div>;
      break;
    }
    case 'checkbox': case 'consent':
      control = <label className="check-row"><input {...inputProps} type="checkbox" checked={value === true} onChange={event => onChange(event.target.checked)} />{title}</label>;
      break;
    case 'birthdate': {
      const today = copenhagenDate();
      control = <BirthDate key={step.id} id={id} title={title} language={language} describedBy={descriptionId} invalid={Boolean(error)}
        latest={festivalDate && festivalDate < today ? festivalDate : today} value={typeof value === 'string' ? value : ''} onChange={onChange} />;
      break;
    }
    case 'long':
      control = <textarea {...inputProps} rows={4} placeholder={placeholder} maxLength={step.max ?? 4000} value={typeof value === 'string' ? value : ''} onChange={event => onChange(event.target.value)} />;
      break;
    default: {
      const numeric = isNumeric(step.type);
      const htmlType = numeric ? 'number' : ({ phone: 'tel', email: 'email', date: 'date' }[step.type as 'phone' | 'email' | 'date'] ?? 'text');
      const autoComplete = step.role === 'name' ? 'name' : step.type === 'email' ? 'email' : step.type === 'phone' ? 'tel' : undefined;
      control = <input {...inputProps} type={htmlType} inputMode={numeric ? step.type === 'age' ? 'numeric' : 'decimal' : undefined}
        autoComplete={autoComplete} min={numeric ? step.min : undefined} max={numeric ? step.max : undefined} step={step.type === 'number' ? 'any' : undefined}
        maxLength={numeric ? undefined : step.max ?? 254} placeholder={placeholder} value={typeof value === 'number' || typeof value === 'string' ? value : ''}
        onChange={event => onChange(numeric && Number.isFinite(event.target.valueAsNumber) ? event.target.valueAsNumber : event.target.value)} />;
    }
  }
  return <div className="field">
    {label && !['checkbox', 'consent'].includes(step.type) && <label htmlFor={id}>{label}{!step.required && <small>{t('optional')}</small>}</label>}
    {compact && say(step.description, language) && <p className="field-help">{say(step.description, language)}</p>}
    {control}
    {(help || error) && <div id={descriptionId}>{help && <p className="field-help">{help}</p>}{error && <p role="alert" className="field-error">{error}</p>}</div>}
  </div>;
}

const monthNames: Record<Language, string[]> = {
  da: ['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

/** Day, month and year as three lists: quicker than a calendar for a birthday decades back. */
export function BirthDate({ id, title, value, latest, language, onChange, invalid, describedBy }: {
  id: string; title: string; value: string; latest: string; language: Language; onChange: (value: string) => void; invalid?: boolean; describedBy?: string;
}) {
  const [parts, setParts] = useState(() => {
    const [year = '', month = '', day = ''] = isCalendarDate(value) ? value.split('-') : [];
    return { day, month, year };
  });
  const lastYear = Number(latest.slice(0, 4));
  const days = parts.year && parts.month ? new Date(Date.UTC(Number(parts.year), Number(parts.month), 0)).getUTCDate() : 31;
  const words = language === 'da' ? { day: 'Dag', month: 'Måned', year: 'År' } : { day: 'Day', month: 'Month', year: 'Year' };
  function update(next: typeof parts) {
    if (next.day && Number(next.day) > (next.year && next.month ? new Date(Date.UTC(Number(next.year), Number(next.month), 0)).getUTCDate() : 31)) next = { ...next, day: '' };
    setParts(next);
    const full = next.day && next.month && next.year ? next.year + '-' + next.month + '-' + next.day : '';
    if (full !== value) onChange(full);
  }
  const pad = (number: number) => String(number).padStart(2, '0');
  return <div className="birth-date" role="group" aria-label={title} aria-describedby={describedBy}>
    <Dropdown id={id} label={words.day} placeholder={words.day} invalid={invalid} value={parts.day} onChange={day => update({ ...parts, day })}
      options={Array.from({ length: days }, (_, index) => ({ value: pad(index + 1), label: String(index + 1) }))} />
    <Dropdown label={words.month} placeholder={words.month} invalid={invalid} value={parts.month} onChange={month => update({ ...parts, month })}
      options={monthNames[language].map((name, index) => ({ value: pad(index + 1), label: name }))} />
    <Dropdown label={words.year} placeholder={words.year} invalid={invalid} value={parts.year} onChange={year => update({ ...parts, year })}
      options={Array.from({ length: lastYear - 1900 + 1 }, (_, index) => String(lastYear - index)).map(year => ({ value: year, label: year }))} />
  </div>;
}

function SearchChoice({ step, value, inputProps, language, placeholder, onChange }: {
  step: Step; value?: Value; inputProps: { id: string; 'aria-label': string }; language: Language; placeholder: string;
  onChange: (value: Value) => void;
}) {
  const selected = step.options.find(option => option.id === value);
  const [query, setQuery] = useState(selected ? say(selected.label, language) : '');
  const list = inputProps.id + '-options';
  return <>
    <input {...inputProps} type="search" list={list} placeholder={placeholder} value={query} onChange={event => {
      const text = event.target.value;
      setQuery(text);
      const found = step.options.find(option => say(option.label, language) === text);
      onChange(found?.id ?? '');
    }} />
    <datalist id={list}>{step.options.map(option => <option key={option.id} value={say(option.label, language)} />)}</datalist>
  </>;
}

type TurnstileApi = {
  render: (node: HTMLElement, options: Record<string, unknown>) => string;
  remove: (id: string) => void;
};
let widgetScript: Promise<TurnstileApi> | undefined;
function loadWidget() {
  if (!widgetScript) {
    widgetScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.onload = () => {
        const api = (window as Window & { turnstile?: TurnstileApi }).turnstile;
        if (api) resolve(api);
        else reject(new Error('Turnstile'));
      };
      script.onerror = () => { script.remove(); widgetScript = undefined; reject(new Error('Turnstile')); };
      document.head.append(script);
    });
  }
  return widgetScript;
}
function Challenge({ siteKey, language, onProof }: { siteKey: string; language: Language; onProof: (proof: string) => void }) {
  const element = useRef<HTMLDivElement>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    let disposed = false;
    let widget: string | undefined;
    let api: TurnstileApi;
    setError(false);
    onProof('');
    loadWidget().then(client => {
      if (!element.current || disposed) return;
      api = client;
      widget = client.render(element.current, {
        sitekey: siteKey, action: 'apply', language, size: 'flexible',
        callback: onProof, 'expired-callback': () => onProof(''), 'error-callback': () => onProof(''),
      });
    }).catch(() => { if (!disposed) setError(true); });
    return () => { disposed = true; if (widget !== undefined) api.remove(widget); };
  }, [siteKey, language, onProof]);
  return <><div ref={element} />{error && <p role="alert" className="field-error">{say(example.copy.humanCheck, language)}</p>}</>;
}

type Location = 'welcome' | 'contact' | 'review' | string;

export function FormExperience({ config, year, festivalDate, siteKey = '', challenge = '', receipt, preview, onSubmit, closed, onLanguageChange, initialLanguage = 'da' }: {
  config: FormConfig; year?: number; festivalDate?: string; siteKey?: string; challenge?: string; receipt?: Submission;
  preview?: { screen: Location; outcome?: Outcome; compact: boolean; navigation?: boolean };
  onSubmit?: (answers: Answers, language: Language, acknowledgement: boolean, proof: string) => Promise<Submission>;
  closed?: boolean;
  onLanguageChange?: (language: Language) => void;
  initialLanguage?: Language;
}) {
  const [language, setLanguage] = useState<Language>(initialLanguage);
  const isPreview = Boolean(preview);
  const [location, go] = useState<Location>(preview?.screen ?? 'welcome');
  const [raw, setRaw] = useState<Answers>({});
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<Submission | undefined>(receipt);
  const [acknowledgement, setAcknowledgement] = useState(false);
  const [proof, setProof] = useState('');
  const [challengeAttempt, setChallengeAttempt] = useState(0);
  const [proofFailed, setProofFailed] = useState(false);
  const [error, setError] = useState<keyof FormConfig['copy']>();
  const [attempted, setAttempted] = useState(false);
  const [pending, setPending] = useState(false);
  const submitting = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const reduced = useReducedMotion();
  const t = (key: keyof FormConfig['copy']) => say(config.copy[key], language);
  const flow = useMemo(() => resolve(config, raw, true, festivalDate), [config, raw, festivalDate]);
  const active = preview?.navigation === false ? preview.screen : location;
  const visible = config.steps.filter(step => flow.visible.includes(step));
  const contact = config.contact.filter(step => flow.visible.includes(step));
  const sequence = ['welcome', ...visible.map(step => step.id), 'contact', 'review'];
  const cursor = sequence.indexOf(active);
  const question = config.steps.find(step => step.id === active);
  const outcome = preview?.outcome ?? result?.outcome;
  const done = outcome ? config.completion[outcome] : undefined;
  const isHero = active === 'welcome' || closed;
  const move = (next: string) => { go(next); setAttempted(false); setError(undefined); };
  const setLang = (next: Language) => { setLanguage(next); onLanguageChange?.(next); };

  useEffect(() => {
    if (!isPreview) document.documentElement.lang = language;
  }, [language, isPreview]);
  useEffect(() => {
    if (active !== 'welcome' || done) heading.current?.focus({ preventScroll: true });
  }, [active, done]);
  useEffect(() => { if (isPreview) setLanguage(initialLanguage); }, [initialLanguage, isPreview]);

  const needsProof = active === 'contact' || active === 'review';
  useEffect(() => {
    if (!challenge || !needsProof || done) return;
    setProof('');
    setProofFailed(false);
    const worker = new Worker(new URL('./proof.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = event => {
      setProof(event.data as string);
      if (!event.data) setProofFailed(true);
    };
    worker.onerror = () => setProofFailed(true);
    return () => worker.terminate();
  }, [challenge, done, challengeAttempt, needsProof]);

  function update(step: Step, value: Value) {
    const next = { ...raw, [step.id]: value };
    const nextFlow = resolve(config, next, true, festivalDate);
    const allowed = new Set(nextFlow.visible.map(item => item.id));
    const filtered = Object.fromEntries(Object.entries(next).filter(([id]) => allowed.has(id)));
    setRaw(filtered);
    setError(undefined);
    if (step.auto && question?.id === step.id && !fieldError(step, value, festivalDate) && ['single', 'select', 'yesno', 'rating'].includes(step.type)) {
      const nextSteps = config.steps.filter(item => nextFlow.visible.includes(item)).map(item => item.id);
      move(editing ? 'review' : nextSteps[nextSteps.indexOf(step.id) + 1] ?? 'contact');
      setEditing(false);
    }
  }

  async function next(event: FormEvent) {
    event.preventDefault();
    if (closed || done || submitting.current || preview?.navigation === false) return;
    if (question && flow.errors[question.id] || active === 'contact' && contact.some(step => flow.errors[step.id])) {
      setAttempted(true);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('.apply-shell [aria-invalid="true"]')?.focus());
      return;
    }
    if (active !== 'review') {
      move(editing ? 'review' : sequence[Math.max(cursor + 1, 1)] ?? 'contact');
      setEditing(false);
      return;
    }
    if (!acknowledgement) { setError('requiredError'); return; }
    if ((siteKey || challenge) && !proof) {
      setError('humanCheck');
      if (siteKey || proofFailed) setChallengeAttempt(current => current + 1);
      return;
    }
    const invalid = flow.visible.find(step => flow.errors[step.id]);
    if (invalid) {
      move(config.contact.includes(invalid) ? 'contact' : invalid.id);
      setAttempted(true);
      return;
    }
    if (!onSubmit) {
      if (preview) setResult({ reference: 'BB-PREVIEW', outcome: 'adult_open' });
      return;
    }
    setError(undefined);
    submitting.current = true;
    setPending(true);
    try {
      setResult(await onSubmit(flow.answers, language, acknowledgement, proof));
      setRaw({});
    } catch (failure) {
      const code = failure instanceof ApplyError ? failure.code : '';
      const errorKey = code === 'expired' ? 'expiredError' : code === 'limited' ? 'limitedError' : code === 'challenge' ? 'humanCheck' : code === 'closed' ? 'closedDescription' : 'submitError';
      setError(errorKey);
      if (siteKey || code === 'challenge') {
        setProof('');
        setChallengeAttempt(current => current + 1);
      }
    } finally {
      setPending(false);
      submitting.current = false;
    }
  }

  const title = done ? say(done.title, language) : closed ? t('closedTitle') : active === 'welcome' ? t('welcomeTitle') :
    active === 'contact' ? t('contactTitle') : active === 'review' ? t('reviewTitle') : question ? say(question.title, language) : t('welcomeTitle');
  const description = done ? say(done.description, language) : closed ? t('closedDescription') : active === 'welcome' ? t('welcomeDescription') :
    active === 'contact' ? t('contactIntro') : active === 'review' ? t('reviewIntro') : question ? say(question.description, language) : '';
  const DoneIcon = done?.icon === 'heart' ? Heart : done?.icon === 'clock' ? Clock3 : Check;
  const showProgress = !done && !closed && active !== 'welcome' && cursor > 0;
  return <div lang={language} className={'apply-shell' + (preview ? ' apply-preview' : '') + (preview?.compact ? ' compact-preview' : '')}>
    <FormHeader name={t('brand')} language={language} onChange={setLang} label={t('language')} />
    <div className={'apply-frame apply-body' + (isHero && !done ? ' hero-layout' : '')}>
      <main className="apply-content">
        {showProgress && <div className="form-progress">
          <div className="progress-caption">{t('step')} {cursor} / {sequence.length - 1}</div>
          <progress value={cursor} max={sequence.length - 1} aria-label={t('step')} />
        </div>}
        <motion.div key={outcome ?? active} initial={reduced ? false : { opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.14 }}>
          {done ? <span className="done-icon"><DoneIcon size={28} aria-hidden /></span>
            : isHero && <p className="apply-eyebrow">{t('eyebrow')}{year ? <><span aria-hidden> · </span>{year}</> : ''}</p>}
          <h1 ref={heading} tabIndex={-1}>{title}</h1>
          {description && <p className="apply-description">{description}</p>}
          {done ? <div className="completion">
            {[done.extra, done.next, done.contact].map((item, index) => say(item, language) && <p key={index}>{say(item, language)}</p>)}
            {result?.reference && <p className="receipt"><span>{t('reference')}</span><strong>{result.reference}</strong></p>}
            {safeLink(done.link) && <a className="button primary" href={safeLink(done.link)} rel="noreferrer">{say(done.linkLabel, language)} <ArrowRight size={17} aria-hidden /></a>}
          </div> : !closed && <form noValidate onSubmit={next} className="application-form">
            {question && !isInfo(question) && <Field step={question} value={raw[question.id] ?? question.default} config={config} language={language} festivalDate={festivalDate}
              error={attempted && flow.errors[question.id] ? t(flow.errors[question.id]) : undefined} onChange={value => update(question, value)} />}
            {active === 'contact' && <div className="contact-fields">{contact.map(step => <Field key={step.id} step={step} compact value={raw[step.id] ?? step.default}
              config={config} language={language} festivalDate={festivalDate} onChange={value => update(step, value)} error={attempted && flow.errors[step.id] ? t(flow.errors[step.id]) : undefined} />)}</div>}
            {active === 'review' && <>
              <dl className="review-list">{flow.visible.filter(step => !isInfo(step)).map(step => <div key={step.id}>
                <dt>{say(step.title, language)}</dt><dd>{Object.hasOwn(flow.answers, step.id) ? displayValue(step, flow.answers[step.id], config, language) : '—'}</dd>
                <button className="icon-btn" type="button" aria-label={t('edit') + ' · ' + say(step.title, language)} onClick={() => {
                  setEditing(true); move(config.contact.includes(step) ? 'contact' : step.id);
                }}><Pencil size={15} aria-hidden /></button>
              </div>)}</dl>
              <p className="privacy">{t('privacy')}</p>
              <label className="check-row"><input type="checkbox" checked={acknowledgement} onChange={event => { setAcknowledgement(event.target.checked); setError(undefined); }} />{t('acknowledge')}</label>
              {challenge && !proof && !proofFailed && <p className="field-help" role="status">{t('humanCheck')}</p>}
              {siteKey && <Challenge key={challengeAttempt} siteKey={siteKey} language={language} onProof={setProof} />}
            </>}
            {error && <p role="alert" className="field-error">{t(error)}</p>}
            <div className="form-actions">
              {active !== 'welcome' && <button className="button secondary" type="button" disabled={pending || preview?.navigation === false} onClick={() => {
                move(editing ? 'review' : sequence[Math.max(0, cursor - 1)]); setEditing(false);
              }}><ArrowLeft size={17} aria-hidden />{t('back')}</button>}
              <button className="button primary" type="submit" disabled={pending || preview?.navigation === false || (active === 'review' && Boolean(challenge) && !proof && !proofFailed)}>
                {pending ? t('pending') : active === 'welcome' ? t('start') : active === 'review' ? t('submit') : (question?.button && say(question.button, language)) || t('next')}
                {!pending && active === 'welcome' && <ArrowRight size={18} aria-hidden />}
              </button>
            </div>
          </form>}
        </motion.div>
      </main>
      {isHero && !done && <FestivalPhoto language={language} />}
    </div>
  </div>;
}

const tokenKey = 'busbuds-application-token';
function rememberedToken() {
  try { return sessionStorage.getItem(tokenKey) ?? undefined; } catch { return undefined; }
}
export default function PublicForm() {
  const [session, setSession] = useState<PublicSession | { config?: FormConfig; closed: true }>();
  const [loadingError, setLoadingError] = useState(false);
  const [request, retry] = useState(0);
  const [language, setLanguage] = useState<Language>('da');
  useEffect(() => {
    let cancelled = false;
    setLoadingError(false);
    startApplication(rememberedToken()).then(result => {
      if (cancelled) return;
      if ('token' in result) {
        try { sessionStorage.setItem(tokenKey, result.token); } catch { /* Storage is optional. */ }
      }
      setSession(result);
    }).catch(() => { if (!cancelled) setLoadingError(true); });
    return () => { cancelled = true; };
  }, [request]);
  if (!session) return <div className="apply-shell">
    <FormHeader language={language} onChange={setLanguage} label={say(example.copy.language, language)} />
    <div className="apply-frame apply-body hero-layout"><main className="apply-content" lang={language}>
      <p className="apply-eyebrow">{say(example.copy.eyebrow, language)}</p><h1>{say(example.copy.welcomeTitle, language)}</h1>
      <p className="apply-description" role="status">{say(example.copy[loadingError ? 'loadError' : 'loading'], language)}</p>
      {loadingError && <button className="button primary" onClick={() => retry(value => value + 1)}>{say(example.copy.retry, language)}</button>}
    </main><FestivalPhoto language={language} /></div>
  </div>;
  if ('closed' in session) return <FormExperience config={session.config ?? example} closed initialLanguage={language} onLanguageChange={setLanguage} />;
  return <FormExperience config={session.config} year={session.year} festivalDate={session.festivalDate} siteKey={session.siteKey} challenge={session.challenge} receipt={session.receipt} initialLanguage={language} onLanguageChange={setLanguage}
    onSubmit={(answers, lang, acknowledgement, proof) => submitApplication({ token: session.token, festivalDate: session.festivalDate, answers, language: lang, acknowledgement, proof })} />;
}
