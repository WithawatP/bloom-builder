/**
 * Non-secret hint that this browser has signed in before. Without it, a reload skips the
 * /auth/refresh call, so anonymous visitors don't fire a 401 on every page.
 */
export const SESSION_HINT_KEY = 'bb_has_session';

/**
 * Inline script at the top of <body>: marks <html data-session> before the first paint when the
 * hint is set, so the header's account slot can reserve the width of the button that will replace
 * its placeholder (#7) — the server cannot know which one it will be.
 */
export const SESSION_HINT_SCRIPT = `try{if(localStorage.getItem(${JSON.stringify(SESSION_HINT_KEY)})==='1')document.documentElement.setAttribute('data-session','')}catch(e){}`;
