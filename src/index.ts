/**
 * Browser library entry: the shared Csound player, code editor, widget board and
 * <csound-player> element. Styles are exported as ./style.css.
 */
export * from './player';
export { createPrefs } from './player/ui/storage';
export type { Prefs } from './player/ui/storage';
