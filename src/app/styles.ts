/**
 * Styles for the Shadow DOM web component, built from the same CSS sources as the
 * light-DOM player stylesheet (kept in the same cascade-layer order).
 */
import playerCss from '../player/styles/player.css?inline';
import editorCss from '../player/styles/editor.css?inline';
import shellCss from '../player/styles/shell.css?inline';
import minimalCss from '../player/styles/minimal.css?inline';
import appCss from './App.css?inline';
import themesCss from './themes.css?inline';

export const WEB_EDITOR_CSS = [playerCss, editorCss, shellCss, minimalCss, appCss, themesCss].join('\n');
