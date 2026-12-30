/**
 * WHERE THE MENU PAGES LIVE, as one word.
 *
 * Read by the route that serves the pages, by the line the shop sends a
 * customer, and by the kitchen list that offers them all on one card - so the
 * address in a message is the address that answers, and none of them can be
 * changed without the others.
 *
 * It sits in a leaf of its own and not beside the code that builds the links,
 * because that module imports the services module and the services module
 * now needs this: taking it from there would close an import cycle for the
 * sake of one string.
 */
export const MENU_PATH = '/menu';
