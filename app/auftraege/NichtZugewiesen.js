'use client';
/**
 * app/auftraege/NichtZugewiesen.js – Karte „Nicht zugewiesen“ auf der Seite Aufträge
 *
 * Für die Schichtleitung (und alle, die Aufträge bearbeiten dürfen): jede noch nicht
 * zugewiesene Störung mit der empfohlenen Person aus dem Schichtplan (lib/zuweisung.js).
 *  - „Zuweisen“ weist die Empfehlung mit einem Klick zu (Server-Aktion auftragZuweisen).
 *  - „Andere …“ klappt alle Techniker des Werks auf: Zustand jetzt (im Dienst, später, frei),
 *    Qualifikation und offene Aufträge – jeder mit eigenem „Zuweisen“.
 * Die Rangfolge rechnet die Seite auf dem Server; hier werden nur Texte gebildet.
 */
import { useState } from 'react';
import Link from 'next/link';
import { auftragZuweisen } from '@/app/aktionen';
import SpeichernKnopf from '@/components/SpeichernKnopf';
import { PrioritaetPill } from '@/components/Pills';
import { useT } from '@/components/SpracheKontext';
import { zustandText, begruendung } from '@/lib/zuweisung';
import { datumZeit } from '@/lib/format';

/** Formular mit einem Knopf: weist den Auftrag dem Techniker zu */
function ZuweisenKnopf({ auftragId, technikerId, zurueck, name, haupt = false }) {
  const t = useT();
  return (
    <form action={auftragZuweisen} className="zuweisen-form">
      <input type="hidden" name="auftrag_id" value={auftragId} />
      <input type="hidden" name="techniker_id" value={technikerId} />
      <input type="hidden" name="zurueck" value={zurueck} />
      <SpeichernKnopf className={`btn btn-sekundaer btn-klein${haupt ? ' zuweisen-haupt' : ''}`} ladeText={t('Zuweisen …')}>
        <i className="bi bi-person-check" aria-hidden="true" /> {t('Zuweisen')}
        <span className="visually-hidden"> {name}</span>
      </SpeichernKnopf>
    </form>
  );
}

const ZUSTAND_PILL = { dienst: 'pill-gruen', spaeter: 'pill-orange', frei: 'pill-grau' };

export default function NichtZugewiesen({ auftraege, zurueck }) {
  const t = useT();
  const [offen, setOffen] = useState(null);   // Auftrag, dessen Liste „Andere …“ aufgeklappt ist

  return (
    <section className="karte nicht-zugewiesen" style={{ '--i': 0 }} aria-labelledby="nz-titel">
      <div className="karte-kopf">
        <h2 className="abschnitt-titel" id="nz-titel">{t('Nicht zugewiesen')}</h2>
        <span className="klein">{auftraege.length === 1 ? t('1 Auftrag') : t('{n} Aufträge', { n: auftraege.length })}</span>
      </div>
      <ul className="nz-liste">
        {auftraege.map((a) => {
          const [empfohlen, ...andere] = a.techniker;
          const aufgeklappt = offen === a.auftrag_id;
          return (
            <li key={a.auftrag_id} className="nz-zeile" data-auftrag={a.auftrag_id}>
              <div className="nz-stoerung">
                <PrioritaetPill prioritaet={a.prioritaet} />
                <div className="nz-text">
                  <Link href={`/auftraege/${a.auftrag_id}`} prefetch={false} className="nz-maschine">{a.maschine}</Link>
                  <div className="klein">{a.stadt} · {a.gebaeude} · {a.anlagennummer} · {datumZeit(a.zeitpunkt, t.sprache)}</div>
                  <div className="klein text-truncate beschreibung-kurz">{a.beschreibung}</div>
                </div>
              </div>
              {empfohlen ? (
                <div className="nz-empfehlung" data-techniker={empfohlen.id}>
                  <div className="nz-person">
                    <span className="nz-marke">{t('Empfohlen')}</span>
                    <span className="nz-name">{empfohlen.name}</span>
                    <span className="klein nz-grund">{t(empfohlen.qualifikation)} · {begruendung(empfohlen, a.ursache, t)}</span>
                  </div>
                  <div className="nz-knoepfe">
                    <ZuweisenKnopf auftragId={a.auftrag_id} technikerId={empfohlen.id} zurueck={zurueck} name={empfohlen.name} haupt />
                    {andere.length > 0 && (
                      <button type="button" className="btn btn-sekundaer btn-klein nz-andere" aria-expanded={aufgeklappt}
                              onClick={() => setOffen(aufgeklappt ? null : a.auftrag_id)}>
                        {t('Andere …')} <i className={`bi bi-chevron-${aufgeklappt ? 'up' : 'down'}`} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="nz-empfehlung klein">{t('Keine Techniker im Werk.')}</div>
              )}
              {aufgeklappt && (
                <ul className="nz-techniker">
                  {a.techniker.map((x, i) => (
                    <li key={x.id} className="nz-tech" data-techniker={x.id} data-zustand={x.zustand.art}>
                      <div className="nz-person">
                        <span className="nz-name">{x.name}{i === 0 && <span className="nz-marke klein-marke">{t('Empfohlen')}</span>}</span>
                        <span className="klein">
                          {t(x.qualifikation)}{x.passt ? ` · ${t('passt zu {ursache}', { ursache: t(a.ursache) })}` : ''}
                          {' · '}{x.offene === 1 ? t('1 offener Auftrag') : t('{n} offene Aufträge', { n: x.offene })}
                        </span>
                      </div>
                      <span className={`pill ${ZUSTAND_PILL[x.zustand.art]}`}>{zustandText(x.zustand, t)}</span>
                      <ZuweisenKnopf auftragId={a.auftrag_id} technikerId={x.id} zurueck={zurueck} name={x.name} />
                    </li>
                  ))}
                </ul>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
