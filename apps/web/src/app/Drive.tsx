import { useEffect, useRef, useState } from 'preact/hooks';
import type { Project } from '@fstg/schemas';
import {
  connect,
  connected,
  disconnect,
  driveAvailable,
  driveText,
  listDrive,
  loadIdentity,
  matchDrive,
  sameRevision,
  readDrive,
  writeDrive,
  renameDrive,
  deleteDrive,
  gardenName,
  DriveError,
  type DriveFile,
} from '../core/drive';
import { STATE } from '../core/geo/imagery';
import { parseProjectText } from '../core/projectFile';
import { openImported } from './files';
import { getState, packSpecies, setState, toast, useStore } from './store';
import { saveTime } from '../core/saveTime';
import { loadSavedProject } from '../core/storage';
import { isDesktop } from './desktop';
import './drive.css';

export const enabled = driveAvailable(globalThis.location?.origin ?? '');
const revisions = new Map<string, DriveFile>();
const close = () => setState({ dialog: null });

export function DriveActions({ close: hide, big }: { close?: () => void; big?: boolean }) {
  if (!enabled) return null;
  return (
    <>
      {hide && (
        <button
          role="menuitem"
          class={big ? 'big' : ''}
          onClick={() => {
            hide();
            setState({ dialog: 'drive-save' });
          }}
        >
          Save to Google Drive
        </button>
      )}
      <button
        role={hide ? 'menuitem' : 'button'}
        class={!hide ? 'link' : big ? 'big' : ''}
        onClick={() => {
          hide?.();
          setState({ dialog: 'drive-open' });
        }}
      >
        Open from Google Drive
      </button>
    </>
  );
}

async function save(p: Project, file: DriveFile | undefined, pictureKey?: string) {
  const picture = pictureKey
    ? await (await import('./Backdrop')).backdropDataUrl(pictureKey)
    : null;
  if (pictureKey && !picture)
    throw new DriveError('Picture unavailable. Uncheck the picture to save without it.');
  const saved = await writeDrive(p, driveText(p, picture ?? undefined), file);
  revisions.set(p.id, saved);
  if (getState().session?.project === p) setState({ driveSnapshot: p });
}
interface Auto {
  last: Project;
  key: string | undefined;
}
export function Drive() {
  const { dialog, session } = useStore();
  const p = session?.project;
  const [auto, setAuto] = useState<Auto | null>(null);
  useEffect(() => {
    if (!auto) return;
    if (!p || auto.last.id !== p.id) {
      setAuto(null);
      return;
    }
    if (auto.last === p || dialog) return;
    const timer = setTimeout(async () => {
      const base = revisions.get(p.id);
      try {
        if (!base || !connected() || (auto.key && auto.key !== p.site.backdrop?.imageKey))
          throw new Error();
        await save(p, base, auto.key);
        setAuto((current) => (current === auto ? { ...auto, last: p } : current));
      } catch {
        setAuto(null);
        toast('Drive saves paused. Choose “Save to Google Drive” to check your copy.', 'error');
      }
    }, 35000);
    return () => clearTimeout(timer);
  }, [auto, p, dialog]);
  if (!enabled || (dialog !== 'drive-open' && dialog !== 'drive-save')) return null;
  return (
    <DriveSheet project={dialog === 'drive-save' ? p : undefined} auto={auto} setAuto={setAuto} />
  );
}
function DriveSheet({
  project: p,
  auto,
  setAuto,
}: {
  project: Project | undefined;
  auto: Auto | null;
  setAuto: (value: Auto | null) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [ready, setReady] = useState(connected());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [picture, setPicture] = useState(false);
  const [keep, setKeep] = useState(!!auto);
  const [files, setFiles] = useState<DriveFile[] | null>(null);
  const [conflict, setConflict] = useState<DriveFile | null>(null);
  const [localTime, setLocalTime] = useState<number>();
  const current = getState().session?.project;
  const openId =
    current && files ? matchDrive(files, current, revisions.get(current.id))?.id : undefined;
  const bd = p?.site.backdrop;
  async function run(task: () => Promise<void>) {
    setBusy(true);
    setError('');
    try {
      await task();
    } catch (e) {
      setError(
        e instanceof DriveError
          ? e.message
          : 'Couldn’t reach Drive. Check your connection and try again.',
      );
    } finally {
      setBusy(false);
    }
  }
  const refresh = async () => setFiles(await listDrive());
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    void loadIdentity().then(
      () => setReady(true),
      () => setError('Google sign-in didn’t load. Check your connection and try again.'),
    );
    if (!p && connected()) void run(refresh);
    return () => el.close();
  }, []);
  async function submit() {
    await connect();
    if (!p) return refresh();
    const base = revisions.get(p.id);
    const file = matchDrive(await listDrive(), p, base);
    if (file && !sameRevision(base, file)) {
      setAuto(null);
      // Read the existing save, without flushing and changing its timestamp.
      const local = await loadSavedProject(p.id).catch(() => undefined);
      setLocalTime(getState().saved === 'saved' ? local?.updatedAt : undefined);
      setConflict(file);
      return;
    }
    if (!file && base)
      throw new DriveError('Drive copy not found. Reopen it or disconnect to start a new copy.');
    await finish(p, file);
  }
  async function finish(project: Project, file?: DriveFile) {
    const key = picture ? bd?.imageKey : undefined;
    await save(project, file, key);
    setAuto(keep ? { last: project, key } : null);
    close();
    if (getState().screen !== 'summary')
      toast(
        `${keep ? 'Automatic saves are on. ' : ''}To reopen, choose “Open from Google Drive” in the ⋯ menu.`,
      );
  }
  async function open(file: DriveFile) {
    const r = parseProjectText(await readDrive(file), new Set(packSpecies.map((s) => s.id)));
    if (!r.ok)
      throw new DriveError(
        'This file isn’t a valid garden. Your garden in this browser hasn’t changed.',
      );
    setAuto(null);
    await openImported({ ...r.project, name: gardenName(file) }, 'Drive');
    revisions.set(getState().session!.project.id, file);
  }
  async function rename(file: DriveFile) {
    const name = prompt('Name on Google Drive', gardenName(file))?.trim();
    if (!name || name === gardenName(file)) return;
    if (name.length > 200) throw new DriveError('Use 200 characters or fewer.');
    const updated = await renameDrive(file, name);
    for (const [id, f] of revisions) if (sameRevision(f, file)) revisions.set(id, updated);
    await refresh();
  }
  async function remove(file: DriveFile) {
    if (
      !confirm(
        `Permanently delete “${gardenName(file)}” from Drive? The copy in this browser is kept.`,
      )
    )
      return;
    await deleteDrive(file);
    for (const [id, f] of revisions)
      if (f.id === file.id) {
        revisions.delete(id);
        if (getState().driveSnapshot?.id === id) setState({ driveSnapshot: null });
        if (auto?.last.id === id) setAuto(null);
      }
    await refresh();
  }
  return (
    <dialog
      class="drive-sheet"
      aria-labelledby="drive-title"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div class="sheet-head">
        <h2 id="drive-title">
          {conflict
            ? 'There’s already a Drive copy'
            : p
              ? 'Save to Google Drive'
              : 'Open from Google Drive'}
        </h2>
        <button class="ghost" aria-label="Close" disabled={busy} onClick={close}>
          ✕
        </button>
      </div>
      <fieldset disabled={busy}>
        {conflict && p ? (
          <>
            <strong>{gardenName(conflict)}</strong>
            <p>
              On Drive: {saveTime(conflict.modifiedTime)}
              {localTime !== undefined && Date.parse(conflict.modifiedTime) > localTime && (
                <strong> · Newer</strong>
              )}
              <br />
              On this {isDesktop() ? 'computer' : 'phone'}: {saveTime(localTime)}
              {localTime !== undefined && Date.parse(conflict.modifiedTime) < localTime && (
                <strong> · Newer</strong>
              )}
            </p>
            <p>Your garden in this browser stays as it is if you open the Drive copy.</p>
            <button class="primary" onClick={() => void run(() => open(conflict))}>
              Open Drive copy
            </button>
            <p>
              Replaces the Drive copy from {saveTime(conflict.modifiedTime)} with the copy in this
              browser.
            </p>
            <button class="danger" onClick={() => void run(() => finish(p, conflict))}>
              Replace Drive copy
            </button>
            <button class="ghost" onClick={close}>
              Cancel
            </button>
          </>
        ) : files && connected() ? (
          <>
            {!files.length && <p>No gardens saved to this Drive yet.</p>}
            {files.map((file) => (
              <div class="drive-entry" key={file.id}>
                <button class="link" onClick={() => void run(() => open(file))}>
                  {gardenName(file)}
                </button>
                <div class="small muted">
                  On Drive: {saveTime(file.modifiedTime)}
                  {file.id === openId && <strong> · open here</strong>}
                </div>
                <div class="drive-entry-actions">
                  <button class="ghost" onClick={() => void run(() => rename(file))}>
                    Rename
                  </button>
                  <button class="ghost" onClick={() => void run(() => remove(file))}>
                    Delete from Drive
                  </button>
                </div>
              </div>
            ))}
          </>
        ) : (
          <>
            {!connected() && (
              <p>
                Google will ask for access to this app’s folder only. We can’t see your gardens or
                your other files.{' '}
                <a href="/privacy" target="_blank" rel="noopener">
                  Privacy
                </a>
              </p>
            )}
            {p && (
              <>
                <p>
                  “{p.name}” goes in a hidden app folder, not your Drive file list; remove all app
                  data in Drive settings → Manage apps.
                </p>
                {bd && !bd.google && (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        disabled={bd.credit === STATE}
                        checked={picture}
                        onChange={(e) => setPicture(e.currentTarget.checked)}
                      />
                      Include my aerial/plan picture
                    </label>
                    <small>
                      {bd.credit === STATE
                        ? 'This aerial is view-only.'
                        : 'The picture may show your address.'}
                    </small>
                  </>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={keep}
                    onChange={(e) => setKeep(e.currentTarget.checked)}
                  />
                  Save changes to Drive automatically
                </label>
                {keep && (
                  <small>
                    While this garden is open and connected, changes save after 35 seconds.
                  </small>
                )}
              </>
            )}
            <button class="primary" disabled={!ready} onClick={() => void run(submit)}>
              {connected()
                ? p
                  ? 'Save'
                  : 'Show gardens'
                : p
                  ? 'Connect Google Drive and save'
                  : 'Connect Google Drive'}
            </button>
          </>
        )}
        {connected() && !conflict && (
          <button
            class="link"
            onClick={() => {
              setAuto(null);
              disconnect();
              revisions.clear();
              setState({ driveSnapshot: null });
              close();
            }}
          >
            Disconnect Google Drive
          </button>
        )}
      </fieldset>
      {busy && <p role="status">Please wait…</p>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
