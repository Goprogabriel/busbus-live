import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check, ChevronDown, ExternalLink, LogOut, Menu, Plus } from 'lucide-react';
import { Brand } from '../PublicForm';

export type Page = { id: string; name: string };
export type Section = { id: string; name: string; pages: Page[] };
export type YearInfo = { year: number; status: string; live?: boolean; unsaved?: boolean };

export const sections: Section[] = [
  { id: 'overview', name: 'Overblik', pages: [{ id: 'overview', name: 'Overblik' }] },
  { id: 'people', name: 'Ansøgere', pages: [
    { id: 'applications', name: 'Ansøgninger' }, { id: 'answers', name: 'Svar' }, { id: 'groups', name: 'Grupper' }, { id: 'waiting', name: 'Ventelister' },
  ] },
  { id: 'form', name: 'Formular', pages: [{ id: 'builder', name: 'Opbygning' }, { id: 'completion', name: 'Kvitteringer' }] },
  { id: 'settings', name: 'Indstillinger', pages: [{ id: 'settings', name: 'Indstillinger' }] },
];
export const pages = sections.flatMap(section => section.pages);
export const sectionOf = (page: string) => sections.find(section => section.pages.some(item => item.id === page)) ?? sections[0];

/** Popover that closes on outside click and Escape, and returns focus to its button. */
function Popover({ label, button, className, children }: {
  label: string; button: (open: boolean) => ReactNode; className?: string; children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    root.current?.querySelector<HTMLElement>('[role="menu"] [aria-checked="true"], [role="menu"] [role^="menuitem"]')?.focus();
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);
  const close = () => { setOpen(false); trigger.current?.focus(); };
  function keys(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); close(); return; }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const items = [...root.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]') ?? []];
    if (!items.length) return;
    event.preventDefault();
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? items.length - 1
      : (at + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length;
    items[next].focus();
  }
  return <div className={'popover ' + (className ?? '') + (open ? ' is-open' : '')} ref={root} onKeyDown={keys}>
    <button ref={trigger} type="button" className="popover-trigger" aria-haspopup="menu" aria-expanded={open} aria-label={label}
      onClick={() => setOpen(!open)}>{button(open)}</button>
    {open && <div className="popover-panel" role="menu" aria-label={label}>{children(close)}</div>}
  </div>;
}

export function YearMenu({ current, years, onSelect, onCreate }: {
  current: number; years: YearInfo[]; onSelect: (year: number) => void; onCreate: () => void;
}) {
  return <Popover className="year-menu" label={'Festivalår ' + current} button={() => <>
    <span className="year-menu-label">Festivalår</span><strong>{current}</strong><ChevronDown size={15} aria-hidden />
  </>}>{close => <>
    <p className="popover-heading">Skift festivalår</p>
    {years.map(item => <button key={item.year} type="button" role="menuitemradio" aria-checked={item.year === current}
      onClick={() => { close(); if (item.year !== current) onSelect(item.year); }}>
      <span className="year-row"><strong>{item.year}</strong><small>{item.status}</small></span>
      {item.live && <span className="year-live">På forsiden</span>}
      {item.year === current && <Check size={16} aria-hidden />}
    </button>)}
    <hr />
    <button type="button" role="menuitem" className="year-create" onClick={() => { close(); onCreate(); }}>
      <Plus size={16} aria-hidden />Opret nyt festivalår
    </button>
    <p className="popover-note">Hvert festivalår har sin egen formular og sine egne ansøgninger.</p>
  </>}</Popover>;
}

function AccountMenu({ email, signOut }: { email: string; signOut: () => void }) {
  return <Popover className="account-menu" label="Konto" button={() => <span className="avatar" aria-hidden>{email.slice(0, 2).toUpperCase() || 'BB'}</span>}>
    {close => <>
      <p className="popover-heading" title={email}>{email}</p>
      <a role="menuitem" href="./" target="_blank" rel="noreferrer" onClick={close}><ExternalLink size={16} aria-hidden />Åbn ansøgningsformularen</a>
      <button type="button" role="menuitem" onClick={signOut}><LogOut size={16} aria-hidden />Log ud</button>
    </>}
  </Popover>;
}

export function AdminHeader({ page, email, year, onMenu, signOut }: {
  page: string; email: string; year: ReactNode; onMenu: () => void; signOut: () => void;
}) {
  const active = sectionOf(page);
  return <header className="admin-header">
    <div className="admin-header-inner">
      <button className="icon-btn mobile-menu" type="button" aria-label="Åbn navigation" aria-haspopup="dialog" onClick={onMenu}><Menu size={22} /></button>
      <a href="#/admin" className="header-brand" aria-label="Busbuds overblik"><Brand /></a>
      <nav className="top-nav" aria-label="Administration">
        {sections.map(section => <a key={section.id} href={'#/admin/' + section.pages[0].id} aria-current={section.id === active.id ? 'page' : undefined}>
          {section.name}</a>)}
      </nav>
      <div className="header-tools">
        {year}
        <AccountMenu email={email} signOut={signOut} />
      </div>
    </div>
  </header>;
}

export function SubNav({ page }: { page: string }) {
  const section = sectionOf(page);
  if (section.pages.length < 2) return null;
  return <nav className="sub-nav" aria-label="Undersider">
    {section.pages.map(item => <a key={item.id} href={'#/admin/' + item.id} aria-current={item.id === page ? 'page' : undefined}>{item.name}</a>)}
  </nav>;
}

export function DrawerNavigation({ page, close }: { page: string; close: () => void }) {
  return <nav className="admin-nav" aria-label="Administration">{sections.map(section => <div className="nav-section" key={section.id}>
    {section.pages.length > 1 && <p>{section.name}</p>}
    {section.pages.map(item => <a key={item.id} href={'#/admin/' + item.id} aria-current={item.id === page ? 'page' : undefined} onClick={close}>{item.name}</a>)}
  </div>)}</nav>;
}
