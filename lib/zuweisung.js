/**
 * lib/zuweisung.js – Empfehlung beim Zuweisen eines Auftrags
 *
 * Wer soll die Störung übernehmen? Gesucht wird unter den Technikern des Werks der Maschine,
 * anhand des Schichtplans (Tabelle schichtplan, Ortszeit des Werks):
 *   1. wer gerade Dienst hat – sonst wer als Nächstes eine Schicht beginnt
 *   2. wessen Qualifikation zur Ursache passt (z. B. Elektrischer Fehler → Elektroniker/in)
 *   3. wer weniger offene Aufträge hat
 * Der Erste der Rangfolge ist die Empfehlung. Reine Rechnung ohne Datenbank: Die Seiten laden
 * Techniker, offene Aufträge und Schichtplan (Tage um heute) und rufen dann rangfolge() auf.
 *
 * Schichtzeiten wie in der Statistik: Früh 6–14, Spät 14–22, Nacht 22–6 Uhr. Eine Nachtschicht
 * gehört zum Tag, an dem sie beginnt (Plan-Eintrag Montag Nacht = Montag 22 Uhr bis Dienstag 6 Uhr).
 */
import { zeitzone } from '@/lib/karten/ortszeit';
import { T } from '@/lib/sprache';

/** Beginn und Ende je Schicht in Stunden ab Mitternacht des Plantags */
export const SCHICHT_ZEITEN = {
  'Frühschicht': [6, 14],
  'Spätschicht': [14, 22],
  'Nachtschicht': [22, 30],
};

/** Welche Qualifikation passt zu welcher Ursache (Teil des Namens genügt) */
const PASSEND = {
  'Elektrischer Fehler': ['Elektroniker'],
  'Steuerung/Software': ['Automatisierung'],
  'Hydraulik/Pneumatik': ['Mechatroniker', 'Industriemechaniker'],
  'Mechanischer Defekt': ['Industriemechaniker', 'Mechatroniker'],
  'Verschleiß': ['Industriemechaniker', 'Mechatroniker'],
};

export const passtZu = (qualifikation, ursache) =>
  (PASSEND[ursache] ?? []).some((teil) => String(qualifikation).includes(teil));

/** Heute (JJJJ-MM-TT) und Uhrzeit in Stunden (z. B. 14,5) am Standort */
export function ortsTag(standort, jetzt = new Date()) {
  const teile = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: zeitzone(standort), year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(jetzt).map((x) => [x.type, x.value]));
  return { datum: `${teile.year}-${teile.month}-${teile.day}`, stunde: Number(teile.hour) + Number(teile.minute) / 60 };
}

/** Tage zwischen zwei Daten im Format JJJJ-MM-TT */
const tageZwischen = (von, bis) => Math.round((Date.parse(`${bis}T00:00:00Z`) - Date.parse(`${von}T00:00:00Z`)) / 86400000);

/**
 * Zustand eines Technikers jetzt:
 *   { art: 'dienst', schicht, bis }            hat gerade Dienst, bis = Stunde des Schichtendes (z. B. 14 oder 30)
 *   { art: 'spaeter', schicht, tage, ab }      nächste Schicht in „tage“ Tagen um „ab“ Uhr
 *   { art: 'frei' }                           in den geladenen Tagen keine Schicht
 * plan: [{ datum: 'JJJJ-MM-TT', schicht }]
 */
export function zustandJetzt(plan, heute) {
  let naechste = null;
  for (const eintrag of plan ?? []) {
    const [beginn, ende] = SCHICHT_ZEITEN[eintrag.schicht] ?? [];
    if (beginn === undefined) continue;
    const versatz = tageZwischen(heute.datum, eintrag.datum) * 24;   // Stunden ab heute 0 Uhr
    if (heute.stunde >= versatz + beginn && heute.stunde < versatz + ende) {
      return { art: 'dienst', schicht: eintrag.schicht, bis: ende };
    }
    if (versatz + beginn > heute.stunde && (!naechste || versatz + beginn < naechste.start)) {
      naechste = { start: versatz + beginn, schicht: eintrag.schicht, tage: Math.floor((versatz + beginn) / 24), ab: beginn % 24 };
    }
  }
  return naechste ? { art: 'spaeter', schicht: naechste.schicht, tage: naechste.tage, ab: naechste.ab, start: naechste.start } : { art: 'frei' };
}

/**
 * Techniker des Werks in der Reihenfolge der Empfehlung (Erster = empfohlen).
 * techniker: [{ id, name, qualifikation, offene, plan }], ursache: Ursache der Störung
 * Rückgabe: dieselben Objekte mit zustand und passt
 */
export function rangfolge(techniker, standort, ursache, jetzt = new Date()) {
  const heute = ortsTag(standort, jetzt);
  const stufe = (z) => (z.art === 'dienst' ? 0 : z.art === 'spaeter' ? 1 : 2);
  return techniker
    .map((x) => ({ ...x, zustand: zustandJetzt(x.plan, heute), passt: passtZu(x.qualifikation, ursache) }))
    .sort((a, b) => stufe(a.zustand) - stufe(b.zustand)
      // Später: wer früher beginnt (gleicher Beginn → weiter nach Qualifikation und Auslastung)
      || (a.zustand.art === 'spaeter' ? a.zustand.start - b.zustand.start : 0)
      || Number(b.passt) - Number(a.passt)
      || (a.offene ?? 0) - (b.offene ?? 0)
      || a.name.localeCompare(b.name));
}

const uhr = (stunde) => `${String(stunde % 24).padStart(2, '0')}:00`;

/** Kurzer Text zum Zustand, z. B. „Im Dienst bis 14:00“, „Morgen ab 06:00“, „Frei“ */
export function zustandText(zustand, t) {
  if (zustand.art === 'dienst') return t('Im Dienst bis {zeit}', { zeit: uhr(zustand.bis) });
  if (zustand.art === 'frei') return t('Frei|Schicht');
  if (zustand.tage === 0) return t('Heute ab {zeit}', { zeit: uhr(zustand.ab) });
  if (zustand.tage === 1) return t('Morgen ab {zeit}', { zeit: uhr(zustand.ab) });
  return t('In {n} Tagen ab {zeit}', { n: zustand.tage, zeit: uhr(zustand.ab) });
}

/** Begründung der Empfehlung, z. B. „Im Dienst bis 14:00 · passt zu Elektrischer Fehler · 1 offener Auftrag“ */
export function begruendung(x, ursache, t) {
  return [
    zustandText(x.zustand, t),
    x.passt ? t('passt zu {ursache}', { ursache: t(ursache) }) : null,
    x.offene === 1 ? t('1 offener Auftrag') : t('{n} offene Aufträge', { n: x.offene ?? 0 }),
  ].filter(Boolean).join(' · ');
}

/** Zustände für Abzeichen/Filter (Texte für die Übersetzungsprüfung markiert) */
export const ZUSTAENDE = { dienst: T('Im Dienst'), spaeter: T('Später'), frei: T('Frei|Schicht') };
