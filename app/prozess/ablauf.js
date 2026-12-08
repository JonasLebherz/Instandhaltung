/**
 * app/prozess/ablauf.js – Szenen der Ablauf-Animation („Ablauf“ auf der Seite Prozessmodelle)
 *
 * Der Störungsprozess als kleiner Film in 14 Szenen: Maschine fällt aus → Maschine erfassen
 * (Webseite oder QR-Code) → beschreiben → prüfen → speichern → Techniker vorschlagen (Schichtplan)
 * → zuweisen → Chat → Reparatur
 * beginnen → beheben → Teil buchen → ggf. bestellen → abschließen → behoben.
 *
 * Jede Szene nennt die Elemente aus EPK und BPMN (IDs aus modelle.js), die sie zeigt – in der
 * Reihenfolge, in der sie rechts neben der Animation nacheinander hervorgehoben werden.
 * Zusammen decken die Szenen jedes Element der Reihenfolge beider Modelle ab (im Test geprüft).
 *   id      Schlüssel der Szene, zugleich Name der Zeichnung in AblaufSzenen.js
 *   titel   kurzer Titel, text = was passiert (ein bis zwei Sätze)
 *   rollen  wer handelt (wie INHALT in modelle.js)
 *   daten   Tabellen, die in der Szene gelesen oder geschrieben werden
 *   epk, bpmn  Elemente der Modelle
 *   dauer   Länge der Szene in Millisekunden (die Animationen rechnen in Bruchteilen davon)
 * Ändert sich der Ablauf im Code, hier und in modelle.js mitziehen.
 */
import { T } from '@/lib/sprache';

export const SZENEN = [
  {
    id: 'stoerung', dauer: 6000,
    titel: T('Maschine fällt aus'),
    text: T('An einer Maschine tritt eine Störung auf. Die Produktion bemerkt sie am Arbeitsplatz oder direkt an der Maschine.'),
    rollen: ['Produktion'], daten: [],
    epk: ['E1', 'E1q'], bpmn: ['S1'],
  },
  {
    id: 'erfassen', dauer: 9000,
    titel: T('Maschine erfassen'),
    text: T('Zwei Wege führen zur Meldung: auf der Webseite die Maschine auf der Karte anklicken – oder den QR-Code an der Maschine mit dem Handy scannen. Beide enden bei derselben ausgewählten Maschine.'),
    rollen: ['Produktion'], daten: ['standort', 'gebaeude', 'maschine'],
    epk: ['F1', 'F1q', 'J0', 'E2'], bpmn: ['G0', 'T1', 'T1q', 'G0b'],
  },
  {
    id: 'beschreiben', dauer: 7000,
    titel: T('Störung beschreiben'),
    text: T('Im Formular stehen Beschreibung, Ursache und Priorität (per Ampel), auf Wunsch bis zu drei Fotos. Dann wird die Meldung abgeschickt.'),
    rollen: ['Produktion'], daten: [],
    epk: ['J1', 'F2', 'E3'], bpmn: ['T2'],
  },
  {
    id: 'pruefen', dauer: 6500,
    titel: T('Eingaben prüfen'),
    text: T('PitStop 01 prüft die Meldung auf dem Server. Fehlt etwas, erscheint das Formular mit Hinweisen am Feld und den bisherigen Eingaben.'),
    rollen: ['System'], daten: ['maschine'],
    epk: ['F3', 'X1', 'E4'], bpmn: ['T3', 'G1'],
  },
  {
    id: 'speichern', dauer: 7500,
    titel: T('In der Datenbank speichern'),
    text: T('In einer Transaktion entstehen Störmeldung, Wartungsauftrag mit Status „gemeldet“, der erste Verlaufseintrag und die Fotos. Die Störung erscheint sofort auf der Karte.'),
    rollen: ['System'], daten: ['stoermeldung', 'wartungsauftrag', 'auftrag_verlauf', 'stoermeldung_foto'],
    epk: ['E5'], bpmn: ['T4'],
  },
  {
    id: 'vorschlagen', dauer: 8000,
    titel: T('Techniker vorschlagen'),
    text: T('PitStop 01 liest den Schichtplan des Werks (Ortszeit) und sortiert die Techniker: zuerst wer gerade Dienst hat, dann wessen Qualifikation zur Ursache passt, dann wer weniger offene Aufträge hat. Der Erste wird empfohlen.'),
    rollen: ['System'], daten: ['schichtplan', 'techniker', 'wartungsauftrag'],
    epk: ['F4', 'E5v'], bpmn: ['T4v'],
  },
  {
    id: 'zuweisen', dauer: 7000,
    titel: T('Techniker zuweisen'),
    text: T('Die Schichtleitung sieht unter „Aufträge“ die Liste „Nicht zugewiesen“ und weist die Empfehlung mit einem Klick zu – oder wählt unter „Andere …“ einen anderen Techniker. Die Instandhaltung kann mit „Mir zuweisen“ selbst übernehmen. Status: „zugewiesen“.'),
    rollen: ['Schichtleitung', 'Instandhaltung'], daten: ['techniker', 'wartungsauftrag', 'auftrag_verlauf'],
    epk: ['F5', 'E6'], bpmn: ['T5'],
  },
  {
    id: 'chat', dauer: 6000,
    titel: T('Techniker benachrichtigen'),
    text: T('Beim Zuweisen schreibt PitStop 01 dem Techniker automatisch eine Chat-Nachricht mit Link zum Auftrag.'),
    rollen: ['System'], daten: ['nachricht'],
    epk: ['F6', 'E7'], bpmn: ['T6'],
  },
  {
    id: 'beginnen', dauer: 6000,
    titel: T('Reparatur beginnen'),
    text: T('Der Techniker geht zur Maschine und setzt den Auftrag auf „in Arbeit“. Der Arbeitsbeginn wird gespeichert – daraus entsteht später die Reaktionszeit.'),
    rollen: ['Instandhaltung'], daten: ['wartungsauftrag', 'auftrag_verlauf'],
    epk: ['F7', 'E8'], bpmn: ['T7'],
  },
  {
    id: 'beheben', dauer: 7000,
    titel: T('Störung beheben'),
    text: T('Der Techniker repariert und hakt die Checkliste des Maschinentyps ab. Dann die Frage: Wird ein Ersatzteil gebraucht?'),
    rollen: ['Instandhaltung'], daten: ['wartungsauftrag'],
    epk: ['J2', 'F8', 'X2'], bpmn: ['G2', 'T8', 'G3'],
  },
  {
    id: 'teil', dauer: 9000,
    titel: T('Ersatzteil buchen'),
    text: T('Das Teil kommt aus dem Lager des Werks der Maschine. Reicht der Bestand, bucht PitStop 01 es vom Bestand ab und am Auftrag ein.'),
    rollen: ['Instandhaltung', 'System'], daten: ['lagerbestand', 'auftrag_ersatzteil', 'auftrag_verlauf'],
    epk: ['E9a', 'J3', 'F10', 'E10', 'F11', 'X3', 'E11a', 'F12', 'E12'], bpmn: ['T9', 'G4', 'T10'],
  },
  {
    id: 'bestellen', dauer: 9500,
    titel: T('Teil fehlt: bestellen'),
    text: T('Reicht der Bestand nicht, wird nichts abgebucht: Der Auftrag wartet auf das Teil, eine Bestellung entsteht. Kommt die Lieferung, wird sie im Lager gebucht – danach geht die Buchung erneut.'),
    rollen: ['System', 'Lieferant', 'Instandhaltung'], daten: ['bestellung', 'wartungsauftrag', 'lagerbestand'],
    epk: ['E11b', 'F13', 'E13', 'E13b', 'A1', 'F14', 'E14'], bpmn: ['T11', 'LIEF', 'C1', 'T13'],
  },
  {
    id: 'abschliessen', dauer: 7500,
    titel: T('Auftrag abschließen'),
    text: T('Ist kein weiteres Teil nötig, trägt der Techniker die Maßnahme ein und setzt „erledigt“. PitStop 01 prüft die Angaben und speichert die Endzeit.'),
    rollen: ['Instandhaltung', 'System'], daten: ['wartungsauftrag', 'auftrag_verlauf'],
    epk: ['E9b', 'J4', 'F15', 'E15', 'F16', 'X4', 'E16'], bpmn: ['T12', 'T14', 'G6'],
  },
  {
    id: 'behoben', dauer: 7000,
    titel: T('Maschine läuft wieder'),
    text: T('Ohne offenen Auftrag springt die Ampel auf Grün. Die Kennzahlen (MTTR, Ausfallzeit, Verfügbarkeit) rechnen die Views beim nächsten Lesen neu.'),
    rollen: ['System'], daten: ['v_mttr_maschine', 'v_ausfallzeit_maschine', 'v_kennzahlen_standort'],
    epk: ['E17'], bpmn: ['END'],
  },
];

/** Szene, die ein Element eines Modells zeigt (für Klicks in die kleine Modellansicht) */
export function szeneVon(modell, id) {
  return SZENEN.findIndex((s) => s[modell].includes(id));
}
