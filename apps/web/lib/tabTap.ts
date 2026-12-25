// The last way into Today was a tap on its tab from another page (never from Today itself, nor another tab: Back to Today then drew a short list): the list may draw its first screen at once and the rest a moment later. Never on a reload
// (the server's HTML holds the whole list) nor on Back (the place on the page is put back, which needs the full height).
let tapped = false;
export const tabTapped = () => { tapped = true; };
export const cameFromTab = () => tapped;
export const tabTapDone = () => { tapped = false; };
