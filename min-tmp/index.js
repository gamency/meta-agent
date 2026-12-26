/**
 * Host half of the meta-agent-shell bundle (SPEC-05 §二).
 *
 * The shell is read-only over workspace L3 files (SPEC-04 red line): this half
 * registers no filesystem, timer, or writer. It owns a no-op effect so the
 * fiber's cleanup contract is explicit — the Client module (./client.js)
 * owns all rendering. No Config declaration in segment 1 (optional export;
 * the framework's Config validation is not needed for a read-only shell).
 */

/**
 * Register the shell's host resources and return their cleanup.
 * @param ctx - Host context; unused beyond effect ownership in segment 1.
 * @returns the disposer that removes everything registered here.
 */
export function apply(ctx) {
  return ctx.effect(() => {
    // No side-effect factory: the shell reads L3 files only through the Client
    // Remote (dsh-api-workspace-files), never through a Host writer.
    return () => {}
  }, 'meta-agent-shell: read-only host registration')
}
