import {
  constants,
  openSync,
  closeSync,
  readFileSync,
  readdirSync,
  realpathSync,
  fstatSync,
  writeFileSync,
  renameSync,
  unlinkSync,
} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { basename, dirname, resolve } from 'node:path';
import { species } from '@fstg/region-us-mi-se';
import type { Project } from '@fstg/schemas';
import {
  FILE_EXT,
  parseProjectText,
  exportProjectText,
} from '../../../apps/web/src/core/projectFile';

const ids = new Set(species.map((p) => p.id));
const privateKey =
  /^(address|streetAddress|aerial|backdrop|geo|location|latitude|longitude|lat|lng|image|imageKey)$/i;
const eligible = (name: string) =>
  name.endsWith(FILE_EXT) && !name.startsWith('.') && !/[\p{Cc}:]/u.test(name);

// One folder, no traversal into subfolders, no following links even on read.
export class Gardens {
  readonly root: string;
  constructor(dir: string) {
    this.root = realpathSync(dir);
  }
  list(dir: string) {
    if (resolve(this.root, dir) !== this.root) throw Error();
    return readdirSync(this.root, { withFileTypes: true })
      .filter((e) => e.isFile() && eligible(e.name))
      .map((e) => e.name)
      .sort();
  }
  private file(path: string) {
    const file = resolve(this.root, path);
    if (dirname(file) !== this.root || !eligible(basename(file))) throw Error();
    return file;
  }
  open(path: string) {
    const fd = openSync(
      this.file(path),
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
    );
    try {
      const stat = fstatSync(fd);
      if (!stat.isFile() || stat.size > 32 * 1024 * 1024) throw Error();
      // Discard private branches before validation, engine use or serialization. Never resolve image keys.
      const clean = JSON.parse(readFileSync(fd, 'utf8'), (key, value) =>
        privateKey.test(key) ? undefined : value,
      );
      const parsed = parseProjectText(JSON.stringify(clean), ids);
      if (!parsed.ok) throw Error();
      return parsed.project;
    } finally {
      closeSync(fd);
    }
  }
  save(path: string, project: Project, overwrite = false, confirmation?: string) {
    const file = this.file(path);
    const text = exportProjectText(project);
    if (!overwrite) {
      writeFileSync(file, text, { flag: 'wx', mode: 0o600 });
      return;
    }
    if (confirmation !== `OVERWRITE ${basename(file)}`) throw Error();
    this.open(path); // Only replace an existing, valid garden. Rename rather than truncating a link.
    const tmp = resolve(this.root, `.${randomUUID()}.tmp`);
    writeFileSync(tmp, text, { flag: 'wx', mode: 0o600 });
    try {
      renameSync(tmp, file);
    } catch (e) {
      unlinkSync(tmp);
      throw e;
    }
  }
  proposal(path: string, project: Project) {
    const stem = basename(path, FILE_EXT).replace(/\.proposal-\d+$/, '');
    for (let i = 1; i <= 10000; i++) {
      const name = `${stem}.proposal-${i}${FILE_EXT}`;
      try {
        this.save(name, project);
        return name;
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'EEXIST') throw e;
      }
    }
    throw Error();
  }
}
