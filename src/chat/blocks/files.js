// The boards and images on this page, as the helper last read them. `ask` has it read one and
// follow it from then on, until `drop`.
export function createFiles({ ask, drop }) {
  const known = new Map();
  const watchers = new Map();
  let isEnded = false;

  return {
    take({ file, text, images, data, problem }) {
      const before = known.get(file);
      // The helper sends only what has changed since it last did.
      const next = { text: text ?? before?.text, data: data ?? before?.data, problem, images: { ...before?.images, ...images } };
      known.set(file, next);
      const isSame = before && ['text', 'data', 'problem'].every((name) => before[name] === next[name]) && !Object.keys(images ?? {}).length;
      if (!isSame) watchers.get(file)?.forEach((draw) => draw(next));
    },
    // Calls `draw` now when the file is known, and at every change. Gives what stops it.
    watch(file, draw) {
      const others = watchers.get(file) ?? new Set();
      watchers.set(file, others.add(draw));
      if (known.has(file)) draw(known.get(file));
      if (others.size === 1) ask(file);
      return () => {
        others.delete(draw);
        if (others.size || watchers.get(file) !== others) return;
        watchers.delete(file);
        if (!isEnded) drop(file);
      };
    },
    // A new helper does not know what the last one followed.
    askAgain: () => [...watchers.keys()].forEach(ask),
    // When the plugin is loaded again, the helper goes on following what the next page shows.
    end() { isEnded = true; },
  };
}
