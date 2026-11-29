import { notFound } from '../lib/errors.js';
import { STORE_KEYS, type Collection, type Identified, type Store } from './store.js';

const matches = <R>(record: R, where: Partial<R>): boolean =>
  Object.entries(where).every(([key, value]) => (record as Record<string, unknown>)[key] === value);

const clone = <R>(record: R): R => structuredClone(record);

export function memoryCollection<R extends Identified>(): Collection<R> {
  let rows = new Map<string, R>();

  return {
    async insert(record) {
      if (rows.has(record.id)) throw new Error(`Duplicate id ${record.id}`);
      rows = new Map(rows).set(record.id, clone(record));
      return clone(record);
    },
    async update(id, patch) {
      const current = rows.get(id);
      if (!current) throw notFound('Record');
      const next = { ...current, ...patch, id } as R;
      rows = new Map(rows).set(id, clone(next));
      return clone(next);
    },
    async upsert(record) {
      rows = new Map(rows).set(record.id, clone(record));
      return clone(record);
    },
    async get(id) {
      const row = rows.get(id);
      return row ? clone(row) : null;
    },
    async find(where = {}) {
      return [...rows.values()].filter((row) => matches(row, where)).map(clone);
    },
    async findOne(where) {
      const row = [...rows.values()].find((r) => matches(r, where));
      return row ? clone(row) : null;
    },
    async remove(id) {
      const next = new Map(rows);
      next.delete(id);
      rows = next;
    },
    async removeWhere(where) {
      const kept = [...rows.values()].filter((row) => !matches(row, where));
      const removed = rows.size - kept.length;
      rows = new Map(kept.map((row) => [row.id, row]));
      return removed;
    },
  };
}

export function createMemoryStore(): Store {
  return Object.fromEntries(STORE_KEYS.map((key) => [key, memoryCollection()])) as unknown as Store;
}
