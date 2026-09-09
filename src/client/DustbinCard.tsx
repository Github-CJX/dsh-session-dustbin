/**
 * The dsh-session-dustbin settings card: lists the sessions in the archive set
 * and permanently deletes one on request.
 *
 * Deliberately head-frame only: every row shows what the host read from the
 * session's projection head frame (title / creation time / workspace), and
 * there is NO conversation viewer — no session log is ever decoded.
 *
 * The markup mirrors the platform's own `PluginCard` shell (header with
 * name/description/pill + chevron, body, footer) and its `fields` row pattern,
 * so this card is indistinguishable from its siblings (终端 / agent 循环 / …)
 * in Settings → 插件 → 可配置.
 *
 * @module dsh-session-dustbin/client/DustbinCard
 */

import { useCallback, useEffect, useState } from 'react'
import type { PropsLocale, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import { IconChevronDownOutline14, RiskConfirmation } from '@deepseek-ai/dsh-client-ui-primitives'
import { DUSTBIN_API, type DeleteResult, type ListResult, type SessionRow } from './protocol.ts'
import { format, type DustbinLocaleKey } from './locales.ts'
import { menuInjectionStatus } from './sidebar-menu.tsx'
import css from './dustbin-card.module.css'

/** The registrant-side face the card's slot entry injects. */
export interface DustbinCardFace {
  /** Same-origin fetch for the loopback bridge routes. */
  fetchFn: typeof fetch
}

/** Props the composed settings entry receives. */
export type DustbinCardProps =
  PropsRuntime<'settings.plugin.item'>
  & PropsLocale<'dsh-session-dustbin'>
  & DustbinCardFace

/** Parse a bridge response defensively. */
async function readBridgeJson<T>(response: Response): Promise<T> {
  if (!response.ok) throw new Error(`HTTP ${response.status}`)
  const text = await response.text()
  if (text.trim() === '') throw new Error('empty response')
  return JSON.parse(text) as T
}

/** "N 分钟前 / N 天前" from an epoch-ms timestamp, through the dictionary. */
function relativeTime(ms: number, t: (key: DustbinLocaleKey, values?: Record<string, string | number>) => string): string {
  if (ms <= 0) return t('row.unknownTime')
  const minutes = Math.floor((Date.now() - ms) / 60000)
  if (minutes < 1) return t('time.justNow')
  if (minutes < 60) return t('time.minutes', { n: minutes })
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return t('time.hours', { n: hours })
  const days = Math.floor(hours / 24)
  if (days < 30) return t('time.days', { n: days })
  return new Date(ms).toLocaleString()
}

/** Short id suffix for the row meta line. */
function shortId(id: string): string {
  return id.replace(/^session-/, '').slice(0, 8)
}

/**
 * Render the session-dustbin card.
 * @param props - locale seat + the loopback fetch face.
 * @returns the card element.
 */
export function DustbinCard(props: DustbinCardProps) {
  const { t: raw, fetchFn } = props
  const t = useCallback(
    (key: DustbinLocaleKey, values?: Record<string, string | number>) => format(raw(key), values),
    [raw],
  )

  const [rows, setRows] = useState<SessionRow[] | undefined>(undefined)
  const [orphans, setOrphans] = useState(0)
  const [error, setError] = useState<string | undefined>(undefined)
  const [notice, setNotice] = useState<string | undefined>(undefined)
  const [open, setOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | undefined>(undefined)
  const [target, setTarget] = useState<SessionRow | undefined>(undefined)
  const [acknowledged, setAcknowledged] = useState(false)
  const [bridgeUp, setBridgeUp] = useState<boolean | undefined>(undefined)

  const load = useCallback(async () => {
    setError(undefined)
    try {
      const response = await fetchFn(DUSTBIN_API.list, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      })
      const body = await readBridgeJson<ListResult>(response)
      if (body.ok !== true) throw new Error(body.message ?? 'list failed')
      setBridgeUp(true)
      setRows(body.sessions ?? [])
      setOrphans((body.orphans ?? []).length)
    } catch (loadError) {
      setBridgeUp(false)
      setRows([])
      setError(loadError instanceof Error && loadError.message !== ''
        ? t('card.loadFailed', { message: loadError.message })
        : t('card.bridgeUnavailable'))
    }
  }, [fetchFn, t])

  useEffect(() => { void load() }, [load])

  const onDelete = useCallback(async (session: SessionRow) => {
    setBusyId(session.id)
    setNotice(undefined)
    setError(undefined)
    try {
      const response = await fetchFn(DUSTBIN_API.delete, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sessionId: session.id }),
      })
      const body = await readBridgeJson<DeleteResult>(response)
      if (body.ok !== true) throw new Error(body.message ?? 'delete failed')
      setNotice(body.archiveError === undefined
        ? t('action.deleted')
        : t('action.deleteFailed', { message: body.archiveError }))
    } catch (deleteError) {
      setError(t('action.deleteFailed', {
        message: deleteError instanceof Error ? deleteError.message : String(deleteError),
      }))
    } finally {
      setBusyId(undefined)
      setTarget(undefined)
      setAcknowledged(false)
      void load()
    }
  }, [fetchFn, load, t])

  const archived = (rows ?? []).filter((row) => row.archived)
  const title = raw('card.title')

  return (
    <li className={open ? `${css.card} ${css.cardOpen}` : css.card}>
      <button
        type="button"
        className={css.header}
        aria-expanded={open}
        aria-label={`${open ? 'collapse' : 'expand'}: ${title}`}
        onClick={() => { setOpen(!open) }}
      >
        <span className={css.headText}>
          <span className={css.name}>{title}</span>
          <span className={css.description}>{raw('card.description')}</span>
        </span>
        {archived.length > 0
          ? <span className={css.pending}>{t('card.archivedCount', { n: archived.length })}</span>
          : null}
        <IconChevronDownOutline14 className={open ? `${css.chevron} ${css.chevronOpen}` : css.chevron} />
      </button>
      {open
        ? (
          <div className={css.body}>
            {error !== undefined ? <p className={css.failed} role="status">{error}</p> : null}
            {notice !== undefined ? <p className={css.note} role="status">{notice}</p> : null}
            {rows === undefined ? <p className={css.empty}>{raw('card.loading')}</p> : null}
            {rows !== undefined && archived.length === 0
              ? <p className={css.empty}>{raw('card.empty')}</p>
              : null}
            {archived.map((session) => (
              <div key={session.id} className={css.field}>
                <div className={css.head}>
                  <span className={css.label} title={session.id}>{session.title}</span>
                  <span className={css.badges}>
                    {session.workspace !== '' ? <span className={css.badge}>{session.workspace}</span> : null}
                    <span className={css.badgeMuted}>{relativeTime(session.createdAt, t)}</span>
                    <span className={css.badgeMuted}>{t('row.shortId', { id: shortId(session.id) })}</span>
                  </span>
                  {busyId !== session.id
                    ? (
                      <button
                        type="button"
                        className={css.danger}
                        onClick={() => { setTarget(session); setAcknowledged(false) }}
                      >
                        {raw('action.delete')}
                      </button>
                    )
                    : <span className={css.badgeMuted}>{raw('action.deleting')}</span>}
                </div>
              </div>
            ))}
            {orphans > 0 ? <p className={css.hint}>{t('card.orphanHint', { n: orphans })}</p> : null}
            <p className={css.hint}>
              {bridgeUp === false
                ? raw('card.bridgeUnavailable')
                : menuInjectionStatus.injected > 0
                  ? t('card.injectionActive', { n: menuInjectionStatus.injected })
                  : raw('card.injectionIdle')}
            </p>
            <div className={css.footer}>
              <button type="button" className={css.refresh} onClick={() => { void load() }}>
                {raw('card.refresh')}
              </button>
            </div>
          </div>
        )
        : null}
      <RiskConfirmation
        open={target !== undefined}
        title={raw('confirm.title')}
        description={target === undefined ? '' : t('confirm.body', { name: target.title })}
        acknowledgeLabel={raw('confirm.ack')}
        cancelLabel={raw('confirm.cancel')}
        confirmLabel={raw('confirm.confirm')}
        acknowledged={acknowledged}
        onAcknowledgedChange={setAcknowledged}
        onCancel={() => { setTarget(undefined); setAcknowledged(false) }}
        onConfirm={() => { if (target !== undefined) void onDelete(target) }}
      />
    </li>
  )
}
