/**
 * In-memory stand-in for the Durable Object storage surface that
 * RateLimiterDurableObject uses (KV-style get/put/deleteAll plus the alarm
 * API). Test-only: the Worker entrypoint never imports it.
 *
 * `deleteAll()` leaves the alarm in place, the conservative reading of the
 * platform contract, so the class under test must delete its alarm itself.
 */

export function createInMemoryStorage(initial: Record<string, unknown> = {}) {
  const store = new Map<string, unknown>(Object.entries(initial));
  let alarmAt: number | null = null;

  const storage = {
    get: async (key: string) => store.get(key),
    put: async (keyOrEntries: string | Record<string, unknown>, value?: unknown) => {
      if (typeof keyOrEntries === 'string') {
        store.set(keyOrEntries, value);
      } else {
        for (const [key, entry] of Object.entries(keyOrEntries)) store.set(key, entry);
      }
    },
    deleteAll: async () => {
      store.clear();
    },
    getAlarm: async () => alarmAt,
    setAlarm: async (scheduledTime: number | Date) => {
      alarmAt = typeof scheduledTime === 'number' ? scheduledTime : scheduledTime.getTime();
    },
    deleteAlarm: async () => {
      alarmAt = null;
    },
  };

  return {
    storage: storage as unknown as DurableObjectStorage,
    store,
    alarmAt: () => alarmAt,
  };
}
