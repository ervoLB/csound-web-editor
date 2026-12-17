/**
 * <csound-web-editor> — the standalone editor workspace as a self-contained custom
 * element (Shadow DOM, same source styles).
 *
 *   <csound-web-editor src="https://example.com/synth.csd" storage-namespace="my-app"></csound-web-editor>
 *
 * Attributes:
 *   src               optional CSD URL loaded on mount (does not stop other players until Play).
 *   storage-namespace optional localStorage namespace enabling Save / saved files for this host.
 *
 * Register it explicitly with defineCsoundWebEditor().
 */
import { createRoot, type Root } from 'react-dom/client';
import { createElement } from 'react';
import { App } from './app/App';
import { WEB_EDITOR_CSS } from './app/styles';

export class CsoundWebEditorElement extends HTMLElement {
  static observedAttributes = ['src', 'storage-namespace'];

  private root: Root | null = null;
  private shadow: ShadowRoot | null = null;
  private mount: HTMLDivElement | null = null;
  private styled = false;

  connectedCallback() {
    if (!this.shadow) {
      this.shadow = this.attachShadow({ mode: 'open' });
    }
    if (!this.styled) {
      const style = document.createElement('style');
      style.textContent = WEB_EDITOR_CSS;
      this.shadow.appendChild(style);
      this.styled = true;
    }
    if (!this.mount) {
      this.mount = document.createElement('div');
      this.mount.className = 'cswe-mount';
      this.shadow.appendChild(this.mount);
      this.root = createRoot(this.mount);
    }
    this.render();
  }

  disconnectedCallback() {
    // Delay so moving the element in the DOM does not tear down and recreate it.
    queueMicrotask(() => {
      if (!this.isConnected && this.root) {
        this.root.unmount();
        this.root = null;
        this.mount?.remove();
        this.mount = null;
      }
    });
  }

  attributeChangedCallback(_name: string, oldValue: string | null, newValue: string | null) {
    if (oldValue !== newValue && this.root) this.render();
  }

  private render() {
    if (!this.root) return;
    const src = this.getAttribute('src') ?? undefined;
    const storageNamespace = this.getAttribute('storage-namespace')?.trim() || null;
    this.root.render(
      createElement(App, {
        key: `${src ?? ''}|${storageNamespace ?? ''}`,
        initialSrc: src,
        storageNamespace,
      }),
    );
  }
}

/** Register <csound-web-editor> (safe to call more than once). */
export function defineCsoundWebEditor(tagName = 'csound-web-editor'): void {
  if (!customElements.get(tagName)) {
    customElements.define(tagName, class extends CsoundWebEditorElement {});
  }
}

export { App, type AppProps } from './app/App';
