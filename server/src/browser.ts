/**
 * Coarse browser category of a Herkunft report (docs/SPEC-herkunft.md, „Browser-Kategorie“): read from
 * the User-Agent header of POST /api/herkunft and reduced to one word of a fixed list. Only that word is
 * counted; the header itself, versions, device names or anything else from it are never stored or logged.
 * The aim is to tell real browsers from automatic calls (headless browsers, crawlers, link previews).
 */

export const BROWSER = [
  'chrome-android',
  'chrome-desktop',
  'chrome-ios',
  'safari-ios',
  'safari-mac',
  'firefox',
  'edge',
  'samsung',
  'youtube-app',
  'andere-app',
  'headless',
  'bot',
  'sonstige',
] as const;
export type Browser = (typeof BROWSER)[number];
/** Rows counted before the category existed (migration 019); never written by the API. */
export const BROWSER_UNBEKANNT = 'unbekannt';

/** Headless and test browsers: Puppeteer, Playwright and Selenium default to HeadlessChrome; Lighthouse and PageSpeed name themselves. */
const HEADLESS = /HeadlessChrome|Headless|Puppeteer|Playwright|Chrome-Lighthouse|Lighthouse|PhantomJS|Selenium|Cypress|PTST\//i;

/**
 * Crawlers, link previews and plain HTTP clients. „bot/“ needs the slash, so a phone named „CUBOT“ is no
 * bot; a URL with a leading „+“ is the usual signature of a crawler.
 */
const BOT = new RegExp(
  [
    '[a-z]bot/',
    'Slackbot',
    'TelegramBot',
    'AdsBot',
    '\\+https?://',
    'crawl',
    'spider',
    'scrap',
    'preview',
    'fetcher',
    'facebookexternalhit',
    'facebookcatalog',
    'meta-externalagent',
    'Google-[a-z]',
    'GoogleOther',
    'Google Web Preview',
    'Mediapartners-Google',
    'APIs-Google',
    'Slack-ImgProxy',
    'WhatsApp/',
    'Mastodon/',
    'Embedly',
    'Iframely',
    'vkShare',
    'Discourse',
    '^curl/',
    '^Wget/',
    'python-',
    '^Python',
    'Go-http-client',
    'node-fetch',
    '^node$',
    'undici',
    'axios/',
    'okhttp',
    '^Java/',
    'libwww',
    'HttpClient',
    'aiohttp',
    '^Dart/',
  ].join('|'),
  'i',
);

/** The YouTube app's in-app browser: Android WebView and iOS WKWebView name the app package. */
const YOUTUBE = /com\.google\.(?:android|ios)\.youtube|\bYouTube\/\d/i;

/**
 * Other apps' in-app browsers: Facebook, Instagram, Messenger, TikTok, Snapchat, LINE, X/Twitter,
 * LinkedIn, Pinterest, Reddit, the Google app and any Android WebView („; wv)“).
 */
const APP = /FBAN\/|FBAV\/|FB_IAB|FBIOS|Instagram|Messenger|musical_ly|TikTok|Bytedance|Snapchat|\bLine\/|Twitter|LinkedInApp|\[Pinterest|Pinterest\/|Reddit\/|GSA\/|; wv\)/i;

const IOS = /iPhone|iPad|iPod/;

/** The category of a User-Agent header; anything unclear is „sonstige“, a missing header is a script („bot“). */
export function browserKategorie(ua: string | undefined): Browser {
  const s = (ua ?? '').trim();
  // every browser sends the header; a request without it comes from a script
  if (!s) return 'bot';
  if (BOT.test(s)) return 'bot';
  if (HEADLESS.test(s)) return 'headless';
  if (YOUTUBE.test(s)) return 'youtube-app';
  if (APP.test(s)) return 'andere-app';
  if (/SamsungBrowser\//.test(s)) return 'samsung';
  if (/Edg(?:e|A|iOS)?\//.test(s)) return 'edge';
  if (/Firefox\/|FxiOS\//.test(s)) return 'firefox';
  if (/CriOS\//.test(s)) return 'chrome-ios';
  if (IOS.test(s)) {
    // Safari names itself; a WKWebView of an app has no „Safari/“ (and other iOS browsers have their own token)
    if (/Version\/[\d.]+.*Safari\//.test(s) && !/OPiOS|OPT\/|YaBrowser|DuckDuckGo|Brave/.test(s)) return 'safari-ios';
    if (!/Safari\//.test(s)) return 'andere-app';
    return 'sonstige';
  }
  // Chromium relatives that name themselves stay „sonstige“
  if (/OPR\/|Opera|YaBrowser|Vivaldi|UCBrowser|DuckDuckGo|MiuiBrowser|HuaweiBrowser|Silk\//.test(s)) return 'sonstige';
  if (/Chrome\/|Chromium\//.test(s)) return /Android/.test(s) ? 'chrome-android' : 'chrome-desktop';
  if (/Macintosh/.test(s) && /Version\/[\d.]+.*Safari\//.test(s)) return 'safari-mac';
  return 'sonstige';
}
