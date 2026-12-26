// Tells the shell that a setting was saved on the server, so pages the browser kept or fetched ahead are dropped (components/shell/KeptPages).
const subs = new Set<() => void>();
export const onProfileSaved = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const profileSaved = () => subs.forEach((f) => f());
