import { displayValue } from '../PublicForm';
import { calendarDate, categoryLabel, date, exportCsv, outcomeLabel, statusLabel, type Application, type Version } from '../api';
import { isInfo, say, type Step } from '../../supabase/functions/_shared/form.ts';

const stored = new Set(['name', 'email', 'phone', 'age']);

/** Every question asked in a year's forms, newest wording first. Name, e-mail, phone and birthday have their own columns. */
export function questionsFor(versions: Version[], year: number, applications: Application[] = []) {
  const used = new Set(applications.map(item => item.version_id));
  const relevant = versions.filter(item => item.season_year === year && (item.published_at || used.has(item.id)))
    .sort((a, b) => Date.parse(b.published_at ?? b.created_at) - Date.parse(a.published_at ?? a.created_at));
  const seen = new Map<string, Step>();
  for (const version of relevant) {
    for (const step of [...version.config.steps, ...version.config.contact]) {
      if (!isInfo(step) && !(step.role && stored.has(step.role)) && !seen.has(step.id)) seen.set(step.id, step);
    }
  }
  return [...seen.values()];
}

function answerText(app: Application, step: Step, versions: Version[]) {
  const value = app.answers[step.id];
  if (value == null || value === '') return '';
  const config = versions.find(item => item.id === app.version_id)?.config;
  const original = config && [...config.steps, ...config.contact].find(item => item.id === step.id);
  return config && original ? displayValue(original, value, config, 'da') : Array.isArray(value) ? value.join(', ') : String(value);
}

/** One row per application with fixed columns followed by one column per question. */
export function downloadAnswers(filename: string, applications: Application[], versions: Version[], year: number) {
  const questions = questionsFor(versions, year, applications);
  const headers = ['Reference', 'Navn', 'E-mail', 'Telefon', 'Fødselsdato', 'Alder ved festivalstart', 'Ventelistegruppe', 'Status',
    'Kvittering', 'Gruppe', 'Sprog', 'Modtaget', ...questions.map(step => say(step.title, 'da') || step.id)];
  exportCsv(filename, headers, applications.map(app => [
    app.reference, app.full_name, app.email, app.phone ?? '', app.birth_date ? calendarDate(app.birth_date) : '',
    app.age_at_festival ?? app.age, categoryLabel[app.category], statusLabel[app.status], outcomeLabel[app.outcome],
    app.original_group_name ?? '', app.language === 'da' ? 'Dansk' : 'Engelsk', date(app.created_at),
    ...questions.map(step => answerText(app, step, versions)),
  ]));
}

export const fileSafe = (text: string) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'ansoger';
