import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ageCategory, configIssues, fieldError, getOutcome, matches, resolve, safeLink } from '../supabase/functions/_shared/form.ts';
import { example, typeDemo } from '../src/example.ts';

const contact = { 'full-name': 'Example Volunteer', email: 'fictional@example.invalid' };
const individual = { age: 17, participation: false, experience: false, ...contact };

test('all four outcomes and exact age boundary', () => {
  assert.equal(ageCategory(17), 'minor');
  assert.equal(ageCategory(18), 'adult');
  assert.equal(getOutcome(17, { minor: 'open', adult: 'full' }), 'minor_open');
  assert.equal(getOutcome(18, { minor: 'open', adult: 'full' }), 'adult_full');
  assert.equal(getOutcome(17, { minor: 'full', adult: 'open' }), 'minor_full');
  assert.equal(getOutcome(18, { minor: 'full', adult: 'open' }), 'adult_open');
});

test('both starter configurations are valid and available in two languages', () => {
  assert.deepEqual(configIssues(example), []);
  assert.deepEqual(configIssues(typeDemo), []);
  assert.notEqual(example.copy.start.da, example.copy.start.en);
});

test('only visible branch answers are validated or saved', () => {
  const hidden = resolve(example, { ...individual, 'group-name': 'Hidden', 'experience-details': 'Hidden' });
  assert.equal(hidden.fields.group, undefined);
  assert.equal(hidden.answers['experience-details'], undefined);
  assert.equal(hidden.errors['group-name'], undefined);
  const groupPath = resolve(example, { ...individual, participation: true });
  assert.equal(groupPath.errors['group-name'], 'requiredError');
  assert.ok(groupPath.visible.some(item => item.id === 'group-name'));
  assert.equal(resolve(example, { ...individual, participation: true, 'group-name': ' Test Crew ' }).fields.group, 'Test Crew');
  const changed = resolve(example, { ...groupPath.answers, participation: false });
  assert.equal(changed.visible.some(item => item.id === 'group-name'), false);
});

test('server validation rejects invalid age, email, phone and slider values', () => {
  const malformed = resolve(example, { ...individual, age: 17.5, email: 'wrong', phone: '123' });
  assert.equal(malformed.errors.age, 'invalidError');
  assert.equal(malformed.errors.email, 'invalidError');
  assert.equal(malformed.errors.phone, 'invalidError');
  const slider = typeDemo.steps.find(step => step.type === 'slider')!;
  assert.equal(fieldError({ ...slider, min: 0, max: 10, increment: 2 }, 9), 'invalidError');
  assert.equal(fieldError({ ...slider, min: 0, max: 10, increment: 2 }, 8), undefined);
  assert.equal(fieldError(typeDemo.steps.find(step => step.type === 'date')!, '2027-02-29'), 'invalidError');
});

test('AND/OR logic and comparisons preserve false and zero', () => {
  const form = structuredClone(example);
  const info = form.steps.at(-1)!;
  info.conditions = [{ source: 'age', op: 'gt', value: 17 }, { source: 'experience', op: 'eq', value: true }];
  assert.equal(resolve(form, { ...individual, age: 18 }).visible.includes(info), false);
  info.mode = 'or';
  assert.equal(resolve(form, { ...individual, age: 18 }).visible.includes(info), true);
  assert.equal(matches({ source: 'x', op: 'empty' }, false), false);
  assert.equal(matches({ source: 'x', op: 'lt', value: 1 }, 0), true);
  assert.equal(matches({ source: 'x', op: 'includes', value: 'late' }, ['early', 'late']), true);
  assert.equal(matches({ source: 'x', op: 'not_contains', value: 'a' }, 'BBB'), true);
});

test('unsafe links and publishing with invalid translations or branching are rejected', () => {
  assert.equal(safeLink('javascript:alert(1)'), '');
  const invalid = structuredClone(example);
  invalid.steps[0].conditions = [{ source: 'participation', op: 'eq', value: true }];
  invalid.steps[0].title.en = '';
  assert.ok(configIssues(invalid).length >= 3);
});
