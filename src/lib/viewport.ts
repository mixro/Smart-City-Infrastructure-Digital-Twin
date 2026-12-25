/** Same breakpoint as the stylesheet: below it the app uses the phone layout. */
export const MOBILE_QUERY = '(max-width: 820px)'
export const isMobile = () => typeof window !== 'undefined' && window.matchMedia(MOBILE_QUERY).matches
/** Phones held sideways too: they are wide enough for the desktop layout, but have little height for floating panels. */
export const isSmallScreen = () => isMobile() || (typeof window !== 'undefined' && window.matchMedia('(max-height: 500px)').matches)
