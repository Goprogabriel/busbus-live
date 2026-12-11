import { CheckCircle2, ClipboardCheck, Flag, GripVertical, UserRound, X } from 'lucide-react';
import { useCallback, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { isChoice, isInfo, say, type Condition, type FormConfig, type Outcome, type Step, type Value } from '../../supabase/functions/_shared/form.ts';
import { StepTypeIcon } from './BuilderPicker';
import { describeRule, typeNames } from './BuilderFields';
import { ReceiptMatrix, type Availability } from './BuilderReceipts';

type Point = { x: number; y: number };
type Line = { key: string; d: string; kind: 'next' | 'rule' | 'return'; mid?: Point; label?: string; remove?: { target: string; index: number; text: string } };

const answered = (rule: Condition) => (rule.op === 'eq' || rule.op === 'includes') && rule.value !== undefined && rule.value !== '';
const portKey = (rule: Condition) => rule.source + '|' + (answered(rule) ? String(rule.value) : 'any');
const curve = (a: Point, b: Point) => {
  const bend = Math.max(36, Math.abs(b.x - a.x) * .45);
  return `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`;
};
const title = (step: Step) => step.title.da || (isInfo(step) ? 'Ny informationsside' : 'Nyt spørgsmål');

/** The form as a horizontal map. Steps can be dragged to a new place, and arrows dragged from an answer to a later step. */
export function FlowMap({ config, selected, onSelect, editable = false, onMove, onChangeStep, availability, festivalDate }: {
  config: FormConfig; selected: string; onSelect: (id: string) => void; editable?: boolean;
  onMove?: (source: string, destination: string) => void; onChangeStep?: (id: string, patch: Partial<Step>) => void;
  availability?: Availability; festivalDate?: string;
}) {
  const inner = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLDivElement>(null);
  const cards = useRef(new Map<string, HTMLElement>());
  const ports = useRef(new Map<string, HTMLElement>());
  const [lines, setLines] = useState<Line[]>([]);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [link, setLink] = useState<{ from: Step; value?: Value; start: Point; end: Point; over?: string } | null>(null);
  const [drag, setDrag] = useState<{ id: string; over?: string } | null>(null);
  const [tick, setTick] = useState(0);
  const steps = config.steps;
  const all = [...steps, ...config.contact];
  const index = (id?: string) => steps.findIndex(step => step.id === id);
  const branchCount = steps.filter(step => step.conditions.length).length;

  const card = (id: string) => (node: HTMLElement | null) => { if (node) cards.current.set(id, node); else cards.current.delete(id); };
  const port = (key: string) => (node: HTMLElement | null) => { if (node) ports.current.set(key, node); else ports.current.delete(key); };
  const box = useCallback((node: Element) => {
    const rect = node.getBoundingClientRect();
    const base = inner.current!.getBoundingClientRect();
    return { x: rect.left - base.left, y: rect.top - base.top, w: rect.width, h: rect.height };
  }, []);

  useLayoutEffect(() => {
    if (!inner.current) return;
    const observer = new ResizeObserver(() => setTick(value => value + 1));
    observer.observe(inner.current);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    if (!inner.current) return;
    const edge = (id: string, side: 'left' | 'right') => {
      const node = cards.current.get(id)?.querySelector('.fm-card');
      if (!node) return;
      const b = box(node);
      return { x: side === 'left' ? b.x : b.x + b.w, y: b.y + 30 };
    };
    const next: Line[] = [];
    const sequence = ['welcome', ...steps.filter(step => !step.conditions.length).map(step => step.id), 'contact', 'review', 'endings'];
    for (let position = 0; position < sequence.length - 1; position++) {
      const a = edge(sequence[position], 'right'); const b = edge(sequence[position + 1], 'left');
      if (a && b) next.push({ key: 'next-' + sequence[position], kind: 'next', d: curve(a, b) });
    }
    for (const step of steps) {
      step.conditions.forEach((rule, position) => {
        const from = ports.current.get(portKey(rule)) ?? ports.current.get(rule.source + '|any');
        const target = edge(step.id, 'left');
        if (!from || !target) return;
        const b = box(from);
        const start = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
        const text = describeRule(rule, all, config);
        next.push({
          key: 'rule-' + step.id + '-' + position, kind: 'rule', d: curve(start, target),
          mid: { x: (start.x + target.x) / 2, y: (start.y + target.y) / 2 },
          label: answered(rule) ? undefined : text.verb + (text.value ? ' ' + text.value : ''),
          remove: { target: step.id, index: position, text: 'Hvis “' + text.name + '” ' + text.verb + (text.value ? ' ' + text.value : '') + ' → vis “' + title(step) + '”' },
        });
      });
      if (step.conditions.length) {
        const after = steps.slice(steps.indexOf(step) + 1).find(item => !item.conditions.length);
        const a = edge(step.id, 'right'); const b = edge(after?.id ?? 'contact', 'left');
        if (a && b) next.push({ key: 'return-' + step.id, kind: 'return', d: curve(a, b) });
      }
    }
    setLines(next);
    setSize({ width: inner.current.scrollWidth, height: inner.current.scrollHeight });
    // The geometry is read from the DOM; config and tick say when it changed.
  }, [config, tick, box]);

  function relative(event: { clientX: number; clientY: number }) {
    const base = inner.current!.getBoundingClientRect();
    return { x: event.clientX - base.left, y: event.clientY - base.top };
  }
  function scrollNear(event: { clientX: number }) {
    const view = canvas.current?.getBoundingClientRect();
    if (!view || !canvas.current) return;
    if (event.clientX < view.left + 48) canvas.current.scrollLeft -= 16;
    else if (event.clientX > view.right - 48) canvas.current.scrollLeft += 16;
  }
  const stepAt = (event: { clientX: number; clientY: number }) =>
    document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-flow-step]')?.dataset.flowStep;
  const canLink = (from: Step, target?: string) => Boolean(target) && index(target) > index(from.id);

  function connect(from: Step, value: Value | undefined, targetId: string) {
    const target = steps.find(item => item.id === targetId);
    if (!target || !onChangeStep || !canLink(from, targetId)) return;
    const rule: Condition = value === undefined ? { source: from.id, op: 'not_empty' } : { source: from.id, op: from.type === 'multiple' ? 'includes' : 'eq', value };
    if (target.conditions.some(item => portKey(item) === portKey(rule))) return;
    const sameSource = target.conditions.some(item => item.source === from.id);
    onChangeStep(target.id, { conditions: [...target.conditions, rule], mode: sameSource ? 'or' : target.mode });
  }

  function startLink(event: ReactPointerEvent, from: Step, value?: Value) {
    if (!editable || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const b = box(event.currentTarget);
    const start = { x: b.x + b.w / 2, y: b.y + b.h / 2 };
    setLink({ from, value, start, end: start });
  }
  function moveLink(event: ReactPointerEvent) {
    if (!link) return;
    scrollNear(event);
    const over = stepAt(event);
    setLink({ ...link, end: relative(event), over: canLink(link.from, over) ? over : undefined });
  }
  function endLink(event: ReactPointerEvent) {
    if (!link) return;
    const target = stepAt(event);
    const moved = Math.hypot(link.end.x - link.start.x, link.end.y - link.start.y) > 8;
    if (moved && target) connect(link.from, link.value, target);
    else if (!moved) onSelect(link.from.id);
    setLink(null);
  }

  function startDrag(event: ReactPointerEvent, id: string) {
    if (!editable || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ id });
  }
  function moveDrag(event: ReactPointerEvent) {
    if (!drag) return;
    scrollNear(event);
    const over = stepAt(event);
    setDrag({ ...drag, over: over && over !== drag.id ? over : undefined });
  }
  function endDrag() {
    if (drag?.over) onMove?.(drag.id, drag.over);
    setDrag(null);
  }
  function keyMove(event: KeyboardEvent, step: Step) {
    const position = index(step.id);
    const neighbour = event.key === 'ArrowLeft' ? steps[position - 1] : event.key === 'ArrowRight' ? steps[position + 1] : undefined;
    if (!neighbour) return;
    event.preventDefault();
    onMove?.(step.id, neighbour.id);
    requestAnimationFrame(() => cards.current.get(step.id)?.querySelector<HTMLElement>('.fm-grip')?.focus());
  }

  function answers(step: Step): { value?: Value; label: string }[] {
    if (isInfo(step)) return [];
    const options: { value?: Value; label: string }[] = step.type === 'yesno' ? [{ value: true, label: config.copy.yes.da || 'Ja' }, { value: false, label: config.copy.no.da || 'Nej' }]
      : isChoice(step.type) ? step.options.map((option, position) => ({ value: option.id, label: option.label.da || 'Svarmulighed ' + (position + 1) })) : [];
    return [...options, { label: options.length ? 'Uanset svar' : 'Når det er besvaret' }];
  }

  const dropSide = (id: string) => drag?.over === id ? (index(drag.id) < index(id) ? ' drop-after' : ' drop-before') : '';
  const linkState = (id: string) => link ? (link.over === id ? ' can-link is-over' : canLink(link.from, id) ? ' can-link' : ' no-link') : '';

  function stepCard(step: Step) {
    const opens = (value?: Value) => steps.some(item => item.conditions.some(rule => rule.source === step.id &&
      (value === undefined ? !answered(rule) : answered(rule) && rule.value === value)));
    return <li key={step.id} data-flow-step={step.id} ref={card(step.id)}
      className={'fm-column' + (step.conditions.length ? ' is-branch' : '') + (drag?.id === step.id ? ' is-dragging' : '') + dropSide(step.id) + linkState(step.id)}>
      <div className={'fm-card' + (selected === step.id ? ' is-selected' : '') + (isInfo(step) ? ' is-info' : '')}>
        <div className="fm-card-head">
          {editable && <button type="button" className="fm-grip" aria-label={'Flyt “' + title(step) + '” · brug piletasterne'}
            onPointerDown={event => startDrag(event, step.id)} onPointerMove={moveDrag} onPointerUp={endDrag} onPointerCancel={() => setDrag(null)}
            onKeyDown={event => keyMove(event, step)}><GripVertical size={15} aria-hidden /></button>}
          <span className="fm-number">{index(step.id) + 1}</span>
          <span className="fm-meta"><StepTypeIcon type={step.type} size={12} />{typeNames[step.type]}</span>
        </div>
        <button type="button" className="fm-title" aria-pressed={selected === step.id} onClick={() => onSelect(step.id)}>{title(step)}</button>
        {step.conditions.length > 0 && <p className="fm-when">Vises kun, hvis {step.conditions.map((rule, position) => {
          const text = describeRule(rule, all, config);
          return (position ? (step.mode === 'and' ? ' og ' : ' eller ') : '') + '“' + text.name + '” ' + text.verb + (text.value ? ' ' + text.value : '');
        }).join('')}</p>}
        {answers(step).length > 0 && <ul className="fm-ports">{answers(step).map(answer => {
          const key = step.id + '|' + (answer.value === undefined ? 'any' : String(answer.value));
          return <li key={key} className={(answer.value === undefined ? 'is-any' : '') + (opens(answer.value) ? ' is-branch' : '')}>
            <span>{answer.label}</span>
            <button type="button" ref={port(key)} className="fm-port" disabled={!editable}
              aria-label={'Træk til et senere trin for at vise det, når svaret er “' + answer.label + '”'}
              onPointerDown={event => startLink(event, step, answer.value)} onPointerMove={moveLink} onPointerUp={endLink} onPointerCancel={() => setLink(null)} />
          </li>;
        })}</ul>}
      </div>
    </li>;
  }

  function fixed(id: string, icon: ReactNode, label: string, heading: string, children?: ReactNode) {
    return <li className="fm-column is-fixed" ref={card(id)} key={id}>
      <div className={'fm-card' + (selected === id ? ' is-selected' : '')}>
        <div className="fm-card-head"><span className="fm-number is-icon">{icon}</span><span className="fm-meta">{label}</span></div>
        <button type="button" className="fm-title" aria-pressed={selected === id} onClick={() => onSelect(id)}>{heading}</button>
        {children}
      </div>
    </li>;
  }

  return <div className="flow-map">
    <div className="fm-summary">
      <p><strong>{steps.filter(step => !isInfo(step)).length}</strong> spørgsmål<span aria-hidden>·</span><strong>{branchCount}</strong> {branchCount === 1 ? 'trin med betingelse' : 'trin med betingelser'}</p>
      {editable ? <ul className="fm-help">
        <li><GripVertical size={13} aria-hidden />Træk i håndtaget for at flytte et trin</li>
        <li><span className="fm-port-sample" aria-hidden />Træk fra et svar hen på et senere trin for kun at vise det ved det svar</li>
        <li><X size={13} aria-hidden />Klik på krydset på en pil for at fjerne reglen</li>
      </ul> : <p className="fm-help-text">Udgivne formularer kan ikke ændres her. Redigér som kladde for at flytte trin og pile.</p>}
    </div>
    <div className="fm-canvas" ref={canvas}>
      <div className="fm-inner" ref={inner}>
        <svg className="fm-lines" width={size.width} height={size.height} aria-hidden>
          <defs>
            <marker id="fm-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" /></marker>
            <marker id="fm-arrow-rule" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" /></marker>
          </defs>
          {lines.map(line => <path key={line.key} d={line.d} className={'fm-line is-' + line.kind} markerEnd={line.kind === 'rule' ? 'url(#fm-arrow-rule)' : 'url(#fm-arrow)'} />)}
          {link && <path d={curve(link.start, link.end)} className="fm-line is-rule is-drawing" markerEnd="url(#fm-arrow-rule)" />}
        </svg>
        <ol className="fm-row">
          {fixed('welcome', <Flag size={14} aria-hidden />, 'Velkomst', say(config.copy.welcomeTitle, 'da'))}
          {steps.map(stepCard)}
          {fixed('contact', <UserRound size={14} aria-hidden />, 'Kontaktoplysninger', say(config.copy.contactTitle, 'da'),
            <ul className="fm-chips">{config.contact.map(item => <li key={item.id}>{item.title.da || typeNames[item.type]}</li>)}</ul>)}
          {fixed('review', <ClipboardCheck size={14} aria-hidden />, 'Gennemgang', say(config.copy.reviewTitle, 'da'))}
          <li className="fm-column is-endings" ref={card('endings')}>
            <div className="fm-card fm-receipts">
              <div className="fm-card-head"><span className="fm-number is-icon"><CheckCircle2 size={14} aria-hidden /></span><span className="fm-meta">Kvittering efter indsendelse</span></div>
              <ReceiptMatrix config={config} availability={availability} festivalDate={festivalDate} compact
                selected={selected.startsWith('receipt:') ? selected.slice(8) as Outcome : undefined} onSelect={outcome => onSelect('receipt:' + outcome)} />
            </div>
          </li>
        </ol>
        {lines.filter(line => line.remove || line.label).map(line => <div key={'x-' + line.key} className="fm-line-tools" style={{ left: line.mid!.x, top: line.mid!.y }}>
          {line.label && <span className="fm-line-label">{line.label}</span>}
          {editable && line.remove && <button type="button" className="fm-unlink" aria-label={'Fjern regel: ' + line.remove.text} title={'Fjern regel: ' + line.remove.text}
            onClick={() => {
              const target = steps.find(item => item.id === line.remove!.target);
              if (target) onChangeStep?.(target.id, { conditions: target.conditions.filter((_, position) => position !== line.remove!.index) });
            }}><X size={12} aria-hidden /></button>}
        </div>)}
      </div>
    </div>
  </div>;
}
