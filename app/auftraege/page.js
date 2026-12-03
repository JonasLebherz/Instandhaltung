/**
 * app/auftraege/page.js – Auftragsübersicht
 *
 * Listet alle Störmeldungen mit ihrem Wartungsauftrag auf.
 * Filter über die Adresse (damit gefilterte Ansichten als Link teilbar sind):
 *   ?status=     ein Auftragsstatus oder "offen" (= alle außer "erledigt")
 *   ?standort=   ID eines Standorts (Werks)
 *   ?maschine=   ID einer Maschine
 *   ?prioritaet= niedrig / mittel / hoch
 *   ?suche=      Text, der in der Beschreibung vorkommt
 *   ?anzahl=     wie viele Zeilen gezeigt werden (Standard 50, „Weitere anzeigen“ erhöht um 50)
 *
 * Es werden nicht alle (über 1.000) Meldungen auf einmal geladen: Die Seite bliebe sonst lang und langsam.
 * COUNT(*) OVER () liefert trotzdem die Gesamtzahl für die Überschrift.
 *
 * Oben die Karte „Nicht zugewiesen“ (NichtZugewiesen.js): Aufträge ohne Techniker mit der
 * empfohlenen Person aus dem Schichtplan (lib/zuweisung.js). Nicht für die Rolle Produktion;
 * mit gewählter Person nur ihr Werk, sonst gilt die Ansicht aus dem Konto.
 */
import Link from 'next/link';
import Auswahl from '@/components/Auswahl';
import { sql } from '@/lib/db';
import { idAus } from '@/lib/eingabe';
import { benutzerPflicht } from '@/lib/auth';
import { ansichtAusCookie, ansichtBedingung } from '@/lib/ansicht';
import { STATUS_WERTE, PRIORITAET_WERTE } from '@/lib/konstanten';
import { datumZeit, zahl } from '@/lib/format';
import { StatusPill, PrioritaetPill } from '@/components/Pills';
import { uebersetzer, seitentitel } from '@/lib/sprache/server';
import { gross } from '@/lib/sprache';
import { aktuellePerson, darfBearbeiten } from '@/lib/person';
import { technikerMitPlan } from '@/lib/zuweisungDaten';
import { rangfolge } from '@/lib/zuweisung';
import NichtZugewiesen from './NichtZugewiesen';

export const dynamic = 'force-dynamic';
export const generateMetadata = () => seitentitel('Aufträge');

const SCHRITT = 50;   // so viele Zeilen je „Weitere anzeigen“

export default async function AuftraegeSeite({ searchParams }) {
  await benutzerPflicht();
  const t = await uebersetzer();
  const parameter = await searchParams;

  /* ---------- Filterwerte prüfen: ungültige Werte werden ignoriert ---------- */
  const filter = {
    status: String(parameter?.status ?? ''),
    standort: String(parameter?.standort ?? ''),
    maschine: String(parameter?.maschine ?? ''),
    prioritaet: String(parameter?.prioritaet ?? ''),
    suche: String(parameter?.suche ?? '').trim().slice(0, 100),
  };
  if (filter.status !== 'offen' && !STATUS_WERTE.includes(filter.status)) filter.status = '';
  // Nur echte Nummern (lib/eingabe.js) – sonst gäbe eine zu lange Ziffernfolge einen Datenbankfehler
  if (!idAus(filter.standort)) filter.standort = '';
  if (!idAus(filter.maschine)) filter.maschine = '';
  if (!PRIORITAET_WERTE.includes(filter.prioritaet)) filter.prioritaet = '';
  // Anzahl der Zeilen: ganze Vielfache von 50, höchstens 2.000
  const anzahl = Math.min(2000, Math.max(SCHRITT, Math.ceil((Number(parameter?.anzahl) || SCHRITT) / SCHRITT) * SCHRITT));

  /* ---------- Abfrage aus Bausteinen zusammensetzen ----------
   * Jeder Filter fügt eine Bedingung hinzu. Die Werte werden – wie immer –
   * getrennt als Parameter übergeben, nie in den SQL-Text geschrieben.
   * "sql`TRUE`" ist der neutrale Baustein, wenn ein Filter nicht gesetzt ist.
   */
  const bedingungStatus = filter.status === 'offen' ? sql`w.status <> 'erledigt'`
    : filter.status ? sql`w.status = ${filter.status}` : sql`TRUE`;
  // Ohne eigenen Standort-Filter gilt die Ansicht aus dem Konto (Land/Werk, Standard: alle)
  const ansicht = ansichtBedingung(await ansichtAusCookie());
  const bedingungStandort = filter.standort ? sql`g.standort_id = ${Number(filter.standort)}` : ansicht;
  const bedingungMaschine = filter.maschine ? sql`s.maschine_id = ${Number(filter.maschine)}` : sql`TRUE`;
  const bedingungPrio = filter.prioritaet ? sql`s.prioritaet = ${filter.prioritaet}` : sql`TRUE`;
  // ILIKE = Groß-/Kleinschreibung egal; % und _ aus der Eingabe werden als normale Zeichen behandelt
  const suchmuster = `%${filter.suche.replace(/[\\%_]/g, (z) => `\\${z}`)}%`;
  const bedingungSuche = filter.suche ? sql`s.beschreibung ILIKE ${suchmuster}` : sql`TRUE`;

  // Person vorab (eine Abfrage), damit unten höchstens 4 Abfragen gleichzeitig laufen
  const person = await aktuellePerson();
  const zuweisen = darfBearbeiten(person);
  // „Nicht zugewiesen“: mit Person nur ihr Werk, sonst die Ansicht aus dem Konto
  const bedingungZuweisen = person?.standort_id ? sql`g.standort_id = ${person.standort_id}` : ansicht;

  const [standorte, maschinen, auftraege, ohneTechniker] = await Promise.all([
    sql`SELECT id, name FROM standort ORDER BY name`,
    // Maschinen für die Auswahl – gruppiert nach Standort (siehe <optgroup> unten)
    sql`
      SELECT m.id, m.bezeichnung, m.anlagennummer, st.id AS standort_id, st.name AS standort
      FROM maschine m JOIN gebaeude g ON g.id = m.gebaeude_id JOIN standort st ON st.id = g.standort_id
      ${filter.standort ? sql`WHERE st.id = ${Number(filter.standort)}` : sql``}
      ORDER BY st.name, m.anlagennummer`,
    sql`
      SELECT w.id AS auftrag_id, w.status,
             s.id AS meldung_id, s.zeitpunkt, s.beschreibung, s.ursache_kategorie, s.prioritaet,
             m.bezeichnung AS maschine, m.anlagennummer, st.stadt, g.kuerzel AS gebaeude, t.name AS techniker,
             COUNT(*) OVER ()::int AS gesamt
      FROM stoermeldung s
      JOIN wartungsauftrag w ON w.stoermeldung_id = s.id
      JOIN maschine m        ON m.id = s.maschine_id
      JOIN gebaeude g        ON g.id = m.gebaeude_id
      JOIN standort st       ON st.id = g.standort_id
      LEFT JOIN techniker t  ON t.id = w.techniker_id
      WHERE ${bedingungStatus} AND ${bedingungStandort} AND ${bedingungMaschine} AND ${bedingungPrio} AND ${bedingungSuche}
      ORDER BY s.zeitpunkt DESC
      LIMIT ${anzahl}`,
    // Noch nicht zugewiesene Aufträge (neueste zuerst, höchstens 20)
    zuweisen ? sql`
      SELECT w.id AS auftrag_id, s.zeitpunkt, s.beschreibung, s.ursache_kategorie::text AS ursache, s.prioritaet,
             m.bezeichnung AS maschine, m.anlagennummer, g.kuerzel AS gebaeude,
             st.id AS standort_id, st.stadt, st.land_kuerzel AS land
      FROM wartungsauftrag w
      JOIN stoermeldung s ON s.id = w.stoermeldung_id
      JOIN maschine m     ON m.id = s.maschine_id
      JOIN gebaeude g     ON g.id = m.gebaeude_id
      JOIN standort st    ON st.id = g.standort_id
      WHERE w.status = 'gemeldet' AND w.techniker_id IS NULL AND ${bedingungZuweisen}
      ORDER BY s.prioritaet DESC, s.zeitpunkt DESC
      LIMIT 20` : [],
  ]);

  // Empfehlung je Auftrag: Techniker des Werks mit Schichtplan, in Rangfolge (Erster = empfohlen)
  const techniker = await technikerMitPlan([...new Set(ohneTechniker.map((a) => a.standort_id))]);
  const jetzt = new Date();
  const nichtZugewiesen = ohneTechniker.map((a) => ({
    ...a,
    techniker: rangfolge(techniker.filter((x) => x.standort_id === a.standort_id), a, a.ursache, jetzt),
  }));
  const gesamt = auftraege[0]?.gesamt ?? 0;
  // Adresse für „Weitere anzeigen“: dieselben Filter, 50 Zeilen mehr
  const weiter = new URLSearchParams(Object.entries(filter).filter(([, wert]) => wert !== ''));
  weiter.set('anzahl', String(anzahl + SCHRITT));

  const filterAktiv = Object.values(filter).some((wert) => wert !== '');

  // Maschinen nach Standort gruppieren: { 'Werk Hamburg': [ … ], … }
  const maschinenNachStandort = {};
  maschinen.forEach((m) => { (maschinenNachStandort[m.standort] ??= []).push(m); });

  return (
    <>
      <div className="seitenkopf d-flex justify-content-between align-items-end flex-wrap gap-3">
        <div>
          <h1>{t('Aufträge')}</h1>
          <p>{gesamt === 1 ? t('1 Meldung') : t('{n} Meldungen', { n: zahl(gesamt, 0, t.sprache) })}{filterAktiv ? ` ${t('(gefiltert)')}` : ''}</p>
        </div>
        <Link href="/melden" className="btn btn-primary"><i className="bi bi-plus-lg" aria-hidden="true" /> {t('Neue Störung melden')}</Link>
      </div>

      {nichtZugewiesen.length > 0 && <NichtZugewiesen auftraege={nichtZugewiesen} zurueck="/auftraege" />}

      {/* Filterleiste: ein normales GET-Formular – funktioniert auch ohne JavaScript */}
      <form method="get" className="karte" style={{ '--i': 1 }}>
        <div className="filterleiste">
          <div style={{ flexBasis: 240 }}>
            <label htmlFor="f-suche" className="form-label">{t('Suche')}</label>
            <input id="f-suche" name="suche" type="search" className="form-control" defaultValue={filter.suche}
                   placeholder={t('in der Beschreibung …')} />
          </div>
          <div>
            <label htmlFor="f-status" className="form-label">{t('Status')}</label>
            <Auswahl id="f-status" name="status" standard={filter.status}
                     optionen={[{ wert: '', text: t('Alle') }, { wert: 'offen', text: t('Alle offenen') },
                       ...STATUS_WERTE.map((s) => ({ wert: s, text: gross(t(s)) }))]} />
          </div>
          <div>
            <label htmlFor="f-standort" className="form-label">{t('Standort')}</label>
            <Auswahl id="f-standort" name="standort" standard={filter.standort}
                     optionen={[{ wert: '', text: t('Alle') }, ...standorte.map((st) => ({ wert: st.id, text: st.name }))]} />
          </div>
          <div>
            <label htmlFor="f-maschine" className="form-label">{t('Maschine')}</label>
            <Auswahl id="f-maschine" name="maschine" standard={filter.maschine}
                     optionen={[{ wert: '', text: t('Alle') }, ...Object.entries(maschinenNachStandort).map(([standort, liste]) => ({
                       gruppe: standort, optionen: liste.map((m) => ({ wert: m.id, text: `${m.anlagennummer} – ${m.bezeichnung}` })),
                     }))]} />
          </div>
          <div>
            <label htmlFor="f-prio" className="form-label">{t('Priorität')}</label>
            <Auswahl id="f-prio" name="prioritaet" standard={filter.prioritaet}
                     optionen={[{ wert: '', text: t('Alle') }, ...PRIORITAET_WERTE.map((p) => ({ wert: p, text: gross(t(p)) }))]} />
          </div>
          <div className="aktionen">
            <button type="submit" className="btn btn-primary"><i className="bi bi-funnel" aria-hidden="true" /> {t('Filtern')}</button>
            {filterAktiv && <Link href="/auftraege" className="btn btn-sekundaer">{t('Zurücksetzen')}</Link>}
          </div>
        </div>
      </form>

      {/* Ergebnisliste */}
      <section className="karte" style={{ '--i': 2 }}>
        {auftraege.length === 0 ? (
          <p className="leer"><i className="bi bi-search text-leise" />{t('Keine Meldungen gefunden. Passe die Filter an oder setze sie zurück.')}</p>
        ) : (
          <div className="tabelle-rahmen">
            <table className="tabelle">
              <thead>
                <tr>
                  {/* Handy: Nr. und Priorität ausgeblendet (Priorität steht dann unter dem Status) */}
                  <th className="zahl d-none d-sm-table-cell">{t('Nr.')}</th>
                  <th>{t('Maschine / Ort')}</th>
                  <th className="d-none d-lg-table-cell">{t('Ursache')}</th>
                  <th className="d-none d-sm-table-cell">{t('Priorität')}</th>
                  <th>{t('Status')}</th>
                  <th className="d-none d-lg-table-cell">{t('Techniker')}</th>
                  <th className="d-none d-md-table-cell">{t('Gemeldet')}</th>
                  <th className="d-none d-md-table-cell" aria-hidden="true" />
                </tr>
              </thead>
              <tbody>
                {auftraege.map((a) => (
                  <tr key={a.auftrag_id} className="klickbar">
                    <td className="zahl klein d-none d-sm-table-cell">{a.meldung_id}</td>
                    <td>
                      <Link className="zeilen-link" prefetch={false} href={`/auftraege/${a.auftrag_id}`}>{a.maschine}</Link>
                      <div className="klein">{a.stadt} · {a.gebaeude} · {a.anlagennummer}</div>
                      <div className="klein text-truncate beschreibung-kurz">{a.beschreibung}</div>
                    </td>
                    <td className="d-none d-lg-table-cell klein">{t(a.ursache_kategorie)}</td>
                    <td className="d-none d-sm-table-cell"><PrioritaetPill prioritaet={a.prioritaet} /></td>
                    <td>
                      <div className="d-sm-none mb-1"><PrioritaetPill prioritaet={a.prioritaet} /></div>
                      <StatusPill status={a.status} />
                      {/* Auf Tablets steht der Techniker unter dem Status statt in eigener Spalte */}
                      {a.techniker && <div className="klein mt-1 d-lg-none">{a.techniker}</div>}
                    </td>
                    <td className="d-none d-lg-table-cell klein">{a.techniker ?? '–'}</td>
                    <td className="d-none d-md-table-cell klein">{datumZeit(a.zeitpunkt, t.sprache)}</td>
                    <td className="d-none d-md-table-cell"><i className="bi bi-chevron-right zeilen-pfeil" /></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {gesamt > auftraege.length && (
              <div className="liste-weiter">
                <span className="klein">{t('{n} von {m} angezeigt', { n: zahl(auftraege.length, 0, t.sprache), m: zahl(gesamt, 0, t.sprache) })}</span>
                <Link href={`/auftraege?${weiter}`} scroll={false} className="btn btn-sekundaer btn-klein">
                  {t('Weitere {n} anzeigen', { n: Math.min(SCHRITT, gesamt - auftraege.length) })}
                </Link>
              </div>
            )}
          </div>
        )}
      </section>
    </>
  );
}
