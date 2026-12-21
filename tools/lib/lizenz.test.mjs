// node --test "tools/**/*.test.mjs": which licence of an Enigma level lets Murmel take it.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { levelLicence } from './lizenz.mjs';

const lic = (attrs, body) => `<el:copyright>x</el:copyright>\n<el:license ${attrs}${body === undefined ? '/>' : `>${body}</el:license>`}`;

test('Lizenz: GPL, gespendet und gemeinfrei im Typfeld gelten', () => {
  assert.equal(levelLicence(lic('el:type="GPL v2.0 or above" el:open="true"')), 'GPL v2.0 or above');
  assert.equal(levelLicence(lic('el:type="Donated to Enigma"')), 'Donated to Enigma');
  assert.equal(levelLicence(lic('el:type="public domain"')), 'public domain');
});

test('Lizenz: leeres Typfeld oder fremde Lizenz gilt nicht (Across the Waterbyss)', () => {
  assert.equal(levelLicence(lic('el:type="" el:open="true"')), null);
  assert.equal(levelLicence(lic('el:type="special" el:open="true"', '\n  All rights reserved.\n')), null);
  assert.equal(levelLicence('<el:level/>'), null);
});

test('Lizenz: „special“ mit gemeinfreiem Text gilt als public domain (Spaceship Control)', () => {
  const body = '\n        The author of this level, Safalra (Stephen Morley), irrevocably releases all rights to the level, with the intention of it becoming part of the public domain. Because the level is released into the public domain, it comes with no warranty.\n      ';
  assert.equal(levelLicence(lic('el:type="special" el:open="true"', body)), 'public domain');
});

test('Lizenz: Zeilenumbruch zwischen Tag und Typ (gorg, sadie)', () => {
  assert.equal(levelLicence('<el:license\nel:type="GPL v2.0 or above" el:open="true"/>'), 'GPL v2.0 or above');
});
