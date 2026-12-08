/**
 * tests/e2e.cjs – Ende-zu-Ende-Test der App gegen eine lokale PostgreSQL-Datenbank
 *
 * Voraussetzungen (siehe CLAUDE.md, "Lokales Testen"):
 *  - PostgreSQL lokal mit Datenbank "instandhaltung" (Benutzer/Passwort postgres),
 *    frisch befüllt mit supabase/schema.sql + supabase/testdaten.sql
 *  - .env.local mit DATABASE_URL (lokal) und LOGIN_DEAKTIVIERT=true
 *  - npm run build && npx next start -p 3000 -H 127.0.0.1
 *  - Playwright mit Chromium (nicht in package.json – global installieren)
 * Aufruf: node tests/e2e.cjs   (Screenshots landen in tests/screenshots/, nicht im Repository)
 * Die Tests ändern Daten – vor jedem Lauf die Testdaten neu einspielen.
 */
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const fs = require('fs');
const BASE = process.env.BASE ?? 'http://127.0.0.1:3000';
const SHOTS = __dirname + '/screenshots/';
fs.mkdirSync(SHOTS, { recursive: true });
let fehler = [];
const sql = (q) => execSync(`PGPASSWORD=postgres psql -h localhost -U postgres -d instandhaltung -tAc "${q.replace(/"/g, '\\"')}"`).toString().trim();
/** Auswahlfeld (components/Auswahl.js) öffnen und den Eintrag mit diesem Wert anklicken */
const waehle = async (seite, id, wert) => {
  await seite.click(`#${id}`);
  await seite.click(`#${id}-liste [role=option][data-wert="${wert}"]`);
};
const pruefe = (name, ok, info = '') => { console.log((ok ? 'OK   ' : 'FEHL ') + name + (!ok && info ? `  [${info}]` : '')); if (!ok) fehler.push(name); };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Berlin' });
  // Die bisherigen Kartentests prüfen den 2D-Lageplan; die 3D-Ansicht hat einen eigenen Abschnitt (19b)
  await p.goto(BASE + '/login');
  await p.evaluate(() => localStorage.setItem('kartenansicht', '2d'));
  const konsole = [];
  p.on('console', (m) => { if (m.type() === 'error') konsole.push(m.text()); });
  p.on('pageerror', (e) => konsole.push('PAGEERROR ' + p.url().replace(BASE, '') + ' ' + e.message));

  // 1. Alle Seiten laden
  for (const url of ['/', '/melden', '/melden?maschine=3', '/auftraege', '/auftraege?status=offen', '/auftraege?status=wartet%20auf%20Teil&maschine=6&prioritaet=hoch',
    '/auftraege?status=quatsch&maschine=abc', '/auftraege?suche=Lager', '/auftraege/1', '/auftraege/150', '/statistik', '/statistik?von=2026-05-01&bis=2026-08-31',
    '/statistik?von=2026-09-01&bis=2026-01-01', '/statistik?von=2030-01-01&bis=2030-02-01', '/statistik?standort=8', '/statistik?standort=abc',
    '/karte', '/karte?werk=ham', '/karte?werk=ham&halle=h2', '/karte?maschine=1', '/karte?werk=xyz&halle=q', '/karte?maschine=abc',
    '/karte/ham', '/karte/HAM', '/karte/ber', '/karte/ham/h2', '/karte/alb/h1?maschine=1', '/auftraege?standort=8', '/melden?standort=8',
    '/statistik?werk=ham', '/statistik?werk=ham&halle=h2', '/statistik?maschine=5', '/statistik?werk=xyz', '/datenbasis', '/prozess', '/prozess?modell=bpmn', '/prozess?modell=ablauf', '/prozess?modell=xyz', '/mitarbeiter', '/login', '/karte?land=us', '/karte?land=xx', '/statistik?land=cn', '/statistik?land=xx']) {
    const r = await p.goto(BASE + url, { waitUntil: 'networkidle' });
    pruefe(`GET ${url}`, r.status() === 200, r.status());
  }
  const r404 = await p.goto(BASE + '/auftraege/99999');
  pruefe('Unbekannter Auftrag → Nicht-gefunden-Seite', (await p.content()).includes('Seite nicht gefunden') && (await p.content()).includes('noindex'), r404.status());
  konsole.length = 0; // der 404 eben war Absicht
  await p.goto(BASE + '/karte/xyz');
  pruefe('Unbekanntes Werk → Deutschlandkarte', p.url().endsWith('/karte?werk=xyz') && (await p.$('.ebene-neu .dkarte')) !== null, p.url());
  await p.goto(BASE + '/karte/ham/h9');
  pruefe('Unbekanntes Gebäude → Lageplan des Werks', p.url().endsWith('/karte?werk=ham&halle=h9') && (await p.$('.ebene-neu .lageplan')) !== null, p.url());

  // 2. Störmeldung über die Karte: Werk → Gebäude → Maschine
  const naechsteNr = Number(sql('SELECT max(id) FROM stoermeldung')) + 1;
  await p.goto(BASE + '/melden');
  await p.evaluate(() => { window.__ohneNeuladen = true; });
  pruefe('Melden: beginnt mit der Weltkarte (Schritt 1 Land)', (await p.$('.ebene-neu .wkarte')) !== null && (await p.textContent('.melde-schritte [aria-current=step]')).includes('Land'));
  await p.click('.ebene-neu [data-ort="land-DE"]');
  await p.waitForSelector('.ebene-neu .dkarte:not(.wkarte)'); await p.waitForTimeout(700);
  await p.click('.ebene-neu .dkarte button[aria-label^="Werk Dortmund"]');
  await p.waitForSelector('.ebene-neu .lageplan');
  pruefe('Melden: Zoom auf Werk Dortmund', (await p.textContent('.buehne-titel')) === 'Werk Dortmund');
  pruefe('Melden: Kamerafahrt läuft (alte Ebene sichtbar, Animation aktiv)',
    await p.evaluate(() => (document.querySelector('.ebene-alt')?.getAnimations().length ?? 0) > 0));
  await p.waitForTimeout(1200);
  pruefe('Melden: alte Ebene nach dem Zoom entfernt', (await p.$('.ebene-alt')) === null);
  await p.click('.ebene-neu .lageplan button[aria-label^="Halle 1"]');
  await p.waitForSelector('.ebene-neu .grundriss'); await p.waitForTimeout(700);
  const maschinenImGrundriss = await p.$$eval('.ebene-neu .grundriss .plan-maschine', (z) => z.length);
  pruefe('Melden: Grundriss mit allen Maschinen', maschinenImGrundriss === Number(sql("SELECT count(*) FROM maschine m JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort s ON s.id=g.standort_id WHERE s.kuerzel='DOR' AND g.kuerzel='H1'")), maschinenImGrundriss);
  pruefe('Melden: kein Neuladen der Seite beim Zoomen', await p.evaluate(() => window.__ohneNeuladen === true));
  const gewaehlteMaschine = Number(sql("SELECT m.id FROM maschine m WHERE anlagennummer='DOR-H1-01'"));
  await p.click('.ebene-neu .grundriss button[title*="DOR-H1-01"]');
  await p.waitForSelector('#beschreibung');
  pruefe('Melden: Schritt 5 aktiv', (await p.textContent('.melde-schritte [aria-current=step]')).includes('Beschreibung'));
  pruefe('Melden: Maschine übernommen', (await p.inputValue('input[name=maschine_id]')) === String(gewaehlteMaschine) && (await p.textContent('.auswahl-chip')).includes('DOR-H1-01'));
  await p.click('.auswahl-chip button:has-text("Ändern")');
  await p.waitForSelector('.ebene-neu .grundriss');
  pruefe('Ändern: Karte startet im Gebäude der Maschine', (await p.textContent('.buehne-titel')).includes('Halle 1'));
  pruefe('Melden: keine Störungszahlen auf der Karte', (await p.$$('.explorer-melden .zaehl-marke, .explorer-melden .ort-zahl, .explorer-melden .karten-legende')).length === 0);
  pruefe('Melden: Schritt-Leiste zeigt Schritt 3 und die Wahl', (await p.textContent('.melde-schritte [aria-current=step]')).includes('Maschine') && (await p.textContent('.melde-schritte')).includes('Werk Dortmund'));
  await p.click('.melde-schritte button:has-text("Werk")'); await p.waitForTimeout(700);
  pruefe('Schritt-Leiste: zoomt zurück nach Deutschland', (await p.$('.ebene-neu .dkarte:not(.wkarte)')) !== null && (await p.$('.ebene-alt')) === null);
  // Dieselbe Auswahl über die Listen neben der Karte
  await p.click('.explorer-info button:has-text("Werk Dortmund")'); await p.waitForTimeout(700);
  await p.click('.explorer-info button:has-text("Halle 1")'); await p.waitForTimeout(700);
  await p.click('.explorer-info button:has-text("DOR-H1-01")');
  await p.waitForSelector('#beschreibung');
  pruefe('Auswahl über die Listen neben der Karte', (await p.inputValue('input[name=maschine_id]')) === String(gewaehlteMaschine));

  // Fehlerfall
  await p.fill('#gemeldet_von', '');
  await p.fill('#beschreibung', 'kurz');
  await p.click('button[type=submit]');
  await p.waitForSelector('.invalid-feedback');
  const html = await p.content();
  for (const t of ['Bitte Ihren Namen angeben', 'zu kurz', 'Bitte eine Ursache auswählen']) pruefe(`Validierung: ${t}`, html.includes(t));
  pruefe('Maschine bleibt nach Fehler gewählt', (await p.inputValue('input[name=maschine_id]')) === String(gewaehlteMaschine));
  pruefe('Eingabe bleibt nach Fehler erhalten', (await p.inputValue('#beschreibung')) === 'kurz');

  // 3. Störmeldung: Erfolgsfall
  await p.fill('#gemeldet_von', 'Test Ü. Müller');
  await p.fill('#beschreibung', 'Testmeldung: Presse schlägt nach <script>alert(1)</script>');
  await waehle(p, 'ursache_kategorie', 'Verschleiß');
  await p.click('label[for=prio-hoch]');
  // Priorität wird über die Ampel gewählt: die rote Leuchte strahlt (nach dem kurzen Einblenden)
  await p.waitForTimeout(500);
  pruefe('Melden: Priorität per Ampel – rote Leuchte gewählt', await p.$eval('label[for=prio-hoch] .prio-lampe', (e) => getComputedStyle(e).opacity === '1')
    && (await p.$$('.prio-ampel label .prio-lampe')).length === 3);
  await p.click('button[type=submit]');
  await p.waitForURL(BASE + '/');
  await p.waitForSelector('.hinweis-erfolg');
  const neu = Number(sql('SELECT max(id) FROM stoermeldung'));
  pruefe(`Meldung gespeichert (Nr. ${naechsteNr}) + Hinweis`, neu === naechsteNr && (await p.textContent('.hinweis-erfolg')).includes(`Nr. ${naechsteNr}`));
  pruefe('Meldung an der gewählten Maschine', Number(sql(`SELECT maschine_id FROM stoermeldung WHERE id=${neu}`)) === gewaehlteMaschine);
  await p.goto(BASE + '/melden?maschine=' + gewaehlteMaschine);
  pruefe('/melden?maschine= springt zu Schritt 4', (await p.$('#beschreibung')) !== null);
  await p.evaluate(() => { document.querySelector('input[name=maschine_id]').value = '99999'; });
  await p.fill('#gemeldet_von', 'X'); await p.fill('#beschreibung', 'Gültige Beschreibung'); await waehle(p, 'ursache_kategorie', 'Sonstiges');
  await p.click('button[type=submit]'); await p.waitForSelector('.invalid-feedback');
  pruefe('Manipulierte Maschinen-ID abgelehnt', (await p.content()).includes('Die gewählte Maschine existiert nicht'));
  pruefe('Auftrag mit Status gemeldet', sql(`SELECT status FROM wartungsauftrag WHERE stoermeldung_id=${neu}`) === 'gemeldet');
  pruefe('Umlaute korrekt', sql(`SELECT gemeldet_von FROM stoermeldung WHERE id=${neu}`) === 'Test Ü. Müller');
  const auftrag = Number(sql(`SELECT id FROM wartungsauftrag WHERE stoermeldung_id=${neu}`));
  await p.goto(`${BASE}/auftraege/${auftrag}`);
  pruefe('Kein XSS (Text wird nur angezeigt)', (await p.textContent('main')).includes('<script>alert(1)</script>') && !(await p.content()).includes('<script>alert(1)</script>'));

  const speichern = async (felder) => {
    if ('techniker' in felder) await waehle(p, 'techniker_id', felder.techniker);
    if ('status' in felder) await waehle(p, 'status', felder.status);
    if ('start' in felder) await p.fill('#start_zeit', felder.start);
    if ('ende' in felder) await p.fill('#ende_zeit', felder.ende);
    if ('massnahme' in felder) await p.fill('#massnahme', felder.massnahme);
    await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('form:has(#status) button[type=submit]')]);
    await p.waitForTimeout(600);
  };

  // 4. Status ohne Techniker
  await speichern({ techniker: '', status: 'in Arbeit' });
  pruefe('Status ohne Techniker abgelehnt', (await p.content()).includes('muss ein Techniker zugewiesen sein'));
  // 5. Techniker → automatisch zugewiesen
  await p.goto(`${BASE}/auftraege/${auftrag}`);
  await speichern({ techniker: '1', status: 'gemeldet' });
  pruefe('Techniker → Status zugewiesen', sql(`SELECT status FROM wartungsauftrag WHERE id=${auftrag}`) === 'zugewiesen');
  const fertig = await p.waitForFunction(() => !document.querySelector('form:has(#status) button[type=submit]')?.disabled, null, { timeout: 8000 }).then(() => true, () => false);
  pruefe('Nach dem Speichern ist die Seite wieder bedienbar (kein Hängen)', fertig);
  // 6. in Arbeit setzt Startzeit
  await speichern({ status: 'in Arbeit' });
  pruefe('in Arbeit setzt start_zeit', sql(`SELECT start_zeit IS NOT NULL FROM wartungsauftrag WHERE id=${auftrag}`) === 't');

  const buchen = async (teil, menge) => {
    await waehle(p, 'ersatzteil_id', String(teil));
    await p.fill('#menge', String(menge));
    await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('form:has(#ersatzteil_id) button[type=submit]')]);
    await p.waitForLoadState('networkidle'); await p.waitForTimeout(500);
  };
  // Lager je Werk: gebucht wird aus dem Lager des Werks der Maschine (Dortmund). Ausgangslage festlegen:
  // Hydraulikschlauch (id 3) knapp mit 1 von 3, keine offene Bestellung
  const dor = sql("SELECT id FROM standort WHERE kuerzel = 'DOR'");
  const lager = (teil) => sql(`SELECT bestand FROM lagerbestand WHERE standort_id = ${dor} AND ersatzteil_id = ${teil}`);
  sql(`UPDATE lagerbestand SET bestand = 1, mindestbestand = 3 WHERE standort_id = ${dor} AND ersatzteil_id = 3; DELETE FROM bestellung WHERE standort_id = ${dor} AND ersatzteil_id = 3 AND status = 'bestellt'`);
  // 7. Teil auf Lager (Keilriemen id 2)
  const vorher = Number(lager(2));
  await buchen(2, 2);
  pruefe('Bestand im Lager des Werks reduziert', Number(lager(2)) === vorher - 2);
  await buchen(2, 1);
  pruefe('Zweite Buchung addiert Menge', sql(`SELECT menge FROM auftrag_ersatzteil WHERE auftrag_id=${auftrag} AND ersatzteil_id=2`) === '3');
  // 8. Ungültige Menge
  await buchen(2, 0);
  pruefe('Menge 0 abgelehnt', (await p.content()).includes('Menge zwischen 1 und 999'));
  // 9. Nicht auf Lager (Hydraulikschlauch id 3, Bestand 1)
  await p.goto(`${BASE}/auftraege/${auftrag}`);
  const offeneBestellung = `FROM bestellung WHERE ersatzteil_id=3 AND standort_id=${dor} AND status='bestellt'`;
  const bestVorher = Number(sql(`SELECT count(*) ${offeneBestellung}`));
  await buchen(3, 2);
  pruefe('Status → wartet auf Teil', sql(`SELECT status FROM wartungsauftrag WHERE id=${auftrag}`) === 'wartet auf Teil');
  pruefe('Bestellung für das Werk angelegt (Menge 1+3=4)', Number(sql(`SELECT count(*) ${offeneBestellung}`)) === bestVorher + 1
    && sql(`SELECT menge ${offeneBestellung}`) === '4');
  pruefe('Hinweis zur Bestellung angezeigt', (await p.textContent('main')).includes('Bestellung über 4 Stück'));
  await buchen(3, 5);
  pruefe('Keine doppelte Bestellung', Number(sql(`SELECT count(*) ${offeneBestellung}`)) === bestVorher + 1
    && (await p.textContent('main')).includes('bereits eine Bestellung'));
  // 10. Lieferung buchen
  await p.goto(BASE + '/');
  await p.screenshot({ path: SHOTS + 'n-index-hell.png', fullPage: true });
  const bid = sql(`SELECT id ${offeneBestellung}`);
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click(`form:has(input[name=bestellung_id][value="${bid}"]) button`)]);
  await p.waitForTimeout(800);
  pruefe('Lieferung ins Lager des Werks: Bestand 1+4=5', lager(3) === '5');
  pruefe('Lieferung: geliefert + Datum', sql(`SELECT status::text || '|' || (lieferdatum IS NOT NULL)::text FROM bestellung WHERE id=${bid}`) === 'geliefert|true');
  // 11. Abschluss: Fehler
  await p.goto(`${BASE}/auftraege/${auftrag}`);
  await buchen(3, 2);
  pruefe('Nach Lieferung buchbar (Bestand 3)', lager(3) === '3');
  const start = await p.inputValue('#start_zeit');
  await speichern({ status: 'erledigt', ende: '2020-01-01T10:00', massnahme: '' });
  const h2 = await p.content();
  pruefe('Abschluss ohne Maßnahme abgelehnt', h2.includes('durchgeführte Maßnahme beschreiben'));
  pruefe('Ende vor Start abgelehnt', h2.includes('nach dem Arbeitsbeginn'));
  await speichern({ status: 'erledigt', start: '2020-01-01T10:00', ende: '', massnahme: 'xxxxx' });
  pruefe('Start vor Meldung abgelehnt', (await p.content()).includes('nicht vor der Störmeldung'));
  // 12. Abschluss korrekt (Endzeit-Vorbelegung beim Statuswechsel nutzen)
  await p.goto(`${BASE}/auftraege/${auftrag}`);
  await waehle(p, 'status', 'erledigt');
  pruefe('Endzeit wird bei "erledigt" vorbelegt', (await p.inputValue('#ende_zeit')) !== '');
  await speichern({ start, massnahme: 'Lager getauscht, Probelauf ok' });
  const status = sql(`SELECT status || '|' || massnahme FROM wartungsauftrag WHERE id=${auftrag}`);
  pruefe('Auftrag erledigt', status === 'erledigt|Lager getauscht, Probelauf ok', status + ' ' + ((await p.textContent('main')).match(/Bitte[^.]*\./g) || []).join(' '));
  pruefe('Erledigt: Buchen ausgeblendet', (await p.$('#ersatzteil_id')) === null);
  pruefe('Erledigt: Ausfallzeit angezeigt', (await p.textContent('main')).includes('Ausfallzeit'));
  await p.screenshot({ path: SHOTS + 'n-auftrag-hell.png', fullPage: true });
  // 13. Wieder öffnen
  await speichern({ status: 'in Arbeit' });
  pruefe('Wieder geöffnet: ende_zeit NULL', sql(`SELECT ende_zeit IS NULL FROM wartungsauftrag WHERE id=${auftrag}`) === 't');
  // 14. Filter & Suche
  await p.goto(BASE + '/auftraege?suche=Lager');
  const n = await p.$$eval('tbody tr', (z) => z.length);
  const lagerTreffer = Number(sql("SELECT count(*) FROM stoermeldung WHERE beschreibung ILIKE '%Lager%'"));
  pruefe('Suche findet Treffer (höchstens 50 Zeilen, Gesamtzahl im Kopf)', n > 0 && n === Math.min(50, lagerTreffer)
    && (await p.textContent('h1 + p')).includes(String(lagerTreffer)), n);
  // Lange Liste in Stufen: „Weitere anzeigen“ behält den Filter und zeigt 50 mehr
  if (lagerTreffer > 50) {
    await Promise.all([p.waitForURL(/anzahl=100/), p.click('.liste-weiter a')]); await p.waitForTimeout(500);
    pruefe('Aufträge: „Weitere anzeigen“ lädt 50 Zeilen mehr, Suche bleibt', (await p.$$eval('tbody tr', (z) => z.length)) === Math.min(100, lagerTreffer) && p.url().includes('suche=Lager'));
  }
  await p.goto(BASE + '/auftraege?suche=100%25');
  pruefe('Suche mit % ohne Fehler', (await p.content()).includes('Keine Meldungen gefunden'));
  // 14b. Störungskarte: Werte stimmen, Klickpfad funktioniert
  await p.goto(BASE + '/karte');
  const offenKarte = await p.$$eval('.dkarte .punkt-blase', (z) => z.reduce((s, e) => { const teile = [...e.querySelectorAll('.prio-zahl')]; return s + (teile.length ? teile.reduce((a, x) => a + Number(x.textContent), 0) : Number(e.textContent) || 0); }, 0));
  pruefe('Karte: Summe der Punkte = offene Aufträge', offenKarte === Number(sql("SELECT count(*) FROM wartungsauftrag WHERE status <> 'erledigt'")), offenKarte);
  // Welt-/Länderkarte: Summe in der Mitte, Ring als Tortendiagramm mit genau den Farben der vorhandenen Prioritäten
  const deTorte = await p.$eval('.wkarte [data-ort="land-DE"] .punkt-blase', (e) => ({ zahl: e.textContent.trim(), torte: e.style.getPropertyValue('--torte') }));
  const deSql = Object.fromEntries(['hoch', 'mittel', 'niedrig'].map((x) => [x, Number(sql(`SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id = w.stoermeldung_id JOIN maschine m ON m.id = s.maschine_id JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id WHERE w.status <> 'erledigt' AND st.land_kuerzel = 'DE' AND s.prioritaet = '${x}'`))]));
  const deFarben = { hoch: 'var(--rot)', mittel: 'var(--orange)', niedrig: 'var(--blau)' };
  pruefe('Karte: Deutschland mit Summe und Tortenring nach Priorität (wie Datenbank)',
    Number(deTorte.zahl) === deSql.hoch + deSql.mittel + deSql.niedrig
    && Object.entries(deFarben).every(([prio, farbe]) => deTorte.torte.includes(farbe) === (deSql[prio] > 0)), JSON.stringify(deTorte));
  pruefe('Karte: Weltebene ohne Scrollbalken', (await p.$eval('.ebene-neu', (e) => getComputedStyle(e).overflowY)) === 'hidden');
  pruefe('Karte: Welt- und Europakarte mit 8 Ländern', (await p.$$eval('.wkarte .karten-punkt', (z) => z.length)) === Number(sql('SELECT count(DISTINCT land_kuerzel) FROM standort')) && (await p.$$eval('.wkarte .karten-punkt', (z) => z.length)) === 8);
  await p.evaluate(() => { window.__ohneNeuladen = true; });
  await p.click('.ebene-neu [data-ort="land-US"]'); await p.waitForTimeout(800);
  const offenUS = await p.$$eval('.ebene-neu .dkarte .punkt-blase', (z) => z.reduce((s, e) => { const teile = [...e.querySelectorAll('.prio-zahl')]; return s + (teile.length ? teile.reduce((a, x) => a + Number(x.textContent), 0) : Number(e.textContent) || 0); }, 0));
  pruefe('Karte: Zoom auf USA (2 Werke, Adresse ?land=us, offene = Datenbank)', p.url().endsWith('/karte?land=us') && (await p.$$eval('.ebene-neu .karten-punkt', (z) => z.length)) === 2
    && offenUS === Number(sql("SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE st.land_kuerzel='US' AND w.status <> 'erledigt'")), `${p.url()} ${offenUS}`);
  await p.click('.ebene-neu button[aria-label^="Werk Detroit"]'); await p.waitForTimeout(800);
  pruefe('Karte: Werk Detroit mit Gebäuden und Technikern', (await p.$('.ebene-neu .lageplan')) !== null && (await p.textContent('.explorer-info')).includes('Jason Miller'));
  await p.click('.explorer-pfad button:has-text("Weltweit")'); await p.waitForTimeout(800);
  pruefe('Karte: Pfad zoomt zur Welt', (await p.$('.ebene-neu .wkarte')) !== null && p.url().endsWith('/karte'), p.url());
  await p.click('.ebene-neu [data-ort="land-DE"]'); await p.waitForTimeout(800);
  await p.click('.ebene-neu .dkarte button[aria-label^="Werk Hamburg"]'); await p.waitForTimeout(700);
  pruefe('Karte: Zoom auf Hamburg, Adresse ?werk=ham', p.url().endsWith('/karte?werk=ham') && (await p.textContent('.buehne-titel')) === 'Werk Hamburg', p.url());
  const offeneHam = await p.$$eval('.explorer-info a[href^="/auftraege/"]', (z) => z.length);
  pruefe('Karte: offene Störungen im Werk = Datenbank', offeneHam === Number(sql("SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE st.kuerzel='HAM' AND w.status <> 'erledigt'")), offeneHam);
  pruefe('Karte: Techniker vor Ort angezeigt', (await p.$$eval('.explorer-info .ort-zeile', (z) => z.length)) === 4);
  await p.click('.ebene-neu .lageplan button[aria-label^="Halle 2"]'); await p.waitForTimeout(700);
  pruefe('Karte: Zoom auf Halle 2, Adresse ?werk=ham&halle=h2', p.url().endsWith('/karte?werk=ham&halle=h2'), p.url());
  pruefe('Karte: kein Neuladen beim Zoomen', await p.evaluate(() => window.__ohneNeuladen === true));
  const erste = await p.$('.ebene-neu .grundriss .plan-maschine');
  await erste.click(); await p.waitForTimeout(300);
  pruefe('Grundriss: Klick zeigt Maschinen-Details', (await p.textContent('main')).includes('Störung an dieser Maschine melden'));
  pruefe('Grundriss: Maschine steht in der Adresse', /[?&]maschine=\d+$/.test(p.url()), p.url());
  await p.click('.buehne-kopf button[aria-label="Herauszoomen"]'); await p.waitForTimeout(700);
  pruefe('Zurück-Knopf zoomt zum Werk', p.url().endsWith('/karte?werk=ham') && (await p.$('.ebene-neu .lageplan')) !== null, p.url());
  await p.goto(BASE + '/karte/ham/h2?maschine=abc');
  pruefe('Alte Adresse /karte/ham/h2 leitet um', /werk=ham/.test(p.url()) && /halle=h2/.test(p.url()) && (await p.$('.ebene-neu .grundriss')) !== null, p.url());
  await p.goto(`${BASE}/auftraege/${auftrag}`);
  await p.click('a:has-text("Auf der Karte zeigen")'); await p.waitForTimeout(1000);
  pruefe('Auftrag → Karte markiert die Maschine', p.url().includes('/karte?werk=dor&halle=h1&maschine=' + gewaehlteMaschine) && (await p.$('.plan-maschine.gewaehlt')) !== null, p.url());
  // Übersicht: keine kleine Weltkarte mehr, stattdessen die Kachel „Favorit“
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  pruefe('Übersicht: Favorit-Kachel statt kleiner Karte', (await p.$('main .wkarte')) === null && (await p.$('main .favorit-kachel')) !== null);
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  // Seitenleiste
  const offenDb = Number(sql("SELECT count(*) FROM wartungsauftrag WHERE status <> 'erledigt'"));
  pruefe('Seitenleiste: Zahl offener Aufträge', (await p.textContent('.leiste-link[href="/auftraege"] .leiste-zahl')) === String(offenDb));
  pruefe('Seitenleiste: aufgeklappt auf breitem Bildschirm', (await p.getAttribute('html', 'data-leiste')) === 'auf');
  await p.click('.leiste-umschalter'); await p.waitForTimeout(900);   // Breite ändert sich animiert
  const breiteZu = (await (await p.$('.seitenleiste')).boundingBox()).width;
  pruefe('Seitenleiste: einklappen (nur Symbole)', (await p.getAttribute('html', 'data-leiste')) === 'zu' && breiteZu < 90, breiteZu);
  await p.reload(); await p.waitForTimeout(600);
  pruefe('Seitenleiste: Zustand bleibt nach Neuladen', (await p.getAttribute('html', 'data-leiste')) === 'zu');
  // Eingeklappt kein Scrollbalken (nahm auf Laptops Platz weg, die Auswahl stand dann nicht mittig)
  pruefe('Seitenleiste: eingeklappt ohne Scrollbalken, gewählter Eintrag mittig', await p.evaluate(() => {
    const n = document.querySelector('.leiste-nav'); const l = document.querySelector('.seitenleiste').getBoundingClientRect();
    const a = document.querySelector('.leiste-nav .leiste-link.aktiv')?.getBoundingClientRect();
    return getComputedStyle(n).scrollbarWidth === 'none' && (!a || Math.abs((a.left - l.left) - (l.right - a.right)) <= 2);
  }));
  await p.hover('.leiste-link[href="/statistik"]'); await p.waitForTimeout(300);
  // Die Sprechblase liegt fest im Fenster (.leiste-tipp), weil der mittlere Teil der Leiste scrollen kann
  pruefe('Seitenleiste: Name erscheint beim Darüberfahren', await p.isVisible('.leiste-tipp') && (await p.textContent('.leiste-tipp')).includes('Statistik'));
  await p.click('.leiste-konto'); await p.waitForTimeout(200);
  pruefe('Konto-Menü mit Abmelden', await p.isVisible('.aufklapp-menue button:has-text("Abmelden")'));
  await p.keyboard.press('Escape');
  await p.click('.leiste-umschalter'); await p.waitForTimeout(400);
  pruefe('Seitenleiste: wieder aufklappen', (await p.getAttribute('html', 'data-leiste')) === 'auf');

  // 15. Statistik = View
  await p.goto(BASE + '/statistik?von=2000-01-01&bis=2100-12-31');
  await p.waitForTimeout(1500);
  const mttr = Number(sql("SELECT round(avg(reparaturdauer_minuten)/60, 1) FROM v_stoerung_details WHERE status='erledigt'"));
  const text = await p.textContent('.kennzahl');
  pruefe('MTTR Statistikseite = View', text.includes(mttr.toLocaleString('de-DE', { minimumFractionDigits: 1 })), `${text} vs ${mttr}`);
  // 15b. Statistik zoomen: alle Standorte → Werk → Gebäude → Maschine, ohne Neuladen
  await p.goto(BASE + '/statistik?von=2000-01-01&bis=2100-12-31'); await p.waitForTimeout(1200);
  await p.evaluate(() => { window.__ohneNeuladen = true; });
  pruefe('Statistik: 8 Länder im Vergleich', (await p.$$eval('.stat-kachel', (z) => z.length)) === 8);
  // „i“-Knopf: Quelle (Tabellen) und Berechnung je Wert
  pruefe('Statistik: „i“ an jeder Kennzahl, jedem Leistenwert und jedem Abschnitt', (await p.$$eval('.kennzahl .info-knopf', (z) => z.length)) === 4
    && (await p.$$eval('.stat-leiste .info-knopf', (z) => z.length)) === 8 && (await p.$$eval('h2.abschnitt-titel .info-knopf', (z) => z.length)) >= 3);
  await p.click('.kennzahl .info-knopf >> nth=0'); await p.waitForTimeout(300);
  const infoText = await p.textContent('.info-fenster');
  pruefe('Statistik: „i“ zeigt Tabellen und Berechnung der MTTR', infoText.includes('wartungsauftrag') && infoText.includes('Berechnung') && infoText.includes('ende_zeit − start_zeit'));
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  pruefe('Statistik: „i“-Fenster schließt mit Esc', (await p.$('.info-fenster')) === null);
  await p.click('.stat-kachel:has-text("Deutschland")'); await p.waitForTimeout(900);
  const deAnzahl = Number(sql("SELECT count(*) FROM stoermeldung s JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE st.land_kuerzel='DE'"));
  pruefe('Statistik: Zoom auf Deutschland (10 Werke, Anzahl, Adresse)', (await p.textContent('h1')) === 'Deutschland' && /land=de/.test(p.url())
    && (await p.$$eval('.stat-kachel', (z) => z.length)) === 10 && (await p.textContent('.kennzahl >> nth=2')).includes(String(deAnzahl)), deAnzahl);
  await p.click('.stat-kachel:has-text("Werk Hamburg")'); await p.waitForTimeout(900);
  const hamAnzahl = Number(sql("SELECT count(*) FROM stoermeldung s JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE st.kuerzel='HAM'"));
  const hamText = await p.textContent('.kennzahl >> nth=2');
  pruefe('Statistik: Zoom auf Werk Hamburg (Titel, Adresse, Anzahl)', (await p.textContent('h1')) === 'Werk Hamburg' && /werk=ham/.test(p.url()) && hamText.includes(String(hamAnzahl)), `${hamText} vs ${hamAnzahl}`);
  const hamMttr = Number(sql("SELECT round(avg(extract(epoch from (w.ende_zeit - w.start_zeit))/3600)::numeric, 1) FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE st.kuerzel='HAM' AND w.status='erledigt'"));
  pruefe('Statistik: MTTR Werk Hamburg = Datenbank', (await p.textContent('.kennzahl')).includes(hamMttr.toLocaleString('de-DE', { minimumFractionDigits: 1 })), hamMttr);
  await p.click('.stat-kachel >> nth=0'); await p.waitForTimeout(900);
  pruefe('Statistik: Zoom auf Gebäude (Maschinen im Vergleich)', (await p.textContent('main')).includes('Maschinen im Vergleich') && /halle=/.test(p.url()));
  await p.click('.stat-kachel >> nth=0'); await p.waitForTimeout(900);
  pruefe('Statistik: Zoom auf Maschine (eigene Störungen)', (await p.textContent('main')).includes('Störungen dieser Maschine') && /maschine=\d+/.test(p.url()));
  pruefe('Statistik: kein Neuladen beim Zoomen', await p.evaluate(() => window.__ohneNeuladen === true));
  await p.click('.stat-pfad button:has-text("Weltweit")'); await p.waitForTimeout(900);
  pruefe('Statistik: Pfad zoomt heraus', (await p.textContent('h1')) === 'Statistik' && (await p.$$eval('.stat-kachel', (z) => z.length)) === 8);
  const neueAuswertungen = ['Verfügbarkeit pro Monat', 'Reaktionszeit nach Priorität', 'Größte Zeitfresser (Pareto)', 'Offene Aufträge nach Alter', 'Störungen nach Maschinenalter'];
  pruefe('Statistik: Diagramme gezeichnet (Überblick)', (await p.$$eval('.stat-ebene canvas', (z) => z.length)) === 2 && (await p.$('.heat-zelle')) === null);
  // Seiten nach Thema: Titel aller Seiten einsammeln
  const titelDa = [];
  for (const seite of ['stoerungen', 'instandhaltung', 'anlagen']) {
    await p.click(`.stat-seiten [data-seite="${seite}"]`); await p.waitForTimeout(500);
    titelDa.push(...await p.$$eval('.abschnitt-titel', (z) => z.map((h) => h.textContent)));
  }
  pruefe('Statistik: Seiten Störungen/Instandhaltung/Anlagen mit weiteren Auswertungen', neueAuswertungen.every((x) => titelDa.includes(x)), titelDa.join(' | '));
  await p.click('.stat-seiten [data-seite="ueberblick"]'); await p.waitForTimeout(300);
  await p.goto(BASE + '/statistik'); await p.waitForTimeout(1500);
  await p.screenshot({ path: SHOTS + 'n-statistik-hell.png', fullPage: true });

  // 15c. Datenbasis: Tabellen, Beziehungen, Vorschau, Verbindungen
  await p.goto(BASE + '/datenbasis'); await p.waitForTimeout(2000);
  pruefe('Datenbasis: 18 Tabellen als Stationen im Netzplan', (await p.$$eval('.netz-station', (z) => z.length)) === 18);
  pruefe('Datenbasis: eine Strecke je Fremdschlüssel', (await p.$$eval('.netz-strecke', (z) => z.length)) === 27, await p.$$eval('.netz-strecke', (z) => z.length));
  pruefe('Datenbasis: 5 Views', (await p.$$eval('.netz-liste:not(.netz-werte) button', (z) => z.length)) === 5);
  pruefe('Datenbasis: Verbindung zur Datenbank geprüft', (await p.textContent('.sys-station[data-dienst="db"]')).includes('verbunden'));
  pruefe('Datenbasis: einfach erklärt, ohne Power BI und Commit-Texte', (await p.$$eval('.sys-station', (z) => z.length)) === 5
    && !(await p.textContent('main')).includes('Power BI') && !(await p.textContent('main')).includes('Commit'));
  await p.hover('.netz-station[data-tabelle="maschine"] .netz-ring'); await p.waitForTimeout(300);
  const maschStrecken = Number(sql("SELECT count(*) FROM information_schema.table_constraints tc JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema) WHERE tc.table_schema='public' AND tc.constraint_type='FOREIGN KEY' AND (tc.table_name='maschine' OR ccu.table_name='maschine')"));
  pruefe('Datenbasis: Darüberfahren hebt die Strecken der Station hervor', (await p.$$eval('.netz-strecke.aktiv', (z) => z.length)) === maschStrecken, maschStrecken);
  await p.click('.netz-station[data-tabelle="maschine"] .netz-ring'); await p.waitForTimeout(1200);
  const maschinen = Number(sql('SELECT count(*) FROM maschine'));
  pruefe('Datenbasis: Vorschau der Tabelle maschine', (await p.$$eval('.er-vorschau tbody tr', (z) => z.length)) === 25 && (await p.textContent('.er-detail')).includes(`(${maschinen})`));
  await p.click('.er-detail button[aria-label="Nächste Seite"]'); await p.waitForTimeout(800);
  pruefe('Datenbasis: Blättern in der Vorschau', (await p.textContent('.er-detail')).includes('Seite 2 von'));
  const fremd = await p.evaluate(() => fetch('/api/datenbasis/pg_user').then((r) => r.status));
  pruefe('Datenbasis: fremde Tabelle wird abgelehnt', fremd === 404, fremd);
  const boese = await p.evaluate(() => fetch('/api/datenbasis/' + encodeURIComponent('maschine; DROP TABLE x')).then((r) => r.status));
  pruefe('Datenbasis: manipulierter Name wird abgelehnt', boese === 404, boese);
  konsole.length = 0;   // die beiden 404 eben waren Absicht

  // 15d. Prozessmodelle: EPK und BPMN zum Durchklicken, passend zu Datenbank und Code
  await p.goto(BASE + '/prozess'); await p.waitForSelector('.pm-buehne svg'); await p.waitForTimeout(500);
  pruefe('Prozessmodelle: Eintrag in der Seitenleiste (aktiv)', (await p.$('.leiste-link.aktiv[href="/prozess"]')) !== null);
  const pmAnzahl = async (art) => (await p.$$(`[data-knoten].pm-${art}`)).length;
  pruefe('Prozessmodelle: EPK mit 16 Funktionen, 22 Ereignissen, 9 XOR- und 1 UND-Konnektor (Meldeweg Webseite oder QR-Code)',
    (await pmAnzahl('funktion')) === 16 && (await pmAnzahl('ereignis')) === 22 && (await pmAnzahl('xor')) === 9 && (await pmAnzahl('und')) === 1
    && (await p.$('[data-knoten="F1q"]')) !== null, await pmAnzahl('funktion'));
  await p.click('.pm-weiter'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: Start wählt das Startereignis (Rolle Produktion)', (await p.textContent('.pm-detail h3')) === 'Störung bemerkt am Arbeitsplatz'
    && (await p.textContent('.pm-detail .pm-rollen')).includes('Produktion') && (await p.textContent('.pm-zaehler')).includes('Schritt 1 von 42')
    && (await p.$('[data-knoten="E1"].aktiv')) !== null);
  // Alle Schritte durchgehen und dabei Tabellen und Server-Aktionen sammeln
  const pmTabellen = new Set(); const pmCode = new Set();
  for (let i = 0; i < 40; i += 1) {
    await p.click('.pm-weiter');
    (await p.$$eval('.pm-detail .info-tabellen code', (z) => z.map((x) => x.textContent))).forEach((x) => pmTabellen.add(x));
    const c = await p.$('.pm-detail .pm-code'); if (c) pmCode.add(await c.textContent());
  }
  pruefe('Prozessmodelle: Weiter führt in 41 Schritten bis „Störung behoben“', (await p.textContent('.pm-detail h3')) === 'Störung behoben'
    && await p.isDisabled('.pm-weiter'));
  const pmListe = [...pmTabellen].map((x) => `'${x}'`).join(',');
  const pmVorhanden = Number(sql(`SELECT count(*) FROM information_schema.tables WHERE table_schema='public' AND table_name IN (${pmListe})`));
  pruefe('Prozessmodelle: alle genannten Tabellen und Views gibt es in der Datenbank', pmVorhanden === pmTabellen.size && pmTabellen.size >= 12, `${pmVorhanden}/${pmTabellen.size}`);
  // Jede genannte Funktion („name() · datei“) muss es in der genannten Datei geben
  const pmFunktionen = [...pmCode].flatMap((x) => {
    const datei = x.split(' · ').pop();
    return [...x.matchAll(/(\w+)\(\)/g)].map((m) => [m[1], datei]);
  });
  const pmFehlt = pmFunktionen.filter(([f, datei]) => !fs.readFileSync(`${__dirname}/../${datei}`, 'utf8').match(new RegExp(`function ${f}\\(`)));
  pruefe('Prozessmodelle: alle genannten Funktionen gibt es im Code', pmFehlt.length === 0 && pmFunktionen.length >= 6, JSON.stringify(pmFehlt));
  const pmStatus = sql("SELECT string_agg(enumlabel, ',' ORDER BY enumsortorder) FROM pg_enum e JOIN pg_type t ON t.oid = e.enumtypid WHERE t.typname = 'auftragsstatus'");
  pruefe('Prozessmodelle: Werteliste auftragsstatus wie im Modell', pmStatus === 'gemeldet,zugewiesen,in Arbeit,wartet auf Teil,erledigt', pmStatus);
  // Vom letzten Schritt aus liegt F3 außerhalb der Bühne: erst Gesamtansicht
  await p.click('.pm-gesamt'); await p.waitForTimeout(700);
  await p.click('[data-knoten="F3"]'); await p.waitForTimeout(700);
  pruefe('Prozessmodelle: Klick auf einen Schritt zeigt Code und Tabellen', (await p.textContent('.pm-detail .pm-code')).includes('meldungAnlegen()')
    && (await p.textContent('.pm-detail .info-tabellen')).includes('stoermeldung') && (await p.textContent('.pm-zaehler')).includes('Schritt 8 von 42'));
  await p.click('.pm-umschalter [data-modell="bpmn"]'); await p.waitForTimeout(500);
  pruefe('Prozessmodelle: Wechsel zu BPMN behält den Schritt (Eingaben prüfen)', p.url().endsWith('/prozess?modell=bpmn')
    && (await p.textContent('.pm-detail h3')) === 'Eingaben prüfen' && (await p.textContent('.pm-zaehler')).includes('Schritt 6 von 25')
    && (await p.$$('.pm-bahn')).length === 4);
  await p.click('.pm-gesamt'); await p.waitForTimeout(700);
  await p.click('[data-knoten="T9"]'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: BPMN-Aufgabe mit Rolle und Link zur Seite', (await p.textContent('.pm-detail h3')) === 'Ersatzteil buchen'
    && (await p.textContent('.pm-detail .pm-rollen')).includes('Instandhaltung') && (await p.getAttribute('.pm-detail .pm-link', 'href')) === '/lager');
  await p.click('.pm-gesamt'); await p.waitForTimeout(700);
  await p.click('[data-knoten="LIEF"]'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: Lieferant als eigener Pool außerhalb der App', (await p.textContent('.pm-detail')).includes('eine Schnittstelle zum Lieferanten gibt es nicht'));
  await p.click('.pm-gesamt'); await p.waitForTimeout(700);
  const pmVorher = await p.$eval('.pm-kamera', (g) => g.style.transform);
  await p.click('.pm-zoom button[aria-label="Vergrößern"]'); await p.click('.pm-zoom button[aria-label="Vergrößern"]'); await p.waitForTimeout(700);
  const pmGezoomt = await p.$eval('.pm-kamera', (g) => g.style.transform);
  const pmEcke = await p.$eval('.pm-buehne', (el) => { const r = el.getBoundingClientRect(); return [r.x + 80, r.y + 80]; });
  await p.mouse.move(pmEcke[0], pmEcke[1]); await p.mouse.down(); await p.mouse.move(pmEcke[0] + 120, pmEcke[1] + 60, { steps: 6 }); await p.mouse.up();
  await p.waitForTimeout(300);
  const pmGezogen = await p.$eval('.pm-kamera', (g) => g.style.transform);
  pruefe('Prozessmodelle: Gesamtansicht, Zoom und Verschieben per Ziehen', (await p.textContent('.pm-detail')).includes('Kein Schritt gewählt.')
    && pmVorher !== pmGezoomt && pmGezoomt !== pmGezogen && (await p.$('[data-knoten].aktiv')) === null, `${pmVorher} → ${pmGezoomt} → ${pmGezogen}`);
  await p.focus('.pm-buehne'); await p.keyboard.press('ArrowRight'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: Pfeiltaste startet den Durchlauf', (await p.textContent('.pm-detail h3')) === 'Störung bemerkt');
  await p.click('.pm-gesamt'); await p.waitForTimeout(700);
  await p.click('[data-knoten="G0"]'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: BPMN-Gateway „Webseite oder QR-Code?“ mit beiden Wegen', (await p.textContent('.pm-detail h3')) === 'Webseite oder QR-Code?'
    && (await p.$('[data-knoten="T1q"]')) !== null && (await p.textContent('.pm-kanten')).includes('QR-Code'));
  await p.focus('.pm-buehne'); await p.keyboard.press('ArrowLeft'); await p.waitForTimeout(300);

  // Ablauf: der Prozess als Animation, rechts das Modell und die Elemente der Szene
  await p.click('.pm-umschalter [data-modell="ablauf"]'); await p.waitForSelector('.ab-szene');
  pruefe('Prozessmodelle: Ablauf startet beim gewählten Schritt (Szene 1, BPMN mitlaufend)', p.url().endsWith('/prozess?modell=ablauf')
    && (await p.getAttribute('.ab-szene', 'data-szene')) === 'stoerung' && (await p.getAttribute('.ab-mini-schalter [data-mini="bpmn"]', 'aria-pressed')) === 'true'
    && (await p.$('.ab-mini [data-knoten="S1"].aktiv')) !== null && (await p.getAttribute('.ab-abspielen', 'aria-pressed')) === 'true');
  await p.click('.ab-abspielen'); await p.waitForTimeout(200);
  pruefe('Prozessmodelle: Pause hält die Animation an', (await p.getAttribute('.ab-abspielen', 'aria-pressed')) === 'false'
    && (await p.$('.ab-buehne.pausiert')) !== null);
  // Jede Szene durchgehen: zusammen zeigen die Szenen jedes Element beider Modelle
  const abAlle = async (art) => {
    await p.click(`.ab-mini-schalter [data-mini="${art}"]`); await p.waitForTimeout(200);
    const gesehen = new Set();
    for (let i = 0; i < 14; i += 1) {
      await p.click(`.ab-segment >> nth=${i}`); await p.waitForTimeout(60);
      (await p.$$eval('.ab-element[data-element]', (z) => z.map((x) => x.dataset.element))).forEach((x) => gesehen.add(x));
    }
    const alle = await p.$$eval('.ab-mini [data-knoten]:not(.pm-org):not(.pm-system):not(.pm-info)', (z) => z.map((x) => x.dataset.knoten));
    return { fehlt: alle.filter((x) => !gesehen.has(x)), zuviel: [...gesehen].filter((x) => !alle.includes(x)) };
  };
  const abEpk = await abAlle('epk');
  const abBpmn = await abAlle('bpmn');
  pruefe('Prozessmodelle: 14 Szenen zeigen alle Elemente von EPK und BPMN', !abEpk.fehlt.length && !abEpk.zuviel.length && !abBpmn.fehlt.length && !abBpmn.zuviel.length
    && (await p.textContent('.ab-zaehler')).includes('Szene 14 von 14') && await p.isDisabled('.ab-weiter'), JSON.stringify([abEpk, abBpmn]));
  await p.click('.ab-mini-schalter [data-mini="epk"]');
  await p.click('.ab-segment >> nth=0'); await p.click('.ab-weiter'); await p.waitForTimeout(3000);
  pruefe('Prozessmodelle: Szene „Maschine erfassen“ hebt die Elemente nacheinander hervor (Webseite, dann QR-Code)',
    (await p.getAttribute('.ab-szene', 'data-szene')) === 'erfassen' && (await p.getAttribute('.ab-element.aktiv', 'data-element')) === 'F1q'
    && (await p.$('.ab-element.erledigt[data-element="F1"]')) !== null && (await p.$('.ab-mini [data-knoten="F1q"].aktiv')) !== null
    && (await p.textContent('.ab-szene')).includes('QR-Code'), await p.getAttribute('.ab-element.aktiv', 'data-element'));
  // Am Ende einer Szene bleibt das Bild stehen; erst „Weiter“ startet die nächste
  await p.click('.ab-segment >> nth=0'); await p.waitForTimeout(6600);
  pruefe('Prozessmodelle: Szene bleibt am Ende stehen („Wiederholen“, Weiter hervorgehoben)', (await p.getAttribute('.ab-szene', 'data-szene')) === 'stoerung'
    && (await p.textContent('.ab-zaehler')).includes('Szene 1 von 14') && (await p.textContent('.ab-abspielen')).includes('Wiederholen')
    && (await p.getAttribute('.ab-abspielen', 'aria-pressed')) === 'false' && (await p.$('.ab-weiter.btn-primary')) !== null);
  await p.click('.ab-weiter'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: Weiter spielt die nächste Szene ab', (await p.getAttribute('.ab-szene', 'data-szene')) === 'erfassen'
    && (await p.getAttribute('.ab-abspielen', 'aria-pressed')) === 'true' && (await p.textContent('.ab-zaehler')).includes('Szene 2 von 14'));
  await p.click('.ab-segment >> nth=5'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: Szene „Techniker vorschlagen“ mit Schichtplan (EPK F4, E5v)', (await p.getAttribute('.ab-szene', 'data-szene')) === 'vorschlagen'
    && (await p.textContent('.ab-szene')).includes('Schichtplan') && (await p.textContent('.ab-detail')).includes('schichtplan')
    && (await p.$('.ab-element[data-element="F4"]')) !== null && (await p.$('.ab-element[data-element="E5v"]')) !== null);
  await p.click('.ab-mini-schalter [data-mini="bpmn"]'); await p.waitForTimeout(200);
  pruefe('Prozessmodelle: Szene „Techniker vorschlagen“ in BPMN = Service-Aufgabe T4v', (await p.$('.ab-element[data-element="T4v"]')) !== null);
  await p.click('.ab-segment >> nth=10'); await p.click('.ab-element[data-element="T10"]'); await p.waitForTimeout(300);
  pruefe('Prozessmodelle: Klick auf ein Element springt in der Szene dorthin', (await p.getAttribute('.ab-element.aktiv', 'data-element')) === 'T10'
    && (await p.textContent('.ab-detail')).includes('lagerbestand'));
  await p.click('.pm-umschalter [data-modell="bpmn"]'); await p.waitForSelector('.pm-buehne svg'); await p.waitForTimeout(500);
  pruefe('Prozessmodelle: zurück zu BPMN mit dem Element aus dem Ablauf', (await p.textContent('.pm-detail h3')) === 'Teil vom Bestand abbuchen'
    && p.url().endsWith('/prozess?modell=bpmn'));

  // 16. Dunkelmodus umschalten
  await p.click('button[aria-label^="Darstellung"]');
  await p.click('button[role=menuitemradio]:has-text("Dunkel")');
  await p.waitForTimeout(1200);
  pruefe('Dunkelmodus aktiv', (await p.getAttribute('html', 'data-theme')) === 'dark');
  await p.screenshot({ path: SHOTS + 'n-statistik-dunkel.png', fullPage: true });
  await p.goto(BASE + '/'); await p.waitForTimeout(1200);
  pruefe('Dunkelmodus bleibt nach Neuladen', (await p.getAttribute('html', 'data-theme')) === 'dark');
  await p.screenshot({ path: SHOTS + 'n-index-dunkel.png', fullPage: true });
  await p.goto(BASE + '/melden'); await p.waitForTimeout(800);
  await p.screenshot({ path: SHOTS + 'n-melden-dunkel.png', fullPage: true });

  // 17. Tablet / Smartphone
  const t = await b.newPage({ viewport: { width: 820, height: 1000 }, colorScheme: 'light' });
  await t.goto(BASE + '/auftraege'); await t.waitForTimeout(800);
  pruefe('Tablet: kein seitliches Scrollen', (await t.evaluate(() => document.documentElement.scrollWidth)) <= 820);
  await t.screenshot({ path: SHOTS + 'n-auftraege-tablet.png' });
  const h = await b.newPage({ viewport: { width: 390, height: 844 }, colorScheme: 'dark' });
  await h.goto(BASE + '/'); await h.waitForTimeout(800);
  pruefe('Handy: kein seitliches Scrollen', (await h.evaluate(() => document.documentElement.scrollWidth)) <= 390, await h.evaluate(() => document.documentElement.scrollWidth));
  pruefe('Handy: Seitenleiste zunächst verborgen', !(await h.isVisible('.leiste-link[href="/auftraege"]')));
  await h.click('.mobil-kopf .rund-knopf'); await h.waitForTimeout(400);
  pruefe('Handy: Menü öffnet die Seitenleiste', await h.isVisible('.leiste-link[href="/auftraege"]'));
  await h.screenshot({ path: SHOTS + 'n-handy-menue.png' });
  await h.click('.leiste-link[href="/auftraege"]'); await h.waitForURL(BASE + '/auftraege');
  // Die Auftragsliste ist lang – bis sie aufgebaut ist, darf das Schließen etwas dauern
  const zu = await h.waitForSelector('.leiste-link[href="/statistik"]', { state: 'hidden', timeout: 3000 }).then(() => true, () => false);
  pruefe('Handy: Menü schließt nach Seitenwechsel', zu);
  await h.goto(BASE + '/karte?werk=stg&halle=h1'); await h.waitForTimeout(1000);
  pruefe('Handy: Grundriss ohne seitliches Scrollen der Seite', (await h.evaluate(() => document.documentElement.scrollWidth)) <= 390);

  // 18. Sprache: Englisch einschalten, prüfen, wieder Deutsch
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  await p.click('button[aria-label^="Sprache"]');
  await p.click('.aufklapp-menue button[lang="en"]'); await p.waitForTimeout(1500);
  pruefe('Sprache: Englisch (Überschrift, html lang)', (await p.textContent('h1')) === 'Overview' && (await p.getAttribute('html', 'lang')) === 'en');
  pruefe('Sprache: Seitenleiste auf Englisch', (await p.textContent('.seitenleiste')).includes('Work orders'));
  await p.goto(BASE + '/melden?maschine=3'); await p.waitForTimeout(800);
  await p.fill('#gemeldet_von', ''); await p.fill('#beschreibung', 'kurz');
  await p.click('button[type=submit]'); await p.waitForSelector('.invalid-feedback');
  pruefe('Sprache: Fehlermeldungen vom Server auf Englisch', (await p.content()).includes('Please enter your name.'));
  await p.goto(BASE + '/statistik'); await p.waitForTimeout(1200);
  pruefe('Sprache: Statistik auf Englisch', (await p.textContent('main')).includes('Countries compared'));
  await p.goto(BASE + '/prozess?modell=bpmn'); await p.waitForSelector('.pm-buehne svg');
  await p.click('[data-knoten="T5"]'); await p.waitForTimeout(300);
  pruefe('Sprache: Prozessmodelle auf Englisch', (await p.textContent('h1')) === 'Process models'
    && (await p.textContent('.pm-detail h3')) === 'Assign technician' && (await p.textContent('.pm-bahnen')).includes('Shift lead'));
  await p.goto(BASE + '/prozess?modell=ablauf'); await p.waitForSelector('.ab-szene');
  pruefe('Sprache: Ablauf auf Englisch', (await p.textContent('.ab-titel-text')) === 'Machine breaks down'
    && (await p.textContent('.ab-abspielen')).includes('Pause') && (await p.textContent('.ab-zaehler')).includes('Scene 1 of 14'));
  await p.goto(BASE + '/statistik'); await p.waitForTimeout(1000);
  await p.click('button[aria-label^="Language"]');
  await p.click('.aufklapp-menue button[lang="de"]'); await p.waitForTimeout(1500);
  pruefe('Sprache: zurück auf Deutsch', (await p.textContent('h1')) === 'Statistik' && (await p.getAttribute('html', 'lang')) === 'de');

  // 19b. 3D-Ansicht: Werk mit Hallen, Klick in die Halle, Maschinen mit Störungen, zurück, 2D
  // Eigener Browser mit WebGL ohne Grafikkarte (Software-Rendering, langsam – deshalb nur hier)
  const b3 = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader'] });
  const p3 = await b3.newPage({ viewport: { width: 1280, height: 900 }, timezoneId: 'Europe/Berlin' });
  p3.on('pageerror', (e) => konsole.push('PAGEERROR 3D ' + e.message));
  { const p = p3;
  await p.goto(BASE + '/karte?werk=alb'); await p.waitForTimeout(800);
  pruefe('3D: Umschalter 2D/3D im Werk', await p.isVisible('.raum-schalter'));
  await p.click('.raum-schalter button:has-text("3D")');
  const hallenAlb = Number(sql("SELECT count(*) FROM gebaeude g JOIN standort s ON s.id=g.standort_id WHERE s.kuerzel='ALB'"));
  await p.waitForFunction((n) => document.querySelectorAll('.raum-halle').length >= n, hallenAlb, { timeout: 60000 }).catch(() => {});
  pruefe('3D: Werk mit Beschriftung je Halle', (await p.$('.raum canvas')) !== null && (await p.$$eval('.raum-halle', (z) => z.length)) === hallenAlb);
  await p.screenshot({ path: SHOTS + 'r-werk-3d.png' });
  await p.click('.raum-halle:has-text("H1")');
  const offenH1 = Number(sql("SELECT count(DISTINCT m.id) FROM maschine m JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort s ON s.id=g.standort_id JOIN stoermeldung sm ON sm.maschine_id=m.id JOIN wartungsauftrag w ON w.stoermeldung_id=sm.id WHERE s.kuerzel='ALB' AND g.kuerzel='H1' AND w.status <> 'erledigt'"));
  await p.waitForSelector('.raum[data-stoerungsanzeigen]', { timeout: 60000 }).catch(() => {});
  // Die Zahl steht jetzt als LED-Anzeige auf der Ampel (3D); geprüft wird die Zahl der Maschinen mit Anzeige > 0
  pruefe('3D: Halle – Adresse und LED-Anzeigen an den Maschinen mit Störung', /halle=h1/.test(p.url())
    && Number(await p.getAttribute('.raum', 'data-stoerungsanzeigen')) === offenH1 && (await p.$$('.raum-marke .zaehl-marke')).length === 0, `${p.url()} ${offenH1}`);
  // Legende der vier Ampelfarben in der 3D-Ansicht
  pruefe('3D: Legende mit vier Ampelfarben', (await p.$$eval('.raum-legende > span', (z) => z.map((e) => e.className).join(' '))) === 'ampel-rot ampel-orange ampel-blau ampel-gruen');
  await p.waitForTimeout(1500);
  await p.screenshot({ path: SHOTS + 'r-halle-3d.png' });
  if (offenH1 > 0) {
    await p.click('.explorer-info .ort-liste button >> nth=0'); await p.waitForTimeout(800);
    pruefe('3D: Klick auf Maschine zeigt Details', (await p.textContent('main')).includes('Störung an dieser Maschine melden') && /maschine=\d+/.test(p.url()));
    await p.waitForSelector('.maschine-detail-3d canvas', { timeout: 60000 }).catch(() => {});
    const ampel = await p.getAttribute('.ampel-zeile', 'class');
    pruefe('3D: Detail mit drehendem Modell und Ampel (rot/orange/blau bei Störung)', (await p.$('.maschine-detail-3d canvas')) !== null && /ampel-(orange|rot|blau)/.test(ampel ?? ''), ampel);
  }
  await p.click('.buehne-kopf button[aria-label="Herauszoomen"]'); await p.waitForTimeout(1500);
  pruefe('3D: zurück zum Werk ohne Neuladen der Szene', p.url().endsWith('/karte?werk=alb') && (await p.$$eval('.raum canvas', (z) => z.length)) === 1, p.url());
  await p.click('.raum-schalter button:has-text("2D")');
  await p.waitForFunction(() => document.querySelector('.ebene-neu .lageplan') && !document.querySelector('.ebene-neu .raum, .ebene-alt'), null, { timeout: 30000 }).catch(() => {});
  // Melden in 3D: neutral (keine Störungszahlen), Maschine über die Liste wählen
  await p.click('.raum-schalter button:has-text("3D")'); await p.waitForTimeout(300);
  await p.goto(BASE + '/melden?standort=' + sql("SELECT id FROM standort WHERE kuerzel='ALB'"));
  await p.waitForFunction((n) => document.querySelectorAll('.raum-halle').length >= n, hallenAlb, { timeout: 60000 }).catch(() => {});
  pruefe('Melden 3D: Werk in 3D ohne Störungszahlen', (await p.$('.explorer-melden .raum canvas')) !== null && (await p.$$('.explorer-melden .raum-halle .zaehl-marke')).length === 0);
  await p.click('.raum-halle:has-text("H1")'); await p.waitForTimeout(1500);
  await p.click('.explorer-info button:has-text("ALB-H1-01")');
  await p.waitForSelector('#beschreibung', { timeout: 15000 }).catch(() => {});
  pruefe('Melden 3D: Maschine gewählt, Formular offen', (await p.$('#beschreibung')) !== null && (await p.textContent('.auswahl-chip')).includes('ALB-H1-01'));
  // Werk öffnet erst in 2D, dann blendet 3D ein – warten, bis die Einblendung ganz fertig ist
  await p.goto(BASE + '/karte?werk=alb');
  await p.waitForFunction(() => document.querySelector('.ebene-neu .raum.fertig') && !document.querySelector('.ebene-alt'), null, { timeout: 60000 }).catch(() => {});
  await p.click('.raum-schalter button:has-text("2D")');
  // 3D → 2D: Kamera fährt erst nach oben, Gebäude werden flach, dann Überblendung (gut 2 s), dann ist die 3D-Szene weg
  await p.waitForTimeout(300);
  pruefe('3D → 2D: Szene bleibt erst stehen (Kamera hoch, Gebäude flach)', (await p.$('.raum.verlassen')) !== null && (await p.$('.ebene-neu .lageplan')) === null);
  await p.waitForFunction(() => document.querySelector('.ebene-neu .lageplan') && !document.querySelector('.ebene-neu .raum, .ebene-alt'), null, { timeout: 30000 }).catch(() => {});
  pruefe('2D: Lageplan wieder da, Wahl gemerkt', (await p.$('.ebene-neu .lageplan')) !== null && (await p.evaluate(() => localStorage.getItem('kartenansicht'))) === '2d');

  // Ton: an/aus im Konto-Menü der Seitenleiste (nicht mehr in der Karte), Wahl gemerkt
  await p.click('.leiste-konto'); await p.click('.ton-schalter');
  pruefe('Ton: Schalter im Konto-Menü schaltet ab und merkt es', (await p.evaluate(() => localStorage.getItem('kartenton'))) === 'aus'
    && (await p.getAttribute('.ton-schalter', 'aria-checked')) === 'false' && (await p.$('.karten-werkzeuge button[aria-label*="Ton"]')) === null);
  await p.click('.ton-schalter'); await p.keyboard.press('Escape');

  // Pin erst ab Land (nicht auf der Weltkarte)
  await p.click('.explorer-pfad button:has-text("Weltweit")'); await p.waitForTimeout(2000);
  pruefe('Favoriten: kein Pin auf der Weltkarte', (await p.$('.karten-pin')) === null);
  await p.goto(BASE + '/karte?werk=alb'); await p.waitForTimeout(1500);
  // Favoriten: Werk Albstadt in 2D anpinnen → Eintrag in der Seitenleiste unter „Störungskarte“
  await p.evaluate(() => localStorage.removeItem('kartenfavoriten'));
  await p.click('.karten-pin'); await p.waitForTimeout(1500);
  const favs = () => p.evaluate(() => JSON.parse(localStorage.getItem('kartenfavoriten') ?? '[]'));
  pruefe('Favoriten: Pin legt Favorit mit Ebene und 2D/3D an', (await favs()).length === 1 && (await favs())[0].adresse === '/karte?werk=alb&ansicht=2d'
    && (await p.$$eval('.favorit', (z) => z.length)) === 1 && (await p.textContent('.favorit')).includes('Stammwerk Albstadt')
    && (await p.getAttribute('.karten-pin', 'aria-pressed')) === 'true', JSON.stringify(await favs()));
  // Halle in 3D anpinnen (Adresse mit halle und ansicht=3d)
  await p.click('.raum-schalter button:has-text("3D")'); await p.waitForSelector('.ebene-neu .raum.fertig', { timeout: 60000 }).catch(() => {});
  await p.click('.raum-halle:has-text("H2")'); await p.waitForTimeout(2000);
  await p.click('.karten-pin'); await p.waitForTimeout(1500);
  pruefe('Favoriten: Halle in 3D angepinnt', (await favs()).some((f) => f.adresse === '/karte?werk=alb&halle=h2&ansicht=3d' && f.art === 'halle'), JSON.stringify(await favs()));
  // Favorit öffnen, während die Karte offen ist (ohne Neuladen): Werk in 2D
  await p.click('.explorer-pfad button:has-text("Weltweit")'); await p.waitForTimeout(2500);
  await p.click('.favorit-link:has-text("Stammwerk Albstadt") >> nth=0');
  await p.waitForSelector('.ebene-neu .lageplan', { timeout: 15000 }).catch(() => {});
  pruefe('Favoriten: Klick öffnet die Karte in genau dieser Ansicht (Werk, 2D)', (await p.$('.ebene-neu .lageplan')) !== null
    // 3D-Szenen bleiben unsichtbar im Hintergrund erhalten (gegen Flackern) – sichtbar ist nur der 2D-Plan
    && (await p.textContent('.buehne-titel')) === 'Stammwerk Albstadt' && (await p.$('.ebene-neu .raum')) === null);
  pruefe('Favoriten: aktiver Favorit markiert', (await p.textContent('.favorit-link.aktiv')).includes('Stammwerk Albstadt'));
  // Umbenennen und Entfernen über das „…“-Menü
  await p.hover('.favorit >> nth=0'); await p.click('.favorit >> nth=0 >> .favorit-mehr'); await p.click('.favorit-menue button:has-text("Umbenennen")');
  await p.fill('.favorit-bearbeiten input', 'Mein Stammwerk'); await p.keyboard.press('Enter'); await p.waitForTimeout(200);
  pruefe('Favoriten: umbenennen', (await p.textContent('.favorit >> nth=0')).includes('Mein Stammwerk') && (await favs())[0].name === 'Mein Stammwerk');
  // Von einer anderen Seite: Halle 3D öffnet direkt in 3D
  await p.goto(BASE + '/auftraege'); await p.waitForTimeout(800);
  await p.click('.favorit-link:has-text("Halle 2")');
  await p.waitForURL(/ansicht=3d/, { timeout: 15000 }).catch(() => {});
  await p.waitForSelector('.raum canvas', { timeout: 60000 }).catch(() => {});
  pruefe('Favoriten: von anderer Seite direkt in die Halle (3D)', (await p.$('.raum canvas')) !== null && /Halle 2/.test(await p.textContent('.buehne-titel')), p.url());
  // Höchstens 10
  await p.evaluate(() => {
    localStorage.setItem('kartenfavoriten', JSON.stringify(Array.from({ length: 10 }, (_, i) => ({ id: 'x' + i, name: 'Test ' + i, art: 'land', ansicht: '2d', adresse: '/karte?land=de&ansicht=2d&n=' + i }))));
    window.dispatchEvent(new Event('favoritenwechsel'));
  });
  await p.click('.karten-pin'); await p.waitForTimeout(400);
  pruefe('Favoriten: höchstens 10, Hinweis statt elftem', (await favs()).length === 10 && (await p.textContent('.karten-hinweis')).includes('Höchstens 10'));
  await p.hover('.favorit >> nth=0'); await p.click('.favorit >> nth=0 >> .favorit-mehr'); await p.click('.favorit-menue button:has-text("Entfernen")'); await p.waitForTimeout(200);
  pruefe('Favoriten: entfernen', (await favs()).length === 9 && (await p.$$eval('.favorit', (z) => z.length)) === 9);
  await p.evaluate(() => { localStorage.removeItem('kartenfavoriten'); localStorage.setItem('kartenansicht', '2d'); });
  }
  await b3.close();

  // 19. Personen & Rollen
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  pruefe('Person: ohne Wahl Hinweis auf der Übersicht', await p.isVisible('.person-hinweis'));
  await p.click('.leiste-konto');
  pruefe('Person: Konto zeigt Anmeldung und "Keine Person gewählt"', (await p.textContent('.konto-menue')).includes('Angemeldet als') && (await p.textContent('.konto-menue')).includes('Keine Person gewählt'));
  await p.click('.konto-menue button:has-text("Person wählen")');
  await p.waitForSelector('.person-knopf');
  pruefe('Person: Auswahl zeigt 114 Personen', (await p.$$eval('.person-knopf', (z) => z.length)) === 114, await p.$$eval('.person-knopf', (z) => z.length));
  await p.click('.rollen-filter button:has-text("Instandhaltung")');
  pruefe('Person: Filter Rolle Instandhaltung → 76', (await p.$$eval('.person-knopf', (z) => z.length)) === 76);
  await p.fill('.person-filter input', 'China');
  pruefe('Person: Suche nach Land (Instandhaltung in China)', (await p.$$eval('.person-knopf', (z) => z.length)) === 8);
  await p.fill('.person-filter input', '');
  await p.screenshot({ path: SHOTS + 'p-personwahl.png' });
  // Techniker mit offenen Aufträgen wählen
  const [techId, techName, techOffen] = sql("SELECT t.id || '|' || t.name || '|' || count(*) FROM wartungsauftrag w JOIN techniker t ON t.id = w.techniker_id WHERE w.status <> 'erledigt' GROUP BY t.id ORDER BY count(*) DESC, t.id LIMIT 1").split('|');
  const techPerson = sql(`SELECT id FROM person WHERE techniker_id = ${techId}`);
  await p.fill('.person-filter input', techName);
  await p.click(`.person-knopf:has-text("${techName}")`);
  await p.waitForSelector('.aufgaben-liste, .aufgaben-karte .leer'); await p.waitForTimeout(500);
  pruefe('Person: Seitenleiste zeigt die gewählte Person', (await p.textContent('.leiste-konto')).includes(techName));
  pruefe('Person: "Zugewiesene Aufgaben" mit den offenen Aufträgen', (await p.textContent('.aufgaben-karte h2')) === 'Zugewiesene Aufgaben'
    && (await p.$$eval('.aufgaben-liste li', (z) => z.length)) === Math.min(6, Number(techOffen)), `${await p.$$eval('.aufgaben-liste li', (z) => z.length)} / ${techOffen}`);
  pruefe('Person: zugewiesen von … wird angezeigt', (await p.textContent('.aufgaben-liste')).includes('zugewiesen von'));
  await p.screenshot({ path: SHOTS + 'p-uebersicht-techniker.png', fullPage: false });
  // Nicht zugewiesenen Auftrag übernehmen: "Mir zuweisen"
  const freiId = sql("SELECT w.id FROM wartungsauftrag w WHERE w.techniker_id IS NULL AND w.status = 'gemeldet' ORDER BY w.id LIMIT 1");
  await p.goto(BASE + '/auftraege/' + freiId); await p.waitForTimeout(500);
  await p.click('button:has-text("Mir zuweisen")');
  pruefe('Person: "Mir zuweisen" wählt Techniker und Status', (await p.inputValue('input[name=techniker_id]')) === techId && (await p.inputValue('input[name=status]')) === 'zugewiesen');
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('form:has(#status) button[type=submit]')]);
  await p.waitForTimeout(800);
  pruefe('Person: Zuweisung mit zugewiesen_von gespeichert', sql(`SELECT techniker_id || '|' || zugewiesen_von FROM wartungsauftrag WHERE id = ${freiId}`) === `${techId}|${techPerson}`);
  pruefe('Person: Verlauf in der Datenbank', sql(`SELECT string_agg(aktion || ':' || person_id, ',' ORDER BY id) FROM auftrag_verlauf WHERE auftrag_id = ${freiId}`) === `zugewiesen:${techPerson},status:${techPerson}`);
  await p.goto(BASE + '/auftraege/' + freiId); await p.waitForTimeout(500);
  pruefe('Person: Verlauf auf der Seite', (await p.textContent('.verlauf')).includes(`${techName} hat ${techName} zugewiesen`) && (await p.textContent('main')).includes(`zugewiesen von ${techName}`));
  await p.screenshot({ path: SHOTS + 'p-auftrag-verlauf.png', fullPage: true });
  // Schichtleitung Hamburg
  await p.click('.leiste-konto'); await p.click('.konto-menue button:has-text("Person wechseln")');
  await p.fill('.person-filter input', 'Oliver Franke'); await p.click('.person-knopf:has-text("Oliver Franke")');
  await p.waitForTimeout(800); await p.goto(BASE + '/'); await p.waitForTimeout(500);
  pruefe('Person: Schichtleitung sieht "Aufgaben in deinem Werk"', (await p.textContent('.aufgaben-karte h2')) === 'Aufgaben in deinem Werk' && (await p.textContent('.aufgaben-liste')).includes('Hamburg'));
  // Zuweisen mit Empfehlung aus dem Schichtplan (Aufträge → „Nicht zugewiesen“)
  const oliver = sql("SELECT id FROM person WHERE name = 'Oliver Franke'");
  // Zwei neue, nicht zugewiesene Störungen in Hamburg anlegen (unabhängig vom Stand der Testdaten)
  const hamMaschinen = sql("SELECT string_agg(m.id::text, ',' ORDER BY m.id) FROM (SELECT m.id FROM maschine m JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id WHERE st.kuerzel = 'HAM' ORDER BY m.id LIMIT 2) m").split(',');
  const zwNeu = hamMaschinen.map((m, i) => sql(`WITH s AS (INSERT INTO stoermeldung (maschine_id, zeitpunkt, gemeldet_von, beschreibung, ursache_kategorie, prioritaet) VALUES (${m}, now() - interval '${i + 1} minutes', 'Julia Krause', 'Test Zuweisen ${i + 1}: Lager läuft heiß', 'Mechanischer Defekt', 'hoch') RETURNING id) INSERT INTO wartungsauftrag (stoermeldung_id) SELECT id FROM s RETURNING id`).split('\n')[0]);
  await p.goto(BASE + '/auftraege'); await p.waitForSelector('.nicht-zugewiesen');
  const zwZeilen = await p.$$eval('.nz-zeile', (z) => z.map((x) => x.textContent));
  pruefe('Zuweisen: Schichtleitung sieht nur nicht zugewiesene Aufträge des eigenen Werks', zwZeilen.length === Number(sql("SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id = w.stoermeldung_id JOIN maschine m ON m.id = s.maschine_id JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id WHERE st.kuerzel = 'HAM' AND w.techniker_id IS NULL AND w.status = 'gemeldet'"))
    && zwZeilen.every((z) => z.includes('Hamburg')) && (await p.$$eval('.nz-zeile', (z) => z.map((x) => x.dataset.auftrag))).filter((id) => zwNeu.includes(id)).length === 2, zwZeilen.length);
  // Wer hat laut Schichtplan jetzt Dienst (Ortszeit Hamburg)? Die Empfehlung muss einer davon sein.
  const imDienst = sql(`SELECT COALESCE(string_agg(t.id::text, ','), '') FROM techniker t JOIN standort st ON st.id = t.standort_id
    CROSS JOIN LATERAL (SELECT now() AT TIME ZONE 'Europe/Berlin' AS jetzt) z
    WHERE st.kuerzel = 'HAM' AND EXISTS (SELECT 1 FROM schichtplan sp WHERE sp.techniker_id = t.id AND (
      (sp.datum = z.jetzt::date AND ((sp.schicht = 'Frühschicht' AND extract(hour FROM z.jetzt) BETWEEN 6 AND 13)
        OR (sp.schicht = 'Spätschicht' AND extract(hour FROM z.jetzt) BETWEEN 14 AND 21) OR (sp.schicht = 'Nachtschicht' AND extract(hour FROM z.jetzt) >= 22)))
      OR (sp.datum = z.jetzt::date - 1 AND sp.schicht = 'Nachtschicht' AND extract(hour FROM z.jetzt) < 6)))`).split(',').filter(Boolean);
  const zwZeile = `.nz-zeile[data-auftrag="${zwNeu[0]}"]`;
  const zwEmpfohlen = await p.getAttribute(`${zwZeile} .nz-empfehlung`, 'data-techniker');
  pruefe('Zuweisen: Empfehlung hat laut Schichtplan gerade Dienst (sonst beginnt sie als Nächstes)', imDienst.length ? imDienst.includes(zwEmpfohlen)
    && (await p.textContent(`${zwZeile} .nz-grund`)).includes('Im Dienst bis') : (await p.textContent(`${zwZeile} .nz-grund`)).includes(' ab '), `${zwEmpfohlen} / ${imDienst}`);
  await p.click(`${zwZeile} .nz-andere`);
  pruefe('Zuweisen: „Andere …“ zeigt alle Techniker des Werks mit Zustand', (await p.$$eval(`${zwZeile} .nz-tech`, (z) => z.length)) === Number(sql("SELECT count(*) FROM techniker t JOIN standort st ON st.id = t.standort_id WHERE st.kuerzel = 'HAM'"))
    && (await p.$$eval(`${zwZeile} .nz-tech .pill`, (z) => z.every((x) => /Im Dienst|ab |Frei/.test(x.textContent)))));
  await p.screenshot({ path: SHOTS + 'p-zuweisen.png' });
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click(`${zwZeile} .zuweisen-haupt`)]);
  await p.waitForSelector('.flash, .hinweis-erfolg'); await p.waitForTimeout(500);
  const zwPerson = sql(`SELECT id FROM person WHERE techniker_id = ${zwEmpfohlen}`);
  pruefe('Zuweisen: ein Klick weist die Empfehlung zu (Status, zugewiesen von, Verlauf, Chat)',
    sql(`SELECT techniker_id || '|' || status || '|' || zugewiesen_von FROM wartungsauftrag WHERE id = ${zwNeu[0]}`) === `${zwEmpfohlen}|zugewiesen|${oliver}`
    && sql(`SELECT count(*) FROM auftrag_verlauf WHERE auftrag_id = ${zwNeu[0]} AND aktion = 'zugewiesen' AND person_id = ${oliver}`) === '1'
    && sql(`SELECT count(*) FROM nachricht WHERE auftrag_id = ${zwNeu[0]} AND von_id = ${oliver} AND an_id = ${zwPerson}`) === '1'
    && (await p.$(zwZeile)) === null && (await p.textContent('body')).includes('zugewiesen'));
  // Anderen Techniker wählen: der letzte der Liste
  const zwZeile2 = `.nz-zeile[data-auftrag="${zwNeu[1]}"]`;
  await p.click(`${zwZeile2} .nz-andere`);
  const zwAnderer = await p.getAttribute(`${zwZeile2} .nz-tech >> nth=-1`, 'data-techniker');
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click(`${zwZeile2} .nz-tech >> nth=-1 >> button[type=submit]`)]);
  await p.waitForTimeout(800);
  pruefe('Zuweisen: anderen Techniker aus „Andere …“ zuweisen', sql(`SELECT techniker_id || '|' || status FROM wartungsauftrag WHERE id = ${zwNeu[1]}`) === `${zwAnderer}|zugewiesen`);
  // Auftragsseite: Empfehlung unter dem Feld „Techniker“, „Übernehmen“ setzt sie
  const zwFrei = sql("SELECT w.id FROM wartungsauftrag w JOIN stoermeldung s ON s.id = w.stoermeldung_id JOIN maschine m ON m.id = s.maschine_id JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id WHERE w.techniker_id IS NULL AND st.kuerzel = 'HAM' ORDER BY w.id LIMIT 1")
    || sql("SELECT id FROM wartungsauftrag WHERE techniker_id IS NULL ORDER BY id LIMIT 1");
  await p.goto(BASE + '/auftraege/' + zwFrei); await p.waitForSelector('.empfehlung-zeile');
  const zwSeite = await p.getAttribute('.empfehlung-zeile', 'data-techniker');
  await p.click('.empfehlung-uebernehmen');
  pruefe('Zuweisen: Auftragsseite zeigt die Empfehlung, „Übernehmen“ setzt Techniker und Status', (await p.inputValue('input[name=techniker_id]')) === zwSeite
    && (await p.inputValue('input[name=status]')) === 'zugewiesen' && (await p.$('.empfehlung-zeile')) === null);
  // Produktion Hamburg: darf melden, aber nicht bearbeiten
  await p.click('.leiste-konto'); await p.click('.konto-menue button:has-text("Person wechseln")');
  await p.fill('.person-filter input', 'Julia Krause'); await p.click('.person-knopf:has-text("Julia Krause")');
  await p.waitForTimeout(800);
  const julia = sql("SELECT id FROM person WHERE name = 'Julia Krause'");
  await p.goto(BASE + '/auftraege/' + freiId); await p.waitForTimeout(500);
  pruefe('Person: Produktion – Formular gesperrt mit Hinweis', (await p.isDisabled('#status')) && (await p.textContent('main')).includes('keine Aufträge bearbeiten') && !(await p.$('form:has(#status) button[type=submit]')) && !(await p.$('#ersatzteil_id')));
  await p.evaluate(() => { const f = document.querySelector('form:has(#status)'); f.querySelector('fieldset').disabled = false; f.querySelector('input[name=status]').value = 'erledigt'; f.requestSubmit(); });
  await p.waitForSelector('.hinweis-fehler');
  pruefe('Person: Produktion – Server lehnt Speichern ab', (await p.textContent('.hinweis-fehler')).includes('keine Aufträge bearbeiten') && sql(`SELECT status FROM wartungsauftrag WHERE id = ${freiId}`) === 'zugewiesen');
  await p.goto(BASE + '/melden'); await p.waitForTimeout(800);
  pruefe('Person: Melden startet im eigenen Werk (mit Hinweis)', (await p.$('.ebene-neu .lageplan')) !== null && (await p.textContent('.explorer-melden')).includes('Hamburg')
    && (await p.textContent('.eigenes-werk-hinweis')).includes('Eigenes Werk'));
  // Mein Werk als fester Favorit in der Seitenleiste (Standard 3D)
  pruefe('Person: „Mein Werk“ als Favorit (3D)', (await p.getAttribute('.favorit-eigenes .favorit-link', 'href')) === '/karte?werk=ham&ansicht=3d');
  // Anderes Werk wählbar: über den Hinweis ins Land, eigenes Werk steht zuerst
  await p.click('.eigenes-werk-hinweis button'); await p.waitForTimeout(1500);
  pruefe('Person: anderes Werk wählbar, eigenes zuerst', (await p.$('.ebene-neu .dkarte')) !== null && (await p.textContent('.explorer-info .ort-liste li:first-child')).includes('Eigenes Werk'));
  await p.goto(BASE + '/melden?maschine=3'); await p.waitForTimeout(500);
  pruefe('Person: "Gemeldet von" vorbelegt', (await p.inputValue('#gemeldet_von')) === 'Julia Krause');
  await p.fill('#beschreibung', 'Test der Personenwahl beim Melden'); await waehle(p, 'ursache_kategorie', 'Sonstiges');
  await Promise.all([p.waitForURL(BASE + '/'), p.click('button[type=submit]')]);
  pruefe('Person: Meldung mit Person im Verlauf', sql('SELECT person_id FROM auftrag_verlauf WHERE auftrag_id = (SELECT max(id) FROM wartungsauftrag) AND aktion = \'gemeldet\'') === julia);

  // Mitarbeiter: Teamliste und Chat (als Julia Krause)
  await p.goto(BASE + '/mitarbeiter'); await p.waitForTimeout(1200);
  pruefe('Mitarbeiter: Teamliste mit allen Personen', (await p.$$eval('.mitarbeiter-tabelle tbody tr', (z) => z.length)) === Number(sql('SELECT count(*) FROM person')));
  await waehle(p, 'mitarbeiter-rolle', 'Instandhaltung');
  pruefe('Mitarbeiter: Filter Rolle', (await p.$$eval('.mitarbeiter-tabelle tbody tr', (z) => z.length)) === 76);
  const [mTech, mOffen] = sql("SELECT p.name || '|' || count(w.id) FILTER (WHERE w.status <> 'erledigt') FROM person p JOIN techniker t ON t.id = p.techniker_id LEFT JOIN wartungsauftrag w ON w.techniker_id = t.id WHERE p.name = 'Markus Weber' GROUP BY p.name").split('|');
  pruefe('Mitarbeiter: offene Aufträge je Techniker stimmen mit SQL', (await p.textContent(`.mitarbeiter-tabelle tr:has-text("${mTech}") .mitarbeiter-offen`)).trim() === mOffen);
  await waehle(p, 'mitarbeiter-rolle', '');
  pruefe('Mitarbeiter: Schicht heute in der Teamliste', (await p.$$eval('.mitarbeiter-heute', (z) => z.filter((x) => /^Heute/.test(x.textContent)).length)) === Number(sql('SELECT count(*) FROM person WHERE techniker_id IS NOT NULL')));
  pruefe('Mitarbeiter: Reiter „Team“ aktiv, Schichtplan nicht unter der Teamliste', (await p.getAttribute('.mitarbeiter-reiter [data-bereich="team"]', 'aria-current')) === 'page' && (await p.$('.schichtplan')) === null);
  await p.click('.mitarbeiter-reiter [data-bereich="schichtplan"]'); await p.waitForSelector('.schichtplan-tabelle');
  pruefe('Mitarbeiter: Reiter „Schichtplan“ öffnet den Plan ohne Teamliste', p.url().endsWith('/mitarbeiter?bereich=schichtplan') && (await p.$('.mitarbeiter-tabelle')) === null);
  pruefe('Mitarbeiter: Schichtplan des eigenen Werks (4 Techniker)', (await p.$$eval('.schichtplan-tabelle tbody tr', (z) => z.length)) === 4
    && (await p.textContent('#schichtplan-werk')).includes('Hamburg'));
  const spWoche = (versatz) => Number(sql(`SELECT count(*) FROM schichtplan sp JOIN techniker t ON t.id = sp.techniker_id JOIN standort st ON st.id = t.standort_id
    WHERE st.kuerzel = 'HAM' AND sp.datum BETWEEN date_trunc('week', (now() AT TIME ZONE 'Europe/Berlin')::date)::date + ${versatz} AND date_trunc('week', (now() AT TIME ZONE 'Europe/Berlin')::date)::date + ${versatz + 6}`));
  const spZellen = async () => p.$$eval('.schichtplan-tabelle .schicht-marke:not(.schicht-urlaub)', (z) => z.length);
  pruefe('Mitarbeiter: Schichtplan diese Woche = Datenbank', (await spZellen()) === spWoche(0), `${await spZellen()} / ${spWoche(0)}`);
  await p.click('.schichtplan-woche [data-woche="1"]');
  pruefe('Mitarbeiter: Schichtplan nächste Woche = Datenbank', (await spZellen()) === spWoche(7), `${await spZellen()} / ${spWoche(7)}`);
  await p.click('.mitarbeiter-reiter [data-bereich="team"]'); await p.waitForSelector('.chat');
  await p.fill('.chat input[type=search]', 'Claudia Richter'); await p.click('.chat-treffer button >> nth=0'); await p.waitForSelector('.chat-eingabe');
  await p.fill('.chat-eingabe textarea', 'Hallo Claudia, Test aus der Mitarbeiter-Seite'); await p.keyboard.press('Enter'); await p.waitForTimeout(1200);
  const claudia = sql("SELECT id FROM person WHERE name = 'Claudia Richter'");
  pruefe('Chat: Nachricht gespeichert und angezeigt', sql(`SELECT count(*) FROM nachricht WHERE von_id = ${julia} AND an_id = ${claudia}`) === '1'
    && (await p.textContent('.chat-blase.meine')).includes('Hallo Claudia'));
  // Antwort kommt an (direkt in der Datenbank) → rote Zahl in der Seitenleiste, nach dem Lesen weg
  sql(`INSERT INTO nachricht (von_id, an_id, text) VALUES (${claudia}, ${julia}, 'Danke, kommt an!')`);
  await p.goto(BASE + '/'); await p.waitForTimeout(1200);
  pruefe('Chat: ungelesene Nachricht als rote Zahl in der Seitenleiste', (await p.textContent('a[href="/mitarbeiter"] .leiste-zahl')).trim() === '1');
  await p.click('a[href="/mitarbeiter"]'); await p.waitForURL(/mitarbeiter/); await p.waitForSelector('.chat-liste button.ungelesen');
  await p.click('.chat-liste button.ungelesen'); await p.waitForSelector('.chat-blase:not(.meine)'); await p.waitForTimeout(1500);
  pruefe('Chat: gelesen markiert, Zahl verschwindet', sql(`SELECT count(*) FROM nachricht WHERE an_id = ${julia} AND gelesen_am IS NULL`) === '0'
    && (await p.$('a[href="/mitarbeiter"] .leiste-zahl')) === null);
  await p.screenshot({ path: SHOTS + 'q-mitarbeiter-chat.png' });
  await p.waitForTimeout(500);
  await p.screenshot({ path: SHOTS + 'p-auftrag-produktion.png', fullPage: true });
  // Ohne Person
  await p.click('.leiste-konto'); await p.click('.konto-menue button:has-text("Person wechseln")');
  await p.click('.dialog-fuss button'); await p.waitForTimeout(800);
  await p.goto(BASE + '/'); await p.waitForTimeout(500);
  pruefe('Person: "Ohne Person arbeiten" setzt zurück', await p.isVisible('.person-hinweis') && (await p.$('.favorit-eigenes')) === null);
  await p.goto(BASE + '/mitarbeiter'); await p.waitForTimeout(800);
  pruefe('Chat: ohne Person Hinweis zur Personenwahl', await p.isVisible('.chat-leer'));

  // Maschinen: Liste, Seite mit Historie (Zahl gegen SQL)
  await p.goto(BASE + '/maschinen'); await p.waitForTimeout(800);
  pruefe('Maschinen: Liste mit allen Maschinen', (await p.$$eval('.maschinen-tabelle tbody tr', (z) => z.length)) === Number(sql('SELECT count(*) FROM maschine')));
  await p.fill('#maschinen-suche', 'ALB-H1-01');
  pruefe('Maschinen: Suche', (await p.$$eval('.maschinen-tabelle tbody tr', (z) => z.length)) === 1);
  await p.click('.maschinen-link'); await p.waitForURL(/[/]maschinen[/][0-9]+$/); await p.waitForTimeout(600);
  const mId = p.url().split('/').pop();
  pruefe('Maschinen: Seite mit Historie, Zahl stimmt mit SQL', Number(await p.getAttribute('[data-anzahl]', 'data-anzahl')) === Number(sql(`SELECT count(*) FROM stoermeldung WHERE maschine_id = ${mId}`))
    && (await p.textContent('h1')).length > 0 && (await p.$('.historie, .leer')) !== null);
  const ersterAuftrag = await p.$('.historie-eintrag a');
  if (ersterAuftrag) { await ersterAuftrag.click(); await p.waitForURL(/[/]auftraege[/][0-9]+$/); pruefe('Maschinen: Historie verlinkt den Auftrag', /[/]auftraege[/][0-9]+$/.test(p.url())); }
  await p.goto(BASE + '/karte?maschine=' + mId); await p.waitForTimeout(1000);
  await p.click('.maschinenhistorie-link'); await p.waitForURL(/[/]maschinen[/][0-9]+$/);
  pruefe('Maschinen: Link aus der Karte', p.url().endsWith('/maschinen/' + mId));

  // Übersicht: Kachel „Favorit“ – ohne Favoriten Hinweis im Auswahlfenster
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  await p.click('.favorit-kachel-leer'); await p.waitForSelector('.favorit-wahl');
  pruefe('Übersicht: Favorit-Kachel, ohne Favoriten Hinweis', (await p.textContent('.favorit-wahl')).includes('Ansicht anpinnen'));
  await p.keyboard.press('Escape');
  // Name der App: Seitenleiste und Browser-Tab
  pruefe('Name „PitStop 01“ in Seitenleiste und Titel', (await p.textContent('.leiste-marke .leiste-text')).trim() === 'PitStop 01' && (await p.title()).includes('PitStop 01'));
  // Favorit-Kachel beim Laden: kleiner Ring (früher füllte der Ring die ganze Kachel aus – ein großer drehender Kreis)
  const favVorher = await p.evaluate(() => [localStorage.getItem('kartenfavoriten'), localStorage.getItem('uebersichtFavorit')]);
  await p.evaluate(() => { const a = '/karte?land=de&ansicht=2d'; localStorage.setItem('kartenfavoriten', JSON.stringify([{ id: 'fx', name: 'Test', art: 'land', ansicht: '2d', adresse: a }])); localStorage.setItem('uebersichtFavorit', a); });
  await p.route('**/api/kartendaten', async (r) => { await new Promise((ok) => setTimeout(ok, 2500)); await r.continue(); });
  await p.reload(); await p.waitForSelector('.favorit-kachel-laden .leiste-laden', { timeout: 5000 }).catch(() => {});
  const ring = await p.$eval('.favorit-kachel-laden .leiste-laden', (e) => e.getBoundingClientRect().width).catch(() => 999);
  pruefe('Favorit-Kachel: kleiner Lade-Ring', ring > 10 && ring < 40, ring);
  await p.waitForSelector('.favorit-kachel .explorer-kompakt', { timeout: 15000 }).catch(() => {});
  pruefe('Favorit-Kachel: Karte erscheint nach dem Laden', (await p.$('.favorit-kachel .explorer-kompakt')) !== null);
  await p.unroute('**/api/kartendaten');
  // 3D-Favorit aus der Seitenleiste: startet direkt in 3D, ohne vorher den 2D-Plan zu zeigen
  await p.evaluate(() => localStorage.setItem('kartenfavoriten', JSON.stringify([{ id: 'f3', name: 'Albstadt 3D', art: 'werk', ansicht: '3d', adresse: '/karte?werk=alb&ansicht=3d' }])));
  await p.goto(BASE + '/auftraege'); await p.waitForTimeout(800);
  await p.click('.favorit-link[href="/karte?werk=alb&ansicht=3d"]');
  let planGesehen = false; let raumDa = false;
  for (let i = 0; i < 40 && !raumDa; i += 1) {
    const z = await p.evaluate(() => [Boolean(document.querySelector('.ebene-neu .lageplan')), Boolean(document.querySelector('.ebene-neu .raum.fertig'))]).catch(() => [false, false]);
    planGesehen ||= z[0]; raumDa = z[1]; await p.waitForTimeout(300);
  }
  pruefe('Favorit in 3D: direkt die 3D-Szene, kein 2D-Plan vorher', raumDa && !planGesehen, { raumDa, planGesehen });
  await p.evaluate(([f, u]) => { for (const [k, w] of [['kartenfavoriten', f], ['uebersichtFavorit', u]]) { if (w === null) localStorage.removeItem(k); else localStorage.setItem(k, w); } }, favVorher);

  // 19c. Wartungsplan: Kennzahl gegen SQL, Kalender, „Erledigt“, neuen Plan anlegen (ohne Person: alles erlaubt)
  const faelligSql = "SELECT count(*) FROM (SELECT COALESCE(max(d.datum) + p.intervall_tage, p.start_datum) f FROM wartungsplan p LEFT JOIN wartung_durchfuehrung d ON d.plan_id = p.id WHERE p.aktiv GROUP BY p.id) x WHERE f < current_date";
  await p.goto(BASE + '/wartung'); await p.waitForTimeout(1500);
  pruefe('Wartung: überfällig wie in SQL', (await p.textContent('.kennzahl >> nth=0')).includes(sql(faelligSql)), sql(faelligSql));
  pruefe('Wartung: Kalender mit 42 Tagen und Terminen', (await p.$$eval('.kalender-tag', (z) => z.length)) === 42 && (await p.$$eval('.kal-marke', (z) => z.length)) > 10);
  const wartungVorher = Number(sql('SELECT count(*) FROM wartung_durchfuehrung WHERE datum = current_date'));
  await p.click('.wartung-liste .wartung-erledigen >> nth=0'); await p.waitForTimeout(1500);
  pruefe('Wartung: „Erledigt“ trägt die Wartung ein', Number(sql('SELECT count(*) FROM wartung_durchfuehrung WHERE datum = current_date')) === wartungVorher + 1
    && (await p.textContent('.wartung-liste .hinweis')).includes('Erledigt'));
  await p.click('.kalender-tag.heute'); await p.waitForTimeout(300);
  pruefe('Wartung: Klick auf einen Tag zeigt seine Termine', (await p.textContent('.wartung-liste h2')) !== 'Anstehend' && (await p.$$('.wartung-eintrag.art-erledigt')).length >= 1);
  await p.click('button:has-text("Wartung planen")'); await p.waitForSelector('.wartung-dialog');
  await p.click('.wartung-dialog button[type=submit]'); await p.waitForTimeout(800);
  pruefe('Wartung planen: Pflichtfelder werden geprüft', (await p.textContent('.wartung-dialog')).includes('Bitte eine Maschine auswählen.'));
  const plaeneVorher = Number(sql('SELECT count(*) FROM wartungsplan'));
  await waehle(p, 'maschine_id', '5'); await p.fill('#aufgabe', 'Testwartung Schmierung'); await p.fill('#intervall_tage', '14');
  await p.click('.wartung-dialog button[type=submit]'); await p.waitForSelector('.wartung-dialog', { state: 'detached', timeout: 10000 }).catch(() => {});
  pruefe('Wartung planen: Plan gespeichert, Fenster zu', Number(sql('SELECT count(*) FROM wartungsplan')) === plaeneVorher + 1 && (await p.$('.wartung-dialog')) === null
    && sql("SELECT intervall_tage FROM wartungsplan WHERE aufgabe = 'Testwartung Schmierung'") === '14');
  await p.screenshot({ path: SHOTS + 'r-wartung.png', fullPage: true });
  await p.click('.wartung-schalter button:has-text("Zeitachse")'); await p.waitForTimeout(500);
  pruefe('Wartung: Zeitachse mit Heute und Terminen', (await p.$('.achse-tag.heute')) !== null && (await p.$$eval('.achse-balken', (z) => z.length)) > 5);
  // Mehrtägige Wartungen (Generalüberholung …): Balken über so viele Tage wie Arbeitstage (480 Min. je Tag)
  const mehrtaegig = await p.$$eval('.achse-balken.mehrtaegig', (z) => z.map((e) => { const [a, b] = getComputedStyle(e).gridColumn.split('/').map((x) => Number(x.trim())); return b - a; }));
  pruefe('Wartung: mehrtägige Wartungen als Balken über mehrere Tage', mehrtaegig.length > 0 && mehrtaegig.some((n) => n >= 3)
    && Number(sql("SELECT count(*) FROM wartungsplan WHERE dauer_min > 480 AND aufgabe LIKE 'Generalüberholung%'")) > 0, mehrtaegig.slice(0, 5));
  await p.click('.achse-balken >> nth=0'); await p.waitForTimeout(300);
  pruefe('Wartung: Klick in der Zeitachse zeigt die Termine des Tages', (await p.textContent('.wartung-liste h2')) !== 'Anstehend');
  await p.click('.wartung-schalter button:has-text("Kalender")'); await p.waitForTimeout(300);

  // 19d. Maschinen-Seite: Wartungspläne, QR-Code, Ausfallkosten; QR-Etiketten einer Halle
  await p.goto(BASE + '/maschinen/5'); await p.waitForTimeout(1500);
  pruefe('Maschine: Wartungspläne wie in SQL', (await p.$$eval('.wartung-eintrag', (z) => z.length)) === Number(sql('SELECT count(*) FROM wartungsplan WHERE maschine_id = 5 AND aktiv')));
  pruefe('Maschine: QR-Code und Ausfallkosten', (await p.$('.qr-karte svg.qr-code path')) !== null && (await p.textContent('main')).includes('Ausfallkosten'));
  await p.goto(BASE + '/qr?werk=alb&halle=h1'); await p.waitForTimeout(800);
  pruefe('QR-Etiketten: Anlagennummer und Anleitung', (await p.textContent('.qr-etikett .qr-nummer')).startsWith('ALB-H1-') && (await p.textContent('.qr-etikett .qr-schritte')).includes('Kamera öffnen'));
  pruefe('QR-Etiketten: eines je Maschine der Halle', (await p.$$eval('.qr-etikett', (z) => z.length)) === Number(sql("SELECT count(*) FROM maschine m JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id WHERE st.kuerzel = 'ALB' AND g.kuerzel = 'H1'")));

  // 19e. Lager je Werk: alle Werke, Regal eines Werks (ein Fach je Teil), Nachbestellen für das Werk
  await p.goto(BASE + '/lager?werk=alle'); await p.waitForTimeout(800);
  pruefe('Lager: Kachel je Werk', (await p.$$eval('.lager-werk', (z) => z.length)) === Number(sql('SELECT count(*) FROM standort')));
  await p.click('.lager-werk:has-text("Stammwerk Albstadt")'); await p.waitForURL(/werk=1/); await p.waitForTimeout(1200);
  // Standard am PC: 3D-Regal von vorn – ein Knopf je Fach, leeres Fach mit „Fehlt“
  await p.waitForSelector('.regal3d.fertig', { timeout: 20000 }).catch(() => {});
  pruefe('Lager 3D: Regal mit einem Fach je Ersatzteil, Kennzahl wie in SQL', (await p.$$eval('.regal3d-fach', (z) => z.length)) === Number(sql('SELECT count(*) FROM ersatzteil'))
    && (await p.textContent('.kennzahl >> nth=1')).includes(sql('SELECT count(*) FROM lagerbestand WHERE standort_id = 1 AND bestand < mindestbestand')));
  const leeresTeil = sql('SELECT ersatzteil_id FROM lagerbestand WHERE standort_id = 1 AND bestand = 0 ORDER BY ersatzteil_id LIMIT 1');
  pruefe('Lager 3D: leeres Fach zeigt „Fehlt“, Schild mit Lagerplatz', !leeresTeil || (await p.textContent(`.regal3d-fach[data-teil="${leeresTeil}"]`)).includes('Fehlt')
    && (await p.textContent('.regal3d-fach >> nth=0')).includes('A-01'));
  const ohneBestellung = sql("SELECT e.id FROM ersatzteil e WHERE NOT EXISTS (SELECT 1 FROM bestellung b WHERE b.ersatzteil_id = e.id AND b.standort_id = 1 AND b.status = 'bestellt') ORDER BY e.id LIMIT 1");
  await p.click(`.regal3d-fach[data-teil="${ohneBestellung}"]`); await p.waitForTimeout(300);
  pruefe('Lager 3D: Klick auf ein Fach wählt das Teil', (await p.getAttribute(`.regal3d-fach[data-teil="${ohneBestellung}"]`, 'aria-pressed')) === 'true'
    && (await p.textContent('.lager-detail h2')) === sql(`SELECT bezeichnung FROM ersatzteil WHERE id = ${ohneBestellung}`));
  // Umschalten auf die Liste (Fächer als Kacheln)
  await p.click('.lager-schalter button:has-text("Liste")'); await p.waitForTimeout(300);
  pruefe('Lager Liste: ein Fach je Ersatzteil mit Art, Lagerplatz und Bestand', (await p.$$eval('.lager-fach', (z) => z.length)) === Number(sql('SELECT count(*) FROM ersatzteil'))
    && (await p.textContent('.lager-fach >> nth=0')).includes('A-01') && (await p.$('.lager-fach .lager-fach-symbol i.bi')) !== null);
  await p.click(`.lager-fach[data-teil="${ohneBestellung}"]`); await p.waitForTimeout(300);
  pruefe('Lager: Details mit „In anderen Werken“', (await p.textContent('.lager-detail')).includes('In anderen Werken'));
  await Promise.all([p.waitForURL(/[/]lager[?]werk=1&teil=/), p.click('.lager-nachbestellen button[type=submit]')]); await p.waitForTimeout(800);
  pruefe('Lager: Nachbestellen legt eine Bestellung für dieses Werk an', sql(`SELECT count(*) FROM bestellung WHERE ersatzteil_id = ${ohneBestellung} AND standort_id = 1 AND status = 'bestellt'`) === '1'
    && (await p.textContent('.lager-detail')).includes('bestellt am'));
  await p.screenshot({ path: SHOTS + 'r-lager.png', fullPage: true });

  // 19f. Hallen-Monitor: Halle wie in der Karte (2D-Grundriss), rechts alle Maschinen, ohne Seitenleiste
  await p.evaluate(() => { localStorage.removeItem('monitoransicht'); localStorage.removeItem('kartenansicht'); });
  await p.goto(BASE + '/monitor?werk=ham&halle=h2'); await p.waitForSelector('.monitor-halle .grundriss', { timeout: 20000 }).catch(() => {});
  pruefe('Hallen-Monitor: Grundriss wie in der Karte, Zeile je Maschine, Seitenleiste ausgeblendet', (await p.$('.monitor-halle .grundriss')) !== null
    && (await p.$$eval('.monitor-zeile', (z) => z.length)) === Number(sql("SELECT count(*) FROM maschine m JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id WHERE st.kuerzel = 'HAM' AND g.kuerzel = 'H2'"))
    && !(await p.isVisible('.seitenleiste')));
  pruefe('Hallen-Monitor: Liste nach Zustand sortiert (rot, orange, blau, grün)', await p.$$eval('.monitor-zeile', (z) => {
    const r = z.map((e) => ['rot', 'orange', 'blau', 'gruen'].indexOf(e.dataset.zustand)); return r.every((x, i) => x >= 0 && (i === 0 || r[i - 1] <= x));
  }));
  await p.click('.monitor-schalter button:has-text("3D")');
  await p.waitForSelector('.monitor-halle .ebene-neu .raum', { timeout: 30000 }).catch(() => {});
  pruefe('Hallen-Monitor: Umschalter auf 3D zeigt die Halle in 3D (gleiche Bühne, ohne Neuaufbau)', (await p.$('.monitor-halle .ebene-neu .raum')) !== null
    && (await p.evaluate(() => localStorage.getItem('monitoransicht'))) === '3d' && (await p.evaluate(() => localStorage.getItem('kartenansicht'))) === null);
  await p.click('.monitor-schalter button:has-text("2D")');
  await p.waitForSelector('.monitor-halle .ebene-neu .grundriss', { timeout: 20000 }).catch(() => {});
  pruefe('Hallen-Monitor: zurück auf 2D zeigt wieder den Grundriss', (await p.$('.monitor-halle .ebene-neu .grundriss')) !== null);
  await p.goto(BASE + '/'); await p.waitForTimeout(500);
  pruefe('Hallen-Monitor: Seitenleiste danach wieder da', await p.isVisible('.seitenleiste'));

  // 19g. Störung mit Foto melden, Foto auf der Auftragsseite, Checkliste abhaken
  await p.goto(BASE + '/melden?maschine=3'); await p.waitForSelector('#beschreibung');
  await p.setInputFiles('[data-foto-eingabe]', __dirname + '/../docs/beispielfotos/beispiel-presse.jpg');
  await p.waitForSelector('.foto-vorschau img');
  await p.fill('#gemeldet_von', 'Foto Test'); await p.fill('#beschreibung', 'Test mit Foto: Schutzabdeckung gerissen');
  await waehle(p, 'ursache_kategorie', 'Verschleiß'); await p.check('#prio-mittel', { force: true });
  await Promise.all([p.waitForURL(BASE + '/'), p.click('button[type=submit]')]);
  const fotoAuftrag = sql('SELECT max(id) FROM wartungsauftrag');
  pruefe('Foto: mit der Meldung gespeichert (verkleinert, JPEG)', sql(`SELECT count(*) || '|' || min(f.mime) FROM stoermeldung_foto f JOIN wartungsauftrag w ON w.stoermeldung_id = f.stoermeldung_id WHERE w.id = ${fotoAuftrag}`) === '1|image/jpeg');
  await p.goto(BASE + '/auftraege/' + fotoAuftrag); await p.waitForTimeout(1200);
  pruefe('Foto: auf der Auftragsseite sichtbar', await p.$eval('.foto-klein img', (i) => i.complete && i.naturalWidth > 0));
  await p.click('.checkliste input >> nth=0'); await p.waitForTimeout(1200);
  pruefe('Checkliste: Haken gespeichert', sql(`SELECT checkliste::text FROM wartungsauftrag WHERE id = ${fotoAuftrag}`) === '[0]');
  await p.reload(); await p.waitForTimeout(800);
  pruefe('Checkliste: nach dem Neuladen abgehakt', await p.isChecked('.checkliste input >> nth=0') && (await p.textContent('.checkliste-stand')).startsWith('1/'));

  // 19h. Chat: Schichtleitung weist einen Techniker zu → Nachricht mit Auftrag an ihn
  const claudiaId = Number(sql("SELECT id FROM person WHERE name = 'Claudia Richter'"));
  await p.context().addCookies([{ name: 'person', value: encodeURIComponent(JSON.stringify({ id: claudiaId, name: 'Claudia Richter', rolle: 'Schichtleitung', stadt: 'Albstadt' })), url: BASE }]);
  await p.goto(BASE + '/auftraege/' + fotoAuftrag); await p.waitForTimeout(800);
  await waehle(p, 'techniker_id', '1');
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('form:has(#status) button[type=submit]')]); await p.waitForTimeout(800);
  pruefe('Chat: Nachricht bei Zuweisung an den Techniker', sql(`SELECT count(*) FROM nachricht n JOIN person p ON p.id = n.an_id WHERE n.auftrag_id = ${fotoAuftrag} AND n.von_id = ${claudiaId} AND p.techniker_id = 1`) === '1');
  await p.context().clearCookies({ name: 'person' });

  // 19i. Export: Diagramm als Excel (echte .xlsx = ZIP) und CSV
  await p.goto(BASE + '/statistik'); await p.waitForTimeout(2000);
  await p.click('.diagramm .export-knopf .rund-knopf >> nth=0');
  const [xlsx] = await Promise.all([p.waitForEvent('download'), p.click('.export-menue button:has-text("Excel")')]);
  const xlsxPfad = SHOTS + 'export.xlsx'; await xlsx.saveAs(xlsxPfad);
  pruefe('Export: Excel-Datei (ZIP) mit Titel als Name', xlsx.suggestedFilename() === 'Stoerungen-pro-Monat.xlsx' && fs.readFileSync(xlsxPfad).subarray(0, 2).toString() === 'PK');
  await p.click('.diagramm .export-knopf .rund-knopf >> nth=0');
  const [csv] = await Promise.all([p.waitForEvent('download'), p.click('.export-menue button:has-text("CSV")')]);
  const csvText = fs.readFileSync(await csv.path(), 'utf8');
  pruefe('Export: CSV mit Kopfzeile und Semikolon', csvText.startsWith('﻿Monat;Störungen'));

  // 20. Ansicht (Konto): nur Werk Hamburg, danach wieder alles
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  await p.click('.leiste-konto'); await p.click('.konto-menue button:has-text("Person wählen")');
  await p.waitForSelector('.person-auftraege');
  const techOffen1 = sql("SELECT t.name || '|' || count(*) FROM wartungsauftrag w JOIN techniker t ON t.id=w.techniker_id WHERE w.status <> 'erledigt' GROUP BY t.name ORDER BY count(*) DESC, t.name LIMIT 1").split('|');
  pruefe('Person: Zahl offener Aufträge in der Auswahl', (await p.textContent(`.person-knopf:has-text("${techOffen1[0]}")`)).includes(`${techOffen1[1]} offene Aufträge`), techOffen1.join(' '));
  await p.keyboard.press('Escape'); await p.waitForTimeout(300);
  await p.click('.leiste-konto'); await p.waitForTimeout(800);
  await waehle(p, 'ansicht-werk', sql("SELECT id FROM standort WHERE kuerzel='HAM'")); await p.waitForTimeout(1500);
  const hamOffen = sql("SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE st.kuerzel='HAM' AND w.status <> 'erledigt'");
  await p.goto(BASE + '/'); await p.waitForTimeout(1200);
  pruefe('Ansicht: Übersicht zeigt Hinweis und Zahlen nur für Hamburg', (await p.textContent('.ansicht-chip')).includes('Werk Hamburg') && (await p.textContent('.kennzahl >> nth=0')).includes(hamOffen)
    && (await p.textContent('.leiste-link[href="/auftraege"]')).includes(hamOffen), hamOffen);
  await p.goto(BASE + '/auftraege'); 
  pruefe('Ansicht: Aufträge nur aus Hamburg', (await p.textContent('h1 + p')).includes(sql("SELECT count(*) FROM stoermeldung s JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE st.kuerzel='HAM'")));
  await p.goto(BASE + '/karte'); await p.waitForTimeout(1000);
  pruefe('Ansicht: Karte startet im Werk Hamburg', (await p.textContent('.buehne-titel')) === 'Werk Hamburg');
  await p.click('.explorer-pfad button:has-text("Weltweit")'); await p.waitForTimeout(800);
  pruefe('Ansicht: Karte zeigt nur das gewählte Land/Werk', (await p.$$eval('.ebene-neu .karten-punkt', (z) => z.length)) === 1 && (await p.$$eval('.explorer-info .ort-liste li', (z) => z.length)) === 1);
  await p.click('.ebene-neu [data-ort="land-DE"]'); await p.waitForTimeout(800);
  pruefe('Ansicht: im Land nur das gewählte Werk', (await p.$$eval('.ebene-neu .karten-punkt', (z) => z.length)) === 1);
  await p.click('.leiste-konto'); await p.waitForTimeout(500); await waehle(p, 'ansicht-land', ''); await p.waitForTimeout(1500);
  await p.goto(BASE + '/'); await p.waitForTimeout(800);
  pruefe('Ansicht: zurück auf alles', (await p.$('.ansicht-chip')) === null);

  // 21. Version 1 (/v1): früher, schlichter Stand – reines HTML ohne Seitenleiste, gleiche Datenbank
  await p.goto(BASE + '/v1'); await p.waitForSelector('#v1-status');
  const v1 = await p.evaluate(() => ({
    marke: document.documentElement.dataset.v1, leiste: document.querySelectorAll('aside, .mobil-kopf').length,
    schrift: getComputedStyle(document.querySelector('h1')).fontFamily, link: getComputedStyle(document.querySelector('a')).textDecorationLine,
    titel: document.title, breite: document.documentElement.scrollWidth <= innerWidth,
  }));
  pruefe('Version 1: eigenes leeres Layout ohne Seitenleiste, Aussehen des Browsers', v1.marke === 'an' && v1.leiste === 0 && /Times/.test(v1.schrift) && v1.link === 'underline' && v1.titel === 'Instandhaltung – Version 1' && v1.breite, JSON.stringify(v1));
  pruefe('Version 1: Datenbank „verbunden“ und Zahl der Maschinen wie in der Datenbank', (await p.textContent('#v1-status')).trim() === 'verbunden'
    && (await p.textContent('.v1-tabelle tr:has-text("maschine") td >> nth=2')).trim() === sql('SELECT count(*) FROM maschine'));
  pruefe('Version 1: keine Zugangsdaten auf der Seite', !/postgres(ql)?:\/\/|password|passwort/i.test(await p.textContent('body')));
  const v1Ham = sql("SELECT id FROM standort WHERE kuerzel='HAM'");
  await p.goto(BASE + '/v1/maschinen', { waitUntil: 'networkidle' }); await p.selectOption('#werk', v1Ham); await p.click('button:has-text("Anzeigen")'); await p.waitForURL(/werk=/);
  const v1Anzahl = sql("SELECT count(*) FROM maschine m JOIN gebaeude g ON g.id=m.gebaeude_id WHERE g.standort_id=" + v1Ham);
  pruefe('Version 1: Maschinenliste nach Werk (GET-Formular)', (await p.$$eval('.v1-tabelle tbody tr', (z) => z.length)) === Number(v1Anzahl) && (await p.textContent('#v1-anzahl')).startsWith(v1Anzahl), v1Anzahl);
  await p.goto(BASE + '/v1/maschinen?werk=99999999999999', { waitUntil: 'networkidle' });
  pruefe('Version 1: ungültiges Werk → alle Maschinen statt Serverfehler', (await p.$$eval('.v1-tabelle tbody tr', (z) => z.length)) === Number(sql('SELECT count(*) FROM maschine')));
  await p.goto(BASE + '/v1/melden'); await p.fill('#gemeldet_von', 'Vera Eins'); await p.click('#v1-absenden'); await p.waitForSelector('#v1-fehler');
  pruefe('Version 1: leeres Formular → Fehlerliste, Eingabe bleibt', (await p.$$eval('#v1-fehler li', (z) => z.length)) === 3 && (await p.inputValue('#gemeldet_von')) === 'Vera Eins');
  const v1Maschine = sql("SELECT id FROM maschine WHERE anlagennummer='HAM-H2-03'");
  await p.selectOption('#maschine_id', v1Maschine); await p.fill('#beschreibung', 'Version 1: Band läuft unrund und quietscht.');
  await p.selectOption('#ursache_kategorie', 'Verschleiß'); await p.check('input[name=prioritaet][value=niedrig]');
  await p.click('#v1-absenden'); await p.waitForSelector('#v1-gespeichert');
  const v1Neu = sql("SELECT s.id || '|' || s.prioritaet || '|' || w.status || '|' || (SELECT count(*) FROM auftrag_verlauf v WHERE v.auftrag_id=w.id AND v.aktion='gemeldet') FROM stoermeldung s JOIN wartungsauftrag w ON w.stoermeldung_id=s.id WHERE s.gemeldet_von='Vera Eins' AND s.maschine_id=" + v1Maschine).split('|');
  pruefe('Version 1: Formular speichert Meldung + Auftrag + Verlauf', v1Neu[1] === 'niedrig' && v1Neu[2] === 'gemeldet' && v1Neu[3] === '1'
    && (await p.textContent('#v1-gespeichert')).includes(`Nr. ${v1Neu[0]}`) && (await p.textContent('.v1-neu')).includes('Vera Eins'), v1Neu.join(' '));
  pruefe('Version 1: kein Link zu anderen Versionen', (await p.$$eval('a', (z) => z.filter((a) => !a.getAttribute('href').startsWith('/v1')).length)) === 0);
  await p.goto(BASE + '/'); await p.waitForSelector('aside');
  pruefe('Version 1: danach lädt die aktuelle App wieder normal', (await p.evaluate(() => document.documentElement.dataset.v1)) === undefined && (await p.$('.leiste-konto')) !== null);
  await p.click('.leiste-konto'); await p.click('.menue-v1'); await p.waitForSelector('#v1-status');
  pruefe('Version 1: erreichbar über das Konto-Menü', new URL(p.url()).pathname === '/v1' && (await p.$('aside')) === null);

  // 22. Versionen 2 und 3 (/v2, /v3): alle Funktionen schlicht bzw. mit erster Gestaltung, gleiche Datenbank
  for (const v of ['v2', 'v3']) {
    let alleOk = true;
    for (const seite of ['', '/karte', '/melden', '/auftraege', '/auftraege/5', '/maschinen', '/maschinen/3', '/wartung', '/lager', '/statistik', '/mitarbeiter', '/datenbasis', '/person']) {
      // networkidle: erst weiter, wenn die Seite fertig aufgebaut ist (sonst bricht React das Aufbauen ab → Hinweis #418)
      const r = await p.goto(`${BASE}/${v}${seite}`, { waitUntil: 'networkidle' });
      // Große Seiten (Wartungsplan: über 250 Zeilen mit Formular) brauchen nach dem Laden noch etwas, bis React
      // fertig ist – erst weiter, wenn der Browser zweimal hintereinander nichts mehr zu tun hat
      for (let i = 0; i < 2; i++) await p.evaluate(() => new Promise((fertig) => requestIdleCallback(() => fertig(), { timeout: 3000 })));
      const ok = r.status() === 200 && (await p.$('aside')) === null && (await p.evaluate((x) => document.documentElement.hasAttribute(`data-${x}`), v));
      if (!ok) { alleOk = false; console.log('   ', v, seite, r.status()); }
    }
    pruefe(`Version ${v[1]}: alle 13 Seiten ohne Seitenleiste erreichbar`, alleOk);
  }
  await p.goto(BASE + '/v3/karte');
  pruefe('Version 3: eigene SVG-Karte mit einem Punkt je deutschem Werk', (await p.$$eval('.fv-svg-karte circle', (z) => z.filter((c) => c.getBBox().width > 0).length)) === Number(sql("SELECT count(*) FROM standort WHERE land_kuerzel='DE'")));
  await p.goto(BASE + '/v2/karte');
  pruefe('Version 2: Google-Karte eingebettet, Werke als Tabelle', (await p.getAttribute('.fv-google', 'src')).startsWith('https://maps.google.com/maps?q=')
    && (await p.$$eval('#fv-werke tbody tr', (z) => z.length)) === Number(sql('SELECT count(*) FROM standort')));
  await p.goto(BASE + '/v2/statistik');
  pruefe('Version 2: Statistik wie Datenbank (Störungen 12 Monate)', (await p.textContent('[data-kennzahl="Störungen"]')).trim() === sql("SELECT count(*) FROM stoermeldung WHERE zeitpunkt > now() - interval '12 months'"));
  // Melden in V2 → Auftrag; Bearbeiten in V3 (Techniker zuweisen)
  await p.goto(BASE + '/v2/melden'); await p.click('#fv-absenden'); await p.waitForSelector('#fv-fehler');
  await p.selectOption('#maschine_id', '3'); await p.fill('#gemeldet_von', 'Zwei Test'); await p.fill('#beschreibung', 'Version 2: Lager läuft heiß');
  await p.selectOption('#ursache_kategorie', 'Verschleiß'); await p.selectOption('#prioritaet', 'hoch');
  await p.click('#fv-absenden'); await p.waitForSelector('#fv-gespeichert');
  const v2Auftrag = sql("SELECT w.id FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id WHERE s.gemeldet_von='Zwei Test' AND s.prioritaet='hoch'");
  pruefe('Version 2: Störung melden legt Meldung und Auftrag an', v2Auftrag !== '' && (await p.$('.fv-neu')) !== null, v2Auftrag);
  await p.goto(`${BASE}/v3/auftraege/${v2Auftrag}`);
  const v3Tech = await p.$eval('#techniker_id option:nth-child(2)', (o) => o.value);
  await p.selectOption('#techniker_id', v3Tech);
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('#fv-speichern')]); await p.waitForTimeout(1200);
  pruefe('Version 3: Auftrag bearbeiten (gleiche Regeln: Techniker → zugewiesen)', sql(`SELECT status || '|' || techniker_id FROM wartungsauftrag WHERE id=${v2Auftrag}`) === `zugewiesen|${v3Tech}`
    && (await p.textContent('#fv-status')) === 'zugewiesen');
  await p.selectOption('#status', 'erledigt');
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('#fv-speichern')]); await p.waitForTimeout(1200);
  pruefe('Version 3: Fehler beim Abschließen ohne Maßnahme als Hinweis', (await p.textContent('.fv-hinweis-fehler')).includes('Maßnahme') && sql(`SELECT status FROM wartungsauftrag WHERE id=${v2Auftrag}`) === 'zugewiesen');
  // Lager in V2: nachbestellen
  const v2Werk = sql("SELECT id FROM standort WHERE kuerzel='ALB'");
  const v2Best = Number(sql(`SELECT count(*) FROM bestellung WHERE standort_id=${v2Werk} AND status='bestellt'`));
  await p.goto(`${BASE}/v2/lager?werk=${v2Werk}`);
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('#fv-lager button:has-text("Bestellen") >> nth=0')]); await p.waitForTimeout(1200);
  pruefe('Version 2: Lager nachbestellen', Number(sql(`SELECT count(*) FROM bestellung WHERE standort_id=${v2Werk} AND status='bestellt'`)) === v2Best + 1 && p.url().includes(`/v2/lager?werk=${v2Werk}`));
  // Person wählen (gleiches Cookie wie die App)
  const v3Person = sql("SELECT id || '|' || name FROM person WHERE rolle='Schichtleitung' ORDER BY id LIMIT 1").split('|');
  await p.goto(BASE + '/v3/person'); await p.selectOption('#person_id', v3Person[0]);
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('#fv-person-speichern')]); await p.waitForTimeout(1200);
  pruefe('Version 3: Person wählen', (await p.textContent('.fv-person')).includes(v3Person[1]));
  await p.goto(BASE + '/'); await p.waitForSelector('aside');
  pruefe('Version 3: gewählte Person gilt auch in der App', (await p.textContent('.leiste-konto')).includes(v3Person[1]));
  await p.goto(BASE + '/v3/person'); await p.selectOption('#person_id', '');
  await Promise.all([p.waitForResponse((r) => r.request().method() === 'POST'), p.click('#fv-person-speichern')]); await p.waitForTimeout(1200);
  pruefe('Version 3: Person wieder abwählen', (await p.textContent('.fv-person')).includes('Keine Person'));

  // 23. Vollbildmodus über das Konto-Menü: Karte ohne Seitenleiste, rechts die offenen Aufträge der Ebene
  await p.goto(BASE + '/'); await p.waitForSelector('aside');
  await p.click('.leiste-konto'); await p.click('.menue-vollbild'); await p.waitForURL(/\/vollbild/); await p.waitForSelector('.ebene-neu .wkarte');
  const vbAlle = Number(sql("SELECT count(*) FROM wartungsauftrag WHERE status <> 'erledigt'"));
  pruefe('Vollbildmodus: ohne Seitenleiste, weltweit alle offenen Aufträge', !(await p.isVisible('.seitenleiste'))
    && (await p.$$eval('.vollbild-zeile', (z) => z.length)) === vbAlle, vbAlle);
  await p.click('.ebene-neu [data-ort="land-DE"]'); await p.waitForTimeout(1500);
  const vbDe = Number(sql("SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id JOIN standort st ON st.id=g.standort_id WHERE w.status <> 'erledigt' AND st.land_kuerzel='DE'"));
  pruefe('Vollbildmodus: im Land die Aufträge des Landes', (await p.$$eval('.vollbild-zeile', (z) => z.length)) === vbDe, vbDe);
  await p.click(`.ebene-neu [data-ort="st-${v2Werk}"]`); await p.waitForTimeout(2500);
  const vbWerk = Number(sql(`SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id JOIN maschine m ON m.id=s.maschine_id JOIN gebaeude g ON g.id=m.gebaeude_id WHERE w.status <> 'erledigt' AND g.standort_id=${v2Werk}`));
  pruefe('Vollbildmodus: im Werk die Aufträge des Werks', (await p.$$eval('.vollbild-zeile', (z) => z.length)) === vbWerk && p.url().includes('werk=alb'), vbWerk);
  await p.click('.vollbild-schliessen'); await p.waitForURL(/\/karte$/); await p.waitForTimeout(500);
  pruefe('Vollbildmodus: Schließen zeigt die Seitenleiste wieder', await p.isVisible('.seitenleiste'));
  await p.goto(BASE + '/monitor');
  pruefe('Hallen-Monitor ohne Halle führt zum Vollbildmodus', /\/vollbild$/.test(p.url()));

  // 24. Statistik: Kreuzfilter wie in Power BI und neue Darstellungen
  await p.goto(BASE + '/statistik'); await p.waitForTimeout(2500);
  await p.click('.stat-seiten [data-seite="stoerungen"]'); await p.waitForTimeout(800);
  const kfAlle = Number((await p.textContent('.kennzahl >> nth=2')).match(/\d[\d.]*/)[0].replace('.', ''));
  pruefe('Statistik: Ring, Treemap und Streudiagramm vorhanden', (await p.$$('.diagramm canvas')).length >= 2 && (await p.$$('.kachelflaeche-feld')).length >= 3);
  const kfHochLegende = Number(await p.textContent('.stat-legende-knopf >> nth=0 >> strong'));
  await p.click('.stat-legende-knopf >> nth=0'); await p.waitForTimeout(1200);
  const kfHoch = Number((await p.textContent('.kennzahl >> nth=2')).match(/\d[\d.]*/)[0].replace('.', ''));
  pruefe('Statistik: Klick auf Priorität hoch filtert alle Kennzahlen', kfHoch < kfAlle && kfHoch === kfHochLegende && (await p.textContent('.stat-filterleiste')).includes('Hoch'), `${kfAlle} → ${kfHoch} (Legende ${kfHochLegende})`);
  await p.click('.kachelflaeche-feld >> nth=0'); await p.waitForTimeout(1000);
  pruefe('Statistik: zweiter Filter aus der Treemap', (await p.$$('.stat-chip')).length === 2);
  await p.click('.stat-chip-alle'); await p.waitForTimeout(1800);
  pruefe('Statistik: „Alle Filter löschen“ zeigt wieder alles', (await p.$('.stat-filterleiste')) === null
    && Number((await p.textContent('.kennzahl >> nth=2')).match(/\d[\d.]*/)[0].replace('.', '')) === kfAlle);
  // Eigene Seite anlegen, bleibt nach Neuladen, bearbeiten, löschen
  await p.click('.stat-seite-neu'); await p.fill('#seiten-name', 'Meine Seite');
  await p.check('[data-baustein="treemap"]'); await p.check('[data-baustein="techniker"]');
  await p.click('.stat-seite-editor button[type=submit]'); await p.waitForTimeout(800);
  pruefe('Statistik: eigene Seite mit gewählten Auswertungen', (await p.textContent('.stat-seiten button.aktiv')).trim() === 'Meine Seite' && (await p.$$('.stat-zelle')).length === 2);
  await p.reload(); await p.waitForTimeout(2500);
  pruefe('Statistik: eigene Seite bleibt nach Neuladen', (await p.textContent('.stat-seiten button.aktiv')).trim() === 'Meine Seite');
  await p.click('.stat-seite-werkzeug button >> nth=0'); await p.uncheck('[data-baustein="techniker"]');
  await p.click('.stat-seite-editor button[type=submit]'); await p.waitForTimeout(800);
  pruefe('Statistik: eigene Seite bearbeiten', (await p.$$('.stat-zelle')).length === 1);
  await p.click('.stat-seite-werkzeug button >> nth=1'); await p.waitForTimeout(800);
  pruefe('Statistik: eigene Seite löschen → Überblick', (await p.$$('.stat-seiten .eigen')).length === 0 && (await p.textContent('.stat-seiten button.aktiv')).trim() === 'Überblick');

  // 25. Neu anlegen über das Konto-Menü: Werk → Halle → Maschine, Mitarbeiter
  await p.goto(BASE + '/'); await p.waitForSelector('aside');
  await p.click('.leiste-konto'); await p.click('.menue-anlegen'); await p.waitForURL(/\/anlegen/);
  await p.click('[data-art="werk"]'); await p.waitForSelector('#kuerzel');
  await p.click('button:has-text("Werk anlegen")'); await p.waitForTimeout(1200);
  pruefe('Anlegen: leeres Werk-Formular zeigt Fehler', (await p.$$('.is-invalid')).length >= 5);
  await p.fill('#name', 'Werk Testhausen'); await p.fill('#kuerzel', 'tst'); await p.fill('#stadt', 'Ulm'); await p.fill('#adresse', 'Teststraße 1, 89073 Ulm');
  await p.fill('#schwerpunkt', 'Prüfstände'); await p.fill('#breitengrad', '48,40'); await p.fill('#laengengrad', '9,99');
  await p.click('button:has-text("Werk anlegen")'); await p.waitForURL(/art=halle/);
  pruefe('Anlegen: Werk gespeichert, weiter zur Halle', sql("SELECT name FROM standort WHERE kuerzel='TST'") === 'Werk Testhausen');
  await p.fill('#kuerzel', 'H1'); await p.fill('#bezeichnung', 'Halle 1 – Prüffeld');
  await p.click('button:has-text("Halle anlegen")'); await p.waitForURL(/art=maschine/);
  pruefe('Anlegen: Halle mit Lage auf dem Gelände', sql("SELECT g.lage_x_m >= 15 AND g.lage_y_m >= 15 FROM gebaeude g JOIN standort s ON s.id = g.standort_id WHERE s.kuerzel='TST'") === 't');
  await waehle(p, 'typ', 'Fräsen'); await p.fill('#bezeichnung', 'Testfräse TF-1');
  await p.click('button:has-text("Maschine anlegen")'); await p.waitForURL(/\/maschinen\/\d+/);
  pruefe('Anlegen: Maschine mit automatischer Anlagennummer und Platz in der Halle', sql("SELECT anlagennummer || ' ' || (pos_x_m >= 4) FROM maschine WHERE bezeichnung='Testfräse TF-1'") === 'TST-H1-01 true');
  await p.goto(BASE + '/anlegen?art=person'); await p.waitForSelector('#name');
  await p.fill('#name', 'Tina Test'); await waehle(p, 'standort_id', sql("SELECT id FROM standort WHERE kuerzel='TST'")); await waehle(p, 'qualifikation', 'Mechatroniker/in');
  await p.click('button:has-text("Mitarbeiter anlegen")'); await p.waitForURL(/\/mitarbeiter/);
  pruefe('Anlegen: Mitarbeiter der Instandhaltung bekommt einen Techniker', sql("SELECT p.rolle || ' ' || t.qualifikation FROM person p JOIN techniker t ON t.id = p.techniker_id WHERE p.name='Tina Test'") === 'Instandhaltung Mechatroniker/in');
  await p.goto(BASE + '/karte?werk=tst&halle=h1'); await p.waitForTimeout(2000);
  pruefe('Anlegen: neue Halle samt Maschine auf der Karte', (await p.textContent('.explorer-karte')).includes('Halle 1 – Prüffeld'));

  // 26. Suche (Strg+K), Arbeitsauftrag zum Drucken, Fehlerseite, PNG-Export, Melden ohne Symbol-Kachel
  await p.goto(BASE + '/'); await p.waitForSelector('aside'); await p.waitForTimeout(500);
  await p.keyboard.press('Control+k'); await p.waitForSelector('.suche-feld');
  await p.fill('.suche-feld', 'ALB-H1-07'); await p.waitForSelector('.suche-treffer[data-art="maschine"]', { timeout: 5000 }).catch(() => {});
  const sucheMaschine = sql("SELECT id FROM maschine WHERE anlagennummer = 'ALB-H1-07'");
  pruefe('Suche: Strg+K findet Maschine über die Anlagennummer', (await p.textContent('.suche-treffer[data-art="maschine"]')).includes('ALB-H1-07'));
  await p.click('.suche-treffer[data-art="maschine"]'); await p.waitForURL(/\/maschinen\/\d+/);
  pruefe('Suche: Treffer öffnet die Maschinen-Seite', p.url().endsWith(`/maschinen/${sucheMaschine}`), p.url());
  await p.click('.leiste-suche'); await p.waitForSelector('.suche-feld');
  await p.fill('.suche-feld', '#12'); await p.waitForSelector('.suche-treffer[data-art="auftrag"]', { timeout: 5000 }).catch(() => {});
  pruefe('Suche: Auftragsnummer mit # findet den Auftrag zuerst', (await p.textContent('.suche-treffer[data-art="auftrag"]')).startsWith('Nr. 12 '));
  await p.keyboard.press('Escape');
  pruefe('Suche: Esc schließt das Fenster', (await p.$('.suche-fenster')) === null);
  const sucheRoh = await p.evaluate(() => fetch('/api/suche?q=%25').then((a) => a.json()));
  pruefe('Suche: % wird wörtlich gesucht (keine Platzhalter)', Array.isArray(sucheRoh.treffer) && sucheRoh.treffer.length === 0, sucheRoh.treffer?.length);

  await p.goto(BASE + '/auftraege/5'); await p.click('.auftrag-drucken'); await p.waitForURL(/\/auftraege\/5\/druck/); await p.waitForSelector('.auftragsblatt');
  const blatt = await p.textContent('.auftragsblatt');
  const druckTyp = sql("SELECT m.typ FROM wartungsauftrag w JOIN stoermeldung s ON s.id=w.stoermeldung_id JOIN maschine m ON m.id=s.maschine_id WHERE w.id=5");
  pruefe('Arbeitsauftrag: Blatt mit Nummer, QR-Code und drei Zeichnungen', blatt.includes('Nr. 5') && (await p.$$('.auftragsblatt .qr-code')).length === 1
    && (await p.$$('.auftragsblatt svg.zeichnung')).length === 3 && (await p.$$('.auftragsblatt .z-ziel')).length === 2, druckTyp);
  pruefe('Arbeitsauftrag: Checkliste des Maschinentyps und Unterschriften', (await p.$$('.ab-checkliste li')).length >= 5 && (await p.$$('.ab-unterschriften > div')).length === 2);
  await p.emulateMedia({ media: 'print' });
  const pdfPfad = SHOTS + 'arbeitsauftrag.pdf';
  await p.pdf({ path: pdfPfad, preferCSSPageSize: true, printBackground: true });
  await p.emulateMedia({ media: 'screen' });
  const pdfSeiten = (fs.readFileSync(pdfPfad, 'latin1').match(/\/Type\s*\/Page[^s]/g) ?? []).length;
  pruefe('Arbeitsauftrag: als PDF genau eine A4-Seite', pdfSeiten === 1, pdfSeiten);

  const vor404 = konsole.length;
  const r404b = await p.goto(BASE + '/maschinen/99999999');
  pruefe('Fehlerseite 404: Code, Text und Wege zurück', r404b.status() === 404 && (await p.textContent('.fehlerseite-code')) === '404'
    && (await p.$$('.fehlerseite-wege a, .fehlerseite-wege button')).length === 3);
  // Die gewollte 404-Antwort meldet der Browser als Konsolenfehler – der zählt hier nicht
  konsole.splice(vor404, konsole.length - vor404, ...konsole.slice(vor404).filter((x) => !x.includes('status of 404')));

  await p.goto(BASE + '/statistik'); await p.waitForTimeout(2500);
  pruefe('Statistik: jede Auswertung hat einen Export-Knopf', (await p.$$eval('.stat-zelle', (z) => z.filter((x) => !x.querySelector('.export-knopf')).length)) === 0);
  await p.click('.stat-leiste .export-knopf .rund-knopf');
  const [bildDl] = await Promise.all([p.waitForEvent('download'), p.click('.export-menue button:has-text("PNG")')]);
  const bildPfad = SHOTS + 'export.png'; await bildDl.saveAs(bildPfad);
  pruefe('Statistik: Export als PNG (echtes Bild)', bildDl.suggestedFilename() === 'Weitere-Kennzahlen.png'
    && fs.readFileSync(bildPfad).subarray(1, 4).toString() === 'PNG', bildDl.suggestedFilename());

  await p.goto(BASE + '/melden'); await p.waitForSelector('.melde-schritte');
  pruefe('Melden: ohne Symbol-Kachel, Schritte als Balken mit Nummer', (await p.$('.melde-symbol')) === null
    && (await p.textContent('.melde-schritte li:first-child .schritt-nr')).trim() === '01' && (await p.$('.melde-schritte .bi-check-lg')) === null);

  // 27. Automatische Aufträge (simulation_takt, Migration 008): drei Tage vorausrechnen, danach zurückrollen
  const team = "(SELECT md5(string_agg(w.id || w.status::text || coalesce(w.techniker_id, 0) || coalesce(w.ende_zeit::text, ''), ',' ORDER BY w.id)) FROM wartungsauftrag w JOIN stoermeldung s ON s.id = w.stoermeldung_id WHERE NOT s.simuliert)";
  const tagBerlin = "(zeitpunkt AT TIME ZONE 'Europe/Berlin')::date";
  const sim = sql(`BEGIN; SELECT ${team}; SELECT simulation_takt(now() + interval '3 days'); SELECT ${team};
    SELECT string_agg(c::text, ',' ORDER BY d) FROM (SELECT ${tagBerlin} AS d, count(*) AS c FROM stoermeldung
      WHERE ${tagBerlin} IN ((now() AT TIME ZONE 'Europe/Berlin')::date + 1, (now() AT TIME ZONE 'Europe/Berlin')::date + 2) GROUP BY 1) x;
    SELECT count(*) FILTER (WHERE w.status = 'erledigt' AND (w.start_zeit IS NULL OR w.ende_zeit IS NULL OR w.massnahme IS NULL OR w.ende_zeit < w.start_zeit))
         + count(*) FILTER (WHERE w.status <> 'gemeldet' AND w.techniker_id IS NULL) + count(*) FILTER (WHERE st.kuerzel = 'BER')
         + count(*) FILTER (WHERE w.techniker_id IS NOT NULL AND (SELECT t.standort_id FROM techniker t WHERE t.id = w.techniker_id) <> st.id)
      FROM stoermeldung s JOIN wartungsauftrag w ON w.stoermeldung_id = s.id JOIN maschine m ON m.id = s.maschine_id
      JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id WHERE s.simuliert;
    SELECT count(*) FROM wartungsauftrag w JOIN stoermeldung s ON s.id = w.stoermeldung_id WHERE s.simuliert AND w.status = 'erledigt';
    SELECT simulation_takt(now() + interval '3 days'); ROLLBACK;`).split('\n');
  const [, teamVor, takt1, teamNach, tage, unstimmig, erledigtSim, takt2] = sim;
  pruefe('Automatische Aufträge: 9 Meldungen an jedem vollen Tag', tage === '9,9', tage);
  pruefe('Automatische Aufträge: bis zum Abschluss bearbeitet (Techniker des Werks, Zeiten, Maßnahme), nie Berlin',
    JSON.parse(takt1).neu >= 18 && unstimmig === '0' && Number(erledigtSim) >= 9, `${takt1} / ${unstimmig} / ${erledigtSim}`);
  pruefe('Automatische Aufträge: Eingaben des Teams unverändert, zweiter Lauf legt nichts doppelt an',
    teamVor === teamNach && JSON.parse(takt2).neu === 0, takt2);
  pruefe('Automatische Aufträge: Test hat nichts hinterlassen', sql('SELECT count(*) FROM stoermeldung WHERE simuliert') === '0');

  pruefe('Keine JavaScript-Fehler in der Konsole', konsole.length === 0, konsole.slice(0, 3).join(' | '));
  console.log('\nERGEBNIS:', fehler.length === 0 ? 'alles OK' : `${fehler.length} Fehler: ${fehler.join(', ')}`);
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
