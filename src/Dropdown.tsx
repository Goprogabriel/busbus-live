import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { Check, ChevronDown } from 'lucide-react';

export type DropdownOption = { value: string; label: string; hint?: string; disabled?: boolean };

/** A select-only combobox with a styled list. Keyboard: arrows, Home/End, Enter/Space, Escape and type-ahead. */
export function Dropdown({ label, value, options, placeholder = 'Vælg', onChange, invalid, describedBy, className, id }: {
  label: string; value: string; options: DropdownOption[]; placeholder?: string; onChange: (value: string) => void;
  invalid?: boolean; describedBy?: string; className?: string; id?: string;
}) {
  const auto = useId();
  const listId = (id ?? auto) + '-list';
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const typed = useRef({ text: '', at: 0 });
  const selectedIndex = options.findIndex(option => option.value === value);
  const selected = options[selectedIndex];

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);
  useEffect(() => {
    if (open && active >= 0) list.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [open, active]);

  const enabled = (index: number) => index >= 0 && index < options.length && !options[index].disabled;
  const step = (from: number, delta: number) => {
    let index = from;
    for (let guard = 0; guard < options.length; guard++) {
      index = Math.min(options.length - 1, Math.max(0, index + delta));
      if (enabled(index)) return index;
      if (index === 0 || index === options.length - 1) break;
    }
    return from;
  };
  const show = () => { setActive(selectedIndex >= 0 ? selectedIndex : step(-1, 1)); setOpen(true); };
  const choose = (index: number) => {
    if (!enabled(index)) return;
    onChange(options[index].value);
    setOpen(false);
  };
  function keyDown(event: KeyboardEvent) {
    const key = event.key;
    if (!open && ['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(key)) { event.preventDefault(); show(); return; }
    if (!open) return;
    if (key === 'Escape' || key === 'Tab') { if (key === 'Escape') event.preventDefault(); setOpen(false); return; }
    if (key === 'ArrowDown') { event.preventDefault(); setActive(current => step(current, 1)); }
    else if (key === 'ArrowUp') { event.preventDefault(); setActive(current => step(current, -1)); }
    else if (key === 'Home') { event.preventDefault(); setActive(step(-1, 1)); }
    else if (key === 'End') { event.preventDefault(); setActive(step(options.length, -1)); }
    else if (key === 'Enter' || key === ' ') { event.preventDefault(); choose(active); }
    else if (key.length === 1) {
      const now = Date.now();
      typed.current = { text: (now - typed.current.at < 700 ? typed.current.text : '') + key.toLowerCase(), at: now };
      const found = options.findIndex(option => !option.disabled && option.label.toLowerCase().startsWith(typed.current.text));
      if (found >= 0) setActive(found);
    }
  }

  return <div className={'dropdown' + (open ? ' is-open' : '') + (className ? ' ' + className : '')} ref={root}>
    <button type="button" id={id} role="combobox" aria-label={label} aria-haspopup="listbox" aria-expanded={open} aria-controls={listId}
      aria-activedescendant={open && active >= 0 ? listId + '-' + active : undefined} aria-invalid={invalid || undefined} aria-describedby={describedBy}
      className="dropdown-button" onClick={() => open ? setOpen(false) : show()} onKeyDown={keyDown}>
      <span className={selected ? 'dropdown-value' : 'dropdown-placeholder'}>{selected?.label ?? placeholder}</span>
      <ChevronDown size={17} aria-hidden />
    </button>
    <ul className="dropdown-list" role="listbox" id={listId} aria-label={label} ref={list} hidden={!open}>
      {options.map((option, index) => <li key={option.value} id={listId + '-' + index} role="option" aria-selected={option.value === value}
        aria-disabled={option.disabled || undefined} className={index === active ? 'is-active' : undefined}
        onPointerMove={() => { if (!option.disabled && active !== index) setActive(index); }}
        onPointerDown={event => event.preventDefault()} onClick={() => choose(index)}>
        <span>{option.label}{option.hint && <small>{option.hint}</small>}</span>
        {option.value === value && <Check size={16} aria-hidden />}
      </li>)}
    </ul>
  </div>;
}
