import { useState } from 'react';
import { Save, X } from 'lucide-react';
import { BirthDate, Field } from '../PublicForm';
import { copenhagenDate, isInfo, makeStep, say, type Answers, type Step, type Value } from '../../supabase/functions/_shared/form.ts';
import { unwrap, type Application, type Version } from '../api';
import { db } from './db';
import { useAction } from './ui';

const storedRoles = new Set(['name', 'email', 'phone', 'age']);
const blank = (value: unknown) => value == null || value === '' || (Array.isArray(value) && !value.length);

/** Lets an administrator correct an application. Each save is noted on the application. */
export function EditApplication({ item, version, done, cancel }: {
  item: Application; version: Version | null; done: () => void; cancel: () => void;
}) {
  const [name, setName] = useState(item.full_name);
  const [email, setEmail] = useState(item.email);
  const [phone, setPhone] = useState(item.phone ?? '');
  const [birth, setBirth] = useState(item.birth_date ?? '');
  const [answers, setAnswers] = useState<Answers>({ ...item.answers });
  const action = useAction();
  const config = version?.config;
  const steps: Step[] = config
    ? [...config.steps, ...config.contact].filter(step => !isInfo(step) && !(step.role && storedRoles.has(step.role)))
    : Object.keys(item.answers).map(id => makeStep(id, 'text', { da: id, en: id }));
  const known = new Set(config ? [...config.steps, ...config.contact].map(step => step.id) : steps.map(step => step.id));
  const extra = Object.keys(item.answers).filter(id => !known.has(id));
  const hasBirthday = Boolean(item.birth_date) || Boolean(config && [...config.steps, ...config.contact].some(step => step.role === 'age' && step.type === 'birthdate'));
  const today = copenhagenDate(new Date(item.created_at));

  function change(id: string, value: Value) {
    setAnswers(current => {
      const next = { ...current };
      if (blank(value)) delete next[id];
      else next[id] = value;
      return next;
    });
  }

  async function save() {
    const changed = [
      name.trim() !== item.full_name && 'navn', email.trim().toLowerCase() !== item.email && 'e-mail',
      (phone.trim() || null) !== item.phone && 'telefon', birth && birth !== item.birth_date && 'fødselsdato',
      ...[...known, ...extra].filter(id => JSON.stringify(answers[id] ?? null) !== JSON.stringify(item.answers[id] ?? null))
        .map(id => '“' + (say(steps.find(step => step.id === id)?.title ?? { da: id, en: id }, 'da') || id) + '”'),
    ].filter(Boolean) as string[];
    const result = await action.run(async () => {
      if (!changed.length) return true;
      unwrap(await db.rpc('busbuds_edit_application', {
        target_id: item.id, new_name: name, new_email: email, new_phone: phone, new_answers: answers,
        new_birth_date: birth || null, expected_updated_at: item.updated_at,
      }));
      unwrap(await db.from('busbuds_notes').insert({ application_id: item.id, body: 'Rettet manuelt: ' + changed.join(', ') + '.' }));
      return true;
    });
    if (result) done();
  }

  return <form className="answer-editor" onSubmit={event => { event.preventDefault(); void save(); }}>
    <div className="edit-banner"><strong>Du retter ansøgningen</strong><span>Ændringerne gemmes på ansøgningen og noteres under Noter. Ansøgeren får ikke besked.</span></div>
    <fieldset className="edit-section"><legend>Kontaktoplysninger</legend>
      <div className="edit-grid">
        <label>Navn<input required maxLength={180} value={name} onChange={event => setName(event.target.value)} /></label>
        <label>E-mail<input type="email" required maxLength={254} value={email} onChange={event => setEmail(event.target.value)} /></label>
        <label>Telefon<input type="tel" maxLength={40} value={phone} onChange={event => setPhone(event.target.value)} /></label>
        {hasBirthday && <div className="edit-birth"><span className="edit-label" id={item.id + '-birth'}>Fødselsdato</span>
          <BirthDate id={item.id + '-birthdate'} title="Fødselsdato" language="da" latest={today} value={birth} onChange={setBirth} /></div>}
      </div>
      {hasBirthday && birth !== (item.birth_date ?? '') && <p className="muted">Alderen beregnes igen ud fra den nye fødselsdato.</p>}
    </fieldset>
    <fieldset className="edit-section"><legend>Svar</legend>
      {config ? steps.map(step => <div className={'edit-answer' + (blank(answers[step.id]) ? ' is-empty' : '')} key={step.id}>
        <Field compact step={step} value={answers[step.id]} config={config} language="da" onChange={value => change(step.id, value)} />
        {blank(answers[step.id]) ? <small className="edit-note">Ikke besvaret</small>
          : <button type="button" className="text-link edit-clear" onClick={() => change(step.id, '')}>Ryd svar</button>}
      </div>) : <p className="muted">Formularversionen findes ikke længere, så svarene vises som tekst.</p>}
      {(config ? extra : Object.keys(item.answers)).map(id => <label key={id}>{id}
        <input value={typeof answers[id] === 'string' || typeof answers[id] === 'number' ? String(answers[id]) : JSON.stringify(answers[id] ?? '')}
          onChange={event => change(id, event.target.value)} /></label>)}
    </fieldset>
    <p className="muted">Gruppe og kvittering ændres ikke automatisk. Flyt gruppe under Grupper, og skift status øverst.</p>
    {action.feedback()}
    <div className="edit-actions">
      <button className="button primary" disabled={action.busy}><Save size={16} aria-hidden />{action.busy ? 'Gemmer…' : 'Gem ændringer'}</button>
      <button type="button" className="button secondary" onClick={cancel} disabled={action.busy}><X size={16} aria-hidden />Annullér</button>
    </div>
  </form>;
}
