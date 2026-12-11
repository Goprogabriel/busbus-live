import { useState } from 'react';
import { AlignLeft, CalendarDays, CheckSquare, ChevronDown, CircleDot, Hash, Info, List, Mail, Phone, Search, SlidersHorizontal, Star, TextCursorInput, ToggleLeft, Type } from 'lucide-react';
import { type FieldType } from '../../supabase/functions/_shared/form.ts';
import { typeNames } from './BuilderFields';
import { Dialog } from './ui';

const icons = {
  text: TextCursorInput, long: AlignLeft, email: Mail, phone: Phone, age: Hash, birthdate: CalendarDays, date: CalendarDays,
  number: Hash, single: CircleDot, multiple: List, yesno: ToggleLeft, select: ChevronDown, search: Search,
  slider: SlidersHorizontal, rating: Star, checkbox: CheckSquare, consent: CheckSquare, info: Info, section: Type,
};

const groups: { label: string; types: FieldType[] }[] = [
  { label: 'Mest brugte', types: ['text', 'long', 'yesno', 'single', 'multiple', 'info'] },
  { label: 'Kontakt og dato', types: ['email', 'phone', 'birthdate', 'date'] },
  { label: 'Flere typer', types: ['select', 'search', 'checkbox', 'consent', 'number', 'slider', 'rating', 'section'] },
];

export function StepTypeIcon({ type, size = 17 }: { type: FieldType; size?: number }) {
  const Icon = icons[type];
  return <Icon size={size} aria-hidden />;
}

export function ContentPicker({ contact, position, select, close }: {
  contact: boolean; position: string; select: (type: FieldType) => void; close: () => void;
}) {
  const [query, setQuery] = useState('');
  const search = query.trim().toLowerCase();
  const matching = groups
    .map(group => ({ ...group, types: group.types.filter(type =>
      (!contact || (type !== 'info' && type !== 'section')) && typeNames[type].toLowerCase().includes(search)) }))
    .filter(group => group.types.length > 0);
  return <Dialog title={contact ? 'Tilføj kontaktfelt' : 'Tilføj indhold'} className="content-picker" close={close}>
    <p>{position}</p>
    <label className="picker-search"><Search size={18} aria-hidden /><input type="search" aria-label="Søg efter trintype" value={query} placeholder="Søg efter trintype…" onChange={event => setQuery(event.target.value)} /></label>
    {!matching.length && <p role="status">Ingen typer matcher din søgning.</p>}
    {matching.map(group => <section key={group.label}>
      <h3>{group.label}</h3>
      <div className="picker-options">{group.types.map(type => <button key={type} type="button" onClick={() => select(type)}>
        <span><StepTypeIcon type={type} /></span>{typeNames[type]}
      </button>)}</div>
    </section>)}
  </Dialog>;
}
