// What an approval can be answered with. A choice has an `answer`, or a `reply` that makes one from what is typed.
import { modeLabel } from '../pickers.js';

const PLACES = {
  localSettings: 'in this project',
  projectSettings: 'in this project, for everyone',
  userSettings: 'in every project',
};
const placeOf = ({ destination }) => PLACES[destination] ?? 'in this session';
const ruleText = ({ toolName, ruleContent }) => (ruleContent ? `${toolName}(${ruleContent})` : toolName);

const GRANTS = {
  addRules: (grant) => `don’t ask again for ${grant.rules.map(ruleText).join(', ')} ${placeOf(grant)}`,
  addDirectories: (grant) => `allow all of ${grant.directories.join(', ')} ${placeOf(grant)}`,
  setMode: ({ mode }) => `switch to “${modeLabel(mode)}”`,
};

const allow = (input, updatedPermissions) => ({ behavior: 'allow', updatedInput: input, ...(updatedPermissions && { updatedPermissions }) });

const refuse = (text) => ({
  behavior: 'deny',
  message: text ? `The user refused this and said: ${text}` : 'The user refused this. Ask what to do instead.',
});

const allowAndGrant = (input, grants) => ({
  label: `Yes, and ${grants.map((grant) => GRANTS[grant.type](grant)).join(', and ')}`,
  answer: allow(input, grants),
});

function toolChoices({ input, suggestions }) {
  const known = suggestions.filter(({ type, behavior }) => Object.hasOwn(GRANTS, type) && (behavior ?? 'allow') === 'allow');
  const rules = known.filter(({ type }) => type === 'addRules');
  // One of these alone is not always enough: Claude would ask again.
  const others = known.filter(({ type }) => type !== 'addRules');
  return [
    { label: 'Yes', answer: allow(input) },
    ...[rules, others].filter((grants) => grants.length).map((grants) => allowAndGrant(input, grants)),
    { label: 'No', placeholder: 'What should Claude do instead? Or only press Enter', reply: refuse },
  ];
}

// Without a mode Claude goes back to the one before the plan, which can be auto.
const allowInMode = (input, mode) => allow(input, [{ type: 'setMode', mode, destination: 'session' }]);

function planChoices({ input, offersAuto }) {
  return [
    { label: 'Yes, and accept edits', answer: allowInMode(input, 'acceptEdits') },
    ...(offersAuto ? [{ label: 'Yes, and use auto mode', answer: allowInMode(input, 'auto') }] : []),
    { label: 'Yes, and ask before edits', answer: allowInMode(input, 'default') },
    { label: 'No, keep planning', placeholder: 'What should change? Or only press Enter', reply: refuse },
  ];
}

export const choicesOf = (approval) => (approval.tool === 'ExitPlanMode' ? planChoices(approval) : toolChoices(approval));

// `picks` has the `labels` and the `other` text that were picked for each question.
export function answerQuestions(input, picks) {
  const answers = input.questions.map(({ question }, index) => {
    const { labels, other } = picks[index];
    return [question, [...labels, other].filter(Boolean).join(', ')];
  });
  return allow({ ...input, answers: Object.fromEntries(answers) });
}
