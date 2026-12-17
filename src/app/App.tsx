import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { PlayerShell, type PlayerHandle } from '../player';
import { isCsd } from '../player/engine/csdText';
import { EXAMPLES, type Example } from '../examples';
import { STARTER_CSD, STARTER_NAME } from '../examples/starter';
import { createFileStore, type SavedFile } from '../storage/files';
import { Dialog } from './Dialog';

export interface AppProps {
  /** Optional CSD URL loaded on mount. */
  initialSrc?: string;
  /** Enable browser file saving with this localStorage namespace. Omit to disable saved files (embeds). */
  storageNamespace?: string | null;
}

type ActiveDocument =
  | { kind: 'example'; example: Example }
  | { kind: 'file'; file: SavedFile }
  | { kind: 'draft'; name: string };

interface PendingConfirm {
  title: string;
  message: string;
  confirmLabel: string;
  onConfirm: () => void;
}

type LayoutName = 'panel' | 'manpage';

function initialTheme(storageNamespace: string | null): 'light' | 'dark' | null {
  if (!storageNamespace) return null;
  try {
    const value = globalThis.localStorage?.getItem(`${storageNamespace}:theme`);
    return value === 'light' || value === 'dark' ? value : null;
  } catch {
    return null;
  }
}

function initialLayout(storageNamespace: string | null): LayoutName {
  if (!storageNamespace) return 'panel';
  try {
    return globalThis.localStorage?.getItem(`${storageNamespace}:layout`) === 'manpage' ? 'manpage' : 'panel';
  } catch {
    return 'panel';
  }
}

function systemDark(): boolean {
  try {
    return globalThis.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
  } catch {
    return false;
  }
}

function isNarrowScreen(): boolean {
  try {
    return globalThis.matchMedia?.('(max-width: 900px)').matches ?? false;
  } catch {
    return false;
  }
}

function defaultFileName(doc: ActiveDocument): string {
  if (doc.kind === 'file') return doc.file.name;
  if (doc.kind === 'draft') return doc.name.endsWith('.csd') ? doc.name : `${doc.name}.csd`;
  const base = doc.example.title.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
  return `${base || doc.example.id}.csd`;
}

function docLabel(doc: ActiveDocument): string {
  if (doc.kind === 'file') return doc.file.name;
  if (doc.kind === 'draft') return doc.name;
  return doc.example.title;
}

export function App({ initialSrc, storageNamespace }: AppProps) {
  const namespace = storageNamespace ?? null;
  const store = useMemo(() => (namespace ? createFileStore(namespace) : null), [namespace]);

  const playerRef = useRef<PlayerHandle>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const loadSeq = useRef(0);
  const initialized = useRef(false);

  const [theme, setTheme] = useState<'light' | 'dark' | null>(() => initialTheme(namespace));
  const [layout, setLayout] = useState<LayoutName>(() => initialLayout(namespace));
  const [files, setFiles] = useState<SavedFile[]>(() => store?.list() ?? []);
  const [active, setActive] = useState<ActiveDocument | null>(null);
  const [baseline, setBaseline] = useState('');
  const [code, setCode] = useState('');
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => !isNarrowScreen());
  const [saveDialog, setSaveDialog] = useState<{ id?: string; name: string; error?: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<PendingConfirm | null>(null);
  const [status, setStatus] = useState('');
  const [loadNotice, setLoadNotice] = useState('');

  const dirty = code !== '' && code !== baseline;
  const effectiveDark = theme === null ? systemDark() : theme === 'dark';

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(''), 2500);
    return () => clearTimeout(timer);
  }, [status]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  const applyTheme = (next: 'light' | 'dark' | null) => {
    setTheme(next);
    if (!next || !namespace) return;
    try {
      globalThis.localStorage?.setItem(`${namespace}:theme`, next);
    } catch {
      /* storage unavailable */
    }
  };

  const toggleTheme = () => {
    const current = theme === null ? (systemDark() ? 'dark' : 'light') : theme;
    applyTheme(current === 'dark' ? 'light' : 'dark');
  };

  const applyLayout = (next: LayoutName) => {
    setLayout(next);
    if (!namespace) return;
    try {
      globalThis.localStorage?.setItem(`${namespace}:layout`, next);
    } catch {
      /* storage unavailable */
    }
  };

  const loadDocument = useCallback(async (doc: ActiveDocument, text: string, title: string) => {
    const player = playerRef.current;
    if (!player) return false;
    if (!isCsd(text)) {
      setLoadNotice('That file is not a CSD (missing <CsoundSynthesizer> or <CsInstruments>). The current document was kept.');
      return false;
    }
    const seq = ++loadSeq.current;
    setLoadNotice('');
    const ok = await player.load({ code: text, title });
    if (seq !== loadSeq.current) return false;
    if (!ok) {
      setLoadNotice('Could not load that document.');
      return false;
    }
    setActive(doc);
    setBaseline(text);
    setCode(text);
    if (isNarrowScreen()) setSidebarOpen(false);
    return true;
  }, []);

  // Initial document: src attribute if given, otherwise the first example.
  useEffect(() => {
    if (initialized.current) return;
    initialized.current = true;
    if (initialSrc) {
      const player = playerRef.current;
      const seq = ++loadSeq.current;
      const fallbackTitle = initialSrc.split(/[?#]/)[0].split('/').pop() ?? 'Loaded CSD';
      setActive({ kind: 'draft', name: fallbackTitle });
      void player?.load(initialSrc).then((ok) => {
        if (seq !== loadSeq.current || !ok) return;
        const text = player.getCode();
        setBaseline(text);
        setCode(text);
      });
      return;
    }
    const example = EXAMPLES[0];
    void loadDocument({ kind: 'example', example }, example.code, example.title);
  }, [initialSrc, loadDocument]);

  const confirmDiscard = useCallback(
    (action: () => void) => {
      if (!dirty) {
        action();
        return;
      }
      setConfirmDialog({
        title: 'Discard unsaved changes?',
        message: `Your changes to ${active ? docLabel(active) : 'the current file'} have not been saved.`,
        confirmLabel: 'Discard changes',
        onConfirm: action,
      });
    },
    [dirty, active],
  );

  const selectExample = (example: Example) => {
    confirmDiscard(() => void loadDocument({ kind: 'example', example }, example.code, example.title));
  };

  const selectFile = (file: SavedFile) => {
    // Read the latest copy in case the list is stale.
    const latest = store?.get(file.id) ?? file;
    confirmDiscard(() => void loadDocument({ kind: 'file', file: latest }, latest.code, latest.name));
  };

  const newDocument = () => {
    confirmDiscard(() => void loadDocument({ kind: 'draft', name: STARTER_NAME }, STARTER_CSD, STARTER_NAME));
  };

  const openSaveDialog = () => {
    if (!store || !code) return;
    if (active?.kind === 'file') {
      saveToFile(active.file.id, active.file.name);
      return;
    }
    const name = active ? defaultFileName(active) : 'untitled.csd';
    setSaveDialog({ name });
  };

  const saveToFile = (id: string | undefined, name: string) => {
    if (!store) return false;
    const currentCode = playerRef.current?.getCode() ?? code;
    try {
      const saved = store.save({ id, name, code: currentCode });
      setFiles(store.list());
      setActive({ kind: 'file', file: saved });
      setBaseline(saved.code);
      setCode(saved.code);
      setStatus(`Saved ${saved.name}`);
      return true;
    } catch (error) {
      setSaveDialog((prev) => ({
        id: prev?.id ?? id,
        name: prev?.name ?? name,
        error: error instanceof Error ? error.message : String(error),
      }));
      return false;
    }
  };

  const submitSave = (event: FormEvent) => {
    event.preventDefault();
    if (!saveDialog) return;
    const ok = saveToFile(saveDialog.id, saveDialog.name);
    if (ok) setSaveDialog(null);
  };

  const handleSaveShortcut = () => {
    if (!store) return;
    openSaveDialog();
  };

  const deleteFile = (file: SavedFile) => {
    if (!store) return;
    setConfirmDialog({
      title: 'Delete saved file?',
      message: `"${file.name}" will be removed from this browser. This cannot be undone.`,
      confirmLabel: 'Delete',
      onConfirm: () => {
        store.remove(file.id);
        setFiles(store.list());
        if (active?.kind === 'file' && active.file.id === file.id) {
          setActive({ kind: 'draft', name: file.name });
        }
        setStatus(`Deleted ${file.name}`);
      },
    });
  };

  const importFile = async (file: File) => {
    const text = await file.text();
    if (!isCsd(text)) {
      setLoadNotice(`"${file.name}" is not a CSD file (missing <CsoundSynthesizer> or <CsInstruments>).`);
      return;
    }
    const name = file.name || 'imported.csd';
    confirmDiscard(() => void loadDocument({ kind: 'draft', name }, text, name));
  };

  const exportFile = () => {
    const currentCode = playerRef.current?.getCode() ?? code;
    const baseName = active ? defaultFileName(active) : 'instrument.csd';
    const fileName = baseName.endsWith('.csd') ? baseName : `${baseName}.csd`;
    const blob = new Blob([currentCode], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (!saveDialog && !confirmDialog) handleSaveShortcut();
    }
  };

  return (
    <div
      className={`cswe-app cp-theme${effectiveDark ? ' cswe-app--dark' : ''}`}
      data-theme={theme ?? undefined}
      data-layout={layout}
      onKeyDown={onKeyDown}
    >
      <header className="cswe-header">
        <div className="cswe-brand">
          <span className="cswe-logo" aria-hidden="true">
            <svg viewBox="0 0 32 32" width="24" height="24">
              <rect width="32" height="32" rx="7" fill="currentColor" />
              <path d="M5 17c3-9 5-9 7 0s4 9 7 0 5-9 8 0" fill="none" stroke="white" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </span>
          <div className="cswe-heading">
            <h1 className="cswe-title">Csound Web Editor</h1>
            <p className="cswe-subtitle">Write Csound, turn knobs and hear it in your browser.</p>
          </div>
        </div>
        <div className="cswe-header__actions">
          <a className="cswe-link" href="https://github.com/ervoLB/csound-web-editor" target="_blank" rel="noopener noreferrer">
            GitHub
          </a>
          <div className="cswe-layout-switch" role="group" aria-label="Theme">
            <button type="button" className="cswe-layout-btn" aria-pressed={layout === 'panel'} onClick={() => applyLayout('panel')}>
              Panel
            </button>
            <button type="button" className="cswe-layout-btn" aria-pressed={layout === 'manpage'} onClick={() => applyLayout('manpage')}>
              Manpage
            </button>
          </div>
          <button
            type="button"
            className="cswe-icon-btn cswe-theme-btn"
            onClick={toggleTheme}
            aria-label={effectiveDark ? 'Switch to light theme' : 'Switch to dark theme'}
            title="Light / dark"
          >
            {effectiveDark ? (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <circle cx="12" cy="12" r="4.5" fill="currentColor" />
                <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M19.1 4.9l-1.8 1.8M6.7 17.3l-1.8 1.8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
              </svg>
            ) : (
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z" fill="currentColor" />
              </svg>
            )}
          </button>
        </div>
      </header>

      <div className="cswe-body">
        <aside
          id="cswe-sidebar"
          className={`cswe-sidebar${sidebarOpen ? ' is-open' : ''}`}
          aria-label="Examples and saved files"
          hidden={!sidebarOpen}
        >
          {store && (
            <details className="cswe-section">
              <summary className="cswe-section__summary">
                <span>Saved files</span>
                <span className="cswe-section__count">{files.length}</span>
              </summary>
              {files.length === 0 ? (
                <p className="cswe-empty">No saved files yet. Use File → Save to keep a copy in this browser.</p>
              ) : (
                <ul className="cswe-list">
                  {files.map((file) => {
                    const selected = active?.kind === 'file' && active.file.id === file.id;
                    return (
                      <li key={file.id} className={`cswe-saved-file${selected ? ' is-active' : ''}`}>
                        <button type="button" className={`cswe-item cswe-item--file${selected ? ' is-active' : ''}`} aria-current={selected ? 'true' : undefined} onClick={() => selectFile(file)}>
                          <span className="cswe-item__title">{file.name}</span>
                          <span className="cswe-item__desc">Saved {new Date(file.updatedAt).toLocaleString()}</span>
                        </button>
                        <button type="button" className="cswe-icon-btn cswe-delete" aria-label={`Delete ${file.name}`} title="Delete" onClick={() => deleteFile(file)}>
                          ×
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}
            </details>
          )}

          <details className="cswe-section">
            <summary className="cswe-section__summary">
              <span>Examples</span>
              <span className="cswe-section__count">{EXAMPLES.length}</span>
            </summary>
            <ul className="cswe-list">
              {EXAMPLES.map((example) => {
                const selected = active?.kind === 'example' && active.example.id === example.id;
                return (
                  <li key={example.id}>
                    <button
                      type="button"
                      className={`cswe-item${selected ? ' is-active' : ''}`}
                      aria-current={selected ? 'true' : undefined}
                      onClick={() => selectExample(example)}
                    >
                      <span className="cswe-item__title">{example.title}</span>
                      {example.description && <span className="cswe-item__desc">{example.description}</span>}
                      {example.tags.length > 0 && (
                        <span className="cswe-item__tags">
                          {example.tags.slice(0, 4).map((tag) => (
                            <span key={tag} className="cswe-tag">
                              {tag}
                            </span>
                          ))}
                        </span>
                      )}
                    </button>
                  </li>
                );
              })}
            </ul>
          </details>
        </aside>

        <main className="cswe-main">
          {loadNotice && (
            <p className="cswe-notice" role="alert">
              {loadNotice}
            </p>
          )}
          <input
            ref={fileInputRef}
            type="file"
            accept=".csd,text/plain"
            className="cswe-file-input"
            aria-label="Open CSD file"
            aria-hidden="true"
            tabIndex={-1}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) void importFile(file);
            }}
          />
          <div className="cswe-player">
            <PlayerShell
              ref={playerRef}
              board={layout === 'manpage' ? 'bottom' : 'right'}
              editor="open"
              chrome="full"
              controls={layout === 'manpage' ? 'text' : 'graphic'}
              claimOnLoad={false}
              storageNamespace={namespace ?? 'cswe-embed'}
              title={active ? docLabel(active) : undefined}
              onCodeChange={setCode}
              onEvent={(type, detail) => {
                if (type === 'cp-error') setLoadNotice(String(detail.message ?? ''));
              }}
              leadingActions={
                <button
                  type="button"
                  className="cp-btn cp-btn--ghost cp-btn--icon cswe-sidebar-toggle-btn"
                  aria-expanded={sidebarOpen}
                  aria-controls="cswe-sidebar"
                  aria-label={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
                  title={sidebarOpen ? 'Hide sidebar' : 'Show sidebar'}
                  onClick={() => setSidebarOpen((o) => !o)}
                >
                  <svg viewBox="0 0 16 16" aria-hidden="true" className="cp-icon">
                    <rect x="1.5" y="2.5" width="13" height="11" rx="1.2" fill="none" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M6 2.5v11" stroke="currentColor" strokeWidth="1.4" />
                  </svg>
                </button>
              }
              fileMenu={{
                onNew: newDocument,
                ...(store ? { onSave: openSaveDialog, canSave: !!code } : {}),
                onOpen: () => fileInputRef.current?.click(),
                onDownload: exportFile,
              }}
            />
          </div>
        </main>
      </div>

      {status && (
        <div className="cswe-toast" role="status">
          {status}
        </div>
      )}

      {saveDialog && (
        <Dialog
          title="Save file"
          onCancel={() => setSaveDialog(null)}
          actions={
            <>
              <button type="button" className="cp-btn" onClick={() => setSaveDialog(null)}>
                Cancel
              </button>
              <button type="submit" form="cswe-save-form" className="cp-btn cp-btn--primary">
                Save
              </button>
            </>
          }
        >
          <form id="cswe-save-form" onSubmit={submitSave}>
            <label className="cswe-field">
              <span>File name</span>
              <input
                type="text"
                value={saveDialog.name}
                onChange={(event) => setSaveDialog((prev) => (prev ? { ...prev, name: event.target.value, error: undefined } : prev))}
                spellCheck={false}
                required
              />
            </label>
            {saveDialog.error && (
              <p className="cswe-form-error" role="alert">
                {saveDialog.error}
              </p>
            )}
          </form>
        </Dialog>
      )}

      {confirmDialog && (
        <Dialog
          title={confirmDialog.title}
          onCancel={() => setConfirmDialog(null)}
          actions={
            <>
              <button type="button" className="cp-btn" onClick={() => setConfirmDialog(null)}>
                Cancel
              </button>
              <button
                type="button"
                className="cp-btn cp-btn--primary"
                onClick={() => {
                  const action = confirmDialog.onConfirm;
                  setConfirmDialog(null);
                  action();
                }}
              >
                {confirmDialog.confirmLabel}
              </button>
            </>
          }
        >
          <p>{confirmDialog.message}</p>
        </Dialog>
      )}
    </div>
  );
}
