import { db } from './db';
import { useState } from 'react';
import { Download, ExternalLink, GitMerge, Search, Users } from 'lucide-react';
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
      {!groups.length ? <Empty title={loading ? 'Henter grupper…' : 'Ingen grupper fundet'} /> :
        <div className="table-scroll"><table>
          <thead><tr><th>Gruppe</th><th>Ansøgere</th><th>Under 18</th><th>18+</th><th>Erfaring</th><th>Korteste interval</th><th>Par inden for 1 time</th></tr></thead>
          <tbody>{groups.map(item => <tr key={item.id}>
            <td><button className="text-link" onClick={() => { setSelected(item); setNotes(item.notes); setMerge(''); }}><Users size={16} />{item.name}</button></td>
            <td>{item.count}</td><td>{item.minors}</td><td>{item.count - item.minors}</td>
            <td>{item.experienced} med · {item.count - item.experienced - item.unknown_experience} uden{item.unknown_experience ? ' · ' + item.unknown_experience + ' uoplyst' : ''}</td>
            <td>{item.fastest_minutes === null ? '—' : item.fastest_minutes.toLocaleString('da-DK') + ' min.'}</td><td>{item.within_hour}</td>
          </tr>)}</tbody>
        </table></div>}
    </section>
    {selected && <Dialog title={selected.name} close={() => setSelected(undefined)}>
      <div className="admin-form">
        <a className="button secondary" href={'#/admin/applications?group=' + encodeURIComponent(selected.id)} onClick={() => setSelected(undefined)}><ExternalLink size={16} />Vis {selected.count} ansøgere</a>
        <label>Interne gruppenoter<textarea rows={4} maxLength={12000} value={notes} onChange={event => setNotes(event.target.value)} /></label>
        <button className="button secondary" disabled={action.busy || notes === selected.notes} onClick={async () => {
          const updated = await action.run(async () => {
            unwrap(await db.from('busbuds_groups').update({ notes }).eq('id', selected.id)); return { ...selected, notes };
          }, 'Noterne er gemt.');
          if (updated) setSelected(updated);
        }}>Gem noter</button>
        <label>Flet gruppe ind i<select value={merge} onChange={event => setMerge(event.target.value)}>
          <option value="">Vælg en anden gruppe</option>{data?.filter(item => item.id !== selected.id).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        {merge && <p>Eksisterende og nye ansøgere med dette gruppenavn placeres i den valgte gruppe. Det oprindelige navn bevares i deres svar.</p>}
        <button className="button primary" disabled={!merge || action.busy} onClick={async () => {
          const result = await action.run(async () => { unwrap(await db.rpc('busbuds_merge_groups', { source_id: selected.id, target_id: merge })); return true; }, 'Grupperne er flettet.');
          if (result) setSelected(undefined);
        }}><GitMerge size={16} />Bekræft fletning</button>
        {action.feedback()}
      </div>
    </Dialog>}
  </>;
}
