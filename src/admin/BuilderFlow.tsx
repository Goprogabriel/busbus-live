import { CheckCircle2, ClipboardCheck, Flag, GitBranch, UserRound } from 'lucide-react';
import type { ReactNode } from 'react';
import { outcomeLabel } from '../api';
import { isChoice, isInfo, outcomes, say, type Condition, type FormConfig, type Outcome, type Step, type Value } from '../../supabase/functions/_shared/form.ts';
import { StepTypeIcon } from './BuilderPicker';
import { describeRule, typeNames } from './BuilderFields';

type Block = { kind: 'step'; step: Step } | { kind: 'branch'; mode: Step['mode']; conditions: Condition[]; steps: Step[] };

/** Group the steps into the main path and branches of consecutive steps that share the same rule. */
function blocks(steps: Step[]): Block[] {
  const result: Block[] = [];
  for (const step of steps) {
    if (!step.conditions.length) { result.push({ kind: 'step', step }); continue; }
    const last = result.at(-1);
    const signature = JSON.stringify([step.mode, step.conditions]);
    if (last?.kind === 'branch' && JSON.stringify([last.mode, last.conditions]) === signature) last.steps.push(step);
    else result.push({ kind: 'branch', mode: step.mode, conditions: step.conditions, steps: [step] });
  }
  return result;
}

function Answers({ step, config, all, numberOf }: { step: Step; config: FormConfig; all: Step[]; numberOf: (step: Step) => string }) {
  const targets = (value: Value) => all.filter(item => item.conditions.some(rule => rule.source === step.id && rule.value === value && (rule.op === 'eq' || rule.op === 'includes')));
  const choices = step.type === 'yesno' ? [{ id: true as Value, label: config.copy.yes.da }, { id: false as Value, label: config.copy.no.da }]
    : isChoice(step.type) ? step.options.map(option => ({ id: option.id as Value, label: option.label.da || '…' })) : [];
  if (!choices.length) return null;
  const paths = choices.map(choice => ({ ...choice, shows: targets(choice.id) })).filter(choice => choice.shows.length);
  return <>
    <ul className="fm-answers">{choices.map(choice => <li key={String(choice.id)} className={targets(choice.id).length ? 'is-branch' : undefined}>
      {targets(choice.id).length > 0 && <GitBranch size={12} aria-hidden />}{choice.label}
    </li>)}</ul>
    {paths.length > 0 && <ul className="fm-paths">{paths.map(path => <li key={String(path.id)}>
      <span>Hvis <b>{path.label}</b></span><span aria-hidden>→</span>
      <span>vis {path.shows.map(item => numberOf(item) + ' ' + (item.title.da || typeNames[item.type])).join(', ')}</span>
    </li>)}<li className="is-else"><span>Ellers</span><span aria-hidden>→</span><span>spring {paths.length === 1 ? 'det' : 'dem'} over</span></li></ul>}
  </>;
}

function Node({ id, number, icon, title, meta, selected, onSelect, info, children }: {
  id: string; number?: ReactNode; icon: ReactNode; title: string; meta: string; selected: boolean; onSelect: (id: string) => void; info?: boolean; children?: ReactNode;
}) {
  return <button type="button" className={'fm-node' + (selected ? ' is-selected' : '') + (info ? ' is-info' : '')} aria-pressed={selected} onClick={() => onSelect(id)}>
    <span className="fm-number">{number ?? icon}</span>
    <span className="fm-body">
      <span className="fm-meta">{number !== undefined && icon}{meta}</span>
      <strong>{title}</strong>
      {children}
    </span>
  </button>;
}

export function FlowMap({ config, selected, onSelect }: { config: FormConfig; selected: string; onSelect: (id: string) => void }) {
  const all = [...config.steps, ...config.contact];
  const number = (step: Step) => config.steps.indexOf(step) + 1;
  const groups = blocks(config.steps);
  const branchCount = groups.filter(block => block.kind === 'branch').length;
  const questions = config.steps.filter(step => !isInfo(step)).length;
  const step = (item: Step) => <Node key={item.id} id={item.id} number={number(item)} info={isInfo(item)} icon={<StepTypeIcon type={item.type} size={13} />}
    title={say(item.title, 'da') || (isInfo(item) ? 'Ny informationsside' : 'Nyt spørgsmål')}
    meta={typeNames[item.type] + (!isInfo(item) && item.required ? ' · Skal besvares' : '')}
    selected={selected === item.id} onSelect={onSelect}><Answers step={item} config={config} all={all}
      numberOf={target => config.contact.includes(target) ? 'K' + (config.contact.indexOf(target) + 1) : String(number(target))} /></Node>;
  return <div className="flow-map">
    <div className="fm-summary">
      <p><strong>{questions}</strong> spørgsmål<span aria-hidden>·</span><strong>{branchCount}</strong> {branchCount === 1 ? 'forgrening' : 'forgreninger'}<span aria-hidden>·</span><strong>{config.contact.length}</strong> kontaktfelter</p>
      <p className="fm-legend"><span className="fm-legend-branch"><GitBranch size={12} aria-hidden />Svar, der åbner en forgrening</span>Klik på et trin for at redigere det.</p>
    </div>
    <ol className="fm-track">
      <li className="fm-row"><Node id="welcome" icon={<Flag size={14} aria-hidden />} title={say(config.copy.welcomeTitle, 'da')} meta="Velkomst"
        selected={selected === 'welcome'} onSelect={onSelect} /></li>
      {groups.map((block, index) => block.kind === 'step' ? <li className="fm-row" key={block.step.id}>{step(block.step)}</li> :
        <li className="fm-row fm-fork" key={'branch-' + index}>
          <div className="fm-branch">
            <p className="fm-condition"><GitBranch size={14} aria-hidden /><span>
              {block.conditions.map((rule, position) => {
                const text = describeRule(rule, all, config);
                return <span key={position}>{position === 0 ? 'Hvis svaret på ' : block.mode === 'and' ? ' og svaret på ' : ' eller svaret på '}“{text.name}” {text.verb}{text.value && <> <b>{text.value}</b></>}{position === block.conditions.length - 1 && ':'}</span>;
              })}
            </span></p>
            {block.steps.map(step)}
            <p className="fm-skip">Alle andre springer {block.steps.length === 1 ? 'trinnet' : 'trinnene'} over og fortsætter til {(() => {
              const next = groups.slice(index + 1).find(item => item.kind === 'step');
              return next?.kind === 'step' ? '“' + (next.step.title.da || typeNames[next.step.type]) + '”' : 'kontaktoplysninger';
            })()}</p>
          </div>
        </li>)}
      <li className="fm-row"><Node id="contact" icon={<UserRound size={14} aria-hidden />} title={say(config.copy.contactTitle, 'da')} meta="Kontaktoplysninger"
        selected={selected === 'contact' || config.contact.some(item => item.id === selected)} onSelect={onSelect}>
        <ul className="fm-answers">{config.contact.map(item => <li key={item.id}>{item.title.da || typeNames[item.type]}{item.conditions.length > 0 && ' (betinget)'}</li>)}</ul>
      </Node></li>
      <li className="fm-row"><Node id="review" icon={<ClipboardCheck size={14} aria-hidden />} title={say(config.copy.reviewTitle, 'da')} meta="Gennemgang og samtykke"
        selected={selected === 'review'} onSelect={onSelect} /></li>
      <li className="fm-row fm-endings">
        <p className="fm-condition"><GitBranch size={14} aria-hidden /><span>Kvitteringen vælges ud fra alderen ved festivalstart, og om ventelisten er åben eller fuld</span></p>
        <div className="fm-ending-grid">{outcomes.map((outcome: Outcome) => <Node key={outcome} id={'receipt:' + outcome} icon={<CheckCircle2 size={14} aria-hidden />}
          title={say(config.completion[outcome].title, 'da')} meta={outcomeLabel[outcome]} selected={selected === 'receipt:' + outcome} onSelect={onSelect} />)}</div>
      </li>
    </ol>
  </div>;
}
