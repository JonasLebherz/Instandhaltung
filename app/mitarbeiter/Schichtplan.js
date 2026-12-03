'use client';
/**
 * app/mitarbeiter/Schichtplan.js – Schichtplan eines Werks (Tabelle schichtplan)
 *
 * Zeile je Techniker, Spalte je Tag (Montag bis Sonntag), umschaltbar zwischen dieser und
 * der nächsten Woche. Zelle = Schicht (F/S/N mit Farbe) oder leer = frei. Heute ist hervorgehoben,
 * wer gerade Dienst hat, steht mit grünem Punkt. Werkwahl gruppiert nach Land, Start im Werk
 * der gewählten Person. Grundlage der Empfehlung beim Zuweisen (lib/zuweisung.js).
 * Die Daten kommen mit der Teamliste (app/mitarbeiter/page.js, Spalte plan).
 */
import { useMemo, useState } from 'react';
import { useT } from '@/components/SpracheKontext';
import Auswahl from '@/components/Auswahl';
import { ortsTag, zustandJetzt, SCHICHT_ZEITEN } from '@/lib/zuweisung';

const KURZ = { 'Frühschicht': 'F|Schicht', 'Spätschicht': 'S|Schicht', 'Nachtschicht': 'N|Schicht' };
const KLASSE = { 'Frühschicht': 'schicht-frueh', 'Spätschicht': 'schicht-spaet', 'Nachtschicht': 'schicht-nacht' };

/** Datum JJJJ-MM-TT plus n Tage */
function plusTage(datum, n) {
  const d = new Date(`${datum}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export default function Schichtplan({ techniker, startWerk }) {
  const t = useT();
  const [werk, setWerk] = useState(startWerk ? String(startWerk) : '');
  const [woche, setWoche] = useState(0);   // 0 = diese Woche, 1 = nächste

  // Werke gruppiert nach Land
  const werke = useMemo(() => {
    const laender = [...new Map(techniker.map((p) => [p.land, p.land_name])).entries()];
    return laender.map(([land, name]) => ({
      gruppe: t(name),
      optionen: [...new Map(techniker.filter((p) => p.land === land).map((p) => [p.standort_id, p.standort])).entries()]
        .map(([id, text]) => ({ wert: String(id), text })),
    }));
  }, [techniker, t]);

  const leute = techniker.filter((p) => String(p.standort_id) === werk);
  if (!leute.length) return null;

  // Tage der Woche nach Ortszeit des Werks: Montag dieser Woche + 7 · woche
  const heute = ortsTag(leute[0]);
  const wochentag = (new Date(`${heute.datum}T00:00:00Z`).getUTCDay() + 6) % 7;   // Montag = 0
  const montag = plusTage(heute.datum, -wochentag + 7 * woche);
  const tage = Array.from({ length: 7 }, (_, i) => plusTage(montag, i));
  const tagName = (datum) => new Intl.DateTimeFormat(t.sprache === 'en' ? 'en-GB' : 'de-DE', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' })
    .format(new Date(`${datum}T00:00:00Z`));

  return (
    <section className="karte schichtplan mt-4" style={{ '--i': 5 }} aria-labelledby="schichtplan-titel">
      <div className="karte-kopf">
        <h2 className="abschnitt-titel" id="schichtplan-titel">{t('Schichtplan')}</h2>
        <div className="schichtplan-werkzeug">
          <div className="sprach-schalter schichtplan-woche" role="group" aria-label={t('Woche')}>
            {[t('Diese Woche'), t('Nächste Woche')].map((text, i) => (
              <button key={i} type="button" className={woche === i ? 'aktiv' : ''} aria-pressed={woche === i} data-woche={i}
                      onClick={() => setWoche(i)}>{text}</button>
            ))}
          </div>
          <Auswahl id="schichtplan-werk" wert={werk} onAendern={setWerk} optionen={werke} />
        </div>
      </div>
      <div className="tabelle-rahmen">
        <table className="tabelle schichtplan-tabelle">
          <thead>
            <tr>
              <th>{t('Techniker')}</th>
              {tage.map((d) => <th key={d} className={`schichtplan-tag${d === heute.datum ? ' heute' : ''}`}>{tagName(d)}</th>)}
            </tr>
          </thead>
          <tbody>
            {leute.map((p) => {
              const dienst = zustandJetzt(p.plan, heute).art === 'dienst';
              // Kein Arbeitstag von Montag bis Freitag → Urlaubswoche
              const urlaub = tage.slice(0, 5).every((d) => !(p.plan ?? []).some((x) => x.datum === d));
              return (
                <tr key={p.id} data-person={p.id}>
                  <td>
                    <span className="schichtplan-name">
                      {dienst && <span className="dienst-punkt" title={t('Im Dienst')} aria-label={t('Im Dienst')} />}
                      {p.name}
                    </span>
                    <span className="klein d-block">{t(p.qualifikation)}</span>
                  </td>
                  {tage.map((d, i) => {
                    const eintrag = (p.plan ?? []).find((x) => x.datum === d);
                    return (
                      <td key={d} className={`schichtplan-zelle${d === heute.datum ? ' heute' : ''}`} data-datum={d}>
                        {eintrag
                          ? <span className={`schicht-marke ${KLASSE[eintrag.schicht]}`} title={t(eintrag.schicht)}>{t(KURZ[eintrag.schicht])}</span>
                          : urlaub && i < 5
                            ? <span className="schicht-marke schicht-urlaub" title={t('Urlaub')}>{t('U|Urlaub')}</span>
                            : <span className="schicht-frei" title={t('Frei|Schicht')}>–</span>}
                      </td>
                    );
                  })}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="klein mt-2 mb-0 schichtplan-legende">
        {Object.entries(SCHICHT_ZEITEN).map(([name, [von, bis]]) => (
          <span key={name}><span className={`schicht-marke ${KLASSE[name]}`}>{t(KURZ[name])}</span> {t(name)} {von}–{bis % 24} {t('Uhr')}</span>
        ))}
        <span><span className="schicht-marke schicht-urlaub">{t('U|Urlaub')}</span> {t('Urlaub')}</span>
        <span><span className="schicht-frei">–</span> {t('Frei|Schicht')}</span>
        <span>{t('Ortszeit des Werks')}</span>
      </p>
    </section>
  );
}
