import { createReadStream } from 'node:fs';
import { mkdir, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import type { BlobStorage } from '../core/context.js';

/** Local-disk blob storage. Keys are confined to the root directory. */
export function fileStorage(rootDir: string): BlobStorage {
  const root = resolve(rootDir);
  const pathOf = (key: string) => {
    const full = resolve(root, key);
    if (!full.startsWith(root + sep)) throw new Error('Invalid storage key');
    return full;
  };
  return {
    async put(key, data) {
      const path = pathOf(key);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, data);
    },
    async size(key) {
      try {
        return (await stat(pathOf(key))).size;
      } catch {
        return null;
      }
    },
    async read(key, range) {
      return createReadStream(pathOf(key), range ? { start: range.start, end: range.end } : {});
    },
    async remove(key) {
      await rm(pathOf(key), { force: true });
    },
  };
}

export function memoryStorage(): BlobStorage {
  let blobs = new Map<string, Buffer>();
  return {
    async put(key, data) {
      blobs = new Map(blobs).set(key, Buffer.from(data));
    },
    async size(key) {
      return blobs.get(key)?.length ?? null;
    },
    async read(key, range) {
      const data = blobs.get(key) ?? Buffer.alloc(0);
      return Readable.from([range ? data.subarray(range.start, range.end + 1) : data]);
    },
    async remove(key) {
      const next = new Map(blobs);
      next.delete(key);
      blobs = next;
    },
  };
}
