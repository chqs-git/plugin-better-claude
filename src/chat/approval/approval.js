import { el, isComposing } from '../../lib/dom.js';
import { createChoices } from '../choices.js';
import { wholeInput } from '../transcript/tools.js';
import { choicesOf } from './answers.js';
import { canAsk, createQuestions } from './questions.js';

const PAGE = 0.8;
const ANSWERS = /^([1-9]|Enter| )$/;

function titleOf({ tool, name, isSubagent }) {
  if (tool === 'ExitPlanMode') return 'Claude’s plan is ready. Go ahead?';
  return `${isSubagent ? 'A subagent' : 'Claude'} wants to use ${name}`;
}

// What Claude waits for, answered with the keyboard or the mouse. `answer` gets the approval and the response.
export function createApproval({ answer }) {
  const title = el('strong');
  const about = el('div', { className: 'about-approval' });
  const choices = createChoices();
  const field = el('input', { hidden: true });
  const element = el('div', { className: 'approval', tabIndex: 0, hidden: true, role: 'group' },
    el('div', { className: 'title' }, title, el('span', { className: 'way', textContent: 'Shift+Tab to answer' })),
    about, choices.element, field);
  let shown = null;
  let questions = null;
  let reply;

  const respond = (response) => answer(shown, response);

  function closeField() {
    if (field.hidden) return;
    const hadFocus = field === document.activeElement;
    field.hidden = true;
    if (hadFocus) element.focus();
  }

  function openField(choice) {
    reply = choice.reply;
    field.value = '';
    field.placeholder = choice.placeholder;
    field.ariaLabel = choice.placeholder;
    field.hidden = false;
    field.focus();
  }

  // A choice has something to `run`, or a `reply` that takes what is typed.
  const runOf = (choice) => choice.run ?? (() => openField(choice));

  const answering = ({ answer: response, reply: replyWith, ...choice }) => ({
    ...choice,
    ...(replyWith ? { reply: (text) => respond(replyWith(text)) } : { run: () => respond(response) }),
  });

  function setTitle(text) {
    title.textContent = text;
    element.ariaLabel = text;
  }

  function showChoices(list, selected = 0) {
    closeField();
    const numbered = (label, index) => (shown.needsCare ? label : `${index + 1}. ${label}`);
    choices.show(list.map((choice, index) => ({ label: numbered(choice.label, index), hint: choice.hint, run: runOf(choice) })), selected);
  }

  function showQuestion(selected) {
    setTitle(questions.title());
    about.replaceChildren(el('p', { textContent: questions.text() }));
    showChoices(questions.choices(), selected);
  }

  function show(approval) {
    questions = null;
    if (approval.tool === 'AskUserQuestion' && canAsk(approval.input)) {
      questions = createQuestions(approval.input, { draw: showQuestion, answer: respond });
      return showQuestion(0);
    }
    setTitle(titleOf(approval));
    about.replaceChildren(...wholeInput(approval.tool, approval.input), ...(approval.reason ? [el('p', { textContent: approval.reason })] : []));
    about.scrollTop = 0;
    const offered = choicesOf(approval).map(answering);
    return showChoices(offered, approval.needsCare ? offered.length - 1 : 0);
  }

  // False when the key is not for here.
  function onKey({ key, target }) {
    const number = /^[1-9]$/.test(key) ? Number(key) : 0;
    if (number && !shown.needsCare) choices.pick(number - 1);
    else if (key === 'ArrowDown') choices.move(1);
    else if (key === 'ArrowUp') choices.move(-1);
    else if (key === 'ArrowLeft' && questions) questions.back();
    else if (key === 'PageDown') about.scrollBy(0, about.clientHeight * PAGE);
    else if (key === 'PageUp') about.scrollBy(0, -about.clientHeight * PAGE);
    // What is folded opens with the same keys.
    else if ((key === 'Enter' || key === ' ') && target === element) choices.current().run();
    else return false;
    return true;
  }

  function onFieldKey({ key }) {
    if (key !== 'Enter' && key !== 'Escape') return false;
    closeField();
    if (key === 'Enter') reply(field.value.trim());
    return true;
  }

  element.addEventListener('keydown', (event) => {
    if (isComposing(event) || event.metaKey || event.ctrlKey || event.altKey) return;
    // A key that is held down must not answer the next approval or send an empty reply.
    const isHeld = event.repeat && (event.target === field ? event.key === 'Enter' : ANSWERS.test(event.key));
    if (!isHeld && !(event.target === field ? onFieldKey(event) : onKey(event))) return;
    event.preventDefault();
    event.stopPropagation();
  });

  return {
    element,
    focus: () => (field.hidden ? element : field).focus(),
    isOpen: () => shown !== null,
    isTyping: () => field === document.activeElement,
    // Gives true when another approval is shown than before.
    draw(approval = null) {
      if (approval === shown) return false;
      shown = approval;
      element.hidden = !approval;
      if (approval) show(approval);
      return true;
    },
  };
}
