const LOOK_MS = 250;

// Lets one message through for a press, until the browser no longer counts the press as recent.
// A page's own scripts could send any number otherwise, in the user's name.
export function createPressGate({ isPressed, whenRefused }) {
  let isUsed = false;
  let isTold = false;

  function waitForNext() {
    const looking = setInterval(() => {
      if (isPressed()) return;
      clearInterval(looking);
      isUsed = false;
      isTold = false;
    }, LOOK_MS);
  }

  return () => {
    if (!isPressed()) return false;
    if (!isUsed) {
      isUsed = true;
      waitForNext();
      return true;
    }
    if (!isTold) whenRefused();
    isTold = true;
    return false;
  };
}
