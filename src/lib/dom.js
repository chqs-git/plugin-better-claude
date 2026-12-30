export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter(Boolean));
  return node;
}

// WebKit ends a composition before the Enter that accepts it, which then only has this key code.
export const isComposing = (event) => event.isComposing || event.keyCode === 229;
