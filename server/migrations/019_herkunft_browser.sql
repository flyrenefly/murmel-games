-- Herkunft je grober Browser-Kategorie (docs/SPEC-herkunft.md, „Browser-Kategorie“): die API ordnet den
-- User-Agent-Kopf der Meldung einem Wort einer festen Liste zu (server/src/browser.ts) und zählt nur
-- dieses Wort; der User-Agent selbst, Versionen oder Gerätenamen werden nie gespeichert.
-- Bestehende Zeilen wurden ohne Kategorie gezählt und bekommen "unbekannt", damit sie sich nicht mit
-- "sonstige" (gemessen, aber nicht einzuordnen) vermischen. Neue Zeilen ohne Angabe sind "sonstige".
-- Die Aufbewahrung (13 Monate, gelöscht von der API) bleibt unverändert.
alter table herkunft_tag add column browser text not null default 'unbekannt';
alter table herkunft_tag alter column browser set default 'sonstige';
alter table herkunft_tag add constraint herkunft_tag_browser_check check (browser in (
  'chrome-android', 'chrome-desktop', 'chrome-ios', 'safari-ios', 'safari-mac', 'firefox', 'edge', 'samsung',
  'youtube-app', 'andere-app', 'headless', 'bot', 'sonstige', 'unbekannt'
));
alter table herkunft_tag drop constraint herkunft_tag_pkey;
alter table herkunft_tag add primary key (day, domain, von, browser);
