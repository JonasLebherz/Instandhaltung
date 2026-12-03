'use client';
/**
 * app/prozess/AblaufSzenen.js – die Bilder der Ablauf-Animation (eine SVG-Zeichnung je Szene)
 *
 * Alles ist schlichtes SVG mit CSS-Animationen (keine Bild- oder Videodateien):
 *  - Jedes bewegte Teil steckt in einer Hülle mit Klasse und Zeitpunkt --f (Bruchteil der
 *    Szenendauer --d). CSS rechnet daraus die Verzögerung: calc(var(--d) * var(--f) - var(--t0)).
 *    --t0 = Sprung in die Szene hinein (Klick auf ein Element rechts).
 *  - ab-ein (einblenden), ab-pop (aufspringen), ab-weg (ausblenden), ab-flug (von --dx/--dy her
 *    einfliegen, Dauer --l), ab-tippen (Text schreibt sich), ab-blink, ab-dreht.
 *  - Die Animationen laufen mit animation-fill-mode „backwards“: Der Grundzustand ist das Bild am
 *    Ende der Szene. Bei prefers-reduced-motion entfallen die Animationen, das Endbild bleibt.
 *  - Bewegte Hüllen haben selbst kein transform-Attribut (CSS-Transform würde es ersetzen);
 *    die Lage kommt von einer äußeren Gruppe.
 * Farben nur über CSS-Variablen (Abschnitt „Prozessmodelle – Ablauf“ in globals.css).
 * Beispielwerte (Anlagennummer, Namen, Uhrzeiten) sind frei erfunden und nur Bild.
 */
import { PRODUKTNAME } from '@/components/Logo';
import { STATUS_LISTE } from '@/lib/konstanten';

const BREITE = 640;
const HOEHE = 360;

/* ---------------------------------------------------------------------
 * Hüllen für Animationen
 * ------------------------------------------------------------------- */
const Ein = ({ f = 0, art = 'ab-ein', children }) => <g className={art} style={{ '--f': f }}>{children}</g>;
const Pop = ({ f = 0, children }) => <Ein f={f} art="ab-pop">{children}</Ein>;
const Weg = ({ f = 0, children }) => <Ein f={f} art="ab-weg">{children}</Ein>;
/** Fliegt von (dx, dy) her an seinen Platz; l = Dauer als Bruchteil der Szene */
const Flug = ({ f = 0, l = 0.2, dx = 0, dy = 0, children }) => (
  <g className="ab-flug" style={{ '--f': f, '--l': l, '--dx': `${dx}px`, '--dy': `${dy}px` }}>{children}</g>
);
/** Erscheint bei f1 und verschwindet bei f2 */
const Zeitweise = ({ von, bis, children }) => <Ein f={von}><Weg f={bis}>{children}</Weg></Ein>;
/** Lage (eigene Gruppe, damit CSS-Transforms darin nichts überschreiben) */
const Bei = ({ x = 0, y = 0, s = 1, children }) => <g transform={`translate(${x},${y})${s !== 1 ? ` scale(${s})` : ''}`}>{children}</g>;

/* ---------------------------------------------------------------------
 * Bausteine
 * ------------------------------------------------------------------- */

/** Zahnrad (Spindel) im Fenster der Maschine; dreht = läuft */
function Zahnrad({ dreht }) {
  const rad = (
    <g>
      <circle r={15} className="ab-zahnrad" />
      <circle r={5} className="ab-nabe" />
    </g>
  );
  return dreht ? <g className="ab-dreht">{rad}</g> : rad;
}

/** Leuchte der Signalsäule: zustand 'an' | { ab: f } | { bis: f } | null */
function Leuchte({ farbe, zustand, y, blinken }) {
  if (!zustand) return null;
  const licht = <rect x={-8} y={y} width={16} height={11} rx={2} className={`ab-licht ab-licht-${farbe}${blinken ? ' ab-blink' : ''}`} />;
  if (zustand === 'an') return licht;
  if (zustand.ab != null) return <Ein f={zustand.ab}>{licht}</Ein>;
  return <Weg f={zustand.bis}>{licht}</Weg>;
}

/**
 * Maschine mit Fenster, Bedienpult und Signalsäule (vier Leuchten wie in der 3D-Halle).
 * Lage = linke obere Ecke der Säulenspitze; Größe etwa 150 × 170.
 * rot/gruen: Zustand der Leuchten (siehe Leuchte), zahnrad: 'dreht' | { bis } | { ab } | null.
 */
function Maschine({ x, y, s = 1, rot = null, gruen = null, zahnrad = null, qr = false, children }) {
  const drehtBis = zahnrad && zahnrad.bis != null;
  const drehtAb = zahnrad && zahnrad.ab != null;
  return (
    <Bei x={x} y={y} s={s}>
      {/* Signalsäule */}
      <rect x={136} y={6} width={4} height={56} className="ab-saeule" />
      <g transform="translate(138,0)">
        <rect x={-9} y={-2} width={18} height={50} rx={3} className="ab-saeulen-kopf" />
        {[0, 12, 24, 36].map((ly) => <rect key={ly} x={-8} y={ly} width={16} height={11} rx={2} className="ab-licht-aus" />)}
        <Leuchte farbe="rot" zustand={rot} y={0} blinken />
        <Leuchte farbe="gruen" zustand={gruen} y={36} />
      </g>
      {/* Gehäuse, Fenster, Pult */}
      <rect x={0} y={60} width={150} height={100} rx={9} className="ab-gehaeuse" />
      <rect x={14} y={76} width={80} height={56} rx={5} className="ab-fenster" />
      <g transform="translate(54,104)">
        {zahnrad === 'dreht' && <Zahnrad dreht />}
        {!zahnrad && <Zahnrad />}
        {drehtBis && <><Ein f={zahnrad.bis}><Zahnrad /></Ein><Weg f={zahnrad.bis}><Zahnrad dreht /></Weg></>}
        {drehtAb && <><Weg f={zahnrad.ab}><Zahnrad /></Weg><Ein f={zahnrad.ab}><Zahnrad dreht /></Ein></>}
      </g>
      <rect x={104} y={76} width={34} height={44} rx={4} className="ab-pult" />
      <rect x={108} y={80} width={26} height={15} rx={2} className="ab-bildschirm" />
      <circle cx={114} cy={108} r={4} className="ab-nothalt" />
      <circle cx={127} cy={108} r={3} className="ab-taster" />
      <rect x={-6} y={160} width={162} height={9} rx={3} className="ab-sockel" />
      {qr && <Bei x={100} y={128}><QrCode groesse={26} /></Bei>}
      {children}
    </Bei>
  );
}

/** Kleiner QR-Code (Muster nur angedeutet: drei Suchmarken und feste Punkte) */
const QR_PUNKTE = [[4, 1], [5, 3], [3, 4], [5, 5], [1, 5], [4, 6], [6, 4], [3, 6], [6, 6]];
function QrCode({ groesse = 26 }) {
  const z = groesse / 8;
  const marke = (mx, my) => (
    <g key={`${mx}-${my}`}>
      <rect x={mx * z} y={my * z} width={3 * z} height={3 * z} className="ab-qr-dunkel" />
      <rect x={mx * z + z * 0.6} y={my * z + z * 0.6} width={1.8 * z} height={1.8 * z} className="ab-qr-hell" />
      <rect x={mx * z + z} y={my * z + z} width={z} height={z} className="ab-qr-dunkel" />
    </g>
  );
  return (
    <g>
      <rect x={-z * 0.5} y={-z * 0.5} width={groesse} height={groesse} rx={2} className="ab-qr-hell ab-qr-rand" />
      {marke(0, 0)}{marke(4, 0)}{marke(0, 4)}
      {QR_PUNKTE.map(([px, py]) => <rect key={`${px}-${py}`} x={px * z} y={py * z} width={z} height={z} className="ab-qr-dunkel" />)}
    </g>
  );
}

/** Person in Arbeitskleidung; Farbe von Weste und Helm nach Rolle. Lage = Füße. */
function Person({ x, y, rolle = 'produktion', s = 1 }) {
  return (
    <Bei x={x} y={y} s={s}>
      <path d="M-6,0 L-5,-26 M6,0 L5,-26" className="ab-bein" />
      <path d="M-12,-52 L-19,-30 M12,-52 L19,-30" className="ab-arm" />
      <rect x={-13} y={-58} width={26} height={34} rx={8} className={`ab-koerper ab-rolle-${rolle}`} />
      <rect x={-13} y={-42} width={26} height={3} className="ab-reflex" />
      <circle cx={0} cy={-68} r={9} className="ab-kopf" />
      <path d="M-10.5,-70 A10.5,10.5 0 0 1 10.5,-70 L12,-69 L-12,-69 Z" className={`ab-helm ab-rolle-${rolle}`} />
    </Bei>
  );
}

/** Sprechblase mit Text (z. B. „!“) über einer Person */
function Blase({ x, y, text, breite = 26 }) {
  return (
    <Bei x={x} y={y}>
      <rect x={-breite / 2} y={-24} width={breite} height={24} rx={8} className="ab-blase" />
      <path d="M-5,-1 L0,7 L5,-1 Z" className="ab-blase" />
      <text x={0} y={-7.5} textAnchor="middle" className="ab-blase-text">{text}</text>
    </Bei>
  );
}

/** Handy; Lage = linke obere Ecke; Inhalt des Bildschirms als children (Ursprung = Bildschirm) */
function Handy({ x, y, s = 1, children }) {
  return (
    <Bei x={x} y={y} s={s}>
      <rect x={0} y={0} width={48} height={88} rx={8} className="ab-geraet" />
      <rect x={4} y={8} width={40} height={70} rx={3} className="ab-schirm" />
      <Bei x={4} y={8}>{children}</Bei>
    </Bei>
  );
}

/** Server von PitStop 01 */
function Server({ x, y, s = 1 }) {
  return (
    <Bei x={x} y={y} s={s}>
      <rect x={0} y={0} width={92} height={112} rx={9} className="ab-server" />
      {[18, 44, 70].map((sy) => (
        <g key={sy}>
          <rect x={10} y={sy} width={72} height={18} rx={3} className="ab-einschub" />
          <circle cx={20} cy={sy + 9} r={2.6} className="ab-led" />
          <path d={`M30,${sy + 9} H72`} className="ab-schlitz" />
        </g>
      ))}
      <text x={46} y={104} textAnchor="middle" className="ab-klein ab-fett">{PRODUKTNAME}</text>
    </Bei>
  );
}

/** Datenbank-Zylinder (Supabase / PostgreSQL) */
function Datenbank({ x, y }) {
  return (
    <Bei x={x} y={y}>
      <path d="M0,14 V96 A46,14 0 0 0 92,96 V14" className="ab-db" />
      <ellipse cx={46} cy={14} rx={46} ry={14} className="ab-db-deckel" />
      <path d="M0,42 A46,14 0 0 0 92,42 M0,70 A46,14 0 0 0 92,70" className="ab-db-ring" />
      <text x={46} y={132} textAnchor="middle" className="ab-klein ab-fett">PostgreSQL</text>
      <text x={46} y={146} textAnchor="middle" className="ab-klein ab-leise">Supabase</text>
    </Bei>
  );
}

/** Karte der Oberfläche (weiße Fläche mit feinem Rand) */
const Karte = ({ x, y, w, h }) => <rect x={x} y={y} width={w} height={h} rx={10} className="ab-karte" />;

/** Status als Pill (Farben wie in der App: STATUS_LISTE) */
function Status({ x, y, status, t, breite = 104 }) {
  return (
    <Bei x={x} y={y}>
      <rect x={0} y={0} width={breite} height={22} rx={11} className={`ab-pill ab-pill-${STATUS_LISTE[status]}`} />
      <text x={breite / 2} y={15} textAnchor="middle" className="ab-pill-text">{t(status)}</text>
    </Bei>
  );
}

/** Haken im Kreis */
function Haken({ x, y, r = 9, art = 'gut' }) {
  return (
    <Bei x={x} y={y}>
      <circle r={r} className={`ab-haken-kreis ab-haken-${art}`} />
      {art === 'gut'
        ? <path d={`M${-r * 0.45},0 L${-r * 0.1},${r * 0.38} L${r * 0.5},${-r * 0.35}`} className="ab-haken" />
        : <path d={`M${-r * 0.35},${-r * 0.35} L${r * 0.35},${r * 0.35} M${r * 0.35},${-r * 0.35} L${-r * 0.35},${r * 0.35}`} className="ab-haken" />}
    </Bei>
  );
}

/** Raute einer Entscheidung (XOR) mit Frage darunter */
function Raute({ x, y, text, r = 18 }) {
  return (
    <Bei x={x} y={y}>
      <path d={`M0,${-r} L${r},0 L0,${r} L${-r},0 Z`} className="ab-raute" />
      <path d={`M${-r * 0.32},${-r * 0.32} L${r * 0.32},${r * 0.32} M${r * 0.32},${-r * 0.32} L${-r * 0.32},${r * 0.32}`} className="ab-raute-x" />
      {text && <text x={0} y={r + 16} textAnchor="middle" className="ab-klein ab-fett">{text}</text>}
    </Bei>
  );
}

/** Pfeil (Linie mit Spitze); gestrichelt = Alternative */
const Pfeil = ({ d, alt }) => <path d={d} className={`ab-pfeil${alt ? ' ab-pfeil-alt' : ''}`} markerEnd="url(#ab-spitze)" />;

/** Zeile mit Haken in einer Liste (Checkliste, Prüfungen) */
function Pruefzeile({ x, y, text, f, art = 'gut' }) {
  return (
    <Bei x={x} y={y}>
      <rect x={0} y={-11} width={13} height={13} rx={3} className="ab-kaestchen" />
      <Pop f={f}><Bei x={6.5} y={-4.5}><Haken x={0} y={0} r={8} art={art} /></Bei></Pop>
      <text x={22} y={0} className="ab-text">{text}</text>
    </Bei>
  );
}

/** Text, der sich Buchstabe für Buchstabe schreibt (Maske wächst von links) */
function Tippen({ x, y, text, f, l = 0.25, breite = 220, id }) {
  return (
    <g>
      <clipPath id={id}>
        <rect x={x - 2} y={y - 14} width={breite} height={20} className="ab-tippen" style={{ '--f': f, '--l': l }} />
      </clipPath>
      <text x={x} y={y} className="ab-text" clipPath={`url(#${id})`}>{text}</text>
    </g>
  );
}

/** Mauszeiger */
const Zeiger = () => <path d="M0,0 L0,17 L4.5,13 L8,20 L11,18.6 L7.6,11.8 L13,11.8 Z" className="ab-zeiger" />;

/** Klick-Welle */
const Klick = ({ f }) => <g className="ab-welle" style={{ '--f': f }}><circle r={12} className="ab-welle-kreis" /></g>;

/** Lkw des Lieferanten (fährt nach links) */
function Lkw() {
  return (
    <g>
      <rect x={34} y={0} width={86} height={46} rx={4} className="ab-lkw-kasten" />
      <path d="M0,46 V22 L10,8 H32 V46 Z" className="ab-lkw-kabine" />
      <path d="M5,22 L12,12 H27 V22 Z" className="ab-schirm" />
      <circle cx={18} cy={48} r={8} className="ab-rad" />
      <circle cx={96} cy={48} r={8} className="ab-rad" />
    </g>
  );
}

/** Regal im Lager mit drei Fächern; inhalt = Kästen je Fach (Anzahl) */
function Regal({ x, y, faecher = [3, 2, 4] }) {
  return (
    <Bei x={x} y={y}>
      <rect x={0} y={0} width={6} height={160} className="ab-regal-pfosten" />
      <rect x={174} y={0} width={6} height={160} className="ab-regal-pfosten" />
      {[50, 100, 150].map((by) => <rect key={by} x={0} y={by} width={180} height={6} className="ab-regal-boden" />)}
      {faecher.map((n, i) => Array.from({ length: n }, (_, j) => (
        <rect key={`${i}-${j}`} x={12 + j * 26} y={50 * i + 26} width={22} height={24} rx={2} className="ab-kiste" />
      )))}
    </Bei>
  );
}

/** Überschrift oben in der Szene */
const Ueberschrift = ({ x, y, text, anker = 'middle' }) => <text x={x} y={y} textAnchor={anker} className="ab-ueber">{text}</text>;

/* ---------------------------------------------------------------------
 * Szenen
 * ------------------------------------------------------------------- */

function Stoerung({ t }) {
  return (
    <>
      <path d="M0,300 H640" className="ab-boden" />
      <Maschine x={250} y={120} rot={{ ab: 0.35 }} gruen={{ bis: 0.35 }} zahnrad={{ bis: 0.35 }}>
        {/* Funken und Rauch beim Ausfall */}
        <Bei x={54} y={78}>
          <Pop f={0.36}><path d="M-4,-6 L4,-18 L0,-10 L10,-22 M-14,-8 L-20,-20 M14,-4 L22,-12" className="ab-funke" /></Pop>
          <Ein f={0.42}><g className="ab-rauch"><circle cx={-6} cy={-26} r={7} className="ab-rauch-kreis" /><circle cx={6} cy={-36} r={9} className="ab-rauch-kreis" /></g></Ein>
        </Bei>
      </Maschine>
      <Pop f={0.4}>
        <Bei x={250 + 150 + 26} y={150}>
          <path d="M0,-22 L22,16 H-22 Z" className="ab-warnung" />
          <text x={0} y={11} textAnchor="middle" className="ab-warnung-text">!</text>
        </Bei>
      </Pop>
      <Person x={180} y={300} rolle="produktion" />
      <Pop f={0.55}><Blase x={180} y={218} text="!" /></Pop>
      <Ein f={0.65}>
        <Bei x={320} y={340}>
          <text x={0} y={0} textAnchor="middle" className="ab-text ab-fett">{t('Störung bemerkt')}</text>
        </Bei>
      </Ein>
    </>
  );
}

function Erfassen({ t }) {
  return (
    <>
      <Ueberschrift x={160} y={34} text={t('Webseite')} />
      <Ueberschrift x={480} y={34} text={t('QR-Code')} />
      <path d="M320,54 V250" className="ab-trenner" />
      <Bei x={320} y={150}>
        <circle r={20} className="ab-oder" />
        <text x={0} y={5} textAnchor="middle" className="ab-klein ab-fett">{t('oder')}</text>
      </Bei>

      {/* Links: Laptop mit Störungskarte – Werk → Halle → Maschine */}
      <Bei x={40} y={60}>
        <rect x={10} y={0} width={220} height={140} rx={8} className="ab-geraet" />
        <rect x={18} y={8} width={204} height={122} rx={3} className="ab-schirm" />
        <path d="M0,150 H240 L230,140 H10 Z" className="ab-geraet" />
        <clipPath id="ab-laptop-schirm"><rect x={18} y={8} width={204} height={122} /></clipPath>
        <g clipPath="url(#ab-laptop-schirm)">
          {/* Lageplan des Werks, zoomt in eine Halle */}
          <Bei x={120} y={69}>
            {/* Endbild: um die gewählte Maschine (Mitte −41|−11,5) vergrößert */}
            <g className="ab-zoomen" style={{ '--f': 0.1, '--l': 0.3, '--ende': 'scale(1.9) translate(41px, 11.5px)' }}>
              <rect x={-90} y={-50} width={180} height={100} rx={4} className="ab-gelaende" />
              <rect x={-78} y={-40} width={70} height={42} rx={2} className="ab-halle" />
              <rect x={6} y={-40} width={72} height={42} rx={2} className="ab-halle" />
              <rect x={-78} y={12} width={156} height={28} rx={2} className="ab-halle" />
              {[[-70, -32], [-48, -32], [-26, -32], [-70, -16], [-48, -16], [-26, -16]].map(([mx, my]) => (
                <rect key={`${mx}${my}`} x={mx} y={my} width={14} height={9} rx={1.5} className="ab-plan-maschine" />
              ))}
              <Ein f={0.46}><rect x={-48} y={-16} width={14} height={9} rx={1.5} className="ab-plan-maschine gewaehlt" /></Ein>
            </g>
          </Bei>
        </g>
        <Bei x={122} y={70}>
          <Flug f={0.32} l={0.12} dx={70} dy={50}>
            <Klick f={0.44} />
            <Zeiger />
          </Flug>
        </Bei>
      </Bei>

      {/* Rechts: Maschine mit QR-Etikett, Handy scannt */}
      <Maschine x={372} y={78} s={0.78} rot="an" qr />
      <Bei x={516} y={132}>
        <Flug f={0.18} l={0.18} dx={80} dy={40}>
          <Handy x={0} y={0}>
            <Bei x={7} y={20}><QrCode groesse={26} /></Bei>
            <g className="ab-scan" style={{ '--f': 0.36 }}><rect x={2} y={18} width={36} height={2.5} className="ab-scanlinie" /></g>
            <Pop f={0.6}><Bei x={20} y={60}><Haken x={0} y={0} r={8} /></Bei></Pop>
          </Handy>
        </Flug>
      </Bei>

      {/* Beide Wege führen zur ausgewählten Maschine */}
      <Ein f={0.72}>
        <Pfeil d="M160,222 C160,262 230,282 262,292" />
        <Pfeil d="M540,226 C540,272 420,290 378,294" />
      </Ein>
      <Pop f={0.8}>
        <Bei x={320} y={300}>
          <rect x={-118} y={-18} width={236} height={36} rx={18} className="ab-chip" />
          <text x={0} y={5} textAnchor="middle" className="ab-text ab-fett">{t('Maschine ausgewählt')}: ALB-H1-03</text>
        </Bei>
      </Pop>
    </>
  );
}

function Beschreiben({ t }) {
  return (
    <>
      <Karte x={150} y={24} w={340} h={300} />
      <text x={174} y={56} className="ab-titel">{t('Störung melden')}</text>
      <text x={174} y={74} className="ab-klein ab-leise">ALB-H1-03</text>

      <text x={174} y={102} className="ab-klein ab-leise">{t('Beschreibung')}</text>
      <rect x={174} y={108} width={292} height={30} rx={6} className="ab-feld" />
      <Tippen id="ab-tippen-beschreibung" x={184} y={128} text={t('Spindel blockiert, Alarm an der Steuerung')} f={0.06} l={0.3} breite={276} />

      <text x={174} y={160} className="ab-klein ab-leise">{t('Ursache')}</text>
      <rect x={174} y={166} width={140} height={28} rx={6} className="ab-feld" />
      <Ein f={0.38}><text x={184} y={185} className="ab-text">{t('Mechanischer Defekt')}</text></Ein>

      {/* Priorität per Ampel: Rot = hoch */}
      <text x={334} y={160} className="ab-klein ab-leise">{t('Priorität')}</text>
      <Bei x={334} y={166}>
        <rect x={0} y={0} width={86} height={28} rx={6} className="ab-feld" />
        {[['rot', 16], ['orange', 37], ['blau', 58]].map(([farbe, lx]) => <circle key={farbe} cx={lx} cy={14} r={7} className={`ab-prio ab-prio-${farbe}`} />)}
        <Pop f={0.5}><circle cx={16} cy={14} r={11} className="ab-prio-ring" /></Pop>
      </Bei>
      <Ein f={0.52}><text x={428} y={185} className="ab-klein ab-fett">{t('hoch')}</text></Ein>

      <text x={174} y={218} className="ab-klein ab-leise">{t('Fotos')}</text>
      <Pop f={0.62}>
        <Bei x={174} y={224}>
          <rect x={0} y={0} width={46} height={36} rx={5} className="ab-foto" />
          <circle cx={15} cy={13} r={5} className="ab-foto-sonne" />
          <path d="M4,32 L18,20 L28,28 L34,23 L44,32 Z" className="ab-foto-berg" />
        </Bei>
      </Pop>

      <Bei x={346} y={276}>
        <g className="ab-druck" style={{ '--f': 0.8 }}>
          <rect x={0} y={0} width={120} height={32} rx={8} className="ab-knopf" />
          <text x={60} y={21} textAnchor="middle" className="ab-knopf-text">{t('Absenden')}</text>
        </g>
      </Bei>
      <Bei x={470} y={280}>
        <Zeitweise von={0.86} bis={0.99}>
          <Flug f={0.86} l={0.1} dx={-20} dy={20}>
            <path d="M0,0 L34,-14 L22,10 L16,2 Z" className="ab-flieger" />
          </Flug>
        </Zeitweise>
      </Bei>
      <Pop f={0.92}><Bei x={600} y={262}><Haken x={0} y={0} r={14} /></Bei></Pop>
    </>
  );
}

function Pruefen({ t }) {
  return (
    <>
      <Handy x={40} y={120} />
      <Bei x={110} y={154}>
        <Zeitweise von={0.02} bis={0.28}>
          <Flug f={0.04} l={0.2} dx={-50} dy={10}>
            <rect x={0} y={0} width={40} height={28} rx={3} className="ab-umschlag" />
            <path d="M0,0 L20,15 L40,0" className="ab-umschlag-falz" />
          </Flug>
        </Zeitweise>
      </Bei>
      <Ein f={0}><Pfeil d="M96,166 H176" /></Ein>
      <Server x={190} y={110} />

      <Karte x={318} y={74} w={290} h={150} />
      <text x={338} y={102} className="ab-titel">{t('Prüfung auf dem Server')}</text>
      <Pruefzeile x={338} y={132} text={t('Maschine vorhanden')} f={0.3} />
      <Pruefzeile x={338} y={156} text={t('Beschreibung ausgefüllt')} f={0.4} />
      <Pruefzeile x={338} y={180} text={t('Priorität und Ursache gültig')} f={0.5} />
      <Pruefzeile x={338} y={204} text={t('Fotos: Typ und Größe')} f={0.6} />

      <Ein f={0.68}>
        <Pfeil d="M236,226 V252" />
        <Raute x={236} y={276} text={t('Eingaben gültig?')} />
      </Ein>
      <Ein f={0.78}>
        <Pfeil d="M256,276 H410" />
        <text x={330} y={268} textAnchor="middle" className="ab-klein ab-fett ab-gut">{t('ja')}</text>
        <Bei x={420} y={262}><rect x={0} y={0} width={150} height={28} rx={14} className="ab-chip" /><text x={75} y={19} textAnchor="middle" className="ab-text ab-fett">{t('Auftrag gemeldet')}</text></Bei>
      </Ein>
      <Ein f={0.88}>
        <Pfeil d="M216,276 H100 V218" alt />
        <text x={160} y={268} textAnchor="middle" className="ab-klein ab-leise">{t('nein: Hinweis am Feld')}</text>
      </Ein>
    </>
  );
}

function Speichern({ t }) {
  const zeilen = [
    ['stoermeldung', t('Spindel blockiert · hoch')],
    ['wartungsauftrag', null],
    ['auftrag_verlauf', t('gemeldet')],
    ['stoermeldung_foto', t('1 Foto')],
  ];
  return (
    <>
      <Server x={24} y={110} s={0.85} />
      <Ein f={0.04}><text x={108} y={148} className="ab-code">BEGIN</text></Ein>
      <Bei x={108} y={160}>
        <Zeitweise von={0.06} bis={0.2}>
          <Flug f={0.06} l={0.12} dx={-20} dy={0}><circle cx={20} cy={0} r={6} className="ab-paket" /></Flug>
        </Zeitweise>
      </Bei>
      <Pfeil d="M108,160 H160" />
      <Datenbank x={168} y={96} />

      {zeilen.map(([tabelle, wert], i) => (
        <Bei key={tabelle} x={300} y={40 + i * 62}>
          <Flug f={0.18 + i * 0.13} l={0.12} dx={-90} dy={0}>
            <rect x={0} y={0} width={240} height={50} rx={8} className="ab-karte" />
            <rect x={0} y={0} width={240} height={20} rx={8} className="ab-tabelle-kopf" />
            <rect x={0} y={12} width={240} height={8} className="ab-tabelle-kopf" />
            <text x={10} y={14.5} className="ab-code">{tabelle}</text>
            <text x={10} y={39} className="ab-klein ab-leise">+1</text>
            {wert ? <text x={34} y={39} className="ab-text">{wert}</text> : <Status x={34} y={25} status="gemeldet" t={t} />}
          </Flug>
        </Bei>
      ))}
      <Ein f={0.72}><text x={108} y={180} className="ab-code">COMMIT</text></Ein>

      {/* Sofort sichtbar: Punkt auf der Störungskarte und Zahl in der Seitenleiste */}
      <Pop f={0.82}>
        <Bei x={570} y={110}>
          <path d="M0,0 C-14,0 -20,10 -20,18 C-20,32 0,46 0,46 C0,46 20,32 20,18 C20,10 14,0 0,0 Z" className="ab-kartenpunkt" />
          <text x={0} y={24} textAnchor="middle" className="ab-kartenpunkt-text">1</text>
        </Bei>
      </Pop>
      <Pop f={0.88}>
        <Bei x={548} y={190}>
          <rect x={0} y={0} width={84} height={26} rx={8} className="ab-chip" />
          <text x={10} y={17} className="ab-klein">{t('Aufträge')}</text>
          <circle cx={70} cy={13} r={8} className="ab-zahl" />
          <text x={70} y={17} textAnchor="middle" className="ab-zahl-text">1</text>
        </Bei>
      </Pop>
    </>
  );
}

/* Schichtplan der Beispielszene (Mo–Fr, heute = Mittwoch): F/S/N = Früh-/Spät-/Nachtschicht, U = Urlaub */
const BEISPIEL_PLAN = [
  { name: 'M. Keller', plan: 'FFFFF' },
  { name: 'S. Brandt', plan: 'FFFFF' },
  { name: 'J. Wolf', plan: 'SSSSS' },
  { name: 'A. Yilmaz', plan: 'UUUUU' },
];
const SCHICHT_ART = { F: 'frueh', S: 'spaet', N: 'nacht', U: 'urlaub' };

/** Rangliste der Empfehlung: Name, Zustand (Pill), Zusatz, Pill-Farbe */
function Rangzeile({ x, y, f, nr, name, zustand, zusatz, farbe, t }) {
  return (
    <Bei x={x} y={y}>
      <Flug f={f} l={0.1} dx={40} dy={0}>
        <rect x={0} y={0} width={262} height={36} rx={7} className="ab-zeile" />
        <text x={12} y={23} className="ab-text ab-fett">{nr}</text>
        <text x={30} y={16} className="ab-text ab-fett">{name}</text>
        <text x={30} y={30} className="ab-klein ab-leise">{zusatz}</text>
        <rect x={130} y={8} width={124} height={20} rx={10} className={`ab-pill ab-pill-${farbe}`} />
        <text x={192} y={22} textAnchor="middle" className="ab-pill-text">{zustand}</text>
      </Flug>
    </Bei>
  );
}

function Vorschlagen({ t }) {
  const tage = [t('Mo'), t('Di'), t('Mi'), t('Do'), t('Fr')];
  return (
    <>
      {/* Links: Schichtplan aus der Datenbank, heute hervorgehoben */}
      <Karte x={16} y={24} w={300} h={208} />
      <text x={32} y={50} className="ab-titel">{t('Schichtplan')}</text>
      <Ein f={0.06}><text x={300} y={50} textAnchor="end" className="ab-klein ab-leise">{t('Ortszeit')} 10:24</text></Ein>
      <Ein f={0.1}><rect x={202} y={60} width={34} height={164} rx={6} className="ab-heute" /></Ein>
      {tage.map((tag, i) => <text key={tag} x={147 + i * 37} y={76} textAnchor="middle" className="ab-klein ab-leise">{tag}</text>)}
      {BEISPIEL_PLAN.map((p, r) => (
        <Bei key={p.name} x={32} y={88 + r * 34}>
          <text x={0} y={18} className="ab-text">{p.name}</text>
          {[...p.plan].map((z, i) => (
            <g key={i}>
              <rect x={102 + i * 37} y={4} width={26} height={22} rx={5} className={`ab-schicht ab-schicht-${SCHICHT_ART[z]}`} />
              <text x={115 + i * 37} y={19.5} textAnchor="middle" className="ab-schicht-text">{t(`${z}|Schicht`)}</text>
            </g>
          ))}
          {/* Wer jetzt Dienst hat, bekommt einen grünen Punkt */}
          {r < 2 && <Pop f={0.24 + r * 0.04}><circle cx={-8} cy={14} r={4.5} className="ab-dienst" /></Pop>}
        </Bei>
      ))}

      {/* Datenfluss zum Vorschlag */}
      <Ein f={0.3}><Pfeil d="M318,128 H336" /></Ein>

      {/* Rechts: Rangfolge, Erster = Empfehlung */}
      <Karte x={340} y={24} w={286} h={208} />
      <text x={354} y={50} className="ab-titel">{t('Vorschlag')}</text>
      <Rangzeile x={352} y={64} f={0.5} nr="1" name="S. Brandt" zustand={t('Im Dienst bis {zeit}', { zeit: '14:00' })} zusatz={t('passt · 0 offen')} farbe="gruen" t={t} />
      <Rangzeile x={352} y={104} f={0.42} nr="2" name="M. Keller" zustand={t('Im Dienst bis {zeit}', { zeit: '14:00' })} zusatz={t('2 offen')} farbe="gruen" t={t} />
      <Rangzeile x={352} y={144} f={0.58} nr="3" name="J. Wolf" zustand={t('Heute ab {zeit}', { zeit: '14:00' })} zusatz={t('1 offen')} farbe="orange" t={t} />
      <Rangzeile x={352} y={184} f={0.64} nr="4" name="A. Yilmaz" zustand={t('Urlaub')} zusatz={t('passt · 0 offen')} farbe="grau" t={t} />
      <Pop f={0.74}>
        <Bei x={544} y={36}>
          <rect x={0} y={0} width={70} height={18} rx={9} className="ab-pill ab-pill-gruen" />
          <text x={35} y={13} textAnchor="middle" className="ab-pill-text">{t('Empfohlen')}</text>
        </Bei>
      </Pop>

      {/* Unten: die drei Regeln der Rangfolge */}
      {[t('Im Dienst (Schichtplan)'), t('Qualifikation passt zur Ursache'), t('Wenige offene Aufträge')].map((regel, i) => (
        <Ein key={regel} f={0.32 + i * 0.12}>
          <Bei x={16 + i * 206} y={256}>
            <rect x={0} y={0} width={198} height={40} rx={8} className="ab-chip" />
            <circle cx={20} cy={20} r={11} className="ab-regel-nr" />
            <text x={20} y={24.5} textAnchor="middle" className="ab-regel-nr-text">{i + 1}</text>
            <text x={38} y={25} className="ab-klein ab-fett">{regel}</text>
          </Bei>
        </Ein>
      ))}
      <Ein f={0.82}><text x={320} y={330} textAnchor="middle" className="ab-text ab-fett">{t('Mechanischer Defekt')} · {t('Empfohlen')}: S. Brandt</text></Ein>
    </>
  );
}

function Zuweisen({ t }) {
  return (
    <>
      <path d="M0,320 H640" className="ab-boden" />
      <Person x={60} y={320} rolle="schichtleitung" s={1.15} />
      {/* Liste „Nicht zugewiesen“ unter Aufträge */}
      <Karte x={120} y={30} w={380} h={210} />
      <text x={138} y={58} className="ab-titel">{t('Nicht zugewiesen')}</text>
      <Bei x={138} y={74}>
        <rect x={0} y={0} width={344} height={148} rx={8} className="ab-zeile" />
        <rect x={12} y={12} width={50} height={20} rx={10} className="ab-pill ab-pill-rot" />
        <text x={37} y={26} textAnchor="middle" className="ab-pill-text">{t('hoch')}</text>
        <text x={72} y={26} className="ab-text ab-fett">ALB-H1-03</text>
        <text x={152} y={26} className="ab-klein ab-leise">{t('Spindel blockiert')}</text>
        <text x={12} y={58} className="ab-klein ab-leise">{t('Empfohlen')}</text>
        <text x={12} y={76} className="ab-text ab-fett">S. Brandt</text>
        <text x={12} y={92} className="ab-klein ab-leise">{t('Im Dienst bis {zeit}', { zeit: '14:00' })} · {t('passt')}</text>
        {/* Knöpfe */}
        <rect x={176} y={62} width={84} height={28} rx={8} className="ab-knopf-zweit" />
        <text x={218} y={81} textAnchor="middle" className="ab-text">{t('Zuweisen')}</text>
        <rect x={266} y={62} width={68} height={28} rx={8} className="ab-knopf-zweit" />
        <text x={300} y={81} textAnchor="middle" className="ab-text">{t('Andere …')}</text>
        {/* Status springt um */}
        <Bei x={12} y={112}>
          <Weg f={0.5}><Status x={0} y={0} status="gemeldet" t={t} /></Weg>
          <Ein f={0.5}><Status x={0} y={0} status="zugewiesen" t={t} /></Ein>
        </Bei>
        <Pop f={0.52}><Haken x={136} y={123} r={9} /></Pop>
        <Ein f={0.54}><text x={150} y={127} className="ab-text">S. Brandt</text></Ein>
      </Bei>
      <Bei x={356} y={164}>
        <Flug f={0.18} l={0.16} dx={80} dy={60}><Klick f={0.36} /><Zeiger /></Flug>
      </Bei>

      {/* Alternativen: anderen Techniker wählen oder selbst übernehmen */}
      <Ein f={0.66}>
        <Pfeil d="M472,140 C520,140 520,96 540,96" alt />
        <text x={576} y={88} textAnchor="middle" className="ab-klein ab-leise">{t('oder')}</text>
        <Bei x={520} y={98}>
          <rect x={0} y={0} width={112} height={26} rx={8} className="ab-chip" />
          <text x={56} y={17} textAnchor="middle" className="ab-klein">{t('anderer Techniker')}</text>
        </Bei>
      </Ein>
      <Ein f={0.76}>
        <Person x={576} y={320} rolle="instandhaltung" s={1.15} />
        <Bei x={516} y={160}>
          <rect x={0} y={0} width={120} height={30} rx={8} className="ab-knopf-zweit" />
          <text x={60} y={20} textAnchor="middle" className="ab-text">{t('Mir zuweisen')}</text>
        </Bei>
        <text x={576} y={150} textAnchor="middle" className="ab-klein ab-leise">{t('oder')}</text>
      </Ein>
    </>
  );
}

function Chat({ t }) {
  return (
    <>
      <Server x={40} y={110} />
      <Bei x={140} y={140}>
        <Zeitweise von={0.1} bis={0.5}>
          <Flug f={0.12} l={0.3} dx={-250} dy={0}>
            <Bei x={260} y={0}>
              <rect x={-30} y={-16} width={60} height={32} rx={12} className="ab-chat" />
              <circle cx={-12} cy={0} r={3} className="ab-chat-punkt" /><circle cx={0} cy={0} r={3} className="ab-chat-punkt" /><circle cx={12} cy={0} r={3} className="ab-chat-punkt" />
            </Bei>
          </Flug>
        </Zeitweise>
      </Bei>
      <Pfeil d="M140,166 H408" alt />
      <Bei x={420} y={80}>
        <g className="ab-wackeln" style={{ '--f': 0.5 }}>
          <Handy x={0} y={0} s={1.9}>
            <rect x={0} y={0} width={40} height={10} className="ab-schirm-kopf" />
            <Ein f={0.52}>
              <rect x={3} y={16} width={34} height={30} rx={4} className="ab-chat" />
              <path d="M6,24 H33 M6,30 H30 M6,36 H24" className="ab-chat-zeilen" />
              <rect x={3} y={50} width={34} height={9} rx={4.5} className="ab-chat-link" />
            </Ein>
          </Handy>
          <Pop f={0.54}><Bei x={90} y={6}><circle r={11} className="ab-zahl" /><text x={0} y={4} textAnchor="middle" className="ab-zahl-text">1</text></Bei></Pop>
        </g>
      </Bei>
      <Person x={584} y={330} rolle="instandhaltung" />
      <Ein f={0.62}>
        <Karte x={40} y={262} w={360} h={62} />
        <text x={58} y={286} className="ab-text ab-fett">{t('Neuer Auftrag')}: ALB-H1-03 (#1043)</text>
        <text x={58} y={308} className="ab-text ab-link">{t('Auftrag Nr. {nummer} öffnen', { nummer: 1043 })}</text>
      </Ein>
    </>
  );
}

function Beginnen({ t }) {
  return (
    <>
      <path d="M0,300 H640" className="ab-boden" />
      <Maschine x={420} y={130} rot="an" />
      <Bei x={360} y={300}>
        <Flug f={0.02} l={0.36} dx={-260} dy={0}><Person x={0} y={0} rolle="instandhaltung" /></Flug>
      </Bei>
      <Bei x={40} y={40}>
        <Weg f={0.48}><Status x={0} y={0} status="zugewiesen" t={t} /></Weg>
        <Ein f={0.48}><Status x={0} y={0} status="in Arbeit" t={t} /></Ein>
      </Bei>
      <Pop f={0.58}>
        <Bei x={40} y={84}>
          <rect x={0} y={0} width={210} height={34} rx={8} className="ab-chip" />
          <circle cx={18} cy={17} r={9} className="ab-uhr" />
          <path d="M18,11 V17 L22,20" className="ab-uhr-zeiger" />
          <text x={36} y={22} className="ab-text">{t('Arbeitsbeginn')}: 08:42</text>
        </Bei>
      </Pop>
      <Ein f={0.74}>
        <Bei x={40} y={160}>
          <path d="M0,0 H230" className="ab-zeitachse" />
          <circle cx={0} cy={0} r={5} className="ab-punkt-rot" />
          <circle cx={230} cy={0} r={5} className="ab-punkt-blau" />
          <text x={0} y={22} className="ab-klein ab-leise">{t('Meldung')}</text>
          <text x={230} y={22} textAnchor="end" className="ab-klein ab-leise">{t('Arbeitsbeginn')}</text>
          <path d="M0,-14 V-20 H230 V-14" className="ab-klammer" />
          <text x={115} y={-26} textAnchor="middle" className="ab-klein ab-fett">{t('Reaktionszeit')}</text>
        </Bei>
      </Ein>
    </>
  );
}

function Beheben({ t }) {
  return (
    <>
      <path d="M0,300 H640" className="ab-boden" />
      <Maschine x={40} y={130} rot="an" />
      <Person x={230} y={300} rolle="instandhaltung" />
      {/* Schraubenschlüssel arbeitet an der Maschine */}
      <Bei x={196} y={226}>
        <g className="ab-schrauben" style={{ '--f': 0.04 }}>
          <path d="M0,0 L-30,-12" className="ab-schluessel-stiel" />
          <circle cx={-32} cy={-13} r={7} className="ab-schluessel-kopf" />
        </g>
      </Bei>
      <Karte x={290} y={30} w={320} h={160} />
      <text x={310} y={58} className="ab-titel">{t('Checkliste')}</text>
      <Pruefzeile x={310} y={88} text={t('Not-Halt und Sicherung')} f={0.18} />
      <Pruefzeile x={310} y={114} text={t('Spindel und Lager prüfen')} f={0.3} />
      <Pruefzeile x={310} y={140} text={t('Schmierung')} f={0.42} />
      <Pruefzeile x={310} y={166} text={t('Probelauf')} f={0.54} />
      <Ein f={0.64}>
        <Raute x={450} y={234} text={t('Ersatzteil nötig?')} />
      </Ein>
      <Ein f={0.76}>
        <Pfeil d="M432,234 H342" />
        <text x={386} y={226} textAnchor="middle" className="ab-klein ab-fett">{t('ja')}</text>
        <text x={330} y={276} textAnchor="middle" className="ab-klein">{t('Lager')}</text>
        <Bei x={316} y={238}><rect x={0} y={0} width={28} height={24} rx={3} className="ab-kiste" /></Bei>
        <Pfeil d="M468,234 H560" />
        <text x={514} y={226} textAnchor="middle" className="ab-klein ab-fett">{t('nein')}</text>
        <text x={580} y={276} textAnchor="middle" className="ab-klein">{t('Abschluss')}</text>
        <Bei x={580} y={236}><Haken x={0} y={0} r={12} /></Bei>
      </Ein>
    </>
  );
}

function Teil({ t }) {
  return (
    <>
      <Ueberschrift x={130} y={34} text={t('Lager im Werk')} />
      <Regal x={40} y={60} faecher={[3, 2, 4]} />
      {/* Bestand des gebuchten Teils */}
      <Bei x={40} y={238}>
        <text x={0} y={0} className="ab-text ab-fett">{t('Kugellager')}</text>
        <text x={0} y={22} className="ab-klein ab-leise">{t('Bestand')}</text>
        <Weg f={0.62}><text x={62} y={22} className="ab-text ab-fett">3</text></Weg>
        <Ein f={0.62}><text x={62} y={22} className="ab-text ab-fett">2</text></Ein>
      </Bei>

      <Karte x={330} y={40} w={280} h={140} />
      <text x={350} y={68} className="ab-titel">{t('Ersatzteil buchen')}</text>
      <text x={350} y={94} className="ab-text">{t('Kugellager')} × 1</text>
      <Bei x={350} y={110}>
        <g className="ab-druck" style={{ '--f': 0.14 }}>
          <rect x={0} y={0} width={90} height={28} rx={7} className="ab-knopf" />
          <text x={45} y={19} textAnchor="middle" className="ab-knopf-text">{t('Buchen')}</text>
        </g>
      </Bei>
      <Ein f={0.3}>
        <Raute x={520} y={124} r={16} />
        <text x={520} y={162} textAnchor="middle" className="ab-klein ab-fett">3 ≥ 1</text>
      </Ein>
      <Pop f={0.4}><Bei x={556} y={124}><Haken x={0} y={0} r={9} /></Bei></Pop>

      {/* Das Teil wandert aus dem Fach zum Auftrag */}
      <Bei x={420} y={230}>
        <Flug f={0.46} l={0.2} dx={-316} dy={-94}>
          <rect x={0} y={0} width={22} height={24} rx={2} className="ab-kiste gewaehlt" />
        </Flug>
      </Bei>
      <Ein f={0.7}>
        <Bei x={330} y={270}>
          <rect x={0} y={0} width={280} height={40} rx={8} className="ab-karte" />
          <text x={14} y={18} className="ab-code">auftrag_ersatzteil</text>
          <text x={14} y={33} className="ab-klein">+1 · {t('Kugellager')}</text>
          <text x={150} y={18} className="ab-code">lagerbestand</text>
          <text x={150} y={33} className="ab-klein">3 → 2</text>
        </Bei>
      </Ein>
    </>
  );
}

function Bestellen({ t }) {
  return (
    <>
      <Ueberschrift x={130} y={34} text={t('Lager im Werk')} />
      <Regal x={40} y={60} faecher={[3, 0, 4]} />
      {/* Leeres Fach: fehlendes Teil als rot durchsichtiger „Geist“ (wie im 3D-Lager) */}
      <Weg f={0.8}><rect x={52} y={136} width={22} height={24} rx={2} className="ab-geist" /></Weg>
      <Bei x={52} y={136}>
        <Ein f={0.8}><Flug f={0.8} l={0.08} dx={0} dy={-30}><rect x={0} y={0} width={22} height={24} rx={2} className="ab-kiste" /></Flug></Ein>
      </Bei>
      <Bei x={40} y={238}>
        <text x={0} y={0} className="ab-text ab-fett">{t('Kugellager')}</text>
        <text x={0} y={22} className="ab-klein ab-leise">{t('Bestand')}</text>
        <Weg f={0.84}><text x={62} y={22} className="ab-text ab-fett ab-schlecht">0</text></Weg>
        <Ein f={0.84}><text x={62} y={22} className="ab-text ab-fett">4</text></Ein>
      </Bei>

      <Bei x={250} y={60}>
        <Weg f={0.12}><Status x={0} y={0} status="in Arbeit" t={t} breite={128} /></Weg>
        <Ein f={0.12}><Status x={0} y={0} status="wartet auf Teil" t={t} breite={128} /></Ein>
      </Bei>
      {/* Bestellung geht an den Lieferanten */}
      <Pop f={0.22}>
        <Bei x={250} y={100}>
          <rect x={0} y={0} width={128} height={56} rx={6} className="ab-karte" />
          <text x={10} y={20} className="ab-text ab-fett">{t('Bestellung')}</text>
          <text x={10} y={40} className="ab-klein">{t('Kugellager')} × 4</text>
        </Bei>
      </Pop>
      <Ein f={0.3}><Pfeil d="M382,128 H480" alt /></Ein>
      <Bei x={490} y={60}>
        <path d="M0,40 L50,10 L100,40 V110 H0 Z" className="ab-lieferant" />
        <rect x={38} y={70} width={24} height={40} className="ab-tor" />
        <text x={50} y={130} textAnchor="middle" className="ab-klein ab-fett">{t('Lieferant')}</text>
      </Bei>
      {/* Lkw fährt zum Werk */}
      <path d="M0,316 H640" className="ab-strasse" />
      <Bei x={250} y={262}>
        <Ein f={0.42}><Flug f={0.42} l={0.3} dx={300} dy={0}><Lkw /></Flug></Ein>
      </Bei>
      <Ein f={0.88}>
        <Bei x={250} y={200}>
          <rect x={0} y={0} width={190} height={30} rx={15} className="ab-chip" />
          <text x={95} y={20} textAnchor="middle" className="ab-text ab-fett">{t('Lieferung gebucht')}</text>
        </Bei>
      </Ein>
    </>
  );
}

function Abschliessen({ t }) {
  return (
    <>
      <Karte x={40} y={24} w={340} h={300} />
      <text x={62} y={56} className="ab-titel">{t('Auftrag')} #1043</text>
      <text x={62} y={86} className="ab-klein ab-leise">{t('Maßnahme')}</text>
      <rect x={62} y={92} width={296} height={30} rx={6} className="ab-feld" />
      <Tippen id="ab-tippen-massnahme" x={72} y={112} text={t('Lager getauscht, Probelauf ohne Befund')} f={0.06} l={0.26} breite={280} />
      <text x={62} y={146} className="ab-klein ab-leise">{t('Ende')}</text>
      <rect x={62} y={152} width={130} height={28} rx={6} className="ab-feld" />
      <Ein f={0.36}><text x={72} y={171} className="ab-text">10:15</text></Ein>
      <text x={210} y={146} className="ab-klein ab-leise">{t('Status')}</text>
      <Bei x={210} y={155}>
        <Weg f={0.46}><Status x={0} y={0} status="in Arbeit" t={t} breite={120} /></Weg>
        <Ein f={0.46}><Status x={0} y={0} status="erledigt" t={t} breite={120} /></Ein>
      </Bei>
      <Bei x={238} y={270}>
        <g className="ab-druck" style={{ '--f': 0.56 }}>
          <rect x={0} y={0} width={120} height={32} rx={8} className="ab-knopf" />
          <text x={60} y={21} textAnchor="middle" className="ab-knopf-text">{t('Speichern')}</text>
        </g>
      </Bei>

      <Server x={420} y={30} s={0.7} />
      <Karte x={400} y={124} w={210} h={120} />
      <Pruefzeile x={416} y={152} text={t('Maßnahme ausgefüllt')} f={0.64} />
      <Pruefzeile x={416} y={178} text={t('Arbeitsbeginn')} f={0.72} />
      <Pruefzeile x={416} y={204} text={t('Endzeit')} f={0.8} />
      <Ein f={0.88}><text x={416} y={232} className="ab-klein ab-leise">{t('sonst: Hinweis am Feld')}</text></Ein>
      <Pop f={0.9}><Bei x={505} y={290}><Haken x={0} y={0} r={16} /></Bei></Pop>
    </>
  );
}

function Behoben({ t }) {
  const kennzahlen = [[t('MTTR'), [18, 26, 14, 22, 12]], [t('Ausfallzeit'), [24, 30, 20, 26, 16]], [t('Verfügbarkeit'), [30, 32, 31, 33, 34]]];
  return (
    <>
      <path d="M0,300 H640" className="ab-boden" />
      <Maschine x={50} y={130} rot={{ bis: 0.16 }} gruen={{ ab: 0.2 }} zahnrad={{ ab: 0.2 }} />
      <Pop f={0.3}>
        <Bei x={125} y={60}>
          <rect x={-90} y={-20} width={180} height={34} rx={17} className="ab-chip ab-chip-gut" />
          <text x={0} y={2} textAnchor="middle" className="ab-text ab-fett">{t('Störung behoben')}</text>
        </Bei>
      </Pop>
      {kennzahlen.map(([name, werte], i) => (
        <Pop key={name} f={0.45 + i * 0.12}>
          <Bei x={290} y={40 + i * 92}>
            <rect x={0} y={0} width={320} height={78} rx={10} className="ab-karte" />
            <text x={16} y={26} className="ab-text ab-fett">{name}</text>
            {werte.map((h, j) => (
              <rect key={j} x={190 + j * 22} y={64 - h} width={14} height={h} rx={2} className={`ab-balken${j === werte.length - 1 ? ' neu' : ''}`} />
            ))}
            <text x={16} y={58} className="ab-code">{['v_mttr_maschine', 'v_ausfallzeit_maschine', 'v_kennzahlen_standort'][i]}</text>
          </Bei>
        </Pop>
      ))}
    </>
  );
}

const ZEICHNUNGEN = {
  stoerung: Stoerung, erfassen: Erfassen, beschreiben: Beschreiben, pruefen: Pruefen, speichern: Speichern,
  vorschlagen: Vorschlagen, zuweisen: Zuweisen, chat: Chat, beginnen: Beginnen, beheben: Beheben, teil: Teil, bestellen: Bestellen,
  abschliessen: Abschliessen, behoben: Behoben,
};

/**
 * Zeichnung einer Szene. dauer = Länge in ms, t0 = Sprung in die Szene (ms).
 * Wird mit neuem key neu aufgebaut, damit die Animationen von vorn laufen.
 */
export default function AblaufSzene({ id, dauer, t0 = 0, t, titel }) {
  const Zeichnung = ZEICHNUNGEN[id];
  return (
    <svg className="ab-szene" data-szene={id} viewBox={`0 0 ${BREITE} ${HOEHE}`} role="img" aria-label={titel}
         style={{ '--d': `${dauer}ms`, '--t0': `${t0}ms` }}>
      <defs>
        <marker id="ab-spitze" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
          <path d="M0,1 L9,5 L0,9 z" className="ab-spitze" />
        </marker>
      </defs>
      <Zeichnung t={t} />
    </svg>
  );
}
