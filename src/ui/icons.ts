// Inline SVG icons (§11: every label has an icon, and the game reads with the words blanked).
// Markup in code, not files — the zero-asset rule allows inline SVG.

const svg = (body: string, vb = '0 0 24 24') =>
  `<svg viewBox="${vb}" aria-hidden="true" focusable="false">${body}</svg>`;

export const ICON = {
  pause: svg('<rect x="6" y="5" width="4" height="14" rx="1.5"/><rect x="14" y="5" width="4" height="14" rx="1.5"/>'),
  play: svg('<path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.2-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z"/>'),
  soundOn: svg(
    '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ),
  soundOff: svg(
    '<path d="M4 9.5h3.5L12 6v12l-4.5-3.5H4z"/><path d="M16 9.5l5 5M21 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ),
  music: svg('<path d="M9 17.5V6l10-2v11.5" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="7" cy="17.5" r="2.6"/><circle cx="17" cy="15.5" r="2.6"/>'),
  gear: svg(
    '<path d="M12 8.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7zm8.2 5.1l-1.7-.3a6.8 6.8 0 0 1-.6 1.5l1 1.4-1.9 1.9-1.4-1a6.8 6.8 0 0 1-1.5.6l-.3 1.7h-2.6l-.3-1.7a6.8 6.8 0 0 1-1.5-.6l-1.4 1-1.9-1.9 1-1.4a6.8 6.8 0 0 1-.6-1.5l-1.7-.3v-2.6l1.7-.3c.1-.5.3-1 .6-1.5l-1-1.4 1.9-1.9 1.4 1c.5-.3 1-.5 1.5-.6l.3-1.7h2.6l.3 1.7c.5.1 1 .3 1.5.6l1.4-1 1.9 1.9-1 1.4c.3.5.5 1 .6 1.5l1.7.3z"/>',
  ),
  restart: svg('<path d="M12 5a7 7 0 1 1-6.6 4.7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M3 4.5l2.6 5.6 5.4-2.6z"/>'),
  home: svg('<path d="M3.5 11.5L12 4l8.5 7.5" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 11v8.5h4.5V15h3v4.5H18V11l-6-5.2z"/>'),
  back: svg('<path d="M14.5 5.5L8 12l6.5 6.5" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
  arrow: svg('<path d="M12 4l7.5 9H15v7H9v-7H4.5z"/>'),
  pad: svg('<path d="M12 2.5l3 3.5H9zM12 21.5l-3-3.5h6zM2.5 12L6 9v6zM21.5 12L18 15V9z"/><circle cx="12" cy="12" r="2.4"/>'),
  turtle: svg(
    '<ellipse cx="11" cy="13" rx="7" ry="5"/><circle cx="19.5" cy="12" r="2.2"/><path d="M6 17.5l-1 2.2M15.5 17.5l1 2.2M6.5 8.6l-1.2-2M15 8.4l1-2" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  ),
  hanger: svg('<path d="M12 7.5a2.2 2.2 0 1 1 2.2-2.2c0 1.2-2.2 1.6-2.2 3.2L3.5 15.5a1.4 1.4 0 0 0 .9 2.5h15.2a1.4 1.4 0 0 0 .9-2.5L12 8.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  paw: svg('<ellipse cx="12" cy="15" rx="4.6" ry="3.8"/><ellipse cx="6.2" cy="10" rx="1.9" ry="2.3"/><ellipse cx="9.6" cy="6.8" rx="1.9" ry="2.3"/><ellipse cx="14.4" cy="6.8" rx="1.9" ry="2.3"/><ellipse cx="17.8" cy="10" rx="1.9" ry="2.3"/>'),
  berry: svg('<circle cx="12" cy="14" r="6.5" fill="#e8344e"/><circle cx="10" cy="12" r="1.4" fill="#ff8a9b"/><path d="M12 7.5c-1-2.4-3-3-4.5-2.6 1 1.6 2.6 2.4 4.5 2.6zm0 0c1.2-2 3-2.4 4.4-2-1 1.5-2.6 2.1-4.4 2z" fill="#4f9c3a"/>'),
  pennant: svg('<rect x="5" y="3" width="2" height="18" rx="1" fill="#c9a66b"/><path d="M7 4l12 4.5L7 13z" fill="#ff4081"/>'),
  /** A curled-up hedgehog: a round ball of spines. */
  curl: svg(
    '<path d="M3 15.5c0-5.5 4.2-10 9.5-10 4.4 0 7.8 2.7 8.6 6.6.4 1.9-.9 3.2-2.4 3.4-.3 2.1-2.1 3.5-4.4 3.5H6.2C4.4 19 3 17.6 3 15.5z" fill="#f6e3c3"/>' +
      '<path d="M3 15.5c0-5.5 4.2-10 9.5-10 2.9 0 5.4 1.2 7 3.1l-2.2.3 1.4 1.8-2.6-.2.6 2.3-2.4-.9-.4 2.6-1.9-1.8-1.3 2.4-1.2-2.4-2 1.6-.1-2.6-2.4.9.9-2.3H5.3l1.8-1.7-3 .2C3.4 11 3 13.1 3 15.5z" fill="#8b5a3c"/>' +
      '<circle cx="16.6" cy="12.6" r="1.1" fill="#2b1d16"/><circle cx="20.4" cy="14.6" r="1.2" fill="#2b1d16"/><circle cx="14.6" cy="15.4" r="1.1" fill="#ff9fae"/>',
  ),
  z: svg('<path d="M6 6h11L7 18h11" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>'),
};

/** Small icons for the six looks (§A), drawn over a hedgehog head. */
const head =
  '<circle cx="20" cy="24" r="12" fill="#8b5a3c"/><circle cx="20" cy="26" r="8" fill="#f6e3c3"/><circle cx="16.5" cy="24.5" r="1.3" fill="#2b1d16"/><circle cx="23.5" cy="24.5" r="1.3" fill="#2b1d16"/><circle cx="20" cy="29" r="1.6" fill="#2b1d16"/>';
export const LOOK_ICONS = [
  `<svg viewBox="0 0 40 40" aria-hidden="true">${head}</svg>`,
  `<svg viewBox="0 0 40 40" aria-hidden="true">${head}<path d="M9 32c6 3 16 3 22 0l-1.5 4c-6 2-13 2-19 0z" fill="#e5383b"/><rect x="24" y="33" width="4" height="7" rx="1.5" fill="#e5383b"/></svg>`,
  `<svg viewBox="0 0 40 40" aria-hidden="true">${head}<path d="M11 16a9 8 0 0 1 18 0z" fill="#8a5a2b"/><rect x="10" y="15" width="20" height="3" rx="1.5" fill="#6e4420"/><rect x="19" y="5" width="2" height="4" fill="#5a3a1a"/></svg>`,
  `<svg viewBox="0 0 40 40" aria-hidden="true">${head}<rect x="27" y="17" width="10" height="13" rx="3" fill="#3f88c5"/><rect x="28.5" y="24" width="7" height="4" rx="1.5" fill="#2e6a9e"/></svg>`,
  `<svg viewBox="0 0 40 40" aria-hidden="true">${head}<g><circle cx="10" cy="15" r="2.6" fill="#ff7aa8"/><circle cx="15" cy="12" r="2.6" fill="#fff"/><circle cx="20" cy="11" r="2.6" fill="#ffd84a"/><circle cx="25" cy="12" r="2.6" fill="#ff7aa8"/><circle cx="30" cy="15" r="2.6" fill="#fff"/></g></svg>`,
  `<svg viewBox="0 0 40 40" aria-hidden="true">${head}<ellipse cx="20" cy="15" rx="15" ry="3" fill="#c9a66b"/><path d="M12 15a8 7 0 0 1 16 0z" fill="#d8b77d"/><rect x="12" y="12" width="16" height="2.4" fill="#6b4a2a"/></svg>`,
  `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="24" r="12" fill="#8b5a3c"/><g fill="#ffcf3d"><circle cx="9" cy="17" r="2"/><circle cx="14" cy="12" r="2"/><circle cx="20" cy="10.5" r="2"/><circle cx="26" cy="12" r="2"/><circle cx="31" cy="17" r="2"/></g><circle cx="20" cy="26" r="8" fill="#f6e3c3"/><circle cx="16.5" cy="24.5" r="1.3" fill="#2b1d16"/><circle cx="23.5" cy="24.5" r="1.3" fill="#2b1d16"/><circle cx="20" cy="29" r="1.6" fill="#2b1d16"/></svg>`,
];
