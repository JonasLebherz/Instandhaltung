'use client';
/**
 * app/prozess/ProzessAblauf.js – der Störungsprozess als Animation („Ablauf“ auf /prozess)
 *
 * Links läuft die Szene als kleine Animation (AblaufSzenen.js), darunter Fortschritt je Szene
 * und Zurück / Abspielen–Pause / Weiter. Rechts läuft das Modell mit:
 *  - kleine EPK bzw. BPMN (umschaltbar), die Kamera folgt dem gerade gezeigten Element,
 *    die Elemente der Szene sind hervorgehoben, Klick springt zur passenden Szene;
 *  - Titel, Text, Rollen und Tabellen der Szene;
 *  - Liste der Elemente der Szene – nacheinander hervorgehoben, im Takt der Animation.
 *
 * Uhr: Je Szene zählt eine Uhr die verstrichene Zeit (pausierbar). Daraus folgen das aktuelle
 * Element (Szenendauer / Zahl der Elemente) und der Wechsel zur nächsten Szene. Die CSS-
 * Animationen laufen parallel; Pause hält beide an (animation-play-state). Ein Sprung mitten
 * in eine Szene baut sie neu auf und verschiebt alle Animationen um --t0.
 * Modus: 'laeuft' = Szene läuft, 'pause' = angehalten, 'fertig' = Szene zu Ende. Weiter geht es nur
 * von Hand (Wunsch des Nutzers): „Weiter“ startet die nächste Szene, „Wiederholen“ dieselbe noch einmal.
 * Szenen und zugehörige Elemente stehen in ablauf.js.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useT } from '@/components/SpracheKontext';
import { MODELLE, ART_NAME } from './modelle';
import { SZENEN, szeneVon } from './ablauf';
import AblaufSzene from './AblaufSzenen';
import { Pfeilspitzen, ModellInhalt, RolleSchild, Form, titelVon } from './Zeichnung';

const MINI_MASSSTAB = 1;   // Maßstab der Modellansicht neben der Animation

/** Mitte eines Elements (Lieferant = Pool, Mitte unter der Nachricht) */
function mitteVon(modell, id) {
  if (id === modell.lieferant?.id) return { x: 1850, y: (modell.lieferant.y0 + modell.lieferant.y1) / 2 };
  return modell.knoten.find((k) => k.id === id) ?? { x: modell.breite / 2, y: modell.hoehe / 2 };
}

/** Element eines Modells als Objekt (für Titel und Art) */
function knotenVon(modell, id) {
  if (id === modell.lieferant?.id) return { ...modell.lieferant, art: 'pool' };
  return modell.knoten.find((k) => k.id === id);
}

/** Größe der kleinen Formsymbole vor den Elementen der Liste [Breite, Höhe] */
const SYMBOL_GROESSE = { ereignis: [26, 15], funktion: [26, 15], xor: [17, 17], und: [17, 17], aufgabe: [26, 17], gateway: [18, 18], start: [16, 16], ende: [16, 16], zwischen: [16, 16] };

/** Kleines Formsymbol vor einem Element der Liste (gleiche Form und Farbe wie im Modell) */
function Symbol({ k }) {
  if (k.art === 'pool') {
    return <svg className="ab-symbol pm-knoten pm-pool-knoten" viewBox="0 0 30 20" aria-hidden="true"><rect className="pm-form" x={2} y={4} width={26} height={12} rx={1} /></svg>;
  }
  const [w, h] = SYMBOL_GROESSE[k.art] ?? [24, 14];
  return (
    <svg className={`ab-symbol pm-knoten pm-${k.art}`} viewBox="0 0 30 20" aria-hidden="true">
      <Form art={k.art} x={15} y={10} w={w} h={h} />
    </svg>
  );
}

export default function ProzessAblauf({ startModell = 'epk', startSzene = 0, onStand }) {
  const t = useT();
  const [szene, setSzene] = useState(startSzene);
  const [lauf, setLauf] = useState(0);            // neu aufbauen (Animation von vorn)
  const [t0, setT0] = useState(0);                // Sprung in die Szene (ms)
  const [modus, setModus] = useState('laeuft');
  const [element, setElement] = useState(0);      // Nummer des Elements in der Szene
  const [mini, setMini] = useState(startModell === 'bpmn' ? 'bpmn' : 'epk');
  const [groesse, setGroesse] = useState(null);
  const uhr = useRef({ basis: 0, start: 0 });
  const kasten = useRef(null);

  const s = SZENEN[szene];
  const modell = MODELLE[mini];
  const liste = s[mini];
  const letzte = SZENEN.length - 1;

  // Neue Szene bzw. Sprung: Uhr ab t0 starten
  useEffect(() => {
    uhr.current = { basis: t0, start: performance.now() };
    // nur bei neuer Szene / neuem Lauf
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [szene, lauf]);

  // Pause hält die Uhr an, Weiterspielen setzt sie fort
  useEffect(() => {
    const u = uhr.current;
    if (modus === 'pause' && u.start != null) { u.basis += performance.now() - u.start; u.start = null; }
    if (modus === 'laeuft' && u.start == null && u.basis < s.dauer) u.start = performance.now();
  }, [modus, s.dauer]);

  /** Szene neu starten (ab = Sprung in ms); sie läuft immer los */
  const springe = useCallback((neu, ab = 0) => {
    setSzene(neu);
    setT0(ab);
    setLauf((n) => n + 1);
    setElement(Math.min(SZENEN[neu][mini].length - 1, Math.floor((ab / SZENEN[neu].dauer) * SZENEN[neu][mini].length)));
    setModus('laeuft');
  }, [mini]);

  // Takt: aktuelles Element bestimmen; am Ende der Szene anhalten (weiter nur von Hand)
  useEffect(() => {
    const takt = setInterval(() => {
      const u = uhr.current;
      const vergangen = u.basis + (u.start != null ? performance.now() - u.start : 0);
      setElement(Math.min(liste.length - 1, Math.floor((vergangen / s.dauer) * liste.length)));
      if (vergangen >= s.dauer && u.start != null) {
        u.basis = s.dauer; u.start = null;
        setModus('fertig');
      }
    }, 100);
    return () => clearInterval(takt);
  }, [liste.length, s.dauer]);

  // Stand nach außen melden (Wechsel zu EPK/BPMN wählt dasselbe Element)
  useEffect(() => { onStand?.({ modell: mini, id: liste[element], szene }); }, [onStand, mini, liste, element, szene]);

  // Größe der kleinen Modellansicht
  useEffect(() => {
    const el = kasten.current;
    if (!el) return undefined;
    const beobachter = new ResizeObserver(() => setGroesse({ w: el.clientWidth, h: el.clientHeight }));
    beobachter.observe(el);
    return () => beobachter.disconnect();
  }, []);

  // Ein Knopf: Pause ↔ Abspielen, am Ende der Szene „Wiederholen“
  const abspielen = () => {
    if (modus === 'laeuft') setModus('pause');
    else if (modus === 'pause') setModus('laeuft');
    else springe(szene, 0);
  };
  const schritt = (richtung) => springe(Math.min(letzte, Math.max(0, szene + richtung)), 0);
  // Klick auf ein Element (Liste oder kleines Modell): dorthin springen, Szene läuft von dort
  const zuElement = (m, id) => {
    const nr = szeneVon(m, id);
    if (nr < 0) return;
    const l = SZENEN[nr][m];
    springe(nr, (l.indexOf(id) / l.length) * SZENEN[nr].dauer + 1);
  };

  const tasten = (e) => {
    if (e.key === 'ArrowRight') { e.preventDefault(); schritt(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); schritt(-1); }
    else if (e.key === ' ') { e.preventDefault(); abspielen(); }
  };

  // Kamera der kleinen Ansicht: aktuelles Element in der Mitte
  const aktuell = liste[element];
  const mitte = mitteVon(modell, aktuell);
  const kamera = groesse
    ? { transform: `translate(${groesse.w / 2 - mitte.x * MINI_MASSSTAB}px, ${groesse.h / 2 - mitte.y * MINI_MASSSTAB}px) scale(${MINI_MASSSTAB})` }
    : undefined;
  const erledigt = useMemo(() => liste.slice(0, element), [liste, element]);

  return (
    <div className="ab-raster" data-modus={modus}>
      <div className="ab-links">
        <div className={`ab-buehne${modus === 'pause' ? ' pausiert' : ''}`} tabIndex={0} onKeyDown={tasten} aria-label={t('Ablauf')}>
          <div className="ab-kopf">
            <span className="ab-nummer">{String(szene + 1).padStart(2, '0')}</span>
            <span className="ab-titel-text">{t(s.titel)}</span>
          </div>
          <AblaufSzene key={`${szene}-${lauf}`} id={s.id} dauer={s.dauer} t0={t0} t={t} titel={t(s.titel)} />
        </div>

        <div className="ab-fortschritt" role="group" aria-label={t('Szenen')}>
          {SZENEN.map((z, i) => (
            <button key={z.id} type="button" className={`ab-segment${i < szene ? ' fertig' : ''}${i === szene ? ' aktuell' : ''}`}
                    data-szene={z.id} aria-label={`${i + 1}. ${t(z.titel)}`} aria-current={i === szene ? 'step' : undefined}
                    onClick={() => springe(i, 0)}>
              {i === szene && (
                <span key={lauf} className={`ab-fuellung${modus === 'pause' ? ' pausiert' : ''}`}
                      style={{ '--d': `${s.dauer}ms`, '--t0': `${t0}ms` }} />
              )}
            </button>
          ))}
        </div>

        <div className="pm-leiste">
          <button type="button" className="btn btn-sekundaer btn-klein ab-zurueck" onClick={() => schritt(-1)} disabled={szene === 0}>
            <i className="bi bi-chevron-left" aria-hidden="true" /> {t('Zurück')}
          </button>
          <button type="button" className="btn btn-sekundaer btn-klein ab-abspielen" onClick={abspielen} aria-pressed={modus === 'laeuft'}>
            {modus === 'laeuft' && <><i className="bi bi-pause-fill" aria-hidden="true" /> {t('Pause')}</>}
            {modus === 'pause' && <><i className="bi bi-play-fill" aria-hidden="true" /> {t('Abspielen')}</>}
            {modus === 'fertig' && <><i className="bi bi-arrow-counterclockwise" aria-hidden="true" /> {t('Wiederholen')}</>}
          </button>
          <span className="pm-zaehler ab-zaehler" aria-live="polite">{t('Szene {n} von {m}', { n: szene + 1, m: SZENEN.length })}</span>
          <button type="button" className={`btn btn-klein ab-weiter ${modus === 'fertig' ? 'btn-primary' : 'btn-sekundaer'}`}
                  onClick={() => schritt(1)} disabled={szene === letzte}>
            {t('Weiter')} <i className="bi bi-chevron-right" aria-hidden="true" />
          </button>
        </div>
      </div>

      <aside className="ab-rechts ab-detail">
        {/* Modell so groß wie die Animation daneben (gleicher Kopf, Fläche 16:9) */}
        <div className="ab-modell">
          <div className="ab-kopf">
            <span className="ab-titel-text">{t('Im Modell')}</span>
            <div className="sprach-schalter ab-mini-schalter" role="group" aria-label={t('Modell')}>
              <button type="button" data-mini="epk" aria-pressed={mini === 'epk'} onClick={() => setMini('epk')}>EPK</button>
              <button type="button" data-mini="bpmn" aria-pressed={mini === 'bpmn'} onClick={() => setMini('bpmn')}>BPMN</button>
            </div>
          </div>
          <div ref={kasten} className="ab-mini" data-modell={mini}>
            <svg className="pm-svg" width="100%" height="100%" role="group" aria-label={mini === 'epk' ? 'EPK' : 'BPMN'}>
              <Pfeilspitzen />
              <g className="pm-kamera" style={kamera}>
                <ModellInhalt modell={modell} t={t} aktiv={aktuell} szene={liste} erledigt={erledigt} ohneLegende
                              onWaehle={(id) => zuElement(mini, id)} />
              </g>
            </svg>
          </div>
        </div>

        <div className="ab-info">
        <h3>{t(s.titel)}</h3>
        <div className="pm-rollen">{s.rollen.map((r) => <RolleSchild key={r} rolle={r} t={t} />)}</div>
        <p>{t(s.text)}</p>

        <ol className="ab-elemente" aria-label={t('Elemente')}>
          {liste.map((id, i) => {
            const k = knotenVon(modell, id);
            return (
              <li key={id}>
                <button type="button" data-element={id} className={`ab-element${i === element ? ' aktiv' : ''}${i < element ? ' erledigt' : ''}`}
                        aria-current={i === element ? 'step' : undefined} onClick={() => zuElement(mini, id)}>
                  <Symbol k={k} />
                  <span className="ab-element-text">
                    <span className="ab-element-art">{t(ART_NAME[k.art])}</span>
                    {k.art === 'pool' ? t(k.text) : titelVon(k, t)}
                  </span>
                </button>
              </li>
            );
          })}
        </ol>

        {s.daten.length > 0 && (
          <div className="pm-abschnitt">
            <span className="info-label">{t('Tabellen')}</span>
            <span className="info-tabellen">{s.daten.map((d) => <code key={d}>{d}</code>)}</span>
          </div>
        )}
        </div>
      </aside>
    </div>
  );
}
