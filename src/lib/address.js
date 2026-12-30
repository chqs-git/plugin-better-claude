const WEB_ADDRESS = /^https?:\/\//i;

export const isWebAddress = (text) => WEB_ADDRESS.test(text);

// In a drawing, the `href` of a link is an object.
export const addressOf = (link) => link.href.baseVal ?? link.href;
