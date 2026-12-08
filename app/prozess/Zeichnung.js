'use client';
/**
 * app/prozess/Zeichnung.js – Bausteine zum Zeichnen von EPK und BPMN (SVG)
 *
 * Gemeinsam genutzt von der großen Ansicht (ProzessModelle.js) und der kleinen Modellansicht
 * neben der Ablauf-Animation (ProzessAblauf.js): Formen, Elemente als Knöpfe, Kanten,
 * Legende, Beteiligte, Bahnen, Pfeilspitzen und der ganze Inhalt eines Modells (ModellInhalt).
 */
import { T } from '@/lib/sprache';
import { RollenAbzeichen } from '@/components/PersonWahl';
import { INHALT, GROESSE, ART_NAME, zeilen } from './modelle';

export const XOR_TITEL = {
  meldeweg: T('Webseite oder QR-Code?'), 'eingaben-gueltig': T('Eingaben gültig?'), 'ersatzteil-noetig': T('Ersatzteil nötig?'), 'bestand-reicht': T('Bestand reicht?'),
  'abschluss-gueltig': T('Angaben vollständig?'), zusammen: T('Zusammenführung'),
};
const ROLLEN_REIHENFOLGE = ['Produktion', 'Schichtleitung', 'Instandhaltung', 'System'];

/** Linienzug mit runden Ecken (Radius r) als SVG-Pfad */
export function pfadD(p, r = 8) {
  let d = `M${p[0][0]},${p[0][1]}`;
  for (let i = 1; i < p.length - 1; i += 1) {
    const [x0, y0] = p[i - 1], [x1, y1] = p[i], [x2, y2] = p[i + 1];
    const l1 = Math.hypot(x1 - x0, y1 - y0), l2 = Math.hypot(x2 - x1, y2 - y1);
    const rr = Math.min(r, l1 / 2, l2 / 2);
    d += ` L${x1 - ((x1 - x0) / l1) * rr},${y1 - ((y1 - y0) / l1) * rr} Q${x1},${y1} ${x1 + ((x2 - x1) / l2) * rr},${y1 + ((y2 - y1) / l2) * rr}`;
  }
  const [xe, ye] = p[p.length - 1];
  return `${d} L${xe},${ye}`;
}

/** Mehrzeiliger, mittig gesetzter Text */
export function Text({ x, y, text, max, groesse = 12, zeile = 14, klasse = 'pm-text', anker = 'middle' }) {
  const z = zeilen(text, max);
  const y0 = y - ((z.length - 1) * zeile) / 2 + groesse * 0.36;
  return (
    <text className={klasse} x={x} y={y0} textAnchor={anker} fontSize={groesse}>
      {z.map((s, i) => <tspan key={i} x={x} dy={i === 0 ? 0 : zeile}>{s}</tspan>)}
    </text>
  );
}

/** Symbol für den Aufgabentyp (BPMN) oben links in der Aufgabe */
function AufgabenSymbol({ typ, x, y }) {
  if (typ === 'benutzer') {
    return (
      <g className="pm-symbol">
        <circle cx={x + 6} cy={y + 4} r={3.4} />
        <path d={`M${x},${y + 15} q0,-7 6,-7 q6,0 6,7 z`} />
      </g>
    );
  }
  if (typ === 'senden') {
    return (
      <g className="pm-symbol-voll">
        <rect x={x} y={y + 2} width={15} height={11} rx={1.5} />
        <path d={`M${x + 1},${y + 3} L${x + 7.5},${y + 8.5} L${x + 14},${y + 3}`} className="pm-umschlag-falz" />
      </g>
    );
  }
  // Service: Zahnrad (Ring mit gestricheltem, dickem Rand = Zähne)
  return (
    <g className="pm-symbol">
      <circle cx={x + 7} cy={y + 7} r={5} className="pm-zahnrad" />
      <circle cx={x + 7} cy={y + 7} r={2} />
    </g>
  );
}

/** Form eines Elements (auch für die Legende in kleinerer Größe) */
export function Form({ art, typ, x, y, w, h }) {
  switch (art) {
    case 'ereignis': {
      const s = Math.min(12, w / 6);
      return <polygon className="pm-form" points={`${x - w / 2},${y} ${x - w / 2 + s},${y - h / 2} ${x + w / 2 - s},${y - h / 2} ${x + w / 2},${y} ${x + w / 2 - s},${y + h / 2} ${x - w / 2 + s},${y + h / 2}`} />;
    }
    case 'funktion':
      return <rect className="pm-form" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={Math.min(9, h / 4)} />;
    case 'xor': {
      const r = Math.min(w, h) / 2;
      return (
        <>
          <circle className="pm-form" cx={x} cy={y} r={r} />
          <text className="pm-xor-text" x={x} y={y + r * 0.2} textAnchor="middle" fontSize={r * 0.55}>XOR</text>
        </>
      );
    }
    case 'und': {
      // UND-Konnektor: Kreis mit ∧ (alle eingehenden Wege müssen eingetreten sein)
      const r = Math.min(w, h) / 2;
      return (
        <>
          <circle className="pm-form" cx={x} cy={y} r={r} />
          <text className="pm-xor-text" x={x} y={y + r * 0.32} textAnchor="middle" fontSize={r * 1.0}>∧</text>
        </>
      );
    }
    case 'org': {
      const dx = w / 2 - Math.max(8, w * 0.12);
      const dy = (h / 2) * Math.sqrt(1 - (dx / (w / 2)) ** 2);
      return (
        <>
          <ellipse className="pm-form" cx={x} cy={y} rx={w / 2} ry={h / 2} />
          <line className="pm-form-linie" x1={x - dx} y1={y - dy} x2={x - dx} y2={y + dy} />
        </>
      );
    }
    case 'system':
      return (
        <>
          <rect className="pm-form" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={2} />
          <line className="pm-form-linie" x1={x - w / 2 + 7} y1={y - h / 2} x2={x - w / 2 + 7} y2={y + h / 2} />
          <line className="pm-form-linie" x1={x + w / 2 - 7} y1={y - h / 2} x2={x + w / 2 - 7} y2={y + h / 2} />
        </>
      );
    case 'info':
      return <rect className="pm-form" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={2} />;
    case 'aufgabe':
      return (
        <>
          <rect className="pm-form" x={x - w / 2} y={y - h / 2} width={w} height={h} rx={10} />
          {typ && <AufgabenSymbol typ={typ} x={x - w / 2 + 7} y={y - h / 2 + 6} />}
        </>
      );
    case 'gateway': {
      const r = w / 2;
      const k = r * 0.36;
      return (
        <>
          <polygon className="pm-form" points={`${x},${y - r} ${x + r},${y} ${x},${y + r} ${x - r},${y}`} />
          <path className="pm-gateway-x" d={`M${x - k},${y - k} L${x + k},${y + k} M${x + k},${y - k} L${x - k},${y + k}`} />
        </>
      );
    }
    case 'start':
    case 'ende':
      return <circle className="pm-form" cx={x} cy={y} r={w / 2} />;
    case 'zwischen': {
      const r = w / 2;
      return (
        <>
          <circle className="pm-form" cx={x} cy={y} r={r} />
          <circle className="pm-form-innen" cx={x} cy={y} r={r - 3.5} />
          <rect className="pm-form-linie" x={x - r * 0.45} y={y - r * 0.3} width={r * 0.9} height={r * 0.6} fill="none" />
          <path className="pm-form-linie" d={`M${x - r * 0.45},${y - r * 0.3} L${x},${y + r * 0.05} L${x + r * 0.45},${y - r * 0.3}`} fill="none" />
        </>
      );
    }
    default:
      return null;
  }
}

/** Ein Element des Modells mit Form und Text, als Knopf */
export function Knoten({ k, titel, artName, aktiv, neben, inSzene, erledigt, onWaehle }) {
  const [w, h] = GROESSE[k.art];
  const klassen = `pm-knoten pm-${k.art}${k.typ ? ` pm-${k.typ}` : ''}${aktiv ? ' aktiv' : ''}${neben ? ' neben' : ''}`
    + `${inSzene ? ' in-szene' : ''}${erledigt ? ' erledigt' : ''}`;
  let beschriftung = null;
  if (k.text) {
    if (k.art === 'aufgabe') beschriftung = <Text x={k.x + 5} y={k.y + 3} text={titel} max={17} />;
    else if (['gateway', 'start', 'ende', 'zwischen'].includes(k.art)) {
      const unten = k.beschriftung !== 'o';
      // Gateways schmal umbrechen, damit sich Nachbarbeschriftungen nicht berühren
      const max = k.art === 'gateway' ? 13 : 20;
      const z = zeilen(titel, max).length;
      const y = unten ? k.y + h / 2 + 4 + (z * 13) / 2 : k.y - h / 2 - 8 - (z * 13) / 2 + 3;
      beschriftung = <Text x={k.x} y={y} text={titel} max={max} groesse={11.5} zeile={13} klasse="pm-text pm-text-aussen" />;
    } else if (['org', 'system', 'info'].includes(k.art)) {
      beschriftung = <Text x={k.x + (k.art === 'org' ? 4 : 0)} y={k.y} text={titel} max={k.art === 'org' ? 17 : 19} groesse={11} zeile={13} />;
    } else beschriftung = <Text x={k.x} y={k.y} text={titel} max={k.art === 'ereignis' ? 22 : 23} />;
  }
  return (
    <g className={klassen} data-knoten={k.id} role="button" tabIndex={0} aria-pressed={aktiv}
       aria-label={`${artName}: ${titel}`}
       onClick={(e) => onWaehle(k.zu ?? k.id, e)}
       onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onWaehle(k.zu ?? k.id, e); } }}>
      <Form art={k.art} typ={k.typ} x={k.x} y={k.y} w={w} h={h} />
      {beschriftung}
    </g>
  );
}

/** Kante: Kontrollfluss, Zuordnung, Datenfluss oder Nachrichtenfluss */
export function Kante({ e, aktiv, t }) {
  const spitze = aktiv ? 'url(#pm-pfeil-aktiv)' : 'url(#pm-pfeil)';
  const eigenschaften = {
    fluss: { markerEnd: spitze },
    zuordnung: {},
    daten: { markerEnd: aktiv ? 'url(#pm-pfeil-aktiv)' : 'url(#pm-pfeil-leise)', markerStart: e.beidseitig ? (aktiv ? 'url(#pm-pfeil-aktiv)' : 'url(#pm-pfeil-leise)') : undefined },
    nachricht: { markerEnd: aktiv ? 'url(#pm-offen-aktiv)' : 'url(#pm-offen)', markerStart: 'url(#pm-kreis)' },
  }[e.art];
  return (
    <g className={`pm-kante pm-kante-${e.art}${aktiv ? ' aktiv' : ''}`}>
      <path d={pfadD(e.punkte)} {...eigenschaften} />
      {e.beschriftung && (
        <text className="pm-kanten-text" x={e.beschriftung.x} y={e.beschriftung.y} textAnchor={e.beschriftung.anker ?? 'start'} fontSize={11.5}>
          {t(e.beschriftung.text)}
        </text>
      )}
    </g>
  );
}

/** Legende im Modell (steht mit im Bild, z. B. für die Präsentation) */
export function Legende({ modell, t }) {
  const epk = modell.id === 'epk';
  const eintraege = epk
    ? [['ereignis', T('Ereignis')], ['funktion', T('Funktion')], ['org', T('Organisationseinheit')], ['system', T('Anwendungssystem')],
      ['info', T('Informationsobjekt')], ['xor', T('XOR-Konnektor (entweder – oder)')], ['und', T('UND-Konnektor (beides)')], ['fluss', T('Kontrollfluss')], ['daten', T('Datenfluss (lesen bzw. schreiben)')]]
    : [['start', T('Startereignis')], ['zwischen', T('Zwischenereignis (Nachricht)')], ['ende', T('Endereignis')], ['benutzer', T('Benutzeraufgabe')],
      ['service', T('Serviceaufgabe')], ['senden', T('Sendeaufgabe')], ['gateway', T('Exklusives Gateway')], ['fluss', T('Sequenzfluss')], ['nachricht', T('Nachrichtenfluss')]];
  const { x, y } = modell.legende;
  const breite = epk ? 540 : modell.breite - 2 * x;
  const hoehe = epk ? 250 : 44;
  return (
    <g className="pm-legende" transform={`translate(${x},${y})`} aria-hidden="true">
      <rect className="pm-feld" width={breite} height={hoehe} rx={10} />
      {epk && <text className="pm-feld-titel" x={20} y={30} fontSize={13}>{t('Legende')}</text>}
      {eintraege.map(([art, text], i) => {
        const sx = epk ? 20 + (i % 2) * 262 : 18 + i * 250;
        const sy = epk ? 66 + Math.floor(i / 2) * 37 : 22;
        const mitte = sx + 30;
        let form;
        if (art === 'fluss' || art === 'daten' || art === 'nachricht') {
          form = (
            <g className={`pm-kante pm-kante-${art}`}>
              <path d={`M${sx + 2},${sy} L${sx + 58},${sy}`}
                    markerEnd={art === 'fluss' ? 'url(#pm-pfeil)' : art === 'daten' ? 'url(#pm-pfeil-leise)' : 'url(#pm-offen)'}
                    markerStart={art === 'nachricht' ? 'url(#pm-kreis)' : undefined} />
            </g>
          );
        } else if (['benutzer', 'service', 'senden'].includes(art)) {
          form = <g className="pm-knoten pm-aufgabe"><Form art="aufgabe" typ={art} x={mitte} y={sy} w={56} h={30} /></g>;
        } else {
          const [w, h] = { ereignis: [58, 24], funktion: [58, 24], org: [58, 24], system: [58, 24], info: [58, 24], xor: [24, 24], und: [24, 24],
            start: [24, 24], ende: [24, 24], zwischen: [24, 24], gateway: [28, 28] }[art];
          form = <g className={`pm-knoten pm-${art}`}><Form art={art} x={mitte} y={sy} w={w} h={h} /></g>;
        }
        return (
          <g key={art}>
            {form}
            <text className="pm-text" x={sx + 70} y={sy + 4} fontSize={12}>{t(text)}</text>
          </g>
        );
      })}
    </g>
  );
}

/** Wer macht was (nur EPK, freie Fläche oben rechts) – aus den Rollen der Funktionen berechnet */
export function Beteiligte({ modell, t }) {
  const gruppen = ROLLEN_REIHENFOLGE.map((rolle) => ({
    rolle,
    funktionen: modell.knoten.filter((k) => k.art === 'funktion' && INHALT[k.k]?.rollen?.includes(rolle)).map((k) => t(k.text)),
  }));
  const { x, y, breite } = modell.beteiligte;
  let yy = 70;
  const zeilenJeGruppe = gruppen.map((g) => zeilen(g.funktionen.join(' · '), 104));
  const hoehe = 70 + zeilenJeGruppe.reduce((s, z) => s + 30 + z.length * 17 + 14, 0);
  return (
    <g className="pm-beteiligte" transform={`translate(${x},${y})`} aria-hidden="true">
      <rect className="pm-feld" width={breite} height={hoehe} rx={10} />
      <text className="pm-feld-titel" x={22} y={36} fontSize={13}>{t('Beteiligte')}</text>
      {gruppen.map((g, i) => {
        const y0 = yy;
        yy += 30 + zeilenJeGruppe[i].length * 17 + 14;
        const system = g.rolle === 'System';
        return (
          <g key={g.rolle}>
            <g className={`pm-knoten pm-${system ? 'system' : 'org'}`}>
              <Form art={system ? 'system' : 'org'} x={58} y={y0 + 6} w={68} h={24} />
            </g>
            <text className="pm-text" x={104} y={y0 + 10} fontSize={13} fontWeight={600}>
              {system ? t('PitStop 01 (Anwendungssystem)') : t(g.rolle)}
              <tspan className="pm-text-leise" fontWeight={400}>{`  ·  ${t('{n} Funktionen', { n: g.funktionen.length })}`}</tspan>
            </text>
            <text className="pm-text pm-text-leise" x={104} y={y0 + 32} fontSize={12}>
              {zeilenJeGruppe[i].map((z, j) => <tspan key={j} x={104} dy={j === 0 ? 0 : 17}>{z}</tspan>)}
            </text>
          </g>
        );
      })}
    </g>
  );
}

/** Pool, Bahnen und Lieferant (BPMN) */
export function Bahnen({ modell, t, aktiv, onWaehle }) {
  const { pool, bahnen, lieferant } = modell;
  const mitteY = (pool.y0 + pool.y1) / 2;
  return (
    <g className="pm-bahnen">
      <rect className="pm-pool" x={pool.x0} y={pool.y0} width={pool.x1 - pool.x0} height={pool.y1 - pool.y0} />
      <rect className="pm-pool-kopf" x={pool.x0} y={pool.y0} width={30} height={pool.y1 - pool.y0} />
      <text className="pm-bahn-text" transform={`translate(${pool.x0 + 20},${mitteY}) rotate(-90)`} textAnchor="middle" fontSize={13}>{t(pool.text)}</text>
      {bahnen.map((b) => (
        <g key={b.id}>
          <rect className="pm-bahn" x={pool.x0 + 30} y={b.y0} width={pool.x1 - pool.x0 - 30} height={b.y1 - b.y0} />
          <rect className="pm-bahn-kopf" x={pool.x0 + 30} y={b.y0} width={30} height={b.y1 - b.y0} />
          <text className="pm-bahn-text" transform={`translate(${pool.x0 + 50},${(b.y0 + b.y1) / 2}) rotate(-90)`} textAnchor="middle" fontSize={12.5}>{t(b.text)}</text>
        </g>
      ))}
      <g className={`pm-knoten pm-pool-knoten${aktiv === lieferant.id ? ' aktiv' : ''}`} data-knoten={lieferant.id} role="button" tabIndex={0}
         aria-pressed={aktiv === lieferant.id} aria-label={`${t(ART_NAME.pool)}: ${t(lieferant.text)}`}
         onClick={(e) => onWaehle(lieferant.id, e)}
         onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onWaehle(lieferant.id, e); } }}>
        <rect className="pm-form" x={lieferant.x0} y={lieferant.y0} width={lieferant.x1 - lieferant.x0} height={lieferant.y1 - lieferant.y0} />
        <text className="pm-text" x={(lieferant.x0 + lieferant.x1) / 2} y={(lieferant.y0 + lieferant.y1) / 2 + 5} textAnchor="middle" fontSize={13} fontWeight={600}>{t(lieferant.text)}</text>
      </g>
    </g>
  );
}

/** Rolle als Abzeichen (System und Lieferant zusätzlich zu den drei Rollen der Personen) */
export function RolleSchild({ rolle, t }) {
  if (rolle === 'System') return <span className="rollen-abzeichen rolle-system"><i className="bi bi-cpu" aria-hidden="true" /> PitStop 01</span>;
  if (rolle === 'Lieferant') return <span className="rollen-abzeichen rolle-extern"><i className="bi bi-truck" aria-hidden="true" /> {t('Lieferant')}</span>;
  return <RollenAbzeichen rolle={rolle} />;
}

/** Pfeilspitzen und Endmarken (einmal je SVG in <defs>) */
export function Pfeilspitzen() {
  return (
    <defs>
      <marker id="pm-pfeil" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="9" markerHeight="9" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
        <path d="M0,1 L9,5 L0,9 z" className="pm-spitze" />
      </marker>
      <marker id="pm-pfeil-aktiv" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="10" markerHeight="10" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
        <path d="M0,1 L9,5 L0,9 z" className="pm-spitze-aktiv" />
      </marker>
      <marker id="pm-pfeil-leise" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
        <path d="M0,1 L9,5 L0,9 z" className="pm-spitze-leise" />
      </marker>
      <marker id="pm-offen" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1,1 L9,5 L1,9 z" className="pm-spitze-offen" />
      </marker>
      <marker id="pm-offen-aktiv" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
        <path d="M1,1 L9,5 L1,9 z" className="pm-spitze-offen aktiv" />
      </marker>
      <marker id="pm-kreis" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="9" markerHeight="9" orient="auto" markerUnits="userSpaceOnUse">
        <circle cx="5" cy="5" r="3.6" className="pm-spitze-offen" />
      </marker>
    </defs>
  );
}

/** Titel eines Elements: eigener Text, sonst (XOR ohne Text) der Titel der Entscheidung */
export function titelVon(k, t) {
  return k.text ? t(k.text) : t(XOR_TITEL[k.k] ?? XOR_TITEL.zusammen);
}

/**
 * Ganzer Inhalt eines Modells (ohne Kamera): Bahnen bzw. Beteiligte, Legende, Anmerkungen,
 * Kanten und Elemente. aktiv = gewähltes Element, szene = Elemente der laufenden Ablauf-Szene
 * (werden leicht hervorgehoben), erledigt = schon gezeigte Elemente dieser Szene.
 */
export function ModellInhalt({ modell, t, aktiv, onWaehle, szene, erledigt, ohneLegende = false }) {
  return (
    <>
      {modell.id === 'bpmn' && <Bahnen modell={modell} t={t} aktiv={aktiv} onWaehle={onWaehle} />}
      {modell.id === 'epk' && !ohneLegende && <Beteiligte modell={modell} t={t} />}
      {!ohneLegende && <Legende modell={modell} t={t} />}
      {modell.anmerkungen?.map((a) => (
        <g key={a.zu} className="pm-anmerkung" aria-hidden="true">
          <path className="pm-kante-zuordnung pm-assoziation" d={`M${a.von[0]},${a.von[1]} L${a.x},${a.y + 18}`} />
          <path className="pm-klammer" d={`M${a.x + 10},${a.y} L${a.x},${a.y} L${a.x},${a.y + 36} L${a.x + 10},${a.y + 36}`} />
          <Text x={a.x + 8} y={a.y + 18} text={t(a.text)} max={30} groesse={11.5} zeile={14} anker="start" klasse="pm-text pm-text-leise" />
        </g>
      ))}
      <g className="pm-kanten">
        {modell.kanten.map((e, i) => <Kante key={i} e={e} t={t} aktiv={!!aktiv && (e.von === aktiv || e.nach === aktiv)} />)}
      </g>
      {modell.knoten.map((k) => (
        <Knoten key={k.id} k={k} titel={titelVon(k, t)} artName={t(ART_NAME[k.art])} onWaehle={onWaehle}
                aktiv={aktiv === k.id} neben={!!aktiv && k.zu === aktiv}
                inSzene={!!szene && (szene.includes(k.id) || szene.includes(k.zu))} erledigt={!!erledigt && erledigt.includes(k.id)} />
      ))}
    </>
  );
}
