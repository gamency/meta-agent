/**
 * duration 格式化（shared，T1.4 立）——统计带/概览页共用的耗时格式化。
 * 毫秒 → 人话（PRD §7.6「完成时间（效率）」）："6.2 天" 风格。
 * null → '—'（无数据不假装，PRD §9 诚实口径）；0 是真值（显示 "0s"）。
 *
 * 纯函数，可单测；T1.4 概览页与 T3.x 统计展示共用，不各自手写。
 */
export const MS_PER_SECOND = 1000
export const MS_PER_MINUTE = 60 * MS_PER_SECOND
export const MS_PER_HOUR = 60 * MS_PER_MINUTE
export const MS_PER_DAY = 24 * MS_PER_HOUR

/**
 * formatDuration：毫秒 → 人话。
 * < 1 分钟 → "Ns"；< 1 小时 → "Nm"；< 1 天 → "Nh"；否则 "N.N 天"。
 * 负数/非法 → '—'（数据问题不假装）；null/undefined → '—'。
 */
export function formatDuration(ms) {
  if (ms == null || !Number.isFinite(ms)) return '—'
  if (ms < 0) return '—'
  if (ms < MS_PER_MINUTE) return `${Math.round(ms / MS_PER_SECOND)}s`
  if (ms < MS_PER_HOUR) return `${Math.round(ms / MS_PER_MINUTE)}m`
  if (ms < MS_PER_DAY) return `${Math.round(ms / MS_PER_HOUR)}h`
  return `${(ms / MS_PER_DAY).toFixed(1)} 天`
}

/** formatDurationDays：只用于"天"粒度展示（统计带中位数等）；
 * < 1 天回 null（不足一天不显示"0.1 天"这种误导值，由调用方决定降级粒度）。 */
export function formatDurationDays(ms) {
  if (ms == null || !Number.isFinite(ms) || ms < MS_PER_DAY) return null
  return `${(ms / MS_PER_DAY).toFixed(1)} 天`
}
