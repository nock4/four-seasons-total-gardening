import type { Project } from '@fstg/schemas';
import { projectForExport } from './aerial';
import { exportProjectText, FILE_EXT } from './projectFile';

const clientId = (
  import.meta.env.VITE_GOOGLE_CLIENT_ID ??
  '716900054073-4ceggoo5dm5dkk1pj38fmq8jmbg5v1a6.apps.googleusercontent.com'
).trim();
export function driveAvailable(origin: string, id = clientId) {
  return (
    !!id &&
    ['https://four-seasons-total-gardening.pages.dev', 'http://localhost:4318'].includes(origin)
  );
}
const scope = 'https://www.googleapis.com/auth/drive.appdata';
interface Identity {
  accounts: {
    oauth2: {
      initTokenClient(options: {
        client_id: string;
        scope: string;
        include_granted_scopes: boolean;
        callback: (result: { access_token?: string; expires_in: number; scope?: string }) => void;
        error_callback: () => void;
      }): { requestAccessToken(options: { prompt: string }): void };
    };
  };
}
let identity: Promise<Identity> | undefined;
let access: { token: string; until: number } | undefined;
export const connected = () => !!access && access.until > Date.now();
export function disconnect() {
  access = undefined;
}

// Load on opening the Drive sheet, so the popup can start directly from a click.
export function loadIdentity() {
  if (!driveAvailable(location.origin)) throw new Error('Drive unavailable');
  return (identity ??= new Promise<Identity>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.referrerPolicy = 'origin';
    const fail = () => {
      identity = undefined;
      script.remove();
      reject(new Error('Google unavailable'));
    };
    script.onerror = fail;
    script.onload = () => {
      const api = (window as Window & { google?: Identity }).google;
      if (api?.accounts.oauth2) resolve(api);
      else fail();
    };
    document.head.append(script);
  }));
}
export async function connect() {
  if (connected()) return;
  const google = await loadIdentity();
  await new Promise<void>((resolve, reject) => {
    const cancel = () =>
      reject(new DriveError('Google didn’t connect. Allow pop-ups and try again, or use a file.'));
    google.accounts.oauth2
      .initTokenClient({
        client_id: clientId,
        scope,
        include_granted_scopes: false,
        error_callback: cancel,
        callback: (r) => {
          if (!r.access_token || !r.scope?.split(' ').includes(scope)) return cancel();
          access = {
            token: r.access_token,
            until: Date.now() + Number(r.expires_in) * 1000 - 30000,
          };
          resolve();
        },
      })
      .requestAccessToken({ prompt: 'consent' });
  });
}
export class DriveError extends Error {}
export interface DriveFile {
  id: string;
  name: string;
  modifiedTime: string;
  version: string;
  appProperties?: { garden?: string };
}
const fields = 'id,name,modifiedTime,version,appProperties';
const files = '/drive/v3/files';
const path = (file: DriveFile) => `${files}/${encodeURIComponent(file.id)}`;
async function request(url: string, init: RequestInit = {}) {
  if (!connected()) throw new DriveError('Reconnect to Google Drive to continue.');
  const res = await fetch('https://www.googleapis.com' + url, {
    ...init,
    cache: 'no-store',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    headers: { ...init.headers, Authorization: `Bearer ${access!.token}` },
  });
  if (res.status === 401) {
    disconnect();
    throw new DriveError('Reconnect to Google Drive to continue.');
  }
  if (res.status === 412 || res.status === 404)
    throw new DriveError('The Drive copy changed. Close this window and try again.');
  if (!res.ok)
    throw new DriveError(
      'Drive couldn’t finish that. Check your connection and available Drive space.',
    );
  return res;
}
export async function listDrive() {
  const query = new URLSearchParams({
    spaces: 'appDataFolder',
    q: 'trashed = false',
    orderBy: 'modifiedTime desc',
    fields: `nextPageToken,files(${fields})`,
  });
  const result: DriveFile[] = [];
  for (;;) {
    const page: { files: DriveFile[]; nextPageToken?: string } = await (
      await request(`${files}?${query}`)
    ).json();
    result.push(...page.files.filter((f) => f.name.endsWith(FILE_EXT)));
    if (!page.nextPageToken) return result;
    query.set('pageToken', page.nextPageToken);
  }
}
export function sameRevision(a: DriveFile | undefined, b: DriveFile) {
  return (
    a?.id === b.id && !!a.version && a.version === b.version && a.modifiedTime === b.modifiedTime
  );
}
export const gardenName = (f: DriveFile) => f.name.slice(0, -FILE_EXT.length);
export const driveName = (name: string) => (name.trim() || 'My garden') + FILE_EXT;
// Keep the selected file and revision together. An unknown baseline (e.g. after
// reloading) must never authorize overwriting an existing file.
export function matchDrive(list: DriveFile[], p: Project, base?: DriveFile) {
  return list.find((f) => f.id === base?.id) ?? list.find((f) => f.appProperties?.garden === p.id);
}
export function driveText(p: Project, picture?: { image: string }) {
  // Even an opted-in picture does not need its map coordinates.
  return exportProjectText(projectForExport(p, picture ? { image: picture.image } : null));
}
async function guard(file: DriveFile): Promise<Record<string, string>> {
  const res = await request(`${path(file)}?fields=${fields}`);
  if (!sameRevision(file, await res.json()))
    throw new DriveError('The Drive copy changed. Close this window and try again.');
  const tag = res.headers.get('etag');
  return tag ? { 'If-Match': tag } : {};
}
export async function readDrive(file: DriveFile) {
  const headers = await guard(file);
  return (await request(`${path(file)}?alt=media`, { headers })).text();
}
export async function deleteDrive(file: DriveFile) {
  await request(path(file), { method: 'DELETE', headers: await guard(file) });
}
export async function renameDrive(file: DriveFile, name: string): Promise<DriveFile> {
  return (
    await request(`${path(file)}?fields=${fields}`, {
      method: 'PATCH',
      headers: { ...(await guard(file)), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: driveName(name) }),
    })
  ).json();
}
export async function writeDrive(p: Project, text: string, file?: DriveFile): Promise<DriveFile> {
  const meta = file
    ? { name: file.name }
    : { name: driveName(p.name), parents: ['appDataFolder'], appProperties: { garden: p.id } };
  const boundary = 'fstg_' + crypto.randomUUID();
  const part = (data: string) =>
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${data}\r\n`;
  return (
    await request(`/upload${file ? path(file) : files}?uploadType=multipart&fields=${fields}`, {
      method: file ? 'PATCH' : 'POST',
      headers: {
        ...(file ? await guard(file) : {}),
        'Content-Type': `multipart/related; boundary=${boundary}`,
      },
      body: part(JSON.stringify(meta)) + part(text) + `--${boundary}--`,
    })
  ).json();
}
