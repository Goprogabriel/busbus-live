import { useState } from 'react';
import { FormExperience } from './PublicForm';
import { example } from './example';
import { getOutcome } from '../supabase/functions/_shared/form.ts';

export default function Demo() {
  const [full, setFull] = useState(false);
  return <>
    <aside className="demo-banner"><div className="apply-frame demo-banner-inner">
      <strong>Testformular / Demo form</strong><span>Brug fiktive svar. Intet gemmes. / Use fictional answers. Nothing is saved.</span>
      <label><input type="checkbox" checked={full} onChange={event => setFull(event.target.checked)} /> Fuld venteliste / Full waiting list</label>
    </div></aside>
    <FormExperience config={example} year={2027} onSubmit={async answers => ({
      reference: 'BB-DEMO', outcome: getOutcome(Number(answers.age), { minor: full ? 'full' : 'open', adult: full ? 'full' : 'open' }),
    })} />
  </>;
}
