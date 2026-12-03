'use client';
/**
 * components/Seitenleiste.js – Hauptnavigation links
 *
 * Zwei Zustände (gemerkt im Browser unter localStorage "seitenleiste"):
 *  - eingeklappt ("zu"): nur Symbole; beim Darüberfahren erscheint der Name daneben
 *  - aufgeklappt ("auf"): Symbole mit Text, gruppiert nach Bereichen
 * Der Zustand steht als Attribut data-leiste am <html>-Element. Ein kleines
 * Skript in app/layout.js setzt es schon vor dem ersten Anzeigen, damit nichts
 * springt. Ohne gespeicherte Wahl ist die Leiste auf großen Bildschirmen offen.
 *
 * Unter „Störungskarte“ stehen die Favoriten (angepinnte Kartenansichten, components/Favoriten.js).
 *
 * Unten: Sprache (Deutsch/Englisch), Darstellung (Hell/Dunkel/Automatisch)
 * und das Konto. Das Konto zeigt die echte Anmeldung (E-Mail) und die
 * gewählte fiktive Person mit Rolle und Werk (siehe lib/person.js). Über
 * „Person wechseln …“ öffnet sich die Auswahl (components/PersonWahl.js).
 * Auf dem Smartphone gibt es stattdessen oben eine schmale Leiste mit
 * Menü-Knopf, die Seitenleiste fährt dann von links herein.
 */
import Link, { useLinkStatus } from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { abmelden } from '@/app/login/aktionen';
import { SPRACHEN, T } from '@/lib/sprache';
import { useSprache, useSpracheWechseln, useT } from './SpracheKontext';
import Logo, { PRODUKTNAME } from './Logo';
import PersonWahl, { RollenAbzeichen, PERSON_WAEHLEN } from './PersonWahl';
import AnsichtWahl from './AnsichtWahl';
import Favoriten from './Favoriten';
import { ton, tonAn, tonSetzen } from '@/lib/ton';

/** Seiten, nach Bereichen gruppiert. "symbolAktiv" ist die gefüllte Variante für die aktuelle Seite. */
// Texte mit T() markiert – übersetzt werden sie beim Anzeigen mit t()
const BEREICHE = [
  {
    titel: T('Überblick'),
    seiten: [
      { pfad: '/', text: T('Übersicht'), symbol: 'bi-grid-1x2', symbolAktiv: 'bi-grid-1x2-fill' },
      // favoriten: darunter die angepinnten Kartenansichten (components/Favoriten.js)
      { pfad: '/karte', text: T('Störungskarte'), symbol: 'bi-map', symbolAktiv: 'bi-map-fill', favoriten: true },
    ],
  },
  {
    titel: T('Instandhaltung'),
    seiten: [
      { pfad: '/melden', text: T('Störung melden'), symbol: 'bi-exclamation-triangle', symbolAktiv: 'bi-exclamation-triangle-fill' },
      { pfad: '/auftraege', text: T('Aufträge'), symbol: 'bi-clipboard-check', symbolAktiv: 'bi-clipboard-check-fill', zaehler: 'auftraege' },
      { pfad: '/maschinen', text: T('Maschinen'), symbol: 'bi-cpu', symbolAktiv: 'bi-cpu-fill' },
      { pfad: '/wartung', text: T('Wartungsplan'), symbol: 'bi-calendar-check', symbolAktiv: 'bi-calendar-check-fill' },
      { pfad: '/lager', text: T('Lager'), symbol: 'bi-box-seam', symbolAktiv: 'bi-box-seam-fill' },
    ],
  },
  {
    titel: T('Team'),
    seiten: [
      // zaehler 'nachrichten': rote Zahl ungelesener Nachrichten der gewählten Person
      { pfad: '/mitarbeiter', text: T('Mitarbeiter'), symbol: 'bi-people', symbolAktiv: 'bi-people-fill', zaehler: 'nachrichten' },
    ],
  },
  {
    titel: T('Auswertung'),
    seiten: [
      { pfad: '/statistik', text: T('Statistik'), symbol: 'bi-bar-chart', symbolAktiv: 'bi-bar-chart-fill' },
    ],
  },
  {
    titel: T('System'),
    seiten: [
      { pfad: '/datenbasis', text: T('Datenbasis'), symbol: 'bi-database', symbolAktiv: 'bi-database-fill' },
      { pfad: '/prozess', text: T('Prozessmodelle'), symbol: 'bi-diagram-3', symbolAktiv: 'bi-diagram-3-fill' },
    ],
  },
];

const DARSTELLUNGEN = [
  { wert: 'hell', text: T('Hell'), symbol: 'bi-sun' },
  { wert: 'dunkel', text: T('Dunkel'), symbol: 'bi-moon-stars' },
  { wert: 'automatisch', text: T('Automatisch'), symbol: 'bi-circle-half' },
];

/** Setzt Hell/Dunkel am <html>-Element und informiert z. B. die Diagramme */
function darstellungAnwenden(wahl) {
  const dunkel = wahl === 'dunkel'
    || (wahl === 'automatisch' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  const html = document.documentElement;
  html.setAttribute('data-theme', dunkel ? 'dark' : 'light');
  html.setAttribute('data-bs-theme', dunkel ? 'dark' : 'light');
  window.dispatchEvent(new Event('darstellungswechsel'));
}

/**
 * Kleiner drehender Ring um das Symbol, solange die angeklickte Seite lädt.
 * useLinkStatus funktioniert nur innerhalb eines <Link>.
 */
function LadeRing() {
  const { pending } = useLinkStatus();
  return <span className={`leiste-laden${pending ? ' aktiv' : ''}`} aria-hidden="true" />;
}

/** 3D-Teil der Karte (three.js) im Voraus laden, einmal je Seitenaufruf */
let dreiDGeladen = false;
function dreiDVorladen() {
  if (dreiDGeladen) return;
  dreiDGeladen = true;
  import('./karten/raum/Werk3D');
}

/** Initialen für das Konto-Symbol, z. B. "Jonas Lebherz" → "JL" */
function initialen(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((teil) => teil[0].toUpperCase()).join('') || '?';
}

export default function Seitenleiste({ benutzer, person, ansicht }) {
  const pfad = usePathname();
  const t = useT();
  const sprache = useSprache();
  const spracheWechseln = useSpracheWechseln();
  const [aufgeklappt, setAufgeklappt] = useState(false);
  const [mobilOffen, setMobilOffen] = useState(false);
  const [fenster, setFenster] = useState(null);           // 'sprache' | 'darstellung' | 'konto' | null
  const [darstellung, setDarstellung] = useState('automatisch');
  const [offeneAuftraege, setOffeneAuftraege] = useState(null);   // Zahl neben "Aufträge"
  const [ungelesen, setUngelesen] = useState(0);                   // Zahl neben "Mitarbeiter" (Chat)
  const [personWahl, setPersonWahl] = useState(false);            // Fenster "Person wechseln"
  const leisteRef = useRef(null);
  // Sprechblase der eingeklappten Leiste (Name des Eintrags beim Darüberfahren). Sie liegt fest im Fenster
  // (Portal) statt im Eintrag: Der mittlere Teil der Leiste scrollt (overflow), dort würde sie abgeschnitten.
  const [tipp, setTipp] = useState(null);
  function tippZeigen(e) {
    const link = e.target.closest?.('.leiste-link');
    const eingeklappt = document.documentElement.dataset.leiste !== 'auf' && window.matchMedia('(min-width: 768px)').matches;
    if (!link || !eingeklappt || link.getAttribute('aria-expanded') === 'true') { setTipp(null); return; }
    const r = link.getBoundingClientRect();
    const text = link.getAttribute('aria-label') || link.textContent;
    setTipp({ text, oben: r.top + r.height / 2, links: r.right + 14 });
  }
  // Ton der Kamerafahrten in der Karte (lib/ton.js) – an/aus im Konto-Menü
  const [tonEin, setTonEin] = useState(true);
  useEffect(() => {
    const lesen = () => setTonEin(tonAn());
    lesen();
    window.addEventListener('kartentonwechsel', lesen);
    return () => window.removeEventListener('kartentonwechsel', lesen);
  }, []);

  // Beim Start: Zustand der Leiste (vom Skript im Layout gesetzt) und gespeicherte Darstellung übernehmen
  useEffect(() => {
    setAufgeklappt(document.documentElement.getAttribute('data-leiste') === 'auf');
    try {
      setDarstellung(localStorage.getItem('darstellung') ?? 'automatisch');
    } catch { /* z. B. privater Modus */ }
  }, []);

  // Bei "Automatisch" der Systemeinstellung folgen, auch wenn sie sich ändert
  useEffect(() => {
    if (darstellung !== 'automatisch') return undefined;
    const abfrage = window.matchMedia('(prefers-color-scheme: dark)');
    const folgen = () => darstellungAnwenden('automatisch');
    abfrage.addEventListener('change', folgen);
    return () => abfrage.removeEventListener('change', folgen);
  }, [darstellung]);

  // Zahl offener Aufträge im Hintergrund holen – beim Start und nach jedem Seitenwechsel
  useEffect(() => {
    let aktuell = true;
    fetch('/api/offene-auftraege', { cache: 'no-store' })
      .then((antwort) => (antwort.ok ? antwort.json() : null))
      .then((daten) => { if (aktuell && daten) setOffeneAuftraege(daten.anzahl); })
      .catch(() => { /* ohne Zahl weiter */ });
    return () => { aktuell = false; };
  }, [pfad]);

  // Ungelesene Nachrichten: beim Start, nach Seitenwechsel, alle 30 Sekunden, nach dem Lesen im Chat
  // ("nachrichtenwechsel") und nach einem Personenwechsel ("favoritenwechsel", siehe PersonWahl.js)
  useEffect(() => {
    let aktuell = true;
    const holen = () => fetch('/api/nachrichten', { cache: 'no-store' })
      .then((antwort) => (antwort.ok ? antwort.json() : null))
      .then((daten) => { if (aktuell && daten) setUngelesen(daten.ungelesen ?? 0); })
      .catch(() => { /* ohne Zahl weiter */ });
    // Nach einem Personenwechsel ist das Cookie erst kurz danach gesetzt
    const spaeter = () => setTimeout(holen, 300);
    holen();
    const takt = setInterval(() => { if (document.visibilityState === 'visible') holen(); }, 30000);
    window.addEventListener('nachrichtenwechsel', holen);
    window.addEventListener('favoritenwechsel', spaeter);
    return () => {
      aktuell = false; clearInterval(takt);
      window.removeEventListener('nachrichtenwechsel', holen); window.removeEventListener('favoritenwechsel', spaeter);
    };
  }, [pfad]);

  // Menüs schließen bei Seitenwechsel, Klick daneben oder Escape-Taste
  useEffect(() => { setMobilOffen(false); setFenster(null); }, [pfad]);
  useEffect(() => {
    const klick = (e) => { if (leisteRef.current && !leisteRef.current.contains(e.target)) setFenster(null); };
    const taste = (e) => { if (e.key === 'Escape') { setFenster(null); setMobilOffen(false); } };
    document.addEventListener('mousedown', klick);
    document.addEventListener('keydown', taste);
    return () => { document.removeEventListener('mousedown', klick); document.removeEventListener('keydown', taste); };
  }, []);

  // Andere Stellen (z. B. die Übersicht) können die Personenwahl über ein Ereignis öffnen
  useEffect(() => {
    const oeffnen = () => setPersonWahl(true);
    window.addEventListener(PERSON_WAEHLEN, oeffnen);
    return () => window.removeEventListener(PERSON_WAEHLEN, oeffnen);
  }, []);

  function umschalten() {
    const neu = !aufgeklappt;
    setAufgeklappt(neu);
    setFenster(null);
    document.documentElement.setAttribute('data-leiste', neu ? 'auf' : 'zu');
    try { localStorage.setItem('seitenleiste', neu ? 'auf' : 'zu'); } catch { /* ignorieren */ }
  }

  function waehleDarstellung(wahl) {
    setDarstellung(wahl);
    try {
      if (wahl === 'automatisch') localStorage.removeItem('darstellung');
      else localStorage.setItem('darstellung', wahl);
    } catch { /* ignorieren */ }
    darstellungAnwenden(wahl);
    setFenster(null);
  }

  const aktuelleDarstellung = DARSTELLUNGEN.find((d) => d.wert === darstellung) ?? DARSTELLUNGEN[2];
  const istAktiv = (seite) => (seite.pfad === '/' ? pfad === '/' : pfad.startsWith(seite.pfad));

  return (
    <>
      {/* Nur auf dem Smartphone: schmale Leiste oben mit Menü-Knopf */}
      <header className="mobil-kopf">
        <Link href="/" className="leiste-marke"><Logo groesse={30} /> {PRODUKTNAME}</Link>
        <button type="button" className="rund-knopf" aria-controls="seitenleiste" aria-expanded={mobilOffen}
                aria-label={t('Menü öffnen')} onClick={() => setMobilOffen(true)}>
          <i className="bi bi-list" />
        </button>
      </header>
      {mobilOffen && <div className="leiste-hintergrund" onClick={() => setMobilOffen(false)} aria-hidden="true" />}

      <aside id="seitenleiste" ref={leisteRef} className={`seitenleiste${mobilOffen ? ' mobil-offen' : ''}`}
             aria-label={t('Hauptnavigation')}>
        <div className="leiste-kopf">
          <Link href="/" className="leiste-marke" aria-label={t('{name} – zur Übersicht', { name: PRODUKTNAME })}>
            <Logo groesse={36} />
            <span className="leiste-text">{PRODUKTNAME}</span>
          </Link>
          <button type="button" className="rund-knopf leiste-schliessen" aria-label={t('Menü schließen')}
                  onClick={() => setMobilOffen(false)}>
            <i className="bi bi-x-lg" />
          </button>
        </div>

        {/* Einklappen / Aufklappen – runder Knopf am rechten Rand */}
        <button type="button" className="leiste-umschalter" onClick={umschalten} aria-controls="seitenleiste"
                aria-expanded={aufgeklappt} aria-label={aufgeklappt ? t('Seitenleiste einklappen') : t('Seitenleiste aufklappen')}
                title={aufgeklappt ? t('Einklappen') : t('Aufklappen')}>
          <i className="bi bi-chevron-left" />
        </button>

        <nav className="leiste-nav" onPointerOver={tippZeigen} onPointerLeave={() => setTipp(null)} onFocus={tippZeigen} onBlur={() => setTipp(null)}
             onScroll={() => setTipp(null)}>
          {/* Suche (Strg+K) – öffnet components/Suche.js */}
          <button type="button" className="leiste-link leiste-suche" aria-label={t('Suchen (Strg+K)')}
                  onClick={() => { setMobilOffen(false); window.dispatchEvent(new Event('suche-oeffnen')); }}>
            <span className="leiste-symbol"><i className="bi bi-search" aria-hidden="true" /></span>
            <span className="leiste-text">{t('Suchen')}<kbd className="leiste-kbd">Strg K</kbd></span>
          </button>
          {BEREICHE.map((bereich) => (
            <div key={bereich.titel} className="leiste-bereich">
              <div className="leiste-titel"><span>{t(bereich.titel)}</span></div>
              <ul>
                {bereich.seiten.map((seite) => {
                  const aktiv = istAktiv(seite);
                  const wert = { auftraege: offeneAuftraege, nachrichten: ungelesen }[seite.zaehler];
                  const zahl = wert > 0 ? wert : null;
                  return [
                    <li key={seite.pfad}>
                      <Link href={seite.pfad} className={`leiste-link${aktiv ? ' aktiv' : ''}`}
                            onClick={() => setMobilOffen(false)}
                            // Karte: 3D-Code schon beim Darüberfahren laden – die Karte ist dann schneller bereit
                            onPointerEnter={seite.pfad === '/karte' || seite.pfad === '/melden' ? dreiDVorladen : undefined}
                            aria-current={aktiv ? 'page' : undefined}
                            // Eingeklappt ist der Text unsichtbar – der Name für Screenreader steht deshalb hier
                            aria-label={!zahl ? t(seite.text) : seite.zaehler === 'nachrichten'
                              ? t('{seite} ({n} ungelesen)', { seite: t(seite.text), n: zahl }) : t('{seite} ({n} offen)', { seite: t(seite.text), n: zahl })}>
                        <span className="leiste-symbol">
                          <i className={`bi ${aktiv ? seite.symbolAktiv : seite.symbol}`} aria-hidden="true" />
                          <LadeRing />
                          {zahl && <span className="leiste-punkt" aria-hidden="true">{zahl}</span>}
                        </span>
                        <span className="leiste-text">
                          {t(seite.text)}
                          {zahl && <span className="leiste-zahl" aria-hidden="true">{zahl}</span>}
                        </span>
                      </Link>
                    </li>,
                    seite.favoriten && <Favoriten key="favoriten" person={person} onOeffnen={() => setMobilOffen(false)} />,
                  ];
                })}
              </ul>
            </div>
          ))}
        </nav>

        <div className="leiste-fuss">
          {/* Sprache: Deutsch / Englisch */}
          <div className="aufklapp">
            <button type="button" className="leiste-link" aria-haspopup="menu" aria-expanded={fenster === 'sprache'}
                    aria-label={`${t('Sprache')}: ${SPRACHEN[sprache].name}`}
                    onClick={() => setFenster(fenster === 'sprache' ? null : 'sprache')}>
              <span className="leiste-symbol"><i className="bi bi-translate" aria-hidden="true" /></span>
              <span className="leiste-text">
                {t('Sprache')}
                <span className="leiste-wert">{SPRACHEN[sprache].name}</span>
              </span>
            </button>
            {fenster === 'sprache' && (
              <div className="aufklapp-menue" role="menu">
                <div className="menue-titel">{t('Sprache')}</div>
                {Object.entries(SPRACHEN).map(([kuerzel, s]) => (
                  <button key={kuerzel} type="button" role="menuitemradio" aria-checked={sprache === kuerzel} lang={kuerzel}
                          onClick={() => { setFenster(null); if (kuerzel !== sprache) spracheWechseln(kuerzel); }}>
                    <span className="sprach-kuerzel">{s.kurz}</span> {s.name}
                    {sprache === kuerzel && <i className="bi bi-check2 haken" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Darstellung: Hell / Dunkel / Automatisch */}
          <div className="aufklapp">
            <button type="button" className="leiste-link" aria-haspopup="menu" aria-expanded={fenster === 'darstellung'}
                    aria-label={`${t('Darstellung')}: ${t(aktuelleDarstellung.text)}`}
                    onClick={() => setFenster(fenster === 'darstellung' ? null : 'darstellung')}>
              <span className="leiste-symbol"><i className={`bi ${aktuelleDarstellung.symbol}`} aria-hidden="true" /></span>
              <span className="leiste-text">
                {t('Darstellung')}
                <span className="leiste-wert">{t(aktuelleDarstellung.text)}</span>
              </span>
            </button>
            {fenster === 'darstellung' && (
              <div className="aufklapp-menue" role="menu">
                <div className="menue-titel">{t('Darstellung')}</div>
                {DARSTELLUNGEN.map((d) => (
                  <button key={d.wert} type="button" role="menuitemradio" aria-checked={darstellung === d.wert}
                          onClick={() => waehleDarstellung(d.wert)}>
                    <i className={`bi ${d.symbol}`} /> {t(d.text)}
                    {darstellung === d.wert && <i className="bi bi-check2 haken" />}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Konto: echte Anmeldung + gewählte Person, Person wechseln, Abmelden */}
          <div className="aufklapp">
            <button type="button" className="leiste-link leiste-konto" aria-haspopup="menu" aria-expanded={fenster === 'konto'}
                    aria-label={`${t('Konto')}: ${person ? `${person.name}, ${benutzer.email}` : benutzer.anzeigename}`}
                    onClick={() => setFenster(fenster === 'konto' ? null : 'konto')}>
              <span className="leiste-symbol">
                <span className={`leiste-avatar${person ? ` rolle-${person.rolle.toLowerCase()}` : ''}`}>
                  {initialen(person?.name ?? benutzer.anzeigename)}
                </span>
              </span>
              <span className="leiste-text">
                <span className="konto-name">
                  {person?.name ?? benutzer.anzeigename}
                  <small>{person ? `${t(person.rolle === 'Instandhaltung' ? 'Instandhaltung|Rolle' : person.rolle)}${person.stadt ? ` · ${person.stadt}` : ''}` : benutzer.email}</small>
                </span>
                <i className="bi bi-chevron-expand" aria-hidden="true" />
              </span>
            </button>
            {fenster === 'konto' && (
              <div className="aufklapp-menue konto-menue" role="menu">
                <div className="menue-titel">{t('Angemeldet als')}</div>
                <div className="menue-info">
                  {benutzer.anzeigename}
                  <small>{benutzer.email}</small>
                </div>
                <div className="menue-titel">{t('Aktive Person')}</div>
                <div className="menue-info">
                  {person ? (
                    <>
                      {person.name}
                      <span className="d-flex align-items-center gap-2 mt-1">
                        <RollenAbzeichen rolle={person.rolle} />
                        {person.stadt && <small className="d-inline">{person.stadt}</small>}
                      </span>
                    </>
                  ) : (
                    <small>{t('Keine Person gewählt')}</small>
                  )}
                </div>
                <button type="button" role="menuitem" onClick={() => { setFenster(null); setPersonWahl(true); }}>
                  <i className="bi bi-person-badge" /> {person ? t('Person wechseln …') : t('Person wählen …')}
                </button>
                {/* Neu anlegen: Werk, Halle, Maschine oder Mitarbeiter (app/anlegen) */}
                <Link href="/anlegen" role="menuitem" className="menue-link menue-anlegen" prefetch={false} onClick={() => setFenster(null)}>
                  <i className="bi bi-plus-lg" /> {t('Neu anlegen')}
                </Link>
                {/* Vollbildmodus: Karte ohne Seitenleiste, rechts die offenen Aufträge der Ebene (app/vollbild) */}
                <Link href="/vollbild" role="menuitem" className="menue-link menue-vollbild" prefetch={false} onClick={() => setFenster(null)}>
                  <i className="bi bi-arrows-fullscreen" /> {t('Vollbildmodus')}
                </Link>
                <div className="menue-trenner" />
                {/* Ansicht: nur ein Land bzw. Werk anzeigen (Standard: alles) */}
                <div className="menue-titel">{t('Ansicht')}</div>
                <AnsichtWahl ansicht={ansicht} />
                <div className="menue-trenner" />
                <button type="button" role="menuitemcheckbox" aria-checked={tonEin} className="ton-schalter"
                        onClick={() => { tonSetzen(!tonEin); if (!tonEin) setTimeout(() => ton('sanft'), 0); }}>
                  <i className={`bi ${tonEin ? 'bi-volume-up' : 'bi-volume-mute'}`} /> {t('Ton bei Kamerafahrten')}
                  <span className={`mini-schalter${tonEin ? ' an' : ''}`} aria-hidden="true" />
                </button>
                <div className="menue-trenner" />
                {/* Version 1: früher, schlichter Stand der App (app/v1). Bewusst <a> statt <Link>:
                    die Seite wird ganz neu geladen, weil /v1 ein eigenes, leeres Layout hat. */}
                <a href="/v1" role="menuitem" className="menue-v1"><i className="bi bi-clock-history" /> {t('Version 1 (früher Stand)')}</a>
                <form action={abmelden}>
                  <button type="submit" role="menuitem"><i className="bi bi-box-arrow-right" /> {t('Abmelden')}</button>
                </form>
              </div>
            )}
          </div>
        </div>
      </aside>
      {tipp && createPortal(<div className="leiste-tipp" style={{ top: tipp.oben, left: tipp.links }} aria-hidden="true">{tipp.text}</div>, document.body)}

      {personWahl && <PersonWahl aktuelleId={person?.id ?? null} onSchliessen={() => setPersonWahl(false)} />}
    </>
  );
}
