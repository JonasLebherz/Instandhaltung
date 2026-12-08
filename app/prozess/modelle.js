/**
 * app/prozess/modelle.js – EPK und BPMN des Störungsprozesses als Daten
 *
 * Beide Modelle beschreiben genau den Ablauf, den PitStop 01 umsetzt – Schritt für Schritt
 * mit den Server-Aktionen aus app/aktionen.js:
 *   meldungAnlegen()   Meldung prüfen, Störmeldung + Auftrag „gemeldet“ + Verlauf + Fotos speichern
 *   rangfolge()        Techniker vorschlagen: Schichtplan (wer hat Dienst), Qualifikation, offene Aufträge (lib/zuweisung.js)
 *   auftragZuweisen()  Empfehlung bzw. anderen Techniker mit einem Klick zuweisen (Aufträge → „Nicht zugewiesen“)
 *   auftragSpeichern() Techniker zuweisen (Status → „zugewiesen“, Chat-Nachricht an den Techniker),
 *                      „in Arbeit“ (Arbeitsbeginn = jetzt), Abschluss „erledigt“ (Endzeit, Maßnahme ≥ 5 Zeichen)
 *   teilBuchen()       Bestand im Werk prüfen → abbuchen, sonst „wartet auf Teil“ + Bestellung
 *   lieferungBuchen()  Wareneingang: Bestellung „geliefert“, Bestand steigt
 * Ändert sich dort der Ablauf, müssen die Modelle hier mitgezogen werden.
 *
 * Aufbau:
 *  - INHALT: Text für das Detailfenster je Schritt (Rolle, was die App tut, Tabellen, Code, Link).
 *    EPK und BPMN teilen sich die Schlüssel (k) – so bleibt beim Wechsel der Schritt gewählt.
 *  - EPK / BPMN: Elemente mit Lage in Pixeln (x, y = Mitte), Kanten mit Seiten und Zwischenpunkten.
 *    Die Linien sind von Hand so gelegt, dass sich nichts kreuzt.
 * Gezeichnet wird alles in ProzessModelle.js.
 */
import { T } from '@/lib/sprache';

/** Größe je Elementart [Breite, Höhe] in Pixeln */
export const GROESSE = {
  // EPK
  ereignis: [172, 46], funktion: [172, 52], xor: [32, 32], und: [32, 32], org: [120, 40], system: [124, 36], info: [124, 36],
  // BPMN
  aufgabe: [140, 62], gateway: [44, 44], start: [34, 34], ende: [34, 34], zwischen: [34, 34],
};

/** Name der Elementart (Detailfenster, Bildschirmleser) */
export const ART_NAME = {
  ereignis: T('Ereignis'), funktion: T('Funktion'), xor: T('XOR-Konnektor'), und: T('UND-Konnektor'), org: T('Organisationseinheit'),
  system: T('Anwendungssystem'), info: T('Informationsobjekt'),
  aufgabe: T('Aufgabe'), gateway: T('Exklusives Gateway'), start: T('Startereignis'), ende: T('Endereignis'),
  zwischen: T('Zwischenereignis (Nachricht)'), pool: T('Pool'),
};

/* =====================================================================
 * Inhalte je Schritt – gemeinsam für EPK und BPMN
 *   rollen: wer den Schritt ausführt (Produktion, Schichtleitung, Instandhaltung, System, Lieferant)
 *   daten:  Tabellen bzw. Views in Supabase
 *   code:   Datei oder Server-Aktion, die den Schritt umsetzt
 * ================================================================== */
export const INHALT = {
  'stoerung-bemerkt': {
    rollen: ['Produktion'],
    text: T('Auslöser des Prozesses: Eine Person bemerkt eine Störung. Gemeldet wird am PC oder Tablet über „Störung melden“ – oder direkt an der Maschine über den QR-Code.'),
    link: { href: '/melden', text: T('Störung melden') },
  },
  'stoerung-an-maschine': {
    rollen: ['Produktion'],
    text: T('Die Person steht an der Maschine. Jede Maschine trägt ein Etikett mit QR-Code und Anlagennummer (Seite QR-Etiketten, auch auf der Maschinen-Seite).'),
    daten: ['maschine'],
    link: { href: '/maschinen', text: T('Maschinen') },
  },
  meldeweg: {
    rollen: ['Produktion'],
    text: T('Gemeldet wird entweder über die Webseite (Maschine auf der Karte wählen) oder an der Maschine über den QR-Code.'),
  },
  'qr-scannen': {
    rollen: ['Produktion'],
    text: T('Die Kamera des Handys liest den QR-Code: Er enthält die Adresse /melden?maschine=<Nr.>. Nach der Anmeldung öffnet sich das Meldeformular direkt mit dieser Maschine – die Auswahl auf der Karte entfällt.'),
    daten: ['maschine'],
    code: 'app/melden/page.js · components/QrCode.js',
    link: { href: '/melden', text: T('Störung melden') },
  },
  'maschine-waehlen': {
    rollen: ['Produktion'],
    text: T('Auswahl auf der Karte in Schritten: Land → Werk → Gebäude → Maschine. Mit gewählter Person startet die Karte in deren Werk.'),
    daten: ['land', 'standort', 'gebaeude', 'maschine'],
    code: 'app/melden/MeldeAssistent.js',
    link: { href: '/melden', text: T('Störung melden') },
  },
  'maschine-gewaehlt': {
    text: T('Das Meldeformular zeigt die gewählte Maschine – gewählt über die Karte oder den QR-Code; „Ändern“ führt auf die Karte.'),
    code: 'app/melden/MeldeFormular.js',
  },
  'stoerung-beschreiben': {
    rollen: ['Produktion'],
    text: T('Beschreibung, Ursache, Zeitpunkt und Name eintragen, die Priorität an der Signalampel wählen (rot = hoch, orange = mittel, blau = niedrig), bis zu 3 Fotos anhängen und absenden.'),
    code: 'app/melden/MeldeFormular.js',
    link: { href: '/melden', text: T('Störung melden') },
  },
  'meldung-abgeschickt': {
    text: T('Das Formular geht an die Server-Aktion meldungAnlegen.'),
    code: 'meldungAnlegen() · app/aktionen.js',
  },
  'pruefen-speichern': {
    rollen: ['System'],
    text: T('Prüfung auf dem Server: Maschine vorhanden, Beschreibung 10–1000 Zeichen, Zeitpunkt nicht in der Zukunft, Ursache und Priorität aus der festen Liste, Fotos höchstens 1,5 MB. Sind alle Angaben gültig, speichert PitStop 01 in einer Transaktion Störmeldung, Wartungsauftrag (Status „gemeldet“), Verlaufseintrag und Fotos.'),
    daten: ['stoermeldung', 'wartungsauftrag', 'auftrag_verlauf', 'stoermeldung_foto'],
    code: 'meldungAnlegen() · app/aktionen.js',
  },
  'eingaben-pruefen': {
    rollen: ['System'],
    text: T('Prüfung auf dem Server: Maschine vorhanden, Beschreibung 10–1000 Zeichen, Zeitpunkt nicht in der Zukunft, Ursache und Priorität aus der festen Liste, Fotos höchstens 1,5 MB (Dateityp an den ersten Bytes erkannt).'),
    daten: ['maschine'],
    code: 'meldungAnlegen() · app/aktionen.js',
  },
  'meldung-speichern': {
    rollen: ['System'],
    text: T('Eine Transaktion: Störmeldung, Wartungsauftrag mit Status „gemeldet“, Verlaufseintrag und Fotos. Schlägt ein Schritt fehl, wird alles zurückgenommen.'),
    daten: ['stoermeldung', 'wartungsauftrag', 'auftrag_verlauf', 'stoermeldung_foto'],
    code: 'meldungAnlegen() · app/aktionen.js',
  },
  'eingaben-gueltig': {
    rollen: ['System'],
    text: T('Ergebnis der Prüfung: Entweder sind alle Angaben gültig, oder es fehlt etwas.'),
  },
  'eingaben-fehlen': {
    text: T('Die Meldung wird nicht gespeichert. Der Fehler steht direkt am Feld, alle Eingaben bleiben erhalten; danach wird die Meldung korrigiert und erneut abgeschickt.'),
  },
  'auftrag-gemeldet': {
    text: T('Wartungsauftrag mit Status „gemeldet“. Sofort sichtbar: Ampel der Maschine in der Farbe der Priorität, Punkt auf der Störungskarte, Zahl offener Aufträge in der Seitenleiste, Liste der Aufträge.'),
    daten: ['wartungsauftrag'],
    link: { href: '/auftraege?status=offen', text: T('Offene Aufträge') },
  },
  'techniker-vorschlagen': {
    rollen: ['System'],
    text: T('Für jeden nicht zugewiesenen Auftrag sortiert PitStop 01 die Techniker des Werks: zuerst wer laut Schichtplan gerade Dienst hat (sonst wer als Nächstes beginnt, Ortszeit des Werks), dann passende Qualifikation zur Ursache, dann wenige offene Aufträge. Der Erste ist die Empfehlung.'),
    daten: ['schichtplan', 'techniker', 'wartungsauftrag'],
    code: 'rangfolge() · lib/zuweisung.js',
    link: { href: '/mitarbeiter', text: T('Schichtplan') },
  },
  'techniker-vorgeschlagen': {
    text: T('Unter „Aufträge“ steht der Auftrag in der Liste „Nicht zugewiesen“ mit der empfohlenen Person und dem Grund (z. B. „Im Dienst bis 14:00“); „Andere …“ zeigt alle Techniker des Werks mit Schicht und Auslastung.'),
    link: { href: '/auftraege', text: T('Aufträge') },
  },
  'techniker-zuweisen': {
    rollen: ['Schichtleitung'],
    text: T('Die Schichtleitung klickt bei der Empfehlung auf „Zuweisen“ oder wählt unter „Andere …“ einen anderen Techniker; auf der Auftragsseite geht es auch über das Feld „Techniker“ („Übernehmen“ setzt die Empfehlung). Der Status springt von „gemeldet“ auf „zugewiesen“. Personen der Instandhaltung können mit „Mir zuweisen“ selbst übernehmen, die Rolle Produktion kann nicht zuweisen.'),
    daten: ['techniker', 'wartungsauftrag', 'auftrag_verlauf'],
    code: 'auftragZuweisen() · auftragSpeichern() · app/aktionen.js',
    link: { href: '/auftraege', text: T('Aufträge') },
  },
  'techniker-zugewiesen': {
    text: T('Status „zugewiesen“; der Verlauf zeigt, wer wen zugewiesen hat.'),
    daten: ['wartungsauftrag', 'auftrag_verlauf'],
  },
  'techniker-benachrichtigen': {
    rollen: ['System'],
    text: T('In derselben Transaktion schreibt PitStop 01 dem Techniker eine Chat-Nachricht „Neuer Auftrag: …“ mit Link zum Auftrag – wenn eine Person gewählt ist und der Techniker ein Personenkonto hat.'),
    daten: ['nachricht'],
    code: 'zuweisungMelden() · app/aktionen.js',
    link: { href: '/mitarbeiter', text: T('Mitarbeiter') },
  },
  'zuweisung-speichern': {
    rollen: ['System'],
    text: T('Speichert Techniker und Status „zugewiesen“, merkt, wer zugewiesen hat, und schreibt in derselben Transaktion dem Techniker eine Chat-Nachricht mit Link zum Auftrag (wenn eine Person gewählt ist und der Techniker ein Personenkonto hat).'),
    daten: ['wartungsauftrag', 'auftrag_verlauf', 'nachricht'],
    code: 'auftragZuweisen() · zuweisungMelden() · app/aktionen.js',
    link: { href: '/mitarbeiter', text: T('Mitarbeiter') },
  },
  'techniker-informiert': {
    text: T('Die Nachricht steht im Chat, die Seitenleiste zeigt die Zahl ungelesener Nachrichten; auf der Übersicht erscheint der Auftrag unter den zugewiesenen Aufgaben.'),
    link: { href: '/mitarbeiter', text: T('Mitarbeiter') },
  },
  'reparatur-beginnen': {
    rollen: ['Instandhaltung'],
    text: T('Status „in Arbeit“ setzen und speichern. Ohne eingetragenen Arbeitsbeginn setzt PitStop 01 die aktuelle Zeit – daraus berechnet die Statistik die Reaktionszeit.'),
    daten: ['wartungsauftrag', 'auftrag_verlauf'],
    code: 'auftragSpeichern() · app/aktionen.js',
    link: { href: '/auftraege', text: T('Aufträge') },
  },
  'auftrag-in-arbeit': {
    text: T('Status „in Arbeit“, Arbeitsbeginn gespeichert. Die Ampel zeigt weiter die Priorität, bis der Auftrag erledigt ist.'),
    daten: ['wartungsauftrag'],
  },
  'stoerung-beheben': {
    rollen: ['Instandhaltung'],
    text: T('Reparatur an der Maschine. Die Checkliste des Maschinentyps (Sicherheit vorn und hinten) wird abgehakt, jeder Haken sofort gespeichert. Fotos lassen sich ergänzen, der Arbeitsauftrag als PDF drucken.'),
    daten: ['wartungsauftrag', 'stoermeldung_foto'],
    code: 'checklistePunkt() · app/aktionen.js',
    link: { href: '/auftraege', text: T('Aufträge') },
  },
  'ersatzteil-noetig': {
    rollen: ['Instandhaltung'],
    text: T('Entscheidung bei der Reparatur: Wird (noch) ein Ersatzteil gebraucht?'),
  },
  'ersatzteil-ja': { text: T('Ein Ersatzteil wird gebraucht.') },
  'kein-ersatzteil': { text: T('Kein (weiteres) Ersatzteil nötig – die Reparatur ist fertig.') },
  'ersatzteil-buchen': {
    rollen: ['Instandhaltung'],
    text: T('Auf der Auftragsseite Teil und Menge wählen und buchen. Gebucht wird immer aus dem Lager des Werks, in dem die Maschine steht. Auf erledigte Aufträge lässt sich nichts mehr buchen.'),
    daten: ['ersatzteil', 'lagerbestand'],
    code: 'teilBuchen() · app/aktionen.js',
    link: { href: '/lager', text: T('Lager') },
  },
  'buchung-abgeschickt': {
    text: T('Die Buchung geht an die Server-Aktion teilBuchen.'),
    code: 'teilBuchen() · app/aktionen.js',
  },
  'bestand-pruefen': {
    rollen: ['System'],
    text: T('Liest den Bestand des Teils im Werk und sperrt die Zeile (FOR UPDATE), damit zwei gleichzeitige Buchungen nicht dasselbe Teil verbrauchen. Fehlt die Lagerzeile, wird sie mit Bestand 0 angelegt.'),
    daten: ['lagerbestand'],
    code: 'teilBuchen() · app/aktionen.js',
  },
  'bestand-reicht': {
    rollen: ['System'],
    text: T('Vergleich: Reicht der Bestand im Werk für die gebuchte Menge?'),
  },
  'bestand-ja': { text: T('Bestand ≥ gebuchte Menge.') },
  'bestand-nein': { text: T('Bestand < gebuchte Menge. Es wird nichts abgebucht.') },
  'teil-abbuchen': {
    rollen: ['System'],
    text: T('Bestand im Werk verringern und das Teil am Auftrag eintragen. Wird dasselbe Teil noch einmal gebucht, erhöht sich die Menge (ON CONFLICT … DO UPDATE). Dazu ein Verlaufseintrag.'),
    daten: ['lagerbestand', 'auftrag_ersatzteil', 'auftrag_verlauf'],
    code: 'teilBuchen() · app/aktionen.js',
  },
  'teil-gebucht': {
    text: T('Das Teil steht am Auftrag, der Bestand im Lager ist gesunken. Weiter mit der Reparatur – weitere Teile lassen sich buchen.'),
    daten: ['auftrag_ersatzteil'],
  },
  'teil-bestellen': {
    rollen: ['System'],
    text: T('Status „wartet auf Teil“ mit Verlaufseintrag (ohne Arbeitsbeginn wird die aktuelle Zeit gesetzt). Gibt es für dieses Werk und Teil noch keine offene Bestellung, legt PitStop 01 eine an: Menge = fehlende Stück + Mindestbestand.'),
    daten: ['wartungsauftrag', 'bestellung', 'auftrag_verlauf'],
    code: 'teilBuchen() · app/aktionen.js',
  },
  'teil-bestellt': {
    text: T('Die Bestellung steht im Lager des Werks (Lkw-Symbol). Die Übermittlung an den Lieferanten liegt außerhalb der App.'),
    daten: ['bestellung'],
    link: { href: '/lager', text: T('Lager') },
  },
  'lieferung-eingetroffen': {
    rollen: ['Lieferant'],
    text: T('Der Lieferant liefert das bestellte Teil ins Werk.'),
  },
  lieferant: {
    rollen: ['Lieferant'],
    text: T('Externer Partner. PitStop 01 speichert nur die Bestellung und den Wareneingang; eine Schnittstelle zum Lieferanten gibt es nicht.'),
  },
  'lieferung-buchen': {
    rollen: ['Instandhaltung', 'Schichtleitung'],
    text: T('Auf der Seite Lager „Lieferung buchen“: Die Bestellung wird „geliefert“ mit Lieferdatum heute, der Bestand des Werks steigt um die Bestellmenge.'),
    daten: ['bestellung', 'lagerbestand'],
    code: 'lieferungBuchen() · app/aktionen.js',
    link: { href: '/lager', text: T('Lager') },
  },
  'teil-im-lager': {
    text: T('Das Teil ist im Lager des Werks und wird am Auftrag erneut gebucht. Den Status „in Arbeit“ setzt der Techniker selbst wieder.'),
    daten: ['lagerbestand'],
  },
  'auftrag-abschliessen': {
    rollen: ['Instandhaltung'],
    text: T('Status „erledigt“ wählen, Endzeit und durchgeführte Maßnahme eintragen und speichern.'),
    code: 'app/auftraege/[id]/Formulare.js',
    link: { href: '/auftraege', text: T('Aufträge') },
  },
  'abschluss-abgeschickt': {
    text: T('Das Formular geht an die Server-Aktion auftragSpeichern.'),
    code: 'auftragSpeichern() · app/aktionen.js',
  },
  'abschluss-pruefen': {
    rollen: ['System'],
    text: T('Prüft: Arbeitsbeginn vorhanden, Endzeit nicht in der Zukunft und nach dem Arbeitsbeginn, Maßnahme mindestens 5 Zeichen. Sind die Angaben gültig, speichert PitStop 01 den Auftrag mit Verlaufseintrag.'),
    daten: ['wartungsauftrag', 'auftrag_verlauf'],
    code: 'auftragSpeichern() · app/aktionen.js',
  },
  'abschluss-gueltig': {
    rollen: ['System'],
    text: T('Ergebnis der Prüfung: Entweder ist der Abschluss vollständig, oder es fehlt eine Angabe.'),
  },
  'angaben-fehlen': {
    text: T('Nicht gespeichert. Der Fehler steht am Feld, die Eingaben bleiben erhalten.'),
  },
  'stoerung-behoben': {
    text: T('Status „erledigt“. Hat die Maschine keine weitere offene Störung, leuchtet ihre Ampel grün. MTTR, Ausfallzeit und Verfügbarkeit werden beim Aufruf aus den Daten berechnet (Views, Statistik) – der Auftrag zählt sofort mit.'),
    daten: ['v_mttr_maschine', 'v_ausfallzeit_maschine', 'v_kennzahlen_standort'],
    link: { href: '/statistik', text: T('Statistik') },
  },
  zusammen: {
    text: T('XOR-Zusammenführung: Der Ablauf geht weiter, sobald einer der Wege hier ankommt.'),
  },
  'und-zusammen': {
    rollen: ['Instandhaltung', 'Schichtleitung'],
    text: T('UND-Zusammenführung: Die Lieferung wird erst gebucht, wenn das Teil bestellt und die Lieferung eingetroffen ist.'),
    daten: ['bestellung'],
  },
};

/* =====================================================================
 * Hilfen für die Lage
 * ================================================================== */

/**
 * Punkt am Rand eines Elements: Seite o(ben), u(nten), l(inks), r(echts),
 * optional mit Versatz entlang der Seite, z. B. 'o+30' = 30 px rechts der Mitte oben.
 */
export function rand(knoten, seite) {
  const [w, h] = GROESSE[knoten.art];
  const versatz = Number(seite.slice(1) || 0);
  switch (seite[0]) {
    case 'o': return [knoten.x + versatz, knoten.y - h / 2];
    case 'u': return [knoten.x + versatz, knoten.y + h / 2];
    case 'l': return [knoten.x - w / 2, knoten.y + versatz];
    default: return [knoten.x + w / 2, knoten.y + versatz];
  }
}

/** Kanten aus Kurzschreibweise [von, nach, vonSeite, nachSeite, Zwischenpunkte, Beschriftung] berechnen */
function kantenAus(knoten, liste, art = 'fluss') {
  const nachId = Object.fromEntries(knoten.map((k) => [k.id, k]));
  return liste.map(([von, nach, vs = 'u', ns = 'o', ueber = [], beschriftung]) => ({
    von, nach, art,
    punkte: [rand(nachId[von], vs), ...ueber, rand(nachId[nach], ns)],
    ...(beschriftung ? { beschriftung } : {}),
  }));
}

/**
 * Organisationseinheit, Anwendungssystem bzw. Informationsobjekt neben einer EPK-Funktion.
 * lage: l(inks), r(echts), ro/ru (rechts oben/unten, wenn beides rechts steht)
 * fluss (nur Info): 'lesen' (Pfeil zur Funktion), 'schreiben' (Pfeil zum Objekt) oder 'beides'
 */
function seitlich(funktion, art, text, lage, fluss) {
  const dx = lage[0] === 'l' ? -168 : 168;
  const dy = lage === 'ro' ? -21 : lage === 'ru' ? 21 : 0;
  const knoten = { id: `${funktion.id}-${art}`, art, text, x: funktion.x + dx, y: funktion.y + dy, zu: funktion.id, k: funktion.k };
  const [w] = GROESSE[art];
  const anFunktion = lage[0] === 'l' ? [funktion.x - 86, funktion.y] : [funktion.x + 86, funktion.y + (dy ? Math.sign(dy) * 12 : 0)];
  const anObjekt = lage[0] === 'l' ? [knoten.x + w / 2, knoten.y] : [knoten.x - w / 2, knoten.y];
  const kante = {
    von: knoten.id, nach: funktion.id, art: art === 'info' ? 'daten' : 'zuordnung',
    // Datenfluss: Pfeilrichtung = Richtung der Daten
    punkte: fluss === 'lesen' ? [anObjekt, anFunktion] : [anFunktion, anObjekt],
    ...(fluss === 'beides' ? { beidseitig: true } : {}),
  };
  return { knoten, kante };
}

/* =====================================================================
 * EPK – ereignisgesteuerte Prozesskette (erweitert: mit Organisation, System, Daten)
 * Drei Spalten: A Melden (daneben AQ: Melden über den QR-Code) · B Zuweisen, Reparatur, Abschluss · C Ersatzteil
 * ================================================================== */
const A = 260, AQ = 610, B = 1160, C = 1740, C2 = 2080;

const EPK_HAUPT = [
  // Spalte A – Störung melden
  // Zwei Startereignisse (nach einem Ereignis darf in der EPK kein XOR verzweigen):
  // Meldung über die Webseite (links) oder an der Maschine über den QR-Code (rechts)
  { id: 'E1', art: 'ereignis', x: A, y: 70, text: T('Störung bemerkt am Arbeitsplatz'), k: 'stoerung-bemerkt', start: true },
  { id: 'F1', art: 'funktion', x: A, y: 139, text: T('Maschine auf der Karte auswählen'), k: 'maschine-waehlen' },
  { id: 'E1q', art: 'ereignis', x: AQ, y: 70, text: T('Störung bemerkt an der Maschine'), k: 'stoerung-an-maschine', start: true },
  { id: 'F1q', art: 'funktion', x: AQ, y: 139, text: T('QR-Code an der Maschine scannen'), k: 'qr-scannen' },
  { id: 'J0', art: 'xor', x: A, y: 201, k: 'zusammen', vereinigung: true },
  { id: 'E2', art: 'ereignis', x: A, y: 260, text: T('Maschine ausgewählt'), k: 'maschine-gewaehlt' },
  { id: 'J1', art: 'xor', x: A, y: 319, k: 'zusammen', vereinigung: true },
  { id: 'F2', art: 'funktion', x: A, y: 381, text: T('Störung beschreiben und absenden'), k: 'stoerung-beschreiben' },
  { id: 'E3', art: 'ereignis', x: A, y: 450, text: T('Meldung abgeschickt'), k: 'meldung-abgeschickt' },
  { id: 'F3', art: 'funktion', x: A, y: 519, text: T('Eingaben prüfen und Meldung speichern'), k: 'pruefen-speichern' },
  { id: 'X1', art: 'xor', x: A, y: 581, k: 'eingaben-gueltig' },
  { id: 'E4', art: 'ereignis', x: A + 170, y: 581, text: T('Eingaben unvollständig'), k: 'eingaben-fehlen' },
  { id: 'E5', art: 'ereignis', x: A, y: 640, text: T('Auftrag gemeldet'), k: 'auftrag-gemeldet' },
  // Spalte B – Vorschlag aus dem Schichtplan, Zuweisen, Reparatur, Abschluss
  { id: 'F4', art: 'funktion', x: B, y: 70, text: T('Techniker vorschlagen (Schichtplan, Auslastung)'), k: 'techniker-vorschlagen' },
  { id: 'E5v', art: 'ereignis', x: B, y: 139, text: T('Techniker empfohlen'), k: 'techniker-vorgeschlagen' },
  { id: 'F5', art: 'funktion', x: B, y: 208, text: T('Techniker zuweisen'), k: 'techniker-zuweisen' },
  { id: 'E6', art: 'ereignis', x: B, y: 277, text: T('Techniker zugewiesen'), k: 'techniker-zugewiesen' },
  { id: 'F6', art: 'funktion', x: B, y: 346, text: T('Techniker per Chat benachrichtigen'), k: 'techniker-benachrichtigen' },
  { id: 'E7', art: 'ereignis', x: B, y: 415, text: T('Techniker informiert'), k: 'techniker-informiert' },
  { id: 'F7', art: 'funktion', x: B, y: 484, text: T('Reparatur beginnen'), k: 'reparatur-beginnen' },
  { id: 'E8', art: 'ereignis', x: B, y: 553, text: T('Auftrag in Arbeit'), k: 'auftrag-in-arbeit' },
  { id: 'J2', art: 'xor', x: B, y: 612, k: 'zusammen', vereinigung: true },
  { id: 'F8', art: 'funktion', x: B, y: 674, text: T('Störung beheben'), k: 'stoerung-beheben' },
  { id: 'X2', art: 'xor', x: B, y: 736, k: 'ersatzteil-noetig' },
  { id: 'E9b', art: 'ereignis', x: B, y: 795, text: T('Kein (weiteres) Ersatzteil nötig'), k: 'kein-ersatzteil' },
  { id: 'J4', art: 'xor', x: B, y: 854, k: 'zusammen', vereinigung: true },
  { id: 'F15', art: 'funktion', x: B, y: 916, text: T('Auftrag abschließen'), k: 'auftrag-abschliessen' },
  { id: 'E15', art: 'ereignis', x: B, y: 985, text: T('Abschluss abgeschickt'), k: 'abschluss-abgeschickt' },
  { id: 'F16', art: 'funktion', x: B, y: 1054, text: T('Abschluss prüfen und speichern'), k: 'abschluss-pruefen' },
  { id: 'X4', art: 'xor', x: B, y: 1116, k: 'abschluss-gueltig' },
  { id: 'E16', art: 'ereignis', x: B + 170, y: 1116, text: T('Angaben unvollständig'), k: 'angaben-fehlen' },
  { id: 'E17', art: 'ereignis', x: B, y: 1175, text: T('Störung behoben'), k: 'stoerung-behoben', ende: true },
  // Spalte C – Ersatzteil
  { id: 'E9a', art: 'ereignis', x: C, y: 736, text: T('Ersatzteil nötig'), k: 'ersatzteil-ja' },
  { id: 'J3', art: 'xor', x: C, y: 795, k: 'zusammen', vereinigung: true },
  { id: 'F10', art: 'funktion', x: C, y: 857, text: T('Ersatzteil buchen'), k: 'ersatzteil-buchen' },
  { id: 'E10', art: 'ereignis', x: C, y: 926, text: T('Buchung abgeschickt'), k: 'buchung-abgeschickt' },
  { id: 'F11', art: 'funktion', x: C, y: 995, text: T('Lagerbestand im Werk prüfen'), k: 'bestand-pruefen' },
  { id: 'X3', art: 'xor', x: C, y: 1057, k: 'bestand-reicht' },
  { id: 'E11a', art: 'ereignis', x: C, y: 1116, text: T('Bestand reicht'), k: 'bestand-ja' },
  { id: 'F12', art: 'funktion', x: C, y: 1185, text: T('Teil vom Bestand abbuchen'), k: 'teil-abbuchen' },
  { id: 'E12', art: 'ereignis', x: C, y: 1254, text: T('Teil am Auftrag gebucht'), k: 'teil-gebucht' },
  { id: 'E11b', art: 'ereignis', x: C2, y: 1057, text: T('Bestand reicht nicht'), k: 'bestand-nein' },
  { id: 'F13', art: 'funktion', x: C2, y: 1126, text: T('Status „wartet auf Teil“, Teil bestellen'), k: 'teil-bestellen' },
  { id: 'E13', art: 'ereignis', x: C2, y: 1195, text: T('Teil bestellt'), k: 'teil-bestellt' },
  // Auslöser von außen: Der Lieferant liefert. Gebucht wird erst, wenn beides eingetreten ist (UND).
  { id: 'E13b', art: 'ereignis', x: C2 + 185, y: 1195, text: T('Lieferung eingetroffen'), k: 'lieferung-eingetroffen' },
  { id: 'A1', art: 'und', x: C2, y: 1254, k: 'und-zusammen', vereinigung: true },
  { id: 'F14', art: 'funktion', x: C2, y: 1316, text: T('Lieferung buchen'), k: 'lieferung-buchen' },
  { id: 'E14', art: 'ereignis', x: C2, y: 1385, text: T('Teil im Lager'), k: 'teil-im-lager' },
];

// Neben den Funktionen: wer (Organisationseinheit bzw. PitStop 01 als Anwendungssystem) und welche Daten
const ORG = { produktion: T('Produktion'), schicht: T('Schichtleitung'), instand: T('Instandhaltung'), system: T('PitStop 01') };
const EPK_SEITE = [
  ['F1', 'org', ORG.produktion, 'l'], ['F1', 'info', T('Maschine, Gebäude, Werk'), 'r', 'lesen'],
  ['F1q', 'org', ORG.produktion, 'ro'], ['F1q', 'info', T('Maschine (Nr. im QR-Code)'), 'ru', 'lesen'],
  ['F2', 'org', ORG.produktion, 'l'],
  ['F3', 'system', ORG.system, 'l'], ['F3', 'info', T('Meldung, Auftrag, Verlauf, Fotos'), 'r', 'schreiben'],
  ['F4', 'system', ORG.system, 'l'], ['F4', 'info', T('Schichtplan, Techniker, offene Aufträge'), 'r', 'lesen'],
  ['F5', 'org', ORG.schicht, 'l'], ['F5', 'info', T('Techniker, Auftrag'), 'r', 'beides'],
  ['F6', 'system', ORG.system, 'l'], ['F6', 'info', T('Nachricht'), 'r', 'schreiben'],
  ['F7', 'org', ORG.instand, 'l'], ['F7', 'info', T('Auftrag (Status, Arbeitsbeginn)'), 'r', 'schreiben'],
  ['F8', 'org', ORG.instand, 'l'], ['F8', 'info', T('Checkliste, Fotos'), 'r', 'schreiben'],
  ['F15', 'org', ORG.instand, 'l'],
  ['F16', 'system', ORG.system, 'l'], ['F16', 'info', T('Auftrag, Verlauf'), 'r', 'schreiben'],
  ['F10', 'org', ORG.instand, 'l'], ['F10', 'info', T('Ersatzteil'), 'r', 'lesen'],
  ['F11', 'system', ORG.system, 'l'], ['F11', 'info', T('Lagerbestand'), 'r', 'lesen'],
  ['F12', 'system', ORG.system, 'l'], ['F12', 'info', T('Lagerbestand, Teile am Auftrag'), 'r', 'schreiben'],
  ['F13', 'system', ORG.system, 'ro'], ['F13', 'info', T('Auftrag, Bestellung'), 'ru', 'schreiben'],
  ['F14', 'org', T('Instandhaltung / Schichtleitung'), 'ro'], ['F14', 'info', T('Bestellung, Lagerbestand'), 'ru', 'schreiben'],
];

const EPK_KANTEN = [
  // Spalte A
  ['E1', 'F1'], ['F1', 'J0'], ['E1q', 'F1q'], ['F1q', 'J0', 'u', 'r', [[AQ, 201]]],
  ['J0', 'E2'], ['E2', 'J1'], ['J1', 'F2'], ['F2', 'E3'], ['E3', 'F3'], ['F3', 'X1'],
  ['X1', 'E5'], ['X1', 'E4', 'r', 'l'],
  ['E4', 'J1', 'r', 'r', [[A + 276, 581], [A + 276, 319]]],                       // korrigieren → erneut absenden
  ['E5', 'F4', 'u', 'o', [[A, 683], [872, 683], [872, 24], [B, 24]]],              // weiter oben in Spalte B
  // Spalte B
  ['F4', 'E5v'], ['E5v', 'F5'], ['F5', 'E6'], ['E6', 'F6'], ['F6', 'E7'], ['E7', 'F7'], ['F7', 'E8'], ['E8', 'J2'], ['J2', 'F8'], ['F8', 'X2'],
  ['X2', 'E9b'], ['X2', 'E9a', 'r', 'l'],
  ['E9b', 'J4'], ['J4', 'F15'], ['F15', 'E15'], ['E15', 'F16'], ['F16', 'X4'],
  ['X4', 'E17'], ['X4', 'E16', 'r', 'l'],
  ['E16', 'J4', 'r', 'r', [[1440, 1116], [1440, 854]]],                             // Angaben ergänzen
  // Spalte C
  ['E9a', 'J3'], ['J3', 'F10'], ['F10', 'E10'], ['E10', 'F11'], ['F11', 'X3'],
  ['X3', 'E11a'], ['X3', 'E11b', 'r', 'l'],
  ['E11a', 'F12'], ['F12', 'E12'],
  ['E12', 'J2', 'l', 'l', [[906, 1254], [906, 612]]],                              // zurück zur Reparatur
  ['E11b', 'F13'], ['F13', 'E13'], ['E13', 'A1'], ['E13b', 'A1', 'u', 'r', [[C2 + 185, 1254]]], ['A1', 'F14'], ['F14', 'E14'],
  ['E14', 'J3', 'r', 'r', [[2400, 1385], [2400, 795]]],                            // Teil erneut buchen
];

function epkBauen() {
  const nachId = Object.fromEntries(EPK_HAUPT.map((k) => [k.id, k]));
  const neben = EPK_SEITE.map(([fid, art, text, lage, fluss]) => seitlich(nachId[fid], art, text, lage, fluss));
  const knoten = [...EPK_HAUPT, ...neben.map((n) => n.knoten)];
  return {
    id: 'epk',
    breite: 2440, hoehe: 1440,
    knoten,
    kanten: [...kantenAus(EPK_HAUPT, EPK_KANTEN), ...neben.map((n) => n.kante)],
    // Reihenfolge für „Weiter“: Hauptweg, dann die Zweige (Zusammenführungen ausgelassen)
    reihenfolge: ['E1', 'F1', 'E1q', 'F1q', 'E2', 'F2', 'E3', 'F3', 'X1', 'E4', 'E5', 'F4', 'E5v', 'F5', 'E6', 'F6', 'E7', 'F7', 'E8', 'F8', 'X2',
      'E9a', 'F10', 'E10', 'F11', 'X3', 'E11a', 'F12', 'E12', 'E11b', 'F13', 'E13', 'E13b', 'F14', 'E14',
      'E9b', 'F15', 'E15', 'F16', 'X4', 'E16', 'E17'],
    // Freie Flächen für Legende und Beteiligte
    legende: { x: 40, y: 740 },
    beteiligte: { x: 1500, y: 40, breite: 860 },
  };
}

/* =====================================================================
 * BPMN 2.0 – Pool „Werk“ mit Bahnen je Rolle, Lieferant als zugeklappter Pool
 * ================================================================== */
const BAHNEN = [
  { id: 'produktion', text: T('Produktion'), y0: 20, y1: 210 },
  { id: 'schicht', text: T('Schichtleitung'), y0: 210, y1: 330 },
  { id: 'instand', text: T('Instandhaltung'), y0: 330, y1: 570 },
  { id: 'system', text: T('PitStop 01 (System)'), y0: 570, y1: 710 },
];

const BPMN_KNOTEN = [
  { id: 'S1', art: 'start', x: 105, y: 125, text: T('Störung bemerkt'), k: 'stoerung-bemerkt', beschriftung: 'u' },
  // Meldeweg: Webseite (Karte) oder QR-Code an der Maschine – Beschriftung an den Kanten
  { id: 'G0', art: 'gateway', x: 175, y: 125, k: 'meldeweg' },
  { id: 'T1', art: 'aufgabe', typ: 'benutzer', x: 330, y: 80, text: T('Maschine auf der Karte auswählen'), k: 'maschine-waehlen' },
  { id: 'T1q', art: 'aufgabe', typ: 'benutzer', x: 330, y: 170, text: T('QR-Code an der Maschine scannen'), k: 'qr-scannen' },
  { id: 'G0b', art: 'gateway', x: 450, y: 125, k: 'zusammen', vereinigung: true },
  { id: 'T2', art: 'aufgabe', typ: 'benutzer', x: 560, y: 125, text: T('Störung beschreiben und absenden'), k: 'stoerung-beschreiben' },
  { id: 'T3', art: 'aufgabe', typ: 'service', x: 680, y: 640, text: T('Eingaben prüfen'), k: 'eingaben-pruefen' },
  { id: 'G1', art: 'gateway', x: 795, y: 640, text: T('Eingaben gültig?'), k: 'eingaben-gueltig', beschriftung: 'u' },
  { id: 'T4', art: 'aufgabe', typ: 'service', x: 910, y: 640, text: T('Meldung und Auftrag speichern'), k: 'meldung-speichern' },
  { id: 'T4v', art: 'aufgabe', typ: 'service', x: 1070, y: 640, text: T('Techniker vorschlagen (Schichtplan)'), k: 'techniker-vorschlagen' },
  { id: 'T5', art: 'aufgabe', typ: 'benutzer', x: 1190, y: 270, text: T('Techniker zuweisen'), k: 'techniker-zuweisen' },
  { id: 'T6', art: 'aufgabe', typ: 'senden', x: 1300, y: 640, text: T('Zuweisung speichern, Chat an Techniker'), k: 'zuweisung-speichern' },
  { id: 'T7', art: 'aufgabe', typ: 'benutzer', x: 1420, y: 390, text: T('Reparatur beginnen'), k: 'reparatur-beginnen' },
  { id: 'G2', art: 'gateway', x: 1535, y: 390, k: 'zusammen', vereinigung: true },
  { id: 'T8', art: 'aufgabe', typ: 'benutzer', x: 1650, y: 390, text: T('Störung beheben, Checkliste abhaken'), k: 'stoerung-beheben' },
  { id: 'G3', art: 'gateway', x: 1775, y: 390, text: T('Ersatzteil nötig?'), k: 'ersatzteil-noetig', beschriftung: 'o' },
  { id: 'T9', art: 'aufgabe', typ: 'benutzer', x: 1775, y: 510, text: T('Ersatzteil buchen'), k: 'ersatzteil-buchen' },
  { id: 'G4', art: 'gateway', x: 1775, y: 640, text: T('Bestand reicht?'), k: 'bestand-reicht', beschriftung: 'u' },
  { id: 'T10', art: 'aufgabe', typ: 'service', x: 1640, y: 640, text: T('Teil vom Bestand abbuchen'), k: 'teil-abbuchen' },
  { id: 'T11', art: 'aufgabe', typ: 'service', x: 1910, y: 640, text: T('Status „wartet auf Teil“, Teil bestellen'), k: 'teil-bestellen' },
  { id: 'C1', art: 'zwischen', x: 2010, y: 510, text: T('Lieferung eingetroffen'), k: 'lieferung-eingetroffen', beschriftung: 'o' },
  { id: 'T13', art: 'aufgabe', typ: 'benutzer', x: 2125, y: 510, text: T('Lieferung buchen'), k: 'lieferung-buchen' },
  { id: 'T12', art: 'aufgabe', typ: 'benutzer', x: 2265, y: 390, text: T('Auftrag abschließen'), k: 'auftrag-abschliessen' },
  { id: 'T14', art: 'aufgabe', typ: 'service', x: 2265, y: 640, text: T('Abschluss prüfen und speichern'), k: 'abschluss-pruefen' },
  { id: 'G6', art: 'gateway', x: 2385, y: 640, text: T('Angaben vollständig?'), k: 'abschluss-gueltig', beschriftung: 'u' },
  { id: 'END', art: 'ende', x: 2470, y: 640, text: T('Störung behoben'), k: 'stoerung-behoben', beschriftung: 'u' },
];

const JA = T('ja'), NEIN = T('nein');
const BPMN_KANTEN = [
  ['S1', 'G0', 'r', 'l'],
  ['G0', 'T1', 'o', 'l', [[175, 80]], { text: T('Webseite'), x: 186, y: 72 }],
  ['G0', 'T1q', 'u', 'l', [[175, 170]], { text: T('QR-Code'), x: 186, y: 187 }],
  ['T1', 'G0b', 'r', 'o', [[450, 80]]],
  ['T1q', 'G0b', 'r', 'u', [[450, 170]]],
  ['G0b', 'T2', 'r', 'l'],
  ['T2', 'T3', 'u', 'l', [[560, 640]]],
  ['T3', 'G1', 'r', 'l'],
  ['G1', 'T4', 'r', 'l', [], { text: JA, x: 823, y: 630 }],
  ['G1', 'T2', 'o', 'r', [[795, 125]], { text: NEIN, x: 803, y: 600 }],
  ['T4', 'T4v', 'r', 'l'],
  ['T4v', 'T5', 'o', 'l', [[1070, 270]]],
  ['T5', 'T6', 'r', 'o', [[1300, 270]]],
  ['T6', 'T7', 'r', 'u', [[1420, 640]]],
  ['T7', 'G2', 'r', 'l'], ['G2', 'T8', 'r', 'l'], ['T8', 'G3', 'r', 'l'],
  ['G3', 'T12', 'r', 'l', [], { text: NEIN, x: 1803, y: 380 }],
  ['G3', 'T9', 'u', 'o', [], { text: JA, x: 1783, y: 434 }],
  ['T9', 'G4', 'u', 'o'],
  ['G4', 'T10', 'l', 'r', [], { text: JA, x: 1734, y: 630 }],
  ['G4', 'T11', 'r', 'l', [], { text: NEIN, x: 1803, y: 630 }],
  ['T10', 'G2', 'l', 'u', [[1535, 640]]],
  ['T11', 'C1', 'o', 'l', [[1910, 510]]],
  ['C1', 'T13', 'r', 'l'],
  ['T13', 'T9', 'o', 'o+30', [[2125, 450], [1805, 450]]],
  ['T12', 'T14', 'u', 'o'],
  ['T14', 'G6', 'r', 'l'],
  ['G6', 'END', 'r', 'l', [], { text: JA, x: 2413, y: 630 }],
  ['G6', 'T12', 'o', 'r', [[2385, 390]], { text: NEIN, x: 2393, y: 600 }],
];

function bpmnBauen() {
  const flaeche = { x0: 20, x1: 2520 };
  const lieferant = { id: 'LIEF', art: 'pool', x0: 20, x1: 2520, y0: 750, y1: 810, text: T('Lieferant (außerhalb der App)'), k: 'lieferant' };
  const nachId = Object.fromEntries(BPMN_KNOTEN.map((k) => [k.id, k]));
  const kanten = BPMN_KANTEN.map(([von, nach, vs, ns, ueber = [], beschriftung]) => ({
    von, nach, art: 'fluss',
    punkte: [rand(nachId[von], vs), ...ueber, rand(nachId[nach], ns)],
    ...(beschriftung ? { beschriftung } : {}),
  }));
  // Nachrichtenflüsse zum bzw. vom Lieferanten (gestrichelt, über die Poolgrenze)
  kanten.push(
    { von: 'T11', nach: 'LIEF', art: 'nachricht', punkte: [[1892, 671], [1892, 750]], beschriftung: { text: T('Bestellung'), x: 1882, y: 732, anker: 'end' } },
    { von: 'LIEF', nach: 'C1', art: 'nachricht', punkte: [[2010, 750], [2010, 527]], beschriftung: { text: T('Lieferung'), x: 2020, y: 732, anker: 'start' } },
  );
  return {
    id: 'bpmn',
    breite: 2540, hoehe: 900,
    pool: { ...flaeche, y0: 20, y1: 710, text: T('Störungsbehebung im Werk') },
    bahnen: BAHNEN,
    lieferant,
    knoten: BPMN_KNOTEN,
    kanten,
    // Anmerkung an „Techniker zuweisen“
    anmerkungen: [{ zu: 'T5', x: 1325, y: 228, text: T('oder Instandhaltung selbst: „Mir zuweisen“'), von: [1260, 248] }],
    reihenfolge: ['S1', 'G0', 'T1', 'T1q', 'T2', 'T3', 'G1', 'T4', 'T4v', 'T5', 'T6', 'T7', 'T8', 'G3', 'T9', 'G4', 'T10', 'T11', 'LIEF', 'C1', 'T13',
      'T12', 'T14', 'G6', 'END'],
    legende: { x: 40, y: 850 },
  };
}

export const MODELLE = { epk: epkBauen(), bpmn: bpmnBauen() };

/** Text auf Zeilen verteilen (Schätzung über die Zeichenzahl – gleich auf Server und im Browser) */
export function zeilen(text, maxZeichen) {
  const ergebnis = [];
  let zeile = '';
  for (const wort of String(text).split(' ')) {
    if (zeile && (zeile + ' ' + wort).length > maxZeichen) {
      ergebnis.push(zeile);
      zeile = wort;
    } else {
      zeile = zeile ? `${zeile} ${wort}` : wort;
    }
  }
  if (zeile) ergebnis.push(zeile);
  return ergebnis;
}
