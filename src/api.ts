import type { Answers, Availability, Category, FormConfig, Language, Outcome } from '../supabase/functions/_shared/form.ts';

export const supabaseUrl = (import.meta.env.VITE_SUPABASE_URL || 'https://ueiayippphyvkmshpyxi.supabase.co')
  .trim().replace(/\/rest\/v1\/?$/, '').replace(/\/$/, '');
export const supabaseKey = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_dX-237yCudo50HiWqYb9eA_htgfIqFD').trim();

export interface PublicSession {
  token: string;
  config: FormConfig;
  year: number;
  festivalDate?: string;
  siteKey: string;
  challenge?: string;
  receipt?: Submission;
}
export interface Submission {
  reference: string;
  outcome: Outcome;
}
export interface Version {
  id: string;
  season_year: number;
  config: FormConfig;
  revision: number;
  published_at: string | null;
  archived_at?: string | null;
  created_at: string;
  updated_at: string;
}
export interface Site {
  live_version: string | null;
  accepting: boolean;
  session_hours: number;
  retention_days: number;
}
export interface Season {
  year: number;
  starts_on: string | null;
  minor: Availability;
  adult: Availability;
}
export const statuses = ['new', 'review', 'waitlisted', 'accepted', 'rejected', 'withdrawn', 'archived'] as const;
export type Status = typeof statuses[number];
export interface Application {
  id: string;
  reference: string;
  season_year: number;
  version_id: string;
  full_name: string;
  email: string;
  phone: string | null;
  age: number;
  birth_date: string | null;
  age_today: number | null;
  age_at_festival: number | null;
  festival_starts_on: string | null;
  category: Category;
  availability: Availability;
  outcome: Outcome;
  is_group: boolean;
  original_group_name: string | null;
  group_id: string | null;
  experienced: boolean | null;
  status: Status;
  language: Language;
  answers: Answers;
  created_at: string;
  updated_at: string;
}
export interface Group {
  id: string;
  season_year: number;
  name: string;
  notes: string;
  count: number;
  minors: number;
  experienced: number;
  unknown_experience: number;
  fastest_minutes: number | null;
  within_hour: number;
}
export interface Note { id: string; body: string; created_at: string }
export interface History { id: string; old_status: Status | null; new_status: Status; created_at: string }
export const statusLabel: Record<Status, string> = {
  new: 'Ny', review: 'Under behandling', waitlisted: 'Venteliste', accepted: 'Optaget',
  rejected: 'Afvist', withdrawn: 'Trukket tilbage', archived: 'Arkiveret',
};
export const availabilityLabel = { open: 'Åben', full: 'Fuld' };
export const categoryLabel = { minor: 'Under 18', adult: '18 år og derover' };
export const outcomeLabel: Record<Outcome, string> = {
  minor_open: 'Under 18 · Åben', minor_full: 'Under 18 · Fuld', adult_open: '18+ · Åben', adult_full: '18+ · Fuld',
};
export const calendarDate = (value: string, locale = 'da-DK') =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(value + 'T00:00:00Z'));

export const date = (value: string) => new Intl.DateTimeFormat('da-DK', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Copenhagen' }).format(new Date(value));

export class ApplyError extends Error {
  code: string;
  constructor(code: string) {
    super(code);
    this.code = code;
  }
}
async function edge<T>(body: object): Promise<T> {
  const response = await fetch(supabaseUrl + '/functions/v1/apply', {
    method: 'POST',
    headers: { apikey: supabaseKey, 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (!response.ok) throw new ApplyError(result.code || 'unavailable');
  return result as T;
}

export const startApplication = (token?: string) => edge<PublicSession | { config?: FormConfig; closed: true }>({ action: 'start', token });
export const submitApplication = (data: { token: string; festivalDate?: string; answers: Answers; language: Language; acknowledgement: boolean; proof: string }) =>
  edge<Submission>({ action: 'submit', ...data });

export function unwrap<T>(result: { data: T; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data;
}

export function exportCsv(filename: string, headers: string[], rows: unknown[][]) {
  function cell(value: unknown) {
    let text = value == null ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value);
    if (/^(?:\s*[=+\-@]|[\t\r\n])/.test(text)) text = "'" + text;
    return '"' + text.replaceAll('"', '""') + '"';
  }
  const csv = '\ufeff' + [headers, ...rows].map(row => row.map(cell).join(';')).join('\r\n');
  download(filename, csv, 'text/csv;charset=utf-8');
}

export function download(filename: string, content: string, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
