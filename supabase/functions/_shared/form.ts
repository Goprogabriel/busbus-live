export type Language = 'da' | 'en';
export type Copy = Record<Language, string>;
export type Value = string | number | boolean | string[];
export type Answers = Record<string, Value>;

export const types = ['text', 'long', 'email', 'phone', 'number', 'age', 'birthdate', 'date', 'single', 'multiple', 'yesno', 'select', 'search', 'slider', 'rating', 'checkbox', 'consent', 'info', 'section'] as const;
export type FieldType = typeof types[number];
export const operators = ['eq', 'neq', 'gt', 'lt', 'contains', 'not_contains', 'empty', 'not_empty', 'includes'] as const;
export type Operator = typeof operators[number];
export const roles = ['age', 'participation', 'group', 'experience', 'name', 'email', 'phone'] as const;
export type Role = typeof roles[number];
export type Category = 'minor' | 'adult';
export type Availability = 'open' | 'full';
export const outcomes = ['minor_open', 'minor_full', 'adult_open', 'adult_full'] as const;
export type Outcome = typeof outcomes[number];

export interface Condition { source: string; op: Operator; value?: Value }
export interface Option { id: string; label: Copy }
export interface Step {
  id: string;
  type: FieldType;
  title: Copy;
  description: Copy;
  placeholder: Copy;
  help: Copy;
  required: boolean;
  options: Option[];
  mode: 'and' | 'or';
  conditions: Condition[];
  role?: Role;
  default?: Value;
  min?: number;
  max?: number;
  increment?: number;
  auto?: boolean;
  filter?: boolean;
  button?: Copy;
}
export interface Completion {
  title: Copy;
  description: Copy;
  extra: Copy;
  next: Copy;
  contact: Copy;
  linkLabel: Copy;
  link: string;
  icon: 'check' | 'clock' | 'heart';
}

export const copyKeys = ['brand', 'eyebrow', 'welcomeTitle', 'welcomeDescription', 'start', 'next', 'back', 'contactTitle', 'contactIntro', 'reviewTitle', 'reviewIntro', 'privacy', 'acknowledge', 'submit', 'closedTitle', 'closedDescription', 'reference', 'edit', 'step', 'yes', 'no', 'choose', 'requiredError', 'invalidError', 'submitError', 'expiredError', 'limitedError', 'pending', 'language', 'loading', 'loadError', 'retry', 'humanCheck', 'optional'] as const;
export type CopyKey = typeof copyKeys[number];

export interface FormConfig {
  copy: Record<CopyKey, Copy>;
  steps: Step[];
  contact: Step[];
  completion: Record<Outcome, Completion>;
}

export const bilingual = (da = '', en = ''): Copy => ({ da, en });
export const say = (copy: Copy, language: Language) => copy[language] || copy.da || copy.en;
export const isInfo = (step: Step) => step.type === 'info' || step.type === 'section';
export const isChoice = (type: FieldType) => ['single', 'multiple', 'select', 'search'].includes(type);
export const isNumeric = (type: FieldType) => ['age', 'number', 'slider', 'rating'].includes(type);
export const isBoolean = (type: FieldType) => ['yesno', 'checkbox', 'consent'].includes(type);

export function safeLink(value: string) {
  try {
    const url = new URL(value);
    return ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : '';
  } catch {
    return '';
  }
}

export function makeStep(id: string, type: FieldType = 'text', title = bilingual()): Step {
  return { id, type, title, description: bilingual(), placeholder: bilingual(), help: bilingual(), required: false, options: [], mode: 'and', conditions: [] };
}

function isEmpty(value: unknown) {
  return value == null || value === '' || (Array.isArray(value) && value.length === 0);
}

export function matches(condition: Condition, answer?: Value): boolean {
  const { op, value } = condition;
  const contains = () => typeof value === 'string' && (Array.isArray(answer)
    ? answer.includes(value)
    : typeof answer === 'string' && answer.toLowerCase().includes(value.toLowerCase()));
  switch (op) {
    case 'empty': return isEmpty(answer);
    case 'not_empty': return !isEmpty(answer);
    case 'eq': return answer === value;
    case 'neq': return !isEmpty(answer) && answer !== value;
    case 'gt': return typeof answer === 'number' && typeof value === 'number' && answer > value;
    case 'lt': return typeof answer === 'number' && typeof value === 'number' && answer < value;
    case 'contains': return contains();
    case 'not_contains': return !isEmpty(answer) && !contains();
    case 'includes': return Array.isArray(answer) && typeof value === 'string' && answer.includes(value);
  }
}

const copenhagenCalendar = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Copenhagen', year: 'numeric', month: '2-digit', day: '2-digit',
});

export const copenhagenDate = (time = new Date()) => copenhagenCalendar.format(time);

export function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value;
}

export function ageOn(birthDate: string, onDate: string): number | undefined {
  if (!isCalendarDate(birthDate) || !isCalendarDate(onDate) || birthDate > onDate) return;
  return Number(onDate.slice(0, 4)) - Number(birthDate.slice(0, 4)) -
    Number(onDate.slice(5) < birthDate.slice(5));
}

export const birthDateTitle = bilingual('Hvornår er du født?', 'What is your date of birth?');
export const birthDateHelp = bilingual('Vi beregner din alder på festivalens første dag.', 'We calculate your age on the first day of the festival.');

export function withBirthDates(config: FormConfig): FormConfig {
  const convert = (step: Step): Step => step.role === 'age' && step.type === 'age' ? {
    ...step, type: 'birthdate', title: birthDateTitle, help: birthDateHelp, placeholder: bilingual(),
    default: undefined, auto: false, filter: false,
  } : step;
  return { ...config, steps: config.steps.map(convert), contact: config.contact.map(convert) };
}

export function fieldError(step: Step, value: unknown, festivalDate?: string, today?: string): 'requiredError' | 'invalidError' | undefined {
  if (isInfo(step)) return;
  if (isEmpty(value)) return step.required ? 'requiredError' : undefined;
  if (step.type === 'birthdate') {
    if (!isCalendarDate(value)) return 'invalidError';
    const currentDate = today ?? copenhagenDate();
    const currentAge = ageOn(value, currentDate);
    const festivalAge = ageOn(value, festivalDate ?? currentDate);
    if (currentAge === undefined || currentAge > 120 || festivalAge === undefined || festivalAge > 120 ||
      festivalAge < (step.min ?? 0) || festivalAge > (step.max ?? 120)) return 'invalidError';
    return;
  }
  if (isBoolean(step.type)) {
    if (typeof value !== 'boolean') return 'invalidError';
    return step.required && step.type !== 'yesno' && !value ? 'requiredError' : undefined;
  }
  if (isNumeric(step.type)) {
    const min = step.type === 'age' ? Math.max(0, step.min ?? 0) : step.min ?? (step.type === 'rating' ? 1 : step.type === 'slider' ? 0 : -1e9);
    const max = step.type === 'age' ? Math.min(120, step.max ?? 120) : step.max ?? (step.type === 'rating' ? 5 : step.type === 'slider' ? 100 : 1e9);
    if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) return 'invalidError';
    if ((step.type === 'age' || step.type === 'rating') && !Number.isInteger(value)) return 'invalidError';
    if (step.type === 'slider') {
      const units = (value - min) / (step.increment ?? 1);
      if (Math.abs(units - Math.round(units)) > 1e-8) return 'invalidError';
    }
    return;
  }
  if (isChoice(step.type)) {
    const validOption = (item: unknown) => step.options.some(option => option.id === item);
    if (step.type === 'multiple') {
      if (!Array.isArray(value) || !value.every(validOption) || new Set(value).size !== value.length
        || value.length < (step.min ?? 0) || value.length > (step.max ?? step.options.length)) return 'invalidError';
    } else if (!validOption(value)) return 'invalidError';
    return;
  }
  if (typeof value !== 'string') return 'invalidError';
  const text = value.trim();
  if (!text) return step.required ? 'requiredError' : undefined;
  if (text.includes('\u0000') || text.length < (step.min ?? 0) || text.length > (step.max ?? (step.type === 'long' ? 4000 : 254))) return 'invalidError';
  if (step.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text)) return 'invalidError';
  if (step.type === 'phone' && (!/^\+?[\d\s().-]+$/.test(text) || !/^\d{7,15}$/.test(text.replace(/\D/g, '')))) return 'invalidError';
  if (step.type === 'date' && !isCalendarDate(text)) return 'invalidError';
}

export function resolve(config: FormConfig, raw: Record<string, unknown>, defaults = false, festivalDate?: string, today = copenhagenDate()) {
  const answers: Answers = Object.create(null);
  const ruleValues: Answers = Object.create(null);
  const fields: Partial<Record<Role, Value>> = {};
  const errors: Record<string, 'invalidError' | 'requiredError'> = Object.create(null);
  const visible: Step[] = [];
  for (const step of [...config.steps, ...config.contact]) {
    const compare = (condition: Condition) => matches(condition, ruleValues[condition.source]);
    if (step.conditions.length && !(step.mode === 'and' ? step.conditions.every(compare) : step.conditions.some(compare))) continue;
    visible.push(step);
    if (isInfo(step)) continue;
    const input = Object.hasOwn(raw, step.id) ? raw[step.id] : defaults ? step.default : undefined;
    const value = typeof input === 'string' ? input.trim() : input;
    const error = fieldError(step, value, festivalDate, today);
    if (error) errors[step.id] = error;
    if (error || isEmpty(value)) continue;
    answers[step.id] = value as Value;
    const derived = step.type === 'birthdate' ? ageOn(value as string, festivalDate ?? today)! : value as Value;
    ruleValues[step.id] = derived;
    if (step.role) fields[step.role] = derived;
  }
  return { answers, visible, fields, errors };
}

export function configIssues(config: FormConfig): string[] {
  const errors: string[] = [];
  const labels = (value: Copy) => value.da.trim().length > 0 && value.en.trim().length > 0;
  const seen = new Set<string>();
  const rolesSeen = new Set<Role>();
  const roleType: Record<Role, FieldType> = { age: 'age', participation: 'yesno', group: 'text', experience: 'yesno', name: 'text', email: 'email', phone: 'phone' };
  const idPattern = /^[a-z0-9][a-z0-9_-]{0,79}$/;
  if (!config.steps.length || config.steps.length > 100 || config.contact.length > 15) errors.push('Formularen skal have 1–100 trin og højst 15 kontaktfelter.');
  for (const step of [...config.steps, ...config.contact]) {
    const label = step.title.da || step.id;
    if (!labels(step.title)) errors.push(label + ' skal have en dansk og en engelsk titel.');
    if (!idPattern.test(step.id) || seen.has(step.id) || step.conditions.some(rule => !seen.has(rule.source))) errors.push(label + ' skal have sit eget id og må kun bruge regler fra tidligere trin.');
    seen.add(step.id);
    if (isChoice(step.type) && (!step.options.length || step.options.length > 30 || new Set(step.options.map(option => option.id)).size !== step.options.length || step.options.some(option => !idPattern.test(option.id) || !labels(option.label)))) errors.push(label + ' skal have 1–30 forskellige valgmuligheder med begge oversættelser.');
    if ([step.min, step.max, step.increment].some(value => value != null && !Number.isFinite(value)) || (step.min != null && step.max != null && step.min > step.max) || (step.increment != null && step.increment <= 0)) errors.push(label + ' har ugyldige grænser.');
    if (step.type === 'rating' && (!Number.isInteger(step.min ?? 1) || !Number.isInteger(step.max ?? 5) || (step.max ?? 5) - (step.min ?? 1) > 20 || (step.max ?? 5) < (step.min ?? 1))) errors.push(label + ' skal have en heltalsskala med højst 21 værdier.');
    if (step.default != null && (step.type === 'birthdate' || fieldError(step, step.default))) errors.push(label + ' har en ugyldig standardværdi.');
    if (step.type === 'consent' && step.default === true) errors.push(label + ' må ikke have et forudvalgt samtykke.');
    if (step.role) {
      if (rolesSeen.has(step.role) || (step.type !== roleType[step.role] && !(step.role === 'age' && step.type === 'birthdate'))) errors.push(label + ' har et ugyldigt eller dobbelt datafelt.');
      rolesSeen.add(step.role);
      if (['age', 'name', 'email'].includes(step.role) && (!step.required || step.conditions.length)) errors.push(label + ' skal altid vises og være påkrævet.');
      if (['name', 'email', 'phone'].includes(step.role) && !config.contact.includes(step)) errors.push(label + ' hører til under kontaktfelter.');
    }
  }
  for (const role of ['age', 'name', 'email'] as const) {
    if (!rolesSeen.has(role)) errors.push('Det obligatoriske datafelt mangler: ' + role);
  }
  for (const key of copyKeys) {
    if (!labels(config.copy[key])) errors.push('Begge oversættelser mangler eller er ufuldstændige for ' + key + '.');
  }
  for (const outcome of outcomes) {
    const screen = config.completion[outcome];
    if (!labels(screen.title) || !labels(screen.description)) errors.push(outcome + ' skal have en titel og beskrivelse på begge sprog.');
    if (screen.link && (!safeLink(screen.link) || !labels(screen.linkLabel))) errors.push(outcome + ' har et ugyldigt link eller mangler knapteksten.');
  }
  return errors;
}

export const ageCategory = (age: number): Category => age < 18 ? 'minor' : 'adult';
export const getOutcome = (age: number, availability: Record<Category, Availability>): Outcome => {
  const category = ageCategory(age);
  return `${category}_${availability[category]}`;
};
