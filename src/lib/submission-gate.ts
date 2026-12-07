/** Keeps the button and request lock in sync, including validation and error paths. */
export function createSubmissionGate() {
  let pending = false;
  return async (setPending: (value: boolean) => void, submit: () => Promise<void>): Promise<boolean> => {
    if (pending) return false;
    pending = true;
    setPending(true);
    try {
      await submit();
      return true;
    } finally {
      pending = false;
      setPending(false);
    }
  };
}
