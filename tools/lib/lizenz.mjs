// Enigma level licences: which ones let Murmel take a level, and the licence it shows.

const OK = /GPL|GPJ|Donated to Enigma|public domain/i;

/** <el:license el:type="…">; levels with wrapped XML break the line between the two (gorg, sadie). */
export const LICENCE = /<el:license\s+el:type="([^"]*)"/;

/** Whether a licence type lets Murmel take the level (also for libraries). */
export const licenceOk = (l) => OK.test(l);

/**
 * The licence Murmel takes the level under, or null. The type counts; a "special" licence counts as
 * "public domain" when its text releases the level into the public domain (Spaceship Control:
 * "irrevocably releases all rights … becoming part of the public domain").
 */
export function levelLicence(xml) {
  const type = LICENCE.exec(xml)?.[1] ?? '';
  if (licenceOk(type)) return type;
  if (type === 'special') {
    const text = /<el:license\s[^>]*[^/]>([\s\S]*?)<\/el:license>/.exec(xml)?.[1] ?? '';
    if (/releases? all rights/i.test(text) && /public domain/i.test(text)) return 'public domain';
  }
  return null;
}
