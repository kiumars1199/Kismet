// The last way into a page was a tap on a tab: the list may draw its first screen at once and the rest a moment later. Never on a reload
// (the server's HTML holds the whole list) nor on Back (the place on the page is put back, which needs the full height).
let tapped = false;
export const tabTapped = () => { tapped = true; };
export const cameFromTab = () => tapped;
export const tabTapDone = () => { tapped = false; };
