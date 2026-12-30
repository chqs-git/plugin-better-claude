const MOST_COMPARISONS = 4_000_000;

const endsLine = (text) => text.endsWith('\n');

// The end of the last line starts no other, but is shown as one when it is what changed.
function linesOf(text, other) {
  if (!text) return [];
  const lines = text.split('\n');
  return endsLine(text) && (!other || endsLine(other)) ? lines.slice(0, -1) : lines;
}

const marked = (sign) => (text) => ({ sign, text });

// How many lines the ends of both texts share from each position on.
function sharedLengths(before, after) {
  const width = after.length + 1;
  const lengths = new Uint32Array((before.length + 1) * width);
  for (let i = before.length - 1; i >= 0; i -= 1) {
    for (let j = after.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] = before[i] === after[j]
        ? lengths[(i + 1) * width + j + 1] + 1
        : Math.max(lengths[(i + 1) * width + j], lengths[i * width + j + 1]);
    }
  }
  return (i, j) => lengths[i * width + j];
}

function compare(before, after) {
  if (before.length * after.length > MOST_COMPARISONS) return [...before.map(marked('-')), ...after.map(marked('+'))];
  const shared = sharedLengths(before, after);
  const lines = [];
  let i = 0;
  let j = 0;
  while (i < before.length || j < after.length) {
    if (i < before.length && j < after.length && before[i] === after[j]) {
      lines.push({ sign: ' ', text: before[i] });
      i += 1;
      j += 1;
    } else if (j === after.length || (i < before.length && shared(i + 1, j) >= shared(i, j + 1))) {
      lines.push({ sign: '-', text: before[i] });
      i += 1;
    } else {
      lines.push({ sign: '+', text: after[j] });
      j += 1;
    }
  }
  return lines;
}

export function lineDiff(before, after) {
  const old = linesOf(before, after);
  const next = linesOf(after, before);
  const most = Math.min(old.length, next.length);
  let start = 0;
  while (start < most && old[start] === next[start]) start += 1;
  let end = 0;
  while (end < most - start && old.at(-1 - end) === next.at(-1 - end)) end += 1;
  return [
    ...old.slice(0, start).map(marked(' ')),
    ...compare(old.slice(start, old.length - end), next.slice(start, next.length - end)),
    ...old.slice(old.length - end).map(marked(' ')),
  ];
}
