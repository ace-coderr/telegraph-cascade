// What the outside services are called on screen. Telegraph is named only when this server's calls go through it:
// with no key each miner is asked directly, and until the server has said which, nothing is claimed.
let through = false;
export const setTransport = (transport) => {
  through = !!transport?.startsWith("telegraph");
};
export const viaTelegraph = () => through;
/** "Telegraph service", or "AI service" when the calls go straight to the miners. */
export const service = () => (through ? "Telegraph service" : "AI service");
export const aService = () => (through ? "A Telegraph service" : "An AI service");
/** A service's own note may name an empty field as "null" (the port service does). On screen that reads "not given". */
export const plainNote = (note) => String(note ?? "").replace(/\bnull\b/g, "not given");
