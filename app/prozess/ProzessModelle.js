'use client';
/**
 * app/prozess/ProzessModelle.js – EPK und BPMN des Störungsprozesses zum Durchklicken
 *
 * - Umschalter EPK ↔ BPMN ↔ Ablauf (Adresse ?modell=bpmn bzw. ?modell=ablauf, per history.replaceState).
 *   „Ablauf“ zeigt den Prozess als Animation mit mitlaufendem Modell (ProzessAblauf.js);
 *   beim Wechsel bleibt der Schritt erhalten (Element ↔ Szene).
 * - Bühne mit „Kamera“: Gesamtansicht passt das ganze Modell ein; ein gewählter Schritt wird
 *   herangezoomt und in die Mitte geholt (CSS-Transform auf einer Gruppe, weicher Übergang).
 *   Ziehen mit Maus bzw. Finger verschiebt, + und − zoomen.
 * - Jedes Element ist ein Knopf: Klick (oder Enter) zeigt rechts, wer den Schritt ausführt,
 *   was PitStop 01 dabei tut, welche Tabellen beteiligt sind und wo es im Code steht.
 * - „Zurück“/„Weiter“ (auch Pfeiltasten) gehen die Schritte der Reihe nach durch.
 * Lage und Texte der Elemente stehen in modelle.js.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/components/SpracheKontext';
import { T } from '@/lib/sprache';
import { MODELLE, INHALT, ART_NAME } from './modelle';
import { Pfeilspitzen, ModellInhalt, RolleSchild, titelVon as titelVonKnoten } from './Zeichnung';
import { szeneVon } from './ablauf';
import ProzessAblauf from './ProzessAblauf';

// Schritte, die in EPK und BPMN verschieden geschnitten sind: Entsprechung beim Wechsel des Modells
const ENTSPRICHT = {
  'pruefen-speichern': 'eingaben-pruefen', 'eingaben-pruefen': 'pruefen-speichern', 'meldung-speichern': 'pruefen-speichern',
  'techniker-benachrichtigen': 'zuweisung-speichern', 'zuweisung-speichern': 'techniker-benachrichtigen',
  'stoerung-an-maschine': 'qr-scannen', meldeweg: 'stoerung-bemerkt',
  'techniker-vorgeschlagen': 'techniker-vorschlagen',
};
const RAND = 24;          // Abstand in der Gesamtansicht
const ZOOM_MAX = 1.8;


export default function ProzessModelle({ start = 'epk' }) {
  const t = useT();
  const [modellId, setModellId] = useState(['bpmn', 'ablauf'].includes(start) ? start : 'epk');
  const ablauf = modellId === 'ablauf';
  // Ablauf: aus welchem Modell und bei welcher Szene beginnen; Stand der Animation (für den Rückweg)
  const [ablaufStart, setAblaufStart] = useState({ modell: 'epk', szene: 0 });
  const ablaufStand = useRef(null);
  const standMerken = useCallback((stand) => { ablaufStand.current = stand; }, []);
  const [aktiv, setAktiv] = useState(null);
  const [groesse, setGroesse] = useState(null);      // Größe der Bühne in Pixeln
  const [ansicht, setAnsicht] = useState(null);      // { s, x, y } = Maßstab und Verschiebung
  const [sofort, setSofort] = useState(false);       // true = ohne Übergang (Wechsel, Ziehen)
  const buehne = useRef(null);
  const zug = useRef(null);
  const modell = MODELLE[ablauf ? (ablaufStand.current?.modell ?? 'epk') : modellId];

  const knotenVon = useCallback((m, id) => (id === m.lieferant?.id
    ? { ...m.lieferant, x: 1850, y: (m.lieferant.y0 + m.lieferant.y1) / 2, art: 'pool' }
    : m.knoten.find((k) => k.id === id)), []);

  /** Gesamtansicht: Modell passt ganz in die Bühne */
  const gesamt = useCallback((g, m) => {
    const s = Math.min(g.w / (m.breite + 2 * RAND), g.h / (m.hoehe + 2 * RAND));
    return { s, x: (g.w - m.breite * s) / 2, y: (g.h - m.hoehe * s) / 2 };
  }, []);

  /** Ansicht so begrenzen, dass das Modell nicht aus der Bühne geschoben wird */
  const begrenzt = useCallback((v, g, m) => {
    const rand = 60;
    const bw = m.breite * v.s, bh = m.hoehe * v.s;
    const x = bw + 2 * rand <= g.w ? (g.w - bw) / 2 : Math.min(rand, Math.max(g.w - bw - rand, v.x));
    const y = bh + 2 * rand <= g.h ? (g.h - bh) / 2 : Math.min(rand, Math.max(g.h - bh - rand, v.y));
    return { s: v.s, x, y };
  }, []);

  /** Ansicht auf einen Knoten: herangezoomt, Knoten in der Mitte */
  const aufKnoten = useCallback((id, g, m, sVorher) => {
    const k = knotenVon(m, id);
    if (!k) return gesamt(g, m);
    const s = Math.min(ZOOM_MAX, Math.max(sVorher ?? 0, g.w < 640 ? 0.72 : 1));
    return begrenzt({ s, x: g.w / 2 - k.x * s, y: g.h / 2 - k.y * s }, g, m);
  }, [begrenzt, gesamt, knotenVon]);

  // Ohne Übergang setzen (z. B. Modellwechsel, erstes Messen): nach zwei Bildern wieder weich
  const sofortSetzen = useCallback((v) => {
    setSofort(true);
    setAnsicht(v);
    requestAnimationFrame(() => requestAnimationFrame(() => setSofort(false)));
  }, []);

  // Größe der Bühne messen (auch bei Fenstergröße, Seitenleiste auf/zu)
  useEffect(() => {
    const el = buehne.current;
    if (!el) return undefined;
    const beobachter = new ResizeObserver(() => setGroesse({ w: el.clientWidth, h: el.clientHeight }));
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, [ablauf]);

  // Neue Größe → Ansicht neu berechnen (gewählter Schritt bleibt in der Mitte)
  const aktivRef = useRef(aktiv);
  aktivRef.current = aktiv;
  useEffect(() => {
    if (!groesse) return;
    sofortSetzen(aktivRef.current ? aufKnoten(aktivRef.current, groesse, MODELLE[modellId]) : gesamt(groesse, MODELLE[modellId]));
    // nur bei neuer Größe
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groesse]);

  const waehle = useCallback((id) => {
    if (zug.current?.bewegt) return;   // war ein Ziehen, kein Klick
    setAktiv(id);
    if (groesse) setAnsicht((v) => aufKnoten(id, groesse, modell, v?.s));
  }, [aufKnoten, groesse, modell]);

  const index = aktiv ? modell.reihenfolge.indexOf(aktiv) : -1;
  const schritt = (richtung) => {
    const liste = modell.reihenfolge;
    const neu = index < 0 ? (richtung > 0 ? 0 : liste.length - 1) : Math.min(liste.length - 1, Math.max(0, index + richtung));
    waehle(liste[neu]);
  };

  const modellWaehlen = (neu) => {
    if (neu === modellId) return;
    const adresse = neu === 'epk' ? window.location.pathname : `?modell=${neu}`;
    if (neu === 'ablauf') {
      // Szene zum gewählten Element (sonst von vorn), kleines Modell = bisheriges Modell
      const nr = aktiv ? szeneVon(modellId, aktiv) : -1;
      setAblaufStart({ modell: modellId, szene: Math.max(0, nr) });
      setModellId('ablauf');
      window.history.replaceState(null, '', adresse);
      return;
    }
    const m = MODELLE[neu];
    // Aus dem Ablauf: Element, das die Animation gerade zeigt
    const stand = ablauf ? ablaufStand.current : null;
    const quelle = stand ? MODELLE[stand.modell] : modell;
    const altId = stand ? stand.id : aktiv;
    const alt = altId ? knotenVon(quelle, altId) : null;
    const k = alt?.k;
    const ziel = stand?.modell === neu ? stand.id
      : k ? [k, ENTSPRICHT[k]].map((s) => (s === 'lieferant' ? m.lieferant?.id
        : m.knoten.find((n) => n.k === s && !n.zu && !n.vereinigung)?.id)).find(Boolean) : null;
    setModellId(neu);
    setAktiv(ziel ?? null);
    if (groesse) sofortSetzen(ziel ? aufKnoten(ziel, groesse, m) : gesamt(groesse, m));
    window.history.replaceState(null, '', adresse);
  };

  const zoomen = (faktor) => {
    if (!groesse || !ansicht) return;
    const s = Math.min(ZOOM_MAX, Math.max(gesamt(groesse, modell).s, ansicht.s * faktor));
    const cx = groesse.w / 2, cy = groesse.h / 2;
    setAnsicht(begrenzt({ s, x: cx - (cx - ansicht.x) * (s / ansicht.s), y: cy - (cy - ansicht.y) * (s / ansicht.s) }, groesse, modell));
  };

  const gesamtansicht = () => { setAktiv(null); if (groesse) setAnsicht(gesamt(groesse, modell)); };

  // Ziehen zum Verschieben (erst ab 4 px Bewegung, sonst ist es ein Klick)
  const zugStart = (e) => {
    if (e.button !== 0 || !ansicht) return;
    zug.current = { x: e.clientX, y: e.clientY, vx: ansicht.x, vy: ansicht.y, bewegt: false, id: e.pointerId };
  };
  const zugBewegung = (e) => {
    const z = zug.current;
    if (!z || z.id !== e.pointerId) return;
    const dx = e.clientX - z.x, dy = e.clientY - z.y;
    if (!z.bewegt && Math.abs(dx) + Math.abs(dy) < 4) return;
    if (!z.bewegt) { z.bewegt = true; setSofort(true); buehne.current?.setPointerCapture(e.pointerId); }
    setAnsicht((v) => begrenzt({ s: v.s, x: z.vx + dx, y: z.vy + dy }, groesse, modell));
  };
  const zugEnde = () => {
    if (!zug.current) return;
    const bewegt = zug.current.bewegt;
    setSofort(false);
    // Der Klick nach einem Ziehen wählt nichts aus – danach wieder freigeben
    if (bewegt) setTimeout(() => { zug.current = null; }, 0);
    else zug.current = null;
  };

  const tasten = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); schritt(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); schritt(-1); }
    else if (e.key === '+' || e.key === '=') zoomen(1.25);
    else if (e.key === '-') zoomen(0.8);
    else if (e.key === 'Escape') gesamtansicht();
  };

  const knoten = aktiv ? knotenVon(modell, aktiv) : null;
  const inhalt = knoten ? INHALT[knoten.k] : null;
  const titelVon = (k) => titelVonKnoten(k, t);
  const zahlen = useMemo(() => {
    const haupt = modell.knoten.filter((k) => !k.zu);
    return modell.id === 'epk'
      ? [[haupt.filter((k) => k.art === 'funktion').length, T('Funktionen')], [haupt.filter((k) => k.art === 'ereignis').length, T('Ereignisse')],
        [haupt.filter((k) => k.art === 'xor' && !k.vereinigung).length, T('Entscheidungen')], [modell.reihenfolge.length, T('Schritte')]]
      : [[haupt.filter((k) => k.art === 'aufgabe').length, T('Aufgaben')], [haupt.filter((k) => k.art === 'gateway' && !k.vereinigung).length, T('Entscheidungen')],
        [modell.bahnen.length, T('Bahnen')], [modell.reihenfolge.length, T('Schritte')]];
  }, [modell]);

  const v = ansicht;
  return (
    <section className="karte pm-karte" style={{ '--i': 0 }}>
      <div className="karte-kopf">
        <h2 className="abschnitt-titel">
          {{ epk: t('Ereignisgesteuerte Prozesskette (eEPK)'), bpmn: t('Geschäftsprozess in BPMN 2.0'), ablauf: t('Ablauf Schritt für Schritt') }[modellId]}
        </h2>
        <div className="sprach-schalter pm-umschalter" role="group" aria-label={t('Modell')}>
          <button type="button" data-modell="epk" aria-pressed={modellId === 'epk'} onClick={() => modellWaehlen('epk')}>EPK</button>
          <button type="button" data-modell="bpmn" aria-pressed={modellId === 'bpmn'} onClick={() => modellWaehlen('bpmn')}>BPMN</button>
          <button type="button" data-modell="ablauf" aria-pressed={ablauf} onClick={() => modellWaehlen('ablauf')}>
            <i className="bi bi-play-circle" aria-hidden="true" /> {t('Ablauf')}
          </button>
        </div>
      </div>

      {ablauf ? (
        <ProzessAblauf startModell={ablaufStart.modell} startSzene={ablaufStart.szene} onStand={standMerken} />
      ) : (
      <div className="pm-raster">
        <div className="pm-links">
          <div ref={buehne} className={`pm-buehne${sofort ? ' sofort' : ''}`} data-modell={modellId} tabIndex={0}
               aria-label={t('Modell')} onKeyDown={tasten}
               onPointerDown={zugStart} onPointerMove={zugBewegung} onPointerUp={zugEnde} onPointerCancel={zugEnde}>
            <svg className="pm-svg" width="100%" height="100%" role="group" aria-label={modellId === 'epk' ? 'EPK' : 'BPMN'}
                 viewBox={v && groesse ? `0 0 ${groesse.w} ${groesse.h}` : `${-RAND} ${-RAND} ${modell.breite + 2 * RAND} ${modell.hoehe + 2 * RAND}`}>
              <Pfeilspitzen />
              <g className="pm-kamera" style={v && groesse ? { transform: `translate(${v.x}px, ${v.y}px) scale(${v.s})` } : undefined}>
                <ModellInhalt modell={modell} t={t} aktiv={aktiv} onWaehle={waehle} />
              </g>
            </svg>
            <div className="pm-zoom">
              <button type="button" className="rund-knopf" onClick={() => zoomen(0.8)} aria-label={t('Verkleinern')}><i className="bi bi-dash-lg" aria-hidden="true" /></button>
              <button type="button" className="rund-knopf" onClick={() => zoomen(1.25)} aria-label={t('Vergrößern')}><i className="bi bi-plus-lg" aria-hidden="true" /></button>
              <button type="button" className="rund-knopf pm-gesamt" onClick={gesamtansicht} aria-label={t('Gesamtansicht')}><i className="bi bi-arrows-angle-contract" aria-hidden="true" /></button>
            </div>
          </div>

          <div className="pm-leiste">
            <button type="button" className="btn btn-sekundaer btn-klein pm-zurueck" onClick={() => schritt(-1)} disabled={index <= 0}>
              <i className="bi bi-chevron-left" aria-hidden="true" /> {t('Zurück')}
            </button>
            <span className="pm-zaehler" aria-live="polite">
              {index >= 0 ? t('Schritt {n} von {m}', { n: index + 1, m: modell.reihenfolge.length }) : t('{m} Schritte', { m: modell.reihenfolge.length })}
            </span>
            <button type="button" className="btn btn-primary btn-klein pm-weiter" onClick={() => schritt(1)} disabled={index === modell.reihenfolge.length - 1}>
              {index < 0 ? t('Start') : t('Weiter')} <i className="bi bi-chevron-right" aria-hidden="true" />
            </button>
          </div>
        </div>

        <aside className="pm-detail" aria-live="polite">
          {!knoten ? (
            <>
              <div className="pm-art">{modellId === 'epk' ? 'eEPK' : 'BPMN 2.0'}</div>
              <h3>{t('Störungsbehebung')}</h3>
              <dl className="pm-zahlen">
                {zahlen.map(([n, text]) => <div key={text}><dt>{t(text)}</dt><dd>{n}</dd></div>)}
              </dl>
              <p className="pm-leer">{t('Kein Schritt gewählt.')}</p>
            </>
          ) : (
            <>
              <div className="pm-art">{t(ART_NAME[knoten.art])}</div>
              <h3>{knoten.art === 'pool' ? t(knoten.text) : titelVon(knoten)}</h3>
              {inhalt?.rollen && <div className="pm-rollen">{inhalt.rollen.map((r) => <RolleSchild key={r} rolle={r} t={t} />)}</div>}
              <p>{t(inhalt?.text ?? '')}</p>
              {inhalt?.daten && (
                <div className="pm-abschnitt">
                  <span className="info-label">{t('Tabellen')}</span>
                  <span className="info-tabellen">{inhalt.daten.map((d) => <code key={d}>{d}</code>)}</span>
                </div>
              )}
              {inhalt?.code && (
                <div className="pm-abschnitt">
                  <span className="info-label">{t('Im Code')}</span>
                  <code className="pm-code">{inhalt.code}</code>
                </div>
              )}
              {inhalt?.link && (
                <Link href={inhalt.link.href} className="btn btn-sekundaer btn-klein pm-link">
                  {t(inhalt.link.text)} <i className="bi bi-arrow-right" aria-hidden="true" />
                </Link>
              )}
            </>
          )}
        </aside>
      </div>
      )}
    </section>
  );
}
