/**
 * app/auftraege/[id]/page.js – Wartungsauftrag bearbeiten
 *
 * Aufruf: /auftraege/<ID des Wartungsauftrags>
 *
 * Links: Störmeldung (nur lesend) mit Fortschrittsanzeige und darunter das
 * Bearbeitungsformular. Rechts: verwendete Ersatzteile, Teilebuchung und der
 * Verlauf (wer hat wann gemeldet, zugewiesen, den Status geändert, Teile gebucht).
 * Wer als Person aus der Produktion arbeitet, sieht den Auftrag nur an.
 * Unter der Meldung: Fotos (Fotos.js) und die Checkliste je Maschinentyp (Checkliste.js).
 * Die Formulare liegen in Formulare.js, die Logik in app/aktionen.js.
 */
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { sql } from '@/lib/db';
import { idAus } from '@/lib/eingabe';
import { benutzerPflicht } from '@/lib/auth';
import { STATUS_WERTE, checklisteFuer } from '@/lib/konstanten';
import { datumZeit, dauer, fuerDatetimeInput } from '@/lib/format';
import { StatusPill, PrioritaetPill } from '@/components/Pills';
import { BearbeitungsFormular, TeilBuchenFormular } from './Formulare';
import Fotos from './Fotos';
import Checkliste from './Checkliste';
import { uebersetzer } from '@/lib/sprache/server';
import { gross } from '@/lib/sprache';
import { aktuellePerson, darfBearbeiten } from '@/lib/person';
import { RollenAbzeichen } from '@/components/PersonWahl';
import { rangfolge, zustandText, begruendung } from '@/lib/zuweisung';

/** Ein Eintrag im Verlauf als Satz, z. B. "Claudia Richter hat Max Weber zugewiesen" */
function verlaufText(eintrag, t) {
  const name = eintrag.name ?? t('Jemand');
  switch (eintrag.aktion) {
    case 'gemeldet': return t('{name} hat die Störung gemeldet', { name });
    case 'zugewiesen': return t('{name} hat {techniker} zugewiesen', { name, techniker: eintrag.details });
    case 'status': return t('{name} hat den Status auf „{status}“ gesetzt', { name, status: t(eintrag.details) });
    case 'teil': return t('{name} hat Ersatzteil gebucht: {teil}', { name, teil: eintrag.details });
    default: return t('{name} hat den Auftrag bearbeitet', { name });
  }
}

const VERLAUF_SYMBOLE = {
  gemeldet: 'bi-exclamation-triangle', zugewiesen: 'bi-person-check', status: 'bi-arrow-right-circle',
  teil: 'bi-box-seam', bearbeitet: 'bi-pencil',
};

export const dynamic = 'force-dynamic';

export async function generateMetadata({ params }) {
  const { id } = await params;
  const t = await uebersetzer();
  return { title: t('Auftrag {n}', { n: id }) };
}

export default async function AuftragSeite({ params }) {
  await benutzerPflicht();
  const t = await uebersetzer();
  const { id } = await params;
  // Nur echte Nummern (siehe lib/eingabe.js) – alles andere ist „Nicht gefunden“
  const auftragId = idAus(id);
  if (!auftragId) notFound();

  const [auftrag] = await sql`
    SELECT w.id, w.stoermeldung_id, w.techniker_id, w.status, w.start_zeit, w.ende_zeit, w.massnahme,
           s.zeitpunkt, s.gemeldet_von, s.beschreibung, s.ursache_kategorie, s.prioritaet,
           tech.name AS techniker, zv.name AS zugewiesen_von,
           m.id AS maschine_id, m.bezeichnung AS maschine, m.anlagennummer, m.typ::text AS typ, w.checkliste,
           (SELECT COALESCE(json_agg(f.id ORDER BY f.id), '[]') FROM stoermeldung_foto f WHERE f.stoermeldung_id = s.id) AS fotos,
           g.kuerzel AS gebaeude_kuerzel, g.bezeichnung AS gebaeude,
           st.id AS standort_id, st.kuerzel AS standort_kuerzel, st.name AS standort, st.stadt, st.land_kuerzel AS land
    FROM wartungsauftrag w
    JOIN stoermeldung s ON s.id = w.stoermeldung_id
    JOIN maschine m     ON m.id = s.maschine_id
    JOIN gebaeude g     ON g.id = m.gebaeude_id
    JOIN standort st    ON st.id = g.standort_id
    LEFT JOIN techniker tech ON tech.id = w.techniker_id
    LEFT JOIN person zv      ON zv.id = w.zugewiesen_von
    WHERE w.id = ${auftragId}`;
  if (!auftrag) notFound();

  // 5 Abfragen gleichzeitig (Obergrenze, siehe "Ladezeiten" in CLAUDE.md)
  const [techniker, ersatzteile, gebuchteTeile, verlauf, person] = await Promise.all([
    // Techniker des eigenen Standorts zuerst
    // Für die Techniker vor Ort zusätzlich offene Aufträge und Schichtplan (für die Empfehlung)
    sql`
      SELECT t.id, t.name, t.qualifikation, t.schicht, (t.standort_id = ${auftrag.standort_id}) AS vor_ort,
             COALESCE(st.name, ${t('ohne Standort')}) AS standort,
             CASE WHEN t.standort_id = ${auftrag.standort_id} THEN
               (SELECT count(*) FROM wartungsauftrag w WHERE w.techniker_id = t.id AND w.status <> 'erledigt')::int END AS offene,
             CASE WHEN t.standort_id = ${auftrag.standort_id} THEN
               (SELECT COALESCE(json_agg(json_build_object('datum', sp.datum::text, 'schicht', sp.schicht) ORDER BY sp.datum), '[]')
                FROM schichtplan sp WHERE sp.techniker_id = t.id AND sp.datum BETWEEN current_date - 2 AND current_date + 9) END AS plan
      FROM techniker t LEFT JOIN standort st ON st.id = t.standort_id
      ORDER BY (t.standort_id = ${auftrag.standort_id}) DESC, st.name, t.name`,
    // Ersatzteile mit dem Bestand im Lager des Werks dieser Maschine
    sql`
      SELECT e.id, e.bezeichnung, COALESCE(lb.bestand, 0) AS bestand, COALESCE(lb.mindestbestand, 0) AS mindestbestand
      FROM ersatzteil e LEFT JOIN lagerbestand lb ON lb.ersatzteil_id = e.id AND lb.standort_id = ${auftrag.standort_id}
      ORDER BY e.bezeichnung`,
    sql`
      SELECT e.bezeichnung, ae.menge
      FROM auftrag_ersatzteil ae JOIN ersatzteil e ON e.id = ae.ersatzteil_id
      WHERE ae.auftrag_id = ${auftragId}
      ORDER BY e.bezeichnung`,
    // Verlauf mit Name und Rolle der Person
    sql`
      SELECT v.id, v.zeitpunkt, v.aktion, v.details, p.name, p.rolle::text AS rolle
      FROM auftrag_verlauf v LEFT JOIN person p ON p.id = v.person_id
      WHERE v.auftrag_id = ${auftragId}
      ORDER BY v.zeitpunkt, v.id`,
    aktuellePerson(),
  ]);
  const gesperrt = !darfBearbeiten(person);

  // Empfehlung aus dem Schichtplan (lib/zuweisung.js): Techniker vor Ort in Rangfolge
  const vorOrt = rangfolge(techniker.filter((x) => x.vor_ort), auftrag, auftrag.ursache_kategorie);
  const technikerListe = [
    ...vorOrt.map((x) => ({ ...x, zustandText: zustandText(x.zustand, t) })),
    ...techniker.filter((x) => !x.vor_ort),
  ];
  const empfehlung = vorOrt[0] && !auftrag.techniker_id
    ? { id: vorOrt[0].id, name: vorOrt[0].name, grund: begruendung(vorOrt[0], auftrag.ursache_kategorie, t) } : null;

  // Die Meldung selbst steht immer am Anfang des Verlaufs. Ältere Meldungen (vor der
  // Personenwahl) haben keinen Eintrag "gemeldet" – dann gilt der Name aus der Meldung.
  const meldungEintrag = verlauf.find((v) => v.aktion === 'gemeldet');
  const eintraege = [
    { id: 'meldung', zeitpunkt: auftrag.zeitpunkt, aktion: 'gemeldet', name: auftrag.gemeldet_von, rolle: meldungEintrag?.rolle ?? null },
    ...verlauf.filter((v) => v.aktion !== 'gemeldet'),
  ];

  // Position des aktuellen Status im Ablauf (für die Fortschrittsanzeige)
  const aktuellerIndex = STATUS_WERTE.indexOf(auftrag.status);

  // Ausfall- und Reparaturdauer in Minuten (nur bei abgeschlossenen Aufträgen)
  const ausfallMinuten = auftrag.ende_zeit ? (auftrag.ende_zeit - auftrag.zeitpunkt) / 60000 : null;
  const reparaturMinuten = auftrag.ende_zeit && auftrag.start_zeit ? (auftrag.ende_zeit - auftrag.start_zeit) / 60000 : null;

  // Startwerte für das Bearbeitungsformular
  const startwerte = {
    techniker_id: auftrag.techniker_id ? String(auftrag.techniker_id) : '',
    status: auftrag.status,
    start_zeit: fuerDatetimeInput(auftrag.start_zeit),
    ende_zeit: fuerDatetimeInput(auftrag.ende_zeit),
    massnahme: auftrag.massnahme ?? '',
  };

  return (
    <>
      <div className="mb-3 d-flex justify-content-between align-items-center gap-2 flex-wrap">
        <Link href="/auftraege"><i className="bi bi-chevron-left" aria-hidden="true" /> {t('Alle Aufträge')}</Link>
        {/* Arbeitsauftrag als A4-Blatt mit QR-Code, Zeichnungen, Checkliste und Unterschriften */}
        <Link href={`/auftraege/${auftragId}/druck`} className="btn btn-sekundaer btn-klein auftrag-drucken">
          <i className="bi bi-printer" aria-hidden="true" /> {t('Arbeitsauftrag drucken')}
        </Link>
      </div>

      <div className="seitenkopf">
        <div className="d-flex align-items-center gap-2 flex-wrap mb-2">
          <StatusPill status={auftrag.status} />
          <PrioritaetPill prioritaet={auftrag.prioritaet} />
        </div>
        <h1><Link href={`/maschinen/${auftrag.maschine_id}`} className="titel-link" title={t('Maschinenhistorie')}>{auftrag.maschine}</Link></h1>
        <p>
          {t('Störmeldung Nr. {n}', { n: auftrag.stoermeldung_id })} · {auftrag.standort} · {auftrag.gebaeude} · {auftrag.anlagennummer}{' '}
          <Link href={`/karte?werk=${auftrag.standort_kuerzel.toLowerCase()}&halle=${auftrag.gebaeude_kuerzel.toLowerCase()}&maschine=${auftrag.maschine_id}`}
                className="ms-1 text-nowrap">
            <i className="bi bi-geo-alt" aria-hidden="true" /> {t('Auf der Karte zeigen')}
          </Link>
        </p>
      </div>

      <div className="row g-4">
        <div className="col-lg-7">
          {/* Störmeldung (nur lesend) */}
          <section className="karte" style={{ '--i': 0 }}>
            <h2 className="abschnitt-titel">{t('Störmeldung')}</h2>
            <p className="mb-3" style={{ whiteSpace: 'pre-line' }}>{auftrag.beschreibung}</p>
            <Fotos meldungId={auftrag.stoermeldung_id} fotos={auftrag.fotos} />
            <dl className="details mb-4">
              <dt>{t('Gemeldet am')}</dt><dd>{datumZeit(auftrag.zeitpunkt, t.sprache)}</dd>
              <dt>{t('Gemeldet von')}</dt><dd>{auftrag.gemeldet_von}</dd>
              <dt>{t('Ursache')}</dt><dd>{t(auftrag.ursache_kategorie)}</dd>
              <dt>{t('Techniker|Feld')}</dt>
              <dd>
                {auftrag.techniker ?? t('Noch nicht zugewiesen')}
                {auftrag.techniker && auftrag.zugewiesen_von && (
                  <span className="klein d-block">{t('zugewiesen von {name}', { name: auftrag.zugewiesen_von })}</span>
                )}
              </dd>
              {ausfallMinuten !== null && (
                <>
                  <dt>{t('Ausfallzeit')}</dt><dd>{dauer(ausfallMinuten)}</dd>
                  <dt>{t('Reparaturdauer')}</dt><dd>{dauer(reparaturMinuten)}</dd>
                </>
              )}
            </dl>

            {/* Fortschritt: gemeldet → zugewiesen → in Arbeit → wartet auf Teil → erledigt */}
            <ol className="ablauf" aria-label={t('Bearbeitungsstand')}>
              {STATUS_WERTE.map((schritt, i) => (
                <li key={schritt} style={{ '--i': i }}
                    className={`${i <= aktuellerIndex ? 'erreicht' : ''}${i === aktuellerIndex ? ' aktuell' : ''}`}
                    aria-current={i === aktuellerIndex ? 'step' : undefined}>
                  {gross(t(schritt))}
                </li>
              ))}
            </ol>
          </section>

          <Checkliste auftragId={auftragId} punkte={checklisteFuer(auftrag.typ)} erledigt={auftrag.checkliste}
                      gesperrt={gesperrt || auftrag.status === 'erledigt'} />

          <BearbeitungsFormular auftragId={auftragId} techniker={technikerListe} startwerte={startwerte} empfehlung={empfehlung}
                                person={person ? { rolle: person.rolle, techniker_id: person.techniker_id } : null} gesperrt={gesperrt} />
        </div>

        {/* Ersatzteile */}
        <div className="col-lg-5">
          <section className="karte" style={{ '--i': 2 }}>
            <h2 className="abschnitt-titel">{t('Verwendete Ersatzteile')}</h2>

            {gebuchteTeile.length === 0 ? (
              <p className="text-leise">{t('Noch keine Ersatzteile gebucht.')}</p>
            ) : (
              <table className="tabelle mb-4">
                <thead><tr><th>{t('Ersatzteil')}</th><th className="zahl">{t('Menge')}</th></tr></thead>
                <tbody>
                  {gebuchteTeile.map((teil) => (
                    <tr key={teil.bezeichnung}><td>{teil.bezeichnung}</td><td className="zahl">{teil.menge}</td></tr>
                  ))}
                </tbody>
              </table>
            )}

            {auftrag.status !== 'erledigt' && !gesperrt && <TeilBuchenFormular auftragId={auftragId} ersatzteile={ersatzteile} />}
          </section>

          {/* Verlauf: wer hat wann was getan */}
          <section className="karte" style={{ '--i': 3 }}>
            <h2 className="abschnitt-titel">{t('Verlauf')}</h2>
            <ol className="verlauf">
              {eintraege.map((v) => (
                <li key={v.id}>
                  <span className="verlauf-symbol" aria-hidden="true"><i className={`bi ${VERLAUF_SYMBOLE[v.aktion] ?? 'bi-dot'}`} /></span>
                  <div className="min-w-0">
                    <div>{verlaufText(v, t)}</div>
                    <div className="klein d-flex align-items-center gap-2 flex-wrap">
                      {datumZeit(v.zeitpunkt, t.sprache)}
                      {v.rolle && <RollenAbzeichen rolle={v.rolle} />}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          </section>
        </div>
      </div>
    </>
  );
}
