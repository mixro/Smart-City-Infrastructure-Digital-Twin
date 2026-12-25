/** Keeps the address bar in step with the page, so a lesson or scenario can be bookmarked and shared: #/learn/congestion */
import { PAGES, useSim, type Page } from '../store/sim'

export function parseHash(hash: string): { page: Page; sub: string | null } | null {
  const [page, sub] = hash.replace(/^#\/?/, '').split('/')
  if (!(PAGES as readonly string[]).includes(page)) return null
  return { page: page as Page, sub: sub && /^[a-z0-9-]+$/.test(sub) ? sub : null }
}

export const hashFor = (page: Page, sub: string | null) => `#/${page}${sub ? `/${sub}` : ''}`

/** Full address of a page, for sharing with a class. */
export const linkTo = (page: Page, sub: string | null = null) => `${window.location.origin}${window.location.pathname}${hashFor(page, sub)}`

export function startRouting() {
  const read = () => {
    const r = parseHash(window.location.hash)
    const s = useSim.getState()
    if (r && (r.page !== s.page || r.sub !== s.sub)) s.setPage(r.page, r.sub)
  }
  read()
  const s0 = useSim.getState()
  window.history.replaceState(null, '', hashFor(s0.page, s0.sub))
  window.addEventListener('hashchange', read)
  useSim.subscribe((s, prev) => {
    if (s.page === prev.page && s.sub === prev.sub) return
    const h = hashFor(s.page, s.sub)
    if (window.location.hash !== h) window.location.hash = h
  })
}
