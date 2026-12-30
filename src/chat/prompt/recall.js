// Goes back and forth through earlier messages. Each step gives the text to show, or null when there is none.
export function createRecall() {
  let sent = [];
  let steps = 0;
  let draft = '';

  const recalled = () => (steps ? sent.at(-steps) : draft);

  function go(next) {
    steps = next;
    return recalled();
  }

  return {
    know(messages) {
      // New ones move the others further back.
      if (steps) steps += Math.max(0, messages.length - sent.length);
      sent = [...messages];
    },
    earlier({ value, selectionStart, selectionEnd }) {
      // An edited message is a draft of its own.
      if (steps && value !== recalled()) steps = 0;
      const isAtStart = selectionStart === 0 && selectionEnd === 0;
      if ((!steps && !isAtStart) || steps === sent.length) return null;
      if (!steps) draft = value;
      return go(steps + 1);
    },
    later({ value }) {
      return steps && value === recalled() ? go(steps - 1) : null;
    },
  };
}
