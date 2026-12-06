import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import Dexie from 'dexie';

describe('database upgrade', () => {
  it('opens a version 1 database without losing workouts', async () => {
    const old = new Dexie('strength-5x5');
    old.version(1).stores({ exercises: 'id', templates: 'id, order', sessions: 'id, date, status', meta: 'key' });
    await old.open();
    await old.table('sessions').add({ id: 's1', date: '2026-01-01T18:00:00.000Z', status: 'done', entries: [] });
    old.close();

    const { db } = await import('./db');
    await db.open();
    expect(db.verno).toBe(2);
    expect(await db.sessions.get('s1')).toMatchObject({ id: 's1' });
    expect(await db.foodEntries.count()).toBe(0);
    db.close();
  });
});
