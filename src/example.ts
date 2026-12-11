import { bilingual as t, birthDateHelp, birthDateTitle, makeStep, outcomes, type Completion, type FormConfig, type Step } from '../supabase/functions/_shared/form.ts';

export const exampleFestivalDate = '2027-06-26';

const question = (id: string, type: Step['type'], da: string, en: string, extra: Partial<Step> = {}): Step => ({
  ...makeStep(id, type, t(da, en)), ...extra,
});

export const example: FormConfig = {
  copy: {
    brand: t('Busbuds', 'Busbuds'),
    eyebrow: t('Frivillig på Roskilde Festival', 'Volunteer at Roskilde Festival'),
    welcomeTitle: t('Skal du med på holdet?', 'Want to join the crew?'),
    welcomeDescription: t('Søg om at blive frivillig med Busbuds på Roskilde Festival. Du kan søge alene eller sammen med andre.', 'Apply to volunteer with Busbuds at Roskilde Festival. You can apply on your own or as part of a group.'),
    start: t('Start ansøgning', 'Start application'),
    next: t('Fortsæt', 'Continue'),
    back: t('Tilbage', 'Back'),
    contactTitle: t('Hvordan får vi fat i dig?', 'How can we reach you?'),
    contactIntro: t('Vi bruger dine kontaktoplysninger til at følge op på din ansøgning.', 'We use your contact details to follow up on your application.'),
    reviewTitle: t('Tjek din ansøgning', 'Review your application'),
    reviewIntro: t('Se dine svar igennem, inden du sender.', 'Check your answers before you submit.'),
    privacy: t('Busbuds bruger dine oplysninger til at behandle din ansøgning og kontakte dig om frivilligarbejde. Administratorerne har adgang til din ansøgning.', 'Busbuds uses your information to process your application and contact you about volunteering. Administrators can access your application.'),
    acknowledge: t('Jeg har læst, hvordan mine oplysninger bruges.', 'I have read how my information is used.'),
    submit: t('Send ansøgning', 'Submit application'),
    closedTitle: t('Ansøgningen er lukket', 'Applications are closed'),
    closedDescription: t('Der er lukket for nye ansøgninger lige nu.', 'We are currently closed for new applications.'),
    reference: t('Din ansøgningsreference', 'Your application reference'),
    edit: t('Ret svar', 'Edit answer'),
    step: t('Trin', 'Step'),
    yes: t('Ja', 'Yes'),
    no: t('Nej', 'No'),
    choose: t('Vælg en mulighed', 'Choose an option'),
    requiredError: t('Udfyld feltet for at fortsætte.', 'Complete this field to continue.'),
    invalidError: t('Tjek formatet eller værdien i dit svar.', 'Check the format or value of your answer.'),
    submitError: t('Vi kunne ikke bekræfte modtagelsen. Prøv at sende igen.', 'We could not confirm receipt. Try submitting again.'),
    expiredError: t('Din formular er udløbet. Genindlæs siden for at starte på den aktuelle version.', 'This form has expired. Reload the page to start on the current version.'),
    limitedError: t('Vent et øjeblik, og prøv igen.', 'Wait a moment and try again.'),
    pending: t('Sender din ansøgning…', 'Submitting your application…'),
    language: t('Sprog', 'Language'),
    loading: t('Henter ansøgningen…', 'Loading the application…'),
    loadError: t('Ansøgningen kunne ikke hentes.', 'The application could not be loaded.'),
    retry: t('Prøv igen', 'Try again'),
    humanCheck: t('Gennemfør sikkerhedskontrollen for at sende.', 'Complete the security check to submit.'),
    optional: t('Valgfrit', 'Optional'),
  },
  steps: [
    question('age', 'birthdate', birthDateTitle.da, birthDateTitle.en, {
      role: 'age', min: 0, max: 120, required: true, help: birthDateHelp,
    }),
    question('participation', 'yesno', 'Søger du sammen med andre?', 'Are you applying as a group?', {
      role: 'participation', required: true, filter: true, auto: true,
      description: t('Alle i gruppen udfylder deres egen ansøgning.', 'Each person in the group fills in their own application.'),
    }),
    question('group-name', 'text', 'Hvad hedder jeres gruppe?', 'What is your group called?', {
      role: 'group', required: true, max: 120, conditions: [{ source: 'participation', op: 'eq', value: true }],
      help: t('Brug samme gruppenavn som de andre i gruppen.', 'Use the same group name as the other members.'),
    }),
    question('experience', 'yesno', 'Har du været frivillig før?', 'Have you volunteered before?', {
      role: 'experience', required: true, filter: true, auto: true,
    }),
    question('experience-details', 'long', 'Fortæl lidt om din erfaring', 'Tell us about your experience', {
      max: 800, conditions: [{ source: 'experience', op: 'eq', value: true }],
    }),
    question('availability-info', 'info', 'Din ansøgning giver os et overblik', 'Your application helps us plan', {
      description: t('Vi bruger dine svar til at sammensætte holdet. Du får besked fra Busbuds om næste skridt.', 'We use your answers to put together the crew. Busbuds will be in touch about next steps.'),
    }),
  ],
  contact: [
    question('full-name', 'text', 'Fulde navn', 'Full name', { role: 'name', required: true, max: 180 }),
    question('email', 'email', 'E-mail', 'Email', { role: 'email', required: true }),
    question('phone', 'phone', 'Telefonnummer', 'Phone number', { role: 'phone', max: 40 }),
  ],
  completion: Object.fromEntries(outcomes.map(outcome => {
    const full = outcome.endsWith('_full');
    const minor = outcome.startsWith('minor');
    return [outcome, {
      title: full ? t('Du er skrevet op', 'You’re on the list') : t('Tak for din ansøgning!', 'Thanks for applying!'),
      description: full
        ? (minor ? t('Ventelisten for ansøgere under 18 er fuld. Vi har modtaget din ansøgning.', 'The under-18 waiting list is full. We’ve received your application.')
          : t('Ventelisten for ansøgere på 18 år og derover er fuld. Vi har modtaget din ansøgning.', 'The 18+ waiting list is full. We’ve received your application.'))
        : t('Vi har modtaget din ansøgning til Busbuds.', 'We’ve received your application to Busbuds.'),
      extra: t(),
      next: full ? t('Vi kontakter dig, hvis der bliver en plads.', 'We’ll contact you if a place becomes available.')
        : t('Vi kontakter dig om næste skridt.', 'We’ll be in touch about next steps.'),
      contact: t(), linkLabel: t(), link: '', icon: full ? 'clock' : 'check',
    } satisfies Completion];
  })) as Record<typeof outcomes[number], Completion>,
};

export const typeDemo: FormConfig = {
  ...example,
  steps: [...example.steps,
    ...([
      ['section', 'Flere spørgsmål', 'More questions'],
      ['text', 'Hvad vil du helst hjælpe med?', 'What would you like to help with?'],
      ['email', 'Anden e-mail', 'Alternative email'],
      ['phone', 'Andet nummer', 'Alternative phone'],
      ['number', 'Hvor mange vagter ønsker du?', 'How many shifts would you like?'],
      ['date', 'Hvornår kan du tidligst starte?', 'What’s the earliest date you can start?'],
      ['single', 'Vælg din foretrukne vagt', 'Choose your preferred shift'],
      ['multiple', 'Vælg de vagter, du kan tage', 'Choose the shifts you can work'],
      ['select', 'Vælg et vagthold', 'Choose a shift team'],
      ['search', 'Find et vagthold', 'Find a shift team'],
      ['slider', 'Hvor fleksibel er du?', 'How flexible are you?'],
      ['rating', 'Hvor godt kender du festivalen?', 'How well do you know the festival?'],
      ['checkbox', 'Jeg vil gerne hjælpe med opsætning', 'I would like to help with setup'],
      ['consent', 'Jeg accepterer øvelsesvilkårene', 'I accept the exercise terms'],
    ] as const).map(([type, da, en]) => question('demo-' + type, type, da, en, {
      options: ['single', 'multiple', 'select', 'search'].includes(type) ? [
        { id: 'early', label: t('Tidlig', 'Early') }, { id: 'late', label: t('Sen', 'Late') },
      ] : [],
    })),
  ],
};
