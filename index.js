export function apply(ctx) {
  return ctx.effect(() => () => {}, 'gate-spike: host registration (read-only consumer)')
}
