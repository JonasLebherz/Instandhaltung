/**
 * app/prozess/modelle.js – EPK und BPMN des Störungsprozesses als Daten
 *
 * Beide Modelle beschreiben genau den Ablauf, den PitStop 01 umsetzt – Schritt für Schritt
 * mit den Server-Aktionen aus app/aktionen.js:
 *   meldungAnlegen()   Meldung prüfen, Störmeldung + Auftrag „gemeldet“ + Verlauf + Fotos speichern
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
  ereignis: [172, 46], funktion: [172, 52], xor: [32, 32], org: [120, 40], system: [124, 36], info: [124, 36],
  // BPMN
  aufgabe: [140, 62], gateway: [44, 44], start: [34, 34], ende: [34, 34], zwischen: [34, 34],
};

/** Name der Elementart (Detailfenster, Bildschirmleser) */
export const ART_NAME = {
  ereignis: T('Ereignis'), funktion: T('Funktion'), xor: T('XOR-Konnektor'), org: T('Organisationseinheit'),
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
    text: T('Auslöser des Prozesses: Eine Person bemerkt eine Störung – an der Maschine über den QR-Code oder am Arbeitsplatz über „Störung melden“.'),
    link: { href: '/melden', text: T('Störung melden') },
  },
  'maschine-waehlen': {
    rollen: ['Produktion'],
    text: T('Auswahl auf der Karte in Schritten: Land → Werk → Gebäude → Maschine. Mit gewählter Person startet die Karte in deren Werk. Der QR-Code an der Maschine öffnet direkt das Formular.'),
    daten: ['land', 'standort', 'gebaeude', 'maschine'],
    code: 'app/melden/MeldeAssistent.js',
    link: { href: '/melden', text: T('Störung melden') },
  },
  'maschine-gewaehlt': {
    text: T('Das Meldeformular zeigt die gewählte Maschine; „Ändern“ führt zurück auf die Karte.'),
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
  'techniker-zuweisen': {
    rollen: ['Schichtleitung'],
    text: T('Auf der Auftragsseite einen Techniker wählen und speichern; der Status springt dabei von „gemeldet“ auf „zugewiesen“. Personen der Instandhaltung können den Auftrag mit „Mir zuweisen“ selbst übernehmen. Die Rolle Produktion kann nicht zuweisen.'),
    daten: ['techniker', 'wartungsauftrag', 'auftrag_verlauf'],
    code: 'auftragSpeichern() · app/aktionen.js',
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
    code: 'auftragSpeichern() · app/aktionen.js',
    link: { href: '/mitarbeiter', text: T('Mitarbeiter') },
  },
  'zuweisung-speichern': {
    rollen: ['System'],
    text: T('Speichert Techniker und Status „zugewiesen“, merkt, wer zugewiesen hat, und schreibt in derselben Transaktion dem Techniker eine Chat-Nachricht mit Link zum Auftrag (wenn eine Person gewählt ist und der Techniker ein Personenkonto hat).'),
    daten: ['wartungsauftrag', 'auftrag_verlauf', 'nachricht'],
    code: 'auftragSpeichern() · app/aktionen.js',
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
 * Drei Spalten: A Melden · B Zuweisen, Reparatur, Abschluss · C Ersatzteil
 * ================================================================== */
const A = 260, B = 860, C = 1440, C2 = 1780;

const EPK_HAUPT = [
  // Spalte A – Störung melden
  { id: 'E1', art: 'ereignis', x: A, y: 70, text: T('Störung an Maschine bemerkt'), k: 'stoerung-bemerkt', start: true },
  { id: 'F1', art: 'funktion', x: A, y: 139, text: T('Maschine auswählen'), k: 'maschine-waehlen' },
  { id: 'E2', art: 'ereignis', x: A, y: 208, text: T('Maschine ausgewählt'), k: 'maschine-gewaehlt' },
  { id: 'J1', art: 'xor', x: A, y: 267, k: 'zusammen', vereinigung: true },
  { id: 'F2', art: 'funktion', x: A, y: 329, text: T('Störung beschreiben und absenden'), k: 'stoerung-beschreiben' },
  { id: 'E3', art: 'ereignis', x: A, y: 398, text: T('Meldung abgeschickt'), k: 'meldung-abgeschickt' },
  { id: 'F3', art: 'funktion', x: A, y: 467, text: T('Eingaben prüfen und Meldung speichern'), k: 'pruefen-speichern' },
  { id: 'X1', art: 'xor', x: A, y: 529, k: 'eingaben-gueltig' },
  { id: 'E4', art: 'ereignis', x: A + 170, y: 529, text: T('Eingaben unvollständig'), k: 'eingaben-fehlen' },
  { id: 'E5', art: 'ereignis', x: A, y: 588, text: T('Auftrag gemeldet'), k: 'auftrag-gemeldet' },
  // Spalte B – Zuweisen, Reparatur, Abschluss
  { id: 'F5', art: 'funktion', x: B, y: 70, text: T('Techniker zuweisen'), k: 'techniker-zuweisen' },
  { id: 'E6', art: 'ereignis', x: B, y: 139, text: T('Techniker zugewiesen'), k: 'techniker-zugewiesen' },
  { id: 'F6', art: 'funktion', x: B, y: 208, text: T('Techniker per Chat benachrichtigen'), k: 'techniker-benachrichtigen' },
  { id: 'E7', art: 'ereignis', x: B, y: 277, text: T('Techniker informiert'), k: 'techniker-informiert' },
  { id: 'F7', art: 'funktion', x: B, y: 346, text: T('Reparatur beginnen'), k: 'reparatur-beginnen' },
  { id: 'E8', art: 'ereignis', x: B, y: 415, text: T('Auftrag in Arbeit'), k: 'auftrag-in-arbeit' },
  { id: 'J2', art: 'xor', x: B, y: 474, k: 'zusammen', vereinigung: true },
  { id: 'F8', art: 'funktion', x: B, y: 536, text: T('Störung beheben'), k: 'stoerung-beheben' },
  { id: 'X2', art: 'xor', x: B, y: 598, k: 'ersatzteil-noetig' },
  { id: 'E9b', art: 'ereignis', x: B, y: 657, text: T('Kein (weiteres) Ersatzteil nötig'), k: 'kein-ersatzteil' },
  { id: 'J4', art: 'xor', x: B, y: 716, k: 'zusammen', vereinigung: true },
  { id: 'F15', art: 'funktion', x: B, y: 778, text: T('Auftrag abschließen'), k: 'auftrag-abschliessen' },
  { id: 'E15', art: 'ereignis', x: B, y: 847, text: T('Abschluss abgeschickt'), k: 'abschluss-abgeschickt' },
  { id: 'F16', art: 'funktion', x: B, y: 916, text: T('Abschluss prüfen und speichern'), k: 'abschluss-pruefen' },
  { id: 'X4', art: 'xor', x: B, y: 978, k: 'abschluss-gueltig' },
  { id: 'E16', art: 'ereignis', x: B + 170, y: 978, text: T('Angaben unvollständig'), k: 'angaben-fehlen' },
  { id: 'E17', art: 'ereignis', x: B, y: 1037, text: T('Störung behoben'), k: 'stoerung-behoben', ende: true },
  // Spalte C – Ersatzteil
  { id: 'E9a', art: 'ereignis', x: C, y: 598, text: T('Ersatzteil nötig'), k: 'ersatzteil-ja' },
  { id: 'J3', art: 'xor', x: C, y: 657, k: 'zusammen', vereinigung: true },
  { id: 'F10', art: 'funktion', x: C, y: 719, text: T('Ersatzteil buchen'), k: 'ersatzteil-buchen' },
  { id: 'E10', art: 'ereignis', x: C, y: 788, text: T('Buchung abgeschickt'), k: 'buchung-abgeschickt' },
  { id: 'F11', art: 'funktion', x: C, y: 857, text: T('Lagerbestand im Werk prüfen'), k: 'bestand-pruefen' },
  { id: 'X3', art: 'xor', x: C, y: 919, k: 'bestand-reicht' },
  { id: 'E11a', art: 'ereignis', x: C, y: 978, text: T('Bestand reicht'), k: 'bestand-ja' },
  { id: 'F12', art: 'funktion', x: C, y: 1047, text: T('Teil vom Bestand abbuchen'), k: 'teil-abbuchen' },
  { id: 'E12', art: 'ereignis', x: C, y: 1116, text: T('Teil am Auftrag gebucht'), k: 'teil-gebucht' },
  { id: 'E11b', art: 'ereignis', x: C2, y: 919, text: T('Bestand reicht nicht'), k: 'bestand-nein' },
  { id: 'F13', art: 'funktion', x: C2, y: 988, text: T('Status „wartet auf Teil“, Teil bestellen'), k: 'teil-bestellen' },
  { id: 'E13', art: 'ereignis', x: C2, y: 1057, text: T('Teil bestellt'), k: 'teil-bestellt' },
  { id: 'F14', art: 'funktion', x: C2, y: 1126, text: T('Lieferung buchen'), k: 'lieferung-buchen' },
  { id: 'E14', art: 'ereignis', x: C2, y: 1195, text: T('Teil im Lager'), k: 'teil-im-lager' },
];

// Neben den Funktionen: wer (Organisationseinheit bzw. PitStop 01 als Anwendungssystem) und welche Daten
const ORG = { produktion: T('Produktion'), schicht: T('Schichtleitung'), instand: T('Instandhaltung'), system: T('PitStop 01') };
const EPK_SEITE = [
  ['F1', 'org', ORG.produktion, 'l'], ['F1', 'info', T('Maschine, Gebäude, Werk'), 'r', 'lesen'],
  ['F2', 'org', ORG.produktion, 'l'],
  ['F3', 'system', ORG.system, 'l'], ['F3', 'info', T('Meldung, Auftrag, Verlauf, Fotos'), 'r', 'schreiben'],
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
  ['E1', 'F1'], ['F1', 'E2'], ['E2', 'J1'], ['J1', 'F2'], ['F2', 'E3'], ['E3', 'F3'], ['F3', 'X1'],
  ['X1', 'E5'], ['X1', 'E4', 'r', 'l'],
  ['E4', 'J1', 'r', 'r', [[A + 276, 529], [A + 276, 267]]],                       // korrigieren → erneut absenden
  ['E5', 'F5', 'u', 'o', [[A, 631], [572, 631], [572, 24], [B, 24]]],              // weiter oben in Spalte B
  // Spalte B
  ['F5', 'E6'], ['E6', 'F6'], ['F6', 'E7'], ['E7', 'F7'], ['F7', 'E8'], ['E8', 'J2'], ['J2', 'F8'], ['F8', 'X2'],
  ['X2', 'E9b'], ['X2', 'E9a', 'r', 'l'],
  ['E9b', 'J4'], ['J4', 'F15'], ['F15', 'E15'], ['E15', 'F16'], ['F16', 'X4'],
  ['X4', 'E17'], ['X4', 'E16', 'r', 'l'],
  ['E16', 'J4', 'r', 'r', [[1140, 978], [1140, 716]]],                             // Angaben ergänzen
  // Spalte C
  ['E9a', 'J3'], ['J3', 'F10'], ['F10', 'E10'], ['E10', 'F11'], ['F11', 'X3'],
  ['X3', 'E11a'], ['X3', 'E11b', 'r', 'l'],
  ['E11a', 'F12'], ['F12', 'E12'],
  ['E12', 'J2', 'l', 'l', [[606, 1116], [606, 474]]],                              // zurück zur Reparatur
  ['E11b', 'F13'], ['F13', 'E13'], ['E13', 'F14'], ['F14', 'E14'],
  ['E14', 'J3', 'r', 'r', [[2040, 1195], [2040, 657]]],                            // Teil erneut buchen
];

function epkBauen() {
  const nachId = Object.fromEntries(EPK_HAUPT.map((k) => [k.id, k]));
  const neben = EPK_SEITE.map(([fid, art, text, lage, fluss]) => seitlich(nachId[fid], art, text, lage, fluss));
  const knoten = [...EPK_HAUPT, ...neben.map((n) => n.knoten)];
  return {
    id: 'epk',
    breite: 2080, hoehe: 1250,
    knoten,
    kanten: [...kantenAus(EPK_HAUPT, EPK_KANTEN), ...neben.map((n) => n.kante)],
    // Reihenfolge für „Weiter“: Hauptweg, dann die Zweige (Zusammenführungen ausgelassen)
    reihenfolge: ['E1', 'F1', 'E2', 'F2', 'E3', 'F3', 'X1', 'E4', 'E5', 'F5', 'E6', 'F6', 'E7', 'F7', 'E8', 'F8', 'X2',
      'E9a', 'F10', 'E10', 'F11', 'X3', 'E11a', 'F12', 'E12', 'E11b', 'F13', 'E13', 'F14', 'E14',
      'E9b', 'F15', 'E15', 'F16', 'X4', 'E16', 'E17'],
    // Freie Flächen für Legende und Beteiligte
    legende: { x: 40, y: 720 },
    beteiligte: { x: 1200, y: 40, breite: 860 },
  };
}

/* =====================================================================
 * BPMN 2.0 – Pool „Werk“ mit Bahnen je Rolle, Lieferant als zugeklappter Pool
 * ================================================================== */
const BAHNEN = [
  { id: 'produktion', text: T('Produktion'), y0: 20, y1: 150 },
  { id: 'schicht', text: T('Schichtleitung'), y0: 150, y1: 270 },
  { id: 'instand', text: T('Instandhaltung'), y0: 270, y1: 510 },
  { id: 'system', text: T('PitStop 01 (System)'), y0: 510, y1: 650 },
];

const BPMN_KNOTEN = [
  { id: 'S1', art: 'start', x: 115, y: 85, text: T('Störung bemerkt'), k: 'stoerung-bemerkt', beschriftung: 'u' },
  { id: 'T1', art: 'aufgabe', typ: 'benutzer', x: 235, y: 85, text: T('Maschine auswählen'), k: 'maschine-waehlen' },
  { id: 'T2', art: 'aufgabe', typ: 'benutzer', x: 395, y: 85, text: T('Störung beschreiben und absenden'), k: 'stoerung-beschreiben' },
  { id: 'T3', art: 'aufgabe', typ: 'service', x: 555, y: 580, text: T('Eingaben prüfen'), k: 'eingaben-pruefen' },
  { id: 'G1', art: 'gateway', x: 680, y: 580, text: T('Eingaben gültig?'), k: 'eingaben-gueltig', beschriftung: 'u' },
  { id: 'T4', art: 'aufgabe', typ: 'service', x: 805, y: 580, text: T('Meldung und Auftrag speichern'), k: 'meldung-speichern' },
  { id: 'T5', art: 'aufgabe', typ: 'benutzer', x: 950, y: 210, text: T('Techniker zuweisen'), k: 'techniker-zuweisen' },
  { id: 'T6', art: 'aufgabe', typ: 'senden', x: 1095, y: 580, text: T('Zuweisung speichern, Chat an Techniker'), k: 'zuweisung-speichern' },
  { id: 'T7', art: 'aufgabe', typ: 'benutzer', x: 1240, y: 330, text: T('Reparatur beginnen'), k: 'reparatur-beginnen' },
  { id: 'G2', art: 'gateway', x: 1355, y: 330, k: 'zusammen', vereinigung: true },
  { id: 'T8', art: 'aufgabe', typ: 'benutzer', x: 1470, y: 330, text: T('Störung beheben, Checkliste abhaken'), k: 'stoerung-beheben' },
  { id: 'G3', art: 'gateway', x: 1595, y: 330, text: T('Ersatzteil nötig?'), k: 'ersatzteil-noetig', beschriftung: 'o' },
  { id: 'T9', art: 'aufgabe', typ: 'benutzer', x: 1595, y: 450, text: T('Ersatzteil buchen'), k: 'ersatzteil-buchen' },
  { id: 'G4', art: 'gateway', x: 1595, y: 580, text: T('Bestand reicht?'), k: 'bestand-reicht', beschriftung: 'u' },
  { id: 'T10', art: 'aufgabe', typ: 'service', x: 1460, y: 580, text: T('Teil vom Bestand abbuchen'), k: 'teil-abbuchen' },
  { id: 'T11', art: 'aufgabe', typ: 'service', x: 1730, y: 580, text: T('Status „wartet auf Teil“, Teil bestellen'), k: 'teil-bestellen' },
  { id: 'C1', art: 'zwischen', x: 1830, y: 450, text: T('Lieferung eingetroffen'), k: 'lieferung-eingetroffen', beschriftung: 'o' },
  { id: 'T13', art: 'aufgabe', typ: 'benutzer', x: 1945, y: 450, text: T('Lieferung buchen'), k: 'lieferung-buchen' },
  { id: 'T12', art: 'aufgabe', typ: 'benutzer', x: 2085, y: 330, text: T('Auftrag abschließen'), k: 'auftrag-abschliessen' },
  { id: 'T14', art: 'aufgabe', typ: 'service', x: 2085, y: 580, text: T('Abschluss prüfen und speichern'), k: 'abschluss-pruefen' },
  { id: 'G6', art: 'gateway', x: 2205, y: 580, text: T('Angaben vollständig?'), k: 'abschluss-gueltig', beschriftung: 'u' },
  { id: 'END', art: 'ende', x: 2290, y: 580, text: T('Störung behoben'), k: 'stoerung-behoben', beschriftung: 'u' },
];

const JA = T('ja'), NEIN = T('nein');
const BPMN_KANTEN = [
  ['S1', 'T1', 'r', 'l'], ['T1', 'T2', 'r', 'l'],
  ['T2', 'T3', 'u', 'l', [[395, 580]]],
  ['T3', 'G1', 'r', 'l'],
  ['G1', 'T4', 'r', 'l', [], { text: JA, x: 708, y: 570 }],
  ['G1', 'T2', 'o', 'r', [[680, 85]], { text: NEIN, x: 688, y: 540 }],
  ['T4', 'T5', 'o', 'l', [[805, 210]]],
  ['T5', 'T6', 'r', 'o', [[1095, 210]]],
  ['T6', 'T7', 'r', 'u', [[1240, 580]]],
  ['T7', 'G2', 'r', 'l'], ['G2', 'T8', 'r', 'l'], ['T8', 'G3', 'r', 'l'],
  ['G3', 'T12', 'r', 'l', [], { text: NEIN, x: 1623, y: 320 }],
  ['G3', 'T9', 'u', 'o', [], { text: JA, x: 1603, y: 374 }],
  ['T9', 'G4', 'u', 'o'],
  ['G4', 'T10', 'l', 'r', [], { text: JA, x: 1554, y: 570 }],
  ['G4', 'T11', 'r', 'l', [], { text: NEIN, x: 1623, y: 570 }],
  ['T10', 'G2', 'l', 'u', [[1355, 580]]],
  ['T11', 'C1', 'o', 'l', [[1730, 450]]],
  ['C1', 'T13', 'r', 'l'],
  ['T13', 'T9', 'o', 'o+30', [[1945, 390], [1625, 390]]],
  ['T12', 'T14', 'u', 'o'],
  ['T14', 'G6', 'r', 'l'],
  ['G6', 'END', 'r', 'l', [], { text: JA, x: 2233, y: 570 }],
  ['G6', 'T12', 'o', 'r', [[2205, 330]], { text: NEIN, x: 2213, y: 540 }],
];

function bpmnBauen() {
  const flaeche = { x0: 20, x1: 2340 };
  const lieferant = { id: 'LIEF', art: 'pool', x0: 20, x1: 2340, y0: 690, y1: 750, text: T('Lieferant (außerhalb der App)'), k: 'lieferant' };
  const nachId = Object.fromEntries(BPMN_KNOTEN.map((k) => [k.id, k]));
  const kanten = BPMN_KANTEN.map(([von, nach, vs, ns, ueber = [], beschriftung]) => ({
    von, nach, art: 'fluss',
    punkte: [rand(nachId[von], vs), ...ueber, rand(nachId[nach], ns)],
    ...(beschriftung ? { beschriftung } : {}),
  }));
  // Nachrichtenflüsse zum bzw. vom Lieferanten (gestrichelt, über die Poolgrenze)
  kanten.push(
    { von: 'T11', nach: 'LIEF', art: 'nachricht', punkte: [[1712, 611], [1712, 690]], beschriftung: { text: T('Bestellung'), x: 1702, y: 672, anker: 'end' } },
    { von: 'LIEF', nach: 'C1', art: 'nachricht', punkte: [[1830, 690], [1830, 467]], beschriftung: { text: T('Lieferung'), x: 1840, y: 672, anker: 'start' } },
  );
  return {
    id: 'bpmn',
    breite: 2360, hoehe: 840,
    pool: { ...flaeche, y0: 20, y1: 650, text: T('Störungsbehebung im Werk') },
    bahnen: BAHNEN,
    lieferant,
    knoten: BPMN_KNOTEN,
    kanten,
    // Anmerkung an „Techniker zuweisen“
    anmerkungen: [{ zu: 'T5', x: 1130, y: 168, text: T('oder Instandhaltung selbst: „Mir zuweisen“'), von: [1020, 188] }],
    reihenfolge: ['S1', 'T1', 'T2', 'T3', 'G1', 'T4', 'T5', 'T6', 'T7', 'T8', 'G3', 'T9', 'G4', 'T10', 'T11', 'LIEF', 'C1', 'T13',
      'T12', 'T14', 'G6', 'END'],
    legende: { x: 40, y: 790 },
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
