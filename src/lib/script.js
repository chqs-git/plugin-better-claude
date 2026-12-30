const loading = new Map();

// Runs a script of `src/` that is not a module, once. `import` would hide the names it adds to the page.
export function loadScript(path) {
  if (!loading.has(path)) {
    loading.set(path, new Promise((resolve, reject) => {
      const src = new URL(`../${path}`, import.meta.url).href;
      const onerror = () => {
        loading.delete(path);
        reject(new Error(`could not load ${path}`));
      };
      document.head.append(Object.assign(document.createElement('script'), { src, onload: resolve, onerror }));
    }));
  }
  return loading.get(path);
}
