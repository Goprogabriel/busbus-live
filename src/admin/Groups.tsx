import { db } from './db';
import { useState } from 'react';
import { ArrowRight, ChevronDown, Download, GitMerge, Search, Users } from 'lucide-react';
import { exportCsv, unwrap, type Group } from '../api';
import { Dialog, Empty, Notice, useAction, useQuery } from './ui';

export default function Groups({ year, revision, refresh }: { year: number; revision: number; refresh: () => void }) {
  const [query, setQuery] = useState('');
  const [only, setOnly] = useState('all');
  const [selected, setSelected] = useState<Group>();
  const [notes, setNotes] = useState('');
  const [merge, setMerge] = useState('');
  const action = useAction(refresh);
  const { data, error, loading } = useQuery(async () => unwrap(await db.rpc('busbuds_group_report', { selected_year: year })) as Group[], [year, revision]);
  const groups = data?.filter(group => group.name.toLowerCase().includes(query.trim().toLowerCase()) && (only === 'all' || (only === 'minors' ? group.minors > 0 : group.count > 1))) ?? [];
  return <>
    <div className="page-heading"><div><h1>Grupper</h1><p>Se hvem der søger sammen, og hvor tæt svarene kommer.</p></div>
      <button className="button secondary" disabled={!groups.length} onClick={() => exportCsv('busbuds-grupper-' + year + '.csv',
        ['Gruppe', 'Ansøgere', 'Under 18', '18+', 'Med erfaring', 'Uoplyst', 'Korteste interval (min)', 'Par inden for 1 time'],
        groups.map(item => [item.name, item.count, item.minors, item.count - item.minors, item.experienced, item.unknown_experience, item.fastest_minutes, item.within_hour]))}>
        <Download size={17} />Eksportér CSV</button></div>
    {!selected && action.feedback()}
    {error && <Notice error>{error}</Notice>}
    <section className="panel">
      <div className="toolbar"><label className="search-field"><Search size={16} /><input type="search" aria-label="Søg grupper" placeholder="Søg grupper…" value={query} onChange={event => setQuery(event.target.value)} /></label>
        <select aria-label="Filtrér grupper" value={only} onChange={event => setOnly(event.target.value)}><option value="all">Alle grupper</option><option value="minors">Med ansøgere under 18</option><option value="multiple">Mere end én ansøger</option></select></div>
      {!groups.length ? <Empty title={loading ? 'Henter grupper…' : 'Ingen grupper fundet'}>{query || only !== 'all' ? 'Prøv at ændre søgningen eller filteret.' : undefined}</Empty> :
        <div className="table-scroll"><table className="responsive-table groups-table" role="table" aria-label="Grupper">
          <thead role="rowgroup"><tr role="row"><th role="columnheader">Gruppe</th><th role="columnheader">Ansøgere</th><th role="columnheader">Frivilligerfaring</th><th role="columnheader">Korteste interval</th><th role="columnheader">Par inden for 1 time</th></tr></thead>
          <tbody role="rowgroup">{groups.map(item => <tr role="row" key={item.id}>
            <td role="cell" className="name-cell"><button className="text-link" onClick={() => { setSelected(item); setNotes(item.notes); setMerge(''); }}><Users size={16} aria-hidden />{item.name}<ArrowRight size={15} aria-hidden /></button></td>
            <td role="cell"><span className="mobile-cell-label">Ansøgere</span><div><strong>{item.count} i alt</strong><small>{item.minors} under 18 · {item.count - item.minors} på 18+</small></div></td>
            <td role="cell"><span className="mobile-cell-label">Erfaring</span><div>{item.experienced} med · {item.count - item.experienced - item.unknown_experience} uden{item.unknown_experience ? ' · ' + item.unknown_experience + ' uoplyst' : ''}</div></td>
            <td role="cell"><span className="mobile-cell-label">Korteste interval</span><div>{item.fastest_minutes === null ? '—' : item.fastest_minutes.toLocaleString('da-DK') + ' min.'}</div></td>
            <td role="cell"><span className="mobile-cell-label">Par inden for 1 time</span><div>{item.within_hour}</div></td>
          </tr>)}</tbody>
        </table><div className="pagination" role="status">{groups.length} {groups.length === 1 ? 'gruppe' : 'grupper'}</div></div>}
    </section>
    {selected && <Dialog title={selected.name} close={() => setSelected(undefined)}>
      <div className="admin-form">
        <a className="button primary" href={'#/admin/applications?group=' + encodeURIComponent(selected.id)} onClick={() => setSelected(undefined)}>Se ansøgninger ({selected.count}) <ArrowRight size={16} /></a>
        <label>Interne gruppenoter<textarea rows={4} maxLength={12000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
        <button className="button secondary" disabled={action.busy || notes === selected.notes} onClick={async () => {
          const updated = await action.run(async () => {
            unwrap(await db.from('busbuds_groups').update({ notes }).eq('id', selected.id)); return { ...selected, notes };
          }, 'Noterne er gemt.');
          if (updated) setSelected(updated);
        }}>Gem noter</button>
        <details className="admin-disclosure" onToggle={event => { if (!event.currentTarget.open) setMerge(''); }}>
        <summary><GitMerge size={17} aria-hidden />Flet med en anden gruppe <ChevronDown size={16} aria-hidden /></summary>
        <div className="admin-form"><label>Flyt ansøgerne til<select value={merge} onChange={event => setMerge(event.target.value)}>
          <option value="">Vælg en anden gruppe</option>{data?.filter(item => item.id !== selected.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {merge && <p>Eksisterende og nye ansøgere med dette gruppenavn placeres i den valgte gruppe. Det oprindelige navn bevares i deres svar.</p>}
        <button className="button primary" disabled={!merge || action.busy} onClick={async () => {
          const result = await action.run(async () => { unwrap(await db.rpc('busbuds_merge_groups', { source_id: selected.id, target_id: merge })); return true; }, 'Grupperne er flettet.');
          if (result) setSelected(undefined);
        }}>Bekræft fletning</button></div>
        </details>
        {action.feedback()}
      </div>
    </Dialog>}
  </>;
}
