import { calendarDate } from '../api';
import { say, type Availability as ListState, type FormConfig, type Outcome } from '../../supabase/functions/_shared/form.ts';

export type Availability = { minor: ListState; adult: ListState };

const ages = [['minor', 'Under 18'], ['adult', '18 år og derover']] as const;
const lists = [['open', 'åben'], ['full', 'fuld']] as const;

/** The four receipts as a grid: age on the festival's first day down the side, an open or full waiting list across. */
export function ReceiptMatrix({ config, selected, onSelect, availability, festivalDate, compact = false }: {
  config: FormConfig; selected?: Outcome; onSelect: (outcome: Outcome) => void; availability?: Availability; festivalDate?: string; compact?: boolean;
}) {
  return <div className={'receipt-matrix' + (compact ? ' is-compact' : '')}>
    <p className="receipt-rule">Ansøgeren ser én af fire kvitteringer. Den vælges ud fra alderen på festivalens første dag
      {festivalDate ? ' (' + calendarDate(festivalDate) + ')' : ''} og om ventelisten for aldersgruppen er åben eller fuld.</p>
    {compact ? <div className="receipt-groups">{ages.map(([age, ageLabel]) => <section key={age}>
      <h4>{ageLabel}{availability && <small>Venteliste lige nu: {availability[age] === 'open' ? 'åben' : 'fuld'}</small>}</h4>
      {lists.map(([list, listLabel]) => {
        const outcome = (age + '_' + list) as Outcome;
        const now = availability?.[age] === list;
        const heading = say(config.completion[outcome].title, 'da') || 'Uden overskrift';
        return <button key={list} type="button" className={'receipt-cell is-row' + (now ? ' is-now' : '')} aria-pressed={selected === outcome}
          aria-label={ageLabel + ', venteliste ' + listLabel + ': ' + heading + (now ? ' (vises nu)' : '')} onClick={() => onSelect(outcome)}>
          <span className="receipt-list">Venteliste {listLabel}</span><strong>{heading}</strong>{now && <span className="receipt-now">Vises nu</span>}
        </button>;
      })}
    </section>)}</div> : <table>
      <thead><tr><td /><th scope="col">Venteliste åben</th><th scope="col">Venteliste fuld</th></tr></thead>
      <tbody>{ages.map(([age, ageLabel]) => <tr key={age}>
        <th scope="row">{ageLabel}{availability && <small>Lige nu: {availability[age] === 'open' ? 'åben' : 'fuld'}</small>}</th>
        {lists.map(([list, listLabel]) => {
          const outcome = (age + '_' + list) as Outcome;
          const now = availability?.[age] === list;
          const heading = say(config.completion[outcome].title, 'da') || 'Uden overskrift';
          return <td key={list}>
            <button type="button" className={'receipt-cell' + (now ? ' is-now' : '')} aria-pressed={selected === outcome}
              aria-label={ageLabel + ', venteliste ' + listLabel + ': ' + heading + (now ? ' (vises nu)' : '')} onClick={() => onSelect(outcome)}>
              <strong>{heading}</strong>{now && <span className="receipt-now">Vises nu</span>}
            </button>
          </td>;
        })}
      </tr>)}</tbody>
    </table>}
    <a className="text-link receipt-link" href="#/admin/waiting">Åbn eller luk ventelisterne under Ventelister</a>
  </div>;
}

/** One line that says when the chosen receipt is shown. */
export function ReceiptRule({ outcome }: { outcome: Outcome }) {
  const [age, list] = outcome.split('_');
  return <p className="receipt-when">Vises til ansøgere <strong>{age === 'minor' ? 'under 18 år' : 'på 18 år eller derover'}</strong>, når ventelisten er <strong>{list === 'open' ? 'åben' : 'fuld'}</strong>.</p>;
}
