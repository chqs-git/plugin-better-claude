import { answerQuestions } from './answers.js';

export const canAsk = ({ questions }) => Array.isArray(questions) && questions.length > 0
  && questions.every((question) => Array.isArray(question?.options));

// Goes through Claude's questions one by one. `draw` is called when the step or what is picked has changed.
export function createQuestions(input, { draw, answer }) {
  const { questions } = input;
  const picks = questions.map(() => ({ labels: [], other: '' }));
  let index = 0;

  function go(step) {
    index += step;
    draw(0);
  }

  const isLast = () => index === questions.length - 1;
  const next = () => (isLast() ? answer(answerQuestions(input, picks)) : go(1));

  function pickOnly(pick) {
    picks[index] = { labels: [], other: '', ...pick };
    next();
  }

  function toggle(label, at) {
    const { labels, other } = picks[index];
    const isPicked = labels.includes(label);
    picks[index] = { labels: isPicked ? labels.filter((one) => one !== label) : [...labels, label], other };
    draw(at);
  }

  function write(text, at) {
    picks[index] = { ...picks[index], other: text };
    draw(at);
  }

  function choices() {
    const { options, multiSelect } = questions[index];
    const { labels, other } = picks[index];
    const mark = (isPicked) => (multiSelect ? `${isPicked ? '☒' : '☐'} ` : '');
    const offered = options.map(({ label, description }, at) => ({
      label: `${mark(labels.includes(label))}${label}`,
      hint: description,
      run: () => (multiSelect ? toggle(label, at) : pickOnly({ labels: [label] })),
    }));
    const own = {
      label: `${mark(other)}${other || 'Something else'}`,
      placeholder: 'Your answer',
      reply: (text) => {
        if (multiSelect) write(text, options.length);
        else if (text) pickOnly({ other: text });
      },
    };
    const isPicked = labels.length > 0 || other;
    return [...offered, own, ...(multiSelect && isPicked ? [{ label: isLast() ? 'Send' : 'Next question', run: next }] : [])];
  }

  return {
    choices,
    title: () => (questions.length > 1 ? `Question ${index + 1} of ${questions.length}` : 'Claude has a question'),
    text: () => questions[index].question,
    back: () => index > 0 && go(-1),
  };
}
