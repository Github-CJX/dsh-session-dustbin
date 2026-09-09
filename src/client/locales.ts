/**
 * Locale dictionaries for dsh-session-dustbin (zh / en).
 *
 * Templates use `{name}` placeholders interpolated by {@link format}.
 * @module dsh-session-dustbin/client/locales
 */

/** Chinese copy (the source of truth for the key set). */
export const zh = {
  'card.title': '会话纸篓',
  'card.description': '管理已归档会话：只读头帧，删除即永久清除本地数据。',
  'card.loading': '正在读取会话头帧…',
  'card.empty': '没有已归档的会话。',
  'card.refresh': '刷新',
  'card.archivedCount': '已归档 {n}',
  'card.orphanHint': '另有 {n} 条归档标记已无对应数据（重启 DSH 后自动清理）。',
  'card.bridgeUnavailable': '宿主桥未就绪（插件未加载或非本机访问）。',
  'card.loadFailed': '读取失败：{message}',
  'card.injectionActive': '左侧会话菜单注入已生效（已注入 {n} 次）。',
  'card.injectionIdle': '左侧会话菜单注入待命中：打开任意会话行的「⋯」菜单即可看到「删除会话」。',
  'row.workspace': '工作区 {name}',
  'row.shortId': 'ID {id}',
  'row.unknownTime': '时间未知',
  'time.justNow': '刚刚',
  'time.minutes': '{n} 分钟前',
  'time.hours': '{n} 小时前',
  'time.days': '{n} 天前',
  'action.delete': '删除会话',
  'action.deleting': '正在删除…',
  'action.deleted': '已删除。',
  'action.deleteFailed': '删除失败：{message}',
  'action.locateFailed': '无法定位该会话，请到「设置 → 插件 → 会话纸篓」中删除。',
  'confirm.title': '删除会话',
  'confirm.body': '将永久删除「{name}」：先归档（侧边栏立即收走该行），随后删除本地会话目录与头帧缓存。此操作不可恢复。',
  'confirm.ack': '我了解这会永久删除，且无法恢复',
  'confirm.cancel': '取消',
  'confirm.confirm': '删除',
  'menu.item': '删除会话',
  'menu.confirmBody': '确定永久删除「{name}」吗？其对话记录与本地文件将一并清除，且不可恢复。',
} as const

/** English copy. */
export const en: Record<keyof typeof zh, string> = {
  'card.title': 'Session Dustbin',
  'card.description': 'Manage archived sessions: head-frame only; deleting removes local data for good.',
  'card.loading': 'Reading session head frames…',
  'card.empty': 'No archived sessions.',
  'card.refresh': 'Refresh',
  'card.archivedCount': '{n} archived',
  'card.orphanHint': '{n} archive marker(s) have no data left (cleaned up on the next DSH start).',
  'card.bridgeUnavailable': 'Host bridge unavailable (plugin not loaded, or not a loopback browser).',
  'card.loadFailed': 'Load failed: {message}',
  'card.injectionActive': 'Sidebar menu injection active ({n} injected).',
  'card.injectionIdle': 'Sidebar menu injection waiting: open any session row\'s "⋯" menu to see "Delete session".',
  'row.workspace': 'Workspace {name}',
  'row.shortId': 'ID {id}',
  'row.unknownTime': 'unknown time',
  'time.justNow': 'just now',
  'time.minutes': '{n} min ago',
  'time.hours': '{n} h ago',
  'time.days': '{n} d ago',
  'action.delete': 'Delete session',
  'action.deleting': 'Deleting…',
  'action.deleted': 'Deleted.',
  'action.deleteFailed': 'Delete failed: {message}',
  'action.locateFailed': 'Could not locate that session; delete it from Settings → Plugins → Session Dustbin.',
  'confirm.title': 'Delete session',
  'confirm.body': 'Permanently delete "{name}": it is archived first (the sidebar drops the row immediately), then the local session directory and head-frame cache are removed. This cannot be undone.',
  'confirm.ack': 'I understand this is permanent and cannot be undone',
  'confirm.cancel': 'Cancel',
  'confirm.confirm': 'Delete',
  'menu.item': 'Delete session',
  'menu.confirmBody': 'Permanently delete "{name}"? Its conversation log and local files are removed and cannot be recovered.',
}

/** Locale key union. */
export type DustbinLocaleKey = keyof typeof zh

/** Interpolate `{name}` placeholders (the platform's t() is not relied on). */
export function format(template: string, values: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => {
    const value = values[key]
    return value === undefined ? match : String(value)
  })
}

/** Copy bundle shape registered into the client locale seat. */
export interface DustbinCopy {
  /** Raw template lookup. */
  raw: (key: DustbinLocaleKey) => string
  /** Interpolated template lookup. */
  t: (key: DustbinLocaleKey, values?: Record<string, string | number>) => string
}

/**
 * Build a copy helper from a dictionary resolver.
 * @param resolve - returns the dictionary for the active language.
 * @returns the copy bundle used by the card and the menu injector.
 */
export function makeCopy(resolve: () => Record<string, string>): DustbinCopy {
  const raw = (key: DustbinLocaleKey): string => resolve()[key] ?? zh[key]
  return { raw, t: (key, values) => format(raw(key), values) }
}
