// Only the scene that most recently acquired foreground focus may publish or clear
// the active rig. A short synchronous handover retains frames for the same model.
export function createGuardianRigOwner(apply: (sha: string | null) => void) {
  let current: { session: string } | null = null;
  return {
    owns(session: string) { return current?.session === session; },
    acquire(session: string) {
      const lease = { session };
      current = lease;
      return () => {
        if (current !== lease) return;
        current = null;
        queueMicrotask(() => { if (!current) apply(null); });
      };
    },
    register(session: string, sha: string) {
      if (current?.session !== session || !/^[a-f0-9]{64}$/.test(sha)) return false;
      apply(sha);
      return true;
    },
  };
}
