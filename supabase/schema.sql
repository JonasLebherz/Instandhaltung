-- =====================================================================
-- schema.sql – Datenbankschema für das Instandhaltungsmanagement (PostgreSQL / Supabase)
--
-- Ausführen: Supabase → SQL Editor → "New query" → Inhalt einfügen → "Run".
-- Ein erneutes Ausführen ist möglich: Alle Tabellen, Views und Daten werden
-- dabei neu angelegt (vorhandene Daten gehen verloren!).
--
-- Unterschiede zur früheren MySQL-Version (Branch php-xampp):
--   - feste Wertelisten als eigene Datentypen (CREATE TYPE … AS ENUM)
--   - fortlaufende IDs mit GENERATED ALWAYS AS IDENTITY statt AUTO_INCREMENT
--   - Zeitpunkte als TIMESTAMPTZ (mit Zeitzone), angezeigt wird in Europe/Berlin
--   - Row Level Security: Die Tabellen sind für die öffentliche Supabase-API
--     gesperrt. Zugriff nur über die Webanwendung (Server) und Power BI.
--
-- Aufbau des Unternehmens (für die Störungskarte):
--   land 1 ── n standort (Werk) 1 ── n gebaeude 1 ── n maschine 1 ── n stoermeldung 1 ── 1 wartungsauftrag
-- =====================================================================

-- ---------------------------------------------------------------------
-- Aufräumen (für erneutes Ausführen)
-- ---------------------------------------------------------------------
DROP VIEW IF EXISTS v_stoerung_details, v_stoerungen_monat, v_ausfallzeit_maschine, v_mttr_maschine,
                    v_kennzahlen_standort;
DROP FUNCTION IF EXISTS schichtplan_fuellen(DATE, DATE, INTEGER);
DROP TABLE IF EXISTS schichtplan, lagerbestand, stoermeldung_foto, wartung_durchfuehrung, wartungsplan, nachricht, auftrag_verlauf, bestellung, auftrag_ersatzteil, ersatzteil, wartungsauftrag,
                     stoermeldung, person, techniker, maschine, gebaeude, standort, land CASCADE;
DROP TYPE IF EXISTS auftragsstatus, prioritaet, schicht, bestellstatus, ursache, maschinentyp, rolle;


-- ---------------------------------------------------------------------
-- Wertelisten (gleiche Werte wie in lib/konstanten.js)
-- Die Reihenfolge ist wichtig: Danach wird z. B. sortiert.
-- ---------------------------------------------------------------------
CREATE TYPE auftragsstatus AS ENUM ('gemeldet', 'zugewiesen', 'in Arbeit', 'wartet auf Teil', 'erledigt');
CREATE TYPE prioritaet     AS ENUM ('niedrig', 'mittel', 'hoch');
CREATE TYPE schicht        AS ENUM ('Frühschicht', 'Spätschicht', 'Nachtschicht');
CREATE TYPE bestellstatus  AS ENUM ('bestellt', 'geliefert');
CREATE TYPE ursache        AS ENUM ('Mechanischer Defekt', 'Elektrischer Fehler', 'Hydraulik/Pneumatik',
                                    'Steuerung/Software', 'Verschleiß', 'Bedienfehler',
                                    'Materialfehler', 'Sonstiges');
-- Maschinenart: bestimmt u. a. das Symbol im Grundriss
CREATE TYPE rolle          AS ENUM ('Produktion', 'Schichtleitung', 'Instandhaltung');
CREATE TYPE maschinentyp   AS ENUM ('Fräsen', 'Drehen', 'Spritzguss', 'Laserschneiden', 'Schweißen', 'Pressen',
                                    'Fördertechnik', 'Lackieren', 'Montage', 'Druckluft', 'Lagertechnik');


-- =====================================================================
-- Stammdaten
-- =====================================================================

-- Standorte (Werke) des Unternehmens – mit GPS-Position für die Deutschlandkarte
-- Länder mit Werken – Hauptsitz ist Deutschland
CREATE TABLE land (
    kuerzel    CHAR(2)     PRIMARY KEY,               -- ISO 3166-1, z. B. 'DE'
    name       VARCHAR(60) NOT NULL UNIQUE,           -- deutscher Name, z. B. 'Deutschland'
    hauptsitz  BOOLEAN     NOT NULL DEFAULT false     -- Land des Hauptsitzes (genau eines)
);
COMMENT ON TABLE land IS 'Länder, in denen das Unternehmen Werke hat';
-- Höchstens ein Land ist Hauptsitz
CREATE UNIQUE INDEX idx_land_ein_hauptsitz ON land (hauptsitz) WHERE hauptsitz;
-- Deutschland gibt es immer: Es ist der Standardwert für neue Werke
INSERT INTO land (kuerzel, name, hauptsitz) VALUES ('DE', 'Deutschland', true);

CREATE TABLE standort (
    id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    kuerzel            VARCHAR(5)   NOT NULL UNIQUE,      -- z. B. 'HAM'
    name               VARCHAR(100) NOT NULL UNIQUE,      -- z. B. 'Werk Hamburg'
    stadt              VARCHAR(100) NOT NULL,
    adresse            VARCHAR(150) NOT NULL,
    schwerpunkt        VARCHAR(100) NOT NULL,             -- was dort hauptsächlich gefertigt wird
    breitengrad        DOUBLE PRECISION NOT NULL CHECK (breitengrad BETWEEN -90 AND 90),
    laengengrad        DOUBLE PRECISION NOT NULL CHECK (laengengrad BETWEEN -180 AND 180),
    -- Größe des Werksgeländes in Metern (für den Lageplan)
    gelaende_breite_m  REAL NOT NULL CHECK (gelaende_breite_m > 0),
    gelaende_tiefe_m   REAL NOT NULL CHECK (gelaende_tiefe_m > 0),
    land_kuerzel       CHAR(2) NOT NULL DEFAULT 'DE' REFERENCES land (kuerzel) ON UPDATE CASCADE ON DELETE RESTRICT
);
COMMENT ON TABLE standort IS 'Werke des Unternehmens';
CREATE INDEX idx_standort_land ON standort (land_kuerzel);

-- Gebäude eines Standorts – mit Lage auf dem Werksgelände und Raumaufteilung
CREATE TABLE gebaeude (
    id           INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    standort_id  INTEGER      NOT NULL REFERENCES standort (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    kuerzel      VARCHAR(10)  NOT NULL,                   -- z. B. 'H2'
    bezeichnung  VARCHAR(100) NOT NULL,                   -- z. B. 'Halle 2 – Montage'
    -- Position und Größe auf dem Lageplan des Werksgeländes (Meter, Ursprung oben links)
    lage_x_m     REAL NOT NULL CHECK (lage_x_m >= 0),
    lage_y_m     REAL NOT NULL CHECK (lage_y_m >= 0),
    breite_m     REAL NOT NULL CHECK (breite_m > 0),
    tiefe_m      REAL NOT NULL CHECK (tiefe_m > 0),
    -- Raumaufteilung für den Grundriss, z. B. [{"name":"Fertigung","x":0,"y":0,"b":60,"t":40}, …]
    bereiche     JSONB NOT NULL DEFAULT '[]',
    UNIQUE (standort_id, kuerzel)                         -- 'H1' gibt es an jedem Standort, aber nur einmal
);
COMMENT ON TABLE gebaeude IS 'Gebäude (Hallen) der Standorte';
CREATE INDEX idx_gebaeude_standort ON gebaeude (standort_id);

-- Maschinen – mit Position im Grundriss ihres Gebäudes
CREATE TABLE maschine (
    id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    gebaeude_id    INTEGER      NOT NULL REFERENCES gebaeude (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    anlagennummer  VARCHAR(20)  NOT NULL UNIQUE,          -- z. B. 'HAM-H2-03'
    bezeichnung    VARCHAR(100) NOT NULL,                 -- z. B. 'CNC-Fräszentrum FZ-500'
    typ            maschinentyp NOT NULL,
    baujahr        SMALLINT     NOT NULL CHECK (baujahr BETWEEN 1950 AND 2100),
    -- Position (linke obere Ecke) und Stellfläche im Gebäude, in Metern
    pos_x_m        REAL NOT NULL CHECK (pos_x_m >= 0),
    pos_y_m        REAL NOT NULL CHECK (pos_y_m >= 0),
    breite_m       REAL NOT NULL CHECK (breite_m > 0),
    tiefe_m        REAL NOT NULL CHECK (tiefe_m > 0),
    -- Was eine Stunde Stillstand kostet (für die Ausfallkosten in Statistik und Maschinen-Seite)
    kosten_pro_stunde NUMERIC(8, 2) NOT NULL DEFAULT 300 CHECK (kosten_pro_stunde >= 0)
);
COMMENT ON TABLE maschine IS 'Maschinen und Anlagen der Produktion';
CREATE INDEX idx_maschine_gebaeude ON maschine (gebaeude_id);

-- Instandhaltungstechniker – jeweils einem Standort zugeordnet
CREATE TABLE techniker (
    id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    standort_id    INTEGER      NULL REFERENCES standort (id) ON UPDATE CASCADE ON DELETE SET NULL,
    name           VARCHAR(100) NOT NULL,
    qualifikation  VARCHAR(100) NOT NULL,
    schicht        schicht      NOT NULL
);
COMMENT ON TABLE techniker IS 'Techniker der Instandhaltung';

-- Personen des Unternehmens mit Rolle und Werk. In der Anwendung wählt man,
-- als welche Person man arbeitet (Seitenleiste → Konto).
CREATE TABLE person (
    id            INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name          VARCHAR(100) NOT NULL UNIQUE,
    rolle         rolle        NOT NULL,
    standort_id   INTEGER NULL REFERENCES standort (id) ON UPDATE CASCADE ON DELETE SET NULL,
    -- Nur bei der Rolle Instandhaltung: der zugehörige Techniker (höchstens eine Person je Techniker)
    techniker_id  INTEGER NULL UNIQUE REFERENCES techniker (id) ON UPDATE CASCADE ON DELETE SET NULL,
    CONSTRAINT chk_person_techniker CHECK (techniker_id IS NULL OR rolle = 'Instandhaltung')
);
COMMENT ON TABLE person IS 'Personen des Unternehmens mit Rolle und Werk';
CREATE INDEX idx_techniker_standort ON techniker (standort_id);

-- Schichtplan: an welchem Tag welcher Techniker in welcher Schicht arbeitet.
-- Datum = Kalendertag am Standort; Früh 6–14, Spät 14–22, Nacht 22–6 Uhr (gehört zum Tag des Beginns).
-- Kein Eintrag = frei. Grundlage für die Empfehlung beim Zuweisen (lib/zuweisung.js).
CREATE TABLE schichtplan (
    techniker_id  INTEGER NOT NULL REFERENCES techniker (id) ON UPDATE CASCADE ON DELETE CASCADE,
    datum         DATE    NOT NULL,
    schicht       schicht NOT NULL,
    PRIMARY KEY (techniker_id, datum)
);
COMMENT ON TABLE schichtplan IS 'Wer an welchem Tag in welcher Schicht arbeitet (Ortszeit des Werks; kein Eintrag = frei)';
CREATE INDEX idx_schichtplan_datum ON schichtplan (datum);

-- ---------------------------------------------------------------------
-- Regeln für den Schichtplan (Rückgabe: Zahl der neu angelegten Tage)
--    k = Nummer des Technikers im Werk (0, 1, 2, … nach ID), w = Kalenderwoche (ISO)
--    Urlaub: w mod 8 = k · Samstag: (w + 2) mod 4 = k mod 4 (nie in der eigenen Urlaubswoche)
--    Springer (k = 3): Schicht dessen, der Urlaub hat (k = w mod 8 < 3), sonst die eigene
-- ---------------------------------------------------------------------
CREATE OR REPLACE FUNCTION schichtplan_fuellen(von DATE, bis DATE, nur_techniker INTEGER DEFAULT NULL)
RETURNS INTEGER
LANGUAGE sql
AS $$
    WITH rang AS (
        SELECT id, standort_id, schicht, (row_number() OVER (PARTITION BY standort_id ORDER BY id) - 1)::int AS k
        FROM techniker
    ),
    tage AS (
        SELECT d::date AS datum, extract(isodow FROM d)::int AS wochentag, extract(week FROM d)::int AS woche
        FROM generate_series(von, bis, interval '1 day') AS d
    ),
    neu AS (
        INSERT INTO schichtplan (techniker_id, datum, schicht)
        SELECT r.id, x.datum, CASE WHEN x.wochentag <= 5 THEN COALESCE(u.schicht, r.schicht) ELSE 'Frühschicht'::schicht END
        FROM rang r
        CROSS JOIN tage x
        -- Springer: wer hat in dieser Woche im selben Werk Urlaub?
        LEFT JOIN rang u ON r.k = 3 AND u.standort_id = r.standort_id AND u.k < 3 AND u.k = x.woche % 8
        WHERE (nur_techniker IS NULL OR r.id = nur_techniker)
          AND x.woche % 8 <> r.k % 8
          AND (x.wochentag <= 5 OR (x.wochentag = 6 AND (x.woche + 2) % 4 = r.k % 4))
        ON CONFLICT (techniker_id, datum) DO NOTHING
        RETURNING 1
    )
    SELECT count(*)::int FROM neu;
$$;
COMMENT ON FUNCTION schichtplan_fuellen(DATE, DATE, INTEGER) IS 'Legt Schichtplan-Tage nach den festen Regeln an (vorhandene Tage bleiben)';
-- Nur die App (Datenbank-Benutzer) darf die Funktion aufrufen, nicht die öffentlichen Supabase-Rollen
REVOKE ALL ON FUNCTION schichtplan_fuellen(DATE, DATE, INTEGER) FROM PUBLIC;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION schichtplan_fuellen(DATE, DATE, INTEGER) FROM anon, authenticated;
    END IF;
END $$;

-- Ersatzteile (Katalog). Wie viele davon in welchem Werk liegen, steht in "lagerbestand".
CREATE TABLE ersatzteil (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    bezeichnung     VARCHAR(100) NOT NULL UNIQUE
);
COMMENT ON TABLE ersatzteil IS 'Ersatzteile (Katalog); Bestände je Werk in lagerbestand';

-- Lager je Werk: Bestand, Mindestbestand und Lagerplatz jedes Teils
CREATE TABLE lagerbestand (
    standort_id     INTEGER NOT NULL REFERENCES standort (id) ON UPDATE CASCADE ON DELETE CASCADE,
    ersatzteil_id   INTEGER NOT NULL REFERENCES ersatzteil (id) ON UPDATE CASCADE ON DELETE CASCADE,
    bestand         INTEGER NOT NULL DEFAULT 0 CHECK (bestand >= 0),   -- Bestand kann nie negativ werden
    mindestbestand  INTEGER NOT NULL DEFAULT 0 CHECK (mindestbestand >= 0),
    lagerplatz      VARCHAR(10) NULL,          -- z. B. 'A-03' = Regal A, Fach 3
    PRIMARY KEY (standort_id, ersatzteil_id)
);
COMMENT ON TABLE lagerbestand IS 'Bestand der Ersatzteile im Lager jedes Werks';


-- =====================================================================
-- Bewegungsdaten
-- =====================================================================

-- Störmeldung: Was ist wann an welcher Maschine passiert?
CREATE TABLE stoermeldung (
    id                 INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- Eine Maschine mit Störmeldungen darf nicht gelöscht werden (RESTRICT)
    maschine_id        INTEGER       NOT NULL REFERENCES maschine (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    gemeldet_von       VARCHAR(100)  NOT NULL,
    zeitpunkt          TIMESTAMPTZ   NOT NULL,
    beschreibung       VARCHAR(1000) NOT NULL,
    ursache_kategorie  ursache       NOT NULL,
    prioritaet         prioritaet    NOT NULL DEFAULT 'mittel'
);
COMMENT ON TABLE stoermeldung IS 'Gemeldete Maschinenstörungen';
-- Index für "Störungen einer Maschine in einem Zeitraum" (Filter, Statistik)
CREATE INDEX idx_stoermeldung_maschine_zeit ON stoermeldung (maschine_id, zeitpunkt);
-- Index für Auswertungen nach Zeitraum (Störungen pro Monat)
CREATE INDEX idx_stoermeldung_zeitpunkt ON stoermeldung (zeitpunkt);
-- Indizes für die Auswertung nach Ursache und Priorität
CREATE INDEX idx_stoermeldung_ursache ON stoermeldung (ursache_kategorie);
CREATE INDEX idx_stoermeldung_prioritaet ON stoermeldung (prioritaet);

-- Wartungsauftrag: die Bearbeitung einer Störmeldung (genau einer pro Meldung)
CREATE TABLE wartungsauftrag (
    id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    -- UNIQUE: Zu jeder Störmeldung gibt es höchstens einen Auftrag (1:1-Beziehung).
    -- Wird eine Meldung gelöscht, verschwindet auch ihr Auftrag (CASCADE).
    stoermeldung_id  INTEGER NOT NULL UNIQUE REFERENCES stoermeldung (id) ON UPDATE CASCADE ON DELETE CASCADE,
    -- Verlässt ein Techniker das Unternehmen, bleibt der Auftrag erhalten (ohne Techniker)
    techniker_id     INTEGER NULL REFERENCES techniker (id) ON UPDATE CASCADE ON DELETE SET NULL,
    status           auftragsstatus NOT NULL DEFAULT 'gemeldet',
    start_zeit       TIMESTAMPTZ NULL,       -- Beginn der Reparatur
    ende_zeit        TIMESTAMPTZ NULL,       -- Maschine läuft wieder
    massnahme        VARCHAR(2000) NULL,     -- durchgeführte Arbeiten
    -- Wer den Techniker zugewiesen hat (Person, als die man in der App arbeitet)
    zugewiesen_von   INTEGER NULL REFERENCES person (id) ON UPDATE CASCADE ON DELETE SET NULL,
    -- Abgehakte Punkte der Checkliste je Maschinentyp (Nummern, siehe lib/konstanten.js)
    checkliste       JSONB NOT NULL DEFAULT '[]'::jsonb,
    -- Plausibilität: Ende nicht vor Beginn
    CONSTRAINT chk_wartungsauftrag_zeiten CHECK (ende_zeit IS NULL OR start_zeit IS NULL OR ende_zeit >= start_zeit),
    -- Ein erledigter Auftrag braucht ein Ende
    CONSTRAINT chk_wartungsauftrag_erledigt CHECK (status <> 'erledigt' OR ende_zeit IS NOT NULL)
);
COMMENT ON TABLE wartungsauftrag IS 'Bearbeitung der Störmeldungen durch die Instandhaltung';
-- Indizes für Dashboard (Aufträge nach Status) und Filter
CREATE INDEX idx_wartungsauftrag_status ON wartungsauftrag (status);
CREATE INDEX idx_wartungsauftrag_techniker ON wartungsauftrag (techniker_id);
CREATE INDEX idx_wartungsauftrag_ende ON wartungsauftrag (ende_zeit);

-- Verwendete Ersatzteile pro Auftrag (n:m-Beziehung zwischen Auftrag und Ersatzteil)
CREATE TABLE auftrag_ersatzteil (
    auftrag_id     INTEGER NOT NULL REFERENCES wartungsauftrag (id) ON UPDATE CASCADE ON DELETE CASCADE,
    ersatzteil_id  INTEGER NOT NULL REFERENCES ersatzteil (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    menge          INTEGER NOT NULL CHECK (menge > 0),
    -- Zusammengesetzter Primärschlüssel: jedes Teil einmal pro Auftrag,
    -- weitere Buchungen erhöhen die Menge (INSERT … ON CONFLICT … DO UPDATE)
    PRIMARY KEY (auftrag_id, ersatzteil_id)
);
COMMENT ON TABLE auftrag_ersatzteil IS 'Gebuchte Ersatzteile je Wartungsauftrag';
CREATE INDEX idx_auftrag_ersatzteil_teil ON auftrag_ersatzteil (ersatzteil_id);

-- Verlauf: wer wann was an einem Auftrag getan hat
CREATE TABLE auftrag_verlauf (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    auftrag_id  INTEGER NOT NULL REFERENCES wartungsauftrag (id) ON UPDATE CASCADE ON DELETE CASCADE,
    person_id   INTEGER NULL REFERENCES person (id) ON UPDATE CASCADE ON DELETE SET NULL,
    zeitpunkt   TIMESTAMPTZ NOT NULL DEFAULT now(),
    -- Was passiert ist; details enthält z. B. den neuen Status oder das gebuchte Teil
    aktion      VARCHAR(20) NOT NULL CHECK (aktion IN ('gemeldet', 'zugewiesen', 'status', 'teil', 'bearbeitet')),
    details     VARCHAR(300) NULL
);
COMMENT ON TABLE auftrag_verlauf IS 'Wer wann was an einem Wartungsauftrag getan hat';
CREATE INDEX idx_auftrag_verlauf_auftrag ON auftrag_verlauf (auftrag_id, zeitpunkt);

-- Nachrichten zwischen Personen (Chat auf der Seite „Mitarbeiter“)
CREATE TABLE nachricht (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    von_id      INTEGER NOT NULL REFERENCES person (id) ON UPDATE CASCADE ON DELETE CASCADE,
    an_id       INTEGER NOT NULL REFERENCES person (id) ON UPDATE CASCADE ON DELETE CASCADE,
    text        VARCHAR(1000) NOT NULL CHECK (length(trim(text)) > 0),
    -- Nachricht gehört zu einem Auftrag (z. B. „Neuer Auftrag für dich“)
    auftrag_id  INTEGER NULL REFERENCES wartungsauftrag (id) ON UPDATE CASCADE ON DELETE SET NULL,
    zeitpunkt   TIMESTAMPTZ NOT NULL DEFAULT now(),
    gelesen_am  TIMESTAMPTZ NULL,
    CONSTRAINT chk_nachricht_nicht_an_sich CHECK (von_id <> an_id)
);
COMMENT ON TABLE nachricht IS 'Nachrichten zwischen Personen (Chat)';
-- Index für „ungelesene Nachrichten an mich“ und für den Verlauf zweier Personen
CREATE INDEX idx_nachricht_an ON nachricht (an_id, gelesen_am);
CREATE INDEX idx_nachricht_verlauf ON nachricht (von_id, an_id, zeitpunkt);

-- ---------- Wartungsplan ----------
CREATE TABLE wartungsplan (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    maschine_id     INTEGER NOT NULL REFERENCES maschine (id) ON UPDATE CASCADE ON DELETE CASCADE,
    aufgabe         VARCHAR(150) NOT NULL,
    intervall_tage  INTEGER NOT NULL CHECK (intervall_tage BETWEEN 1 AND 1095),
    dauer_min       INTEGER NOT NULL DEFAULT 60 CHECK (dauer_min BETWEEN 5 AND 4800),   -- 480 = ein Arbeitstag; mehr = mehrtägig
    -- Erste Fälligkeit; danach: letzte Durchführung + Intervall
    start_datum     DATE NOT NULL DEFAULT current_date,
    aktiv           BOOLEAN NOT NULL DEFAULT true
);
COMMENT ON TABLE wartungsplan IS 'Vorbeugende Wartung je Maschine mit festem Intervall';
CREATE INDEX idx_wartungsplan_maschine ON wartungsplan (maschine_id);

CREATE TABLE wartung_durchfuehrung (
    id         INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    plan_id    INTEGER NOT NULL REFERENCES wartungsplan (id) ON UPDATE CASCADE ON DELETE CASCADE,
    datum      DATE NOT NULL,
    person_id  INTEGER NULL REFERENCES person (id) ON UPDATE CASCADE ON DELETE SET NULL,
    notiz      VARCHAR(300) NULL
);
COMMENT ON TABLE wartung_durchfuehrung IS 'Erledigte Wartungen aus dem Wartungsplan';
CREATE INDEX idx_wartung_durchfuehrung_plan ON wartung_durchfuehrung (plan_id, datum);

-- ---------- Fotos zu Störmeldungen ----------
-- Das Bild liegt direkt in der Datenbank (bytea). Der Browser verkleinert es vorher
-- (höchstens 1280 px, JPEG), deshalb bleibt jedes Foto bei wenigen hundert KB.
CREATE TABLE stoermeldung_foto (
    id               INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    stoermeldung_id  INTEGER NOT NULL REFERENCES stoermeldung (id) ON UPDATE CASCADE ON DELETE CASCADE,
    datei            BYTEA NOT NULL CHECK (octet_length(datei) <= 1500000),
    mime             VARCHAR(30) NOT NULL CHECK (mime IN ('image/jpeg', 'image/png', 'image/webp')),
    erstellt         TIMESTAMPTZ NOT NULL DEFAULT now(),
    person_id        INTEGER NULL REFERENCES person (id) ON UPDATE CASCADE ON DELETE SET NULL
);
COMMENT ON TABLE stoermeldung_foto IS 'Fotos zu einer Störmeldung';
CREATE INDEX idx_stoermeldung_foto_meldung ON stoermeldung_foto (stoermeldung_id);

-- Bestellungen von Ersatzteilen
CREATE TABLE bestellung (
    id             INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    ersatzteil_id  INTEGER NOT NULL REFERENCES ersatzteil (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    -- Für welches Werk bestellt wurde (die Lieferung geht in dessen Lager)
    standort_id    INTEGER NOT NULL REFERENCES standort (id) ON UPDATE CASCADE ON DELETE RESTRICT,
    menge          INTEGER NOT NULL CHECK (menge > 0),
    bestelldatum   DATE    NOT NULL,
    lieferdatum    DATE    NULL,           -- tatsächliches Lieferdatum, NULL = noch offen
    status         bestellstatus NOT NULL DEFAULT 'bestellt',
    CONSTRAINT chk_bestellung_lieferung CHECK (lieferdatum IS NULL OR lieferdatum >= bestelldatum)
);
COMMENT ON TABLE bestellung IS 'Nachbestellungen von Ersatzteilen';
-- Index für "Gibt es schon eine offene Bestellung für dieses Teil?"
CREATE INDEX idx_bestellung_teil_status ON bestellung (ersatzteil_id, status);
CREATE INDEX idx_bestellung_werk_teil_status ON bestellung (standort_id, ersatzteil_id, status);


-- =====================================================================
-- Sicherheit: Row Level Security (RLS)
--
-- Supabase stellt jede Tabelle automatisch über eine öffentliche
-- Programmierschnittstelle (REST-API) bereit. Mit eingeschaltetem RLS und
-- ohne Freigaben (Policies) ist über diesen Weg KEIN Zugriff möglich.
-- Die Webanwendung greift serverseitig direkt auf die Datenbank zu und
-- ist davon nicht betroffen, ebenso Power BI.
-- =====================================================================
ALTER TABLE land               ENABLE ROW LEVEL SECURITY;
ALTER TABLE standort           ENABLE ROW LEVEL SECURITY;
ALTER TABLE gebaeude           ENABLE ROW LEVEL SECURITY;
ALTER TABLE maschine           ENABLE ROW LEVEL SECURITY;
ALTER TABLE techniker          ENABLE ROW LEVEL SECURITY;
ALTER TABLE ersatzteil         ENABLE ROW LEVEL SECURITY;
ALTER TABLE stoermeldung       ENABLE ROW LEVEL SECURITY;
ALTER TABLE wartungsauftrag    ENABLE ROW LEVEL SECURITY;
ALTER TABLE auftrag_ersatzteil ENABLE ROW LEVEL SECURITY;
ALTER TABLE bestellung         ENABLE ROW LEVEL SECURITY;
ALTER TABLE lagerbestand       ENABLE ROW LEVEL SECURITY;
ALTER TABLE person             ENABLE ROW LEVEL SECURITY;
ALTER TABLE auftrag_verlauf    ENABLE ROW LEVEL SECURITY;
ALTER TABLE nachricht          ENABLE ROW LEVEL SECURITY;
ALTER TABLE wartungsplan       ENABLE ROW LEVEL SECURITY;
ALTER TABLE wartung_durchfuehrung ENABLE ROW LEVEL SECURITY;
ALTER TABLE stoermeldung_foto  ENABLE ROW LEVEL SECURITY;
ALTER TABLE schichtplan        ENABLE ROW LEVEL SECURITY;


-- =====================================================================
-- Views für Kennzahlen (z. B. für Power BI)
--
-- Definitionen (identisch zur Statistikseite der Webanwendung):
--   Reparaturdauer = ende_zeit − start_zeit
--   MTTR           = Durchschnitt der Reparaturdauer erledigter Aufträge
--   Ausfallzeit    = ende_zeit − Zeitpunkt der Störmeldung
-- Zeitdifferenzen: EXTRACT(EPOCH FROM …) liefert Sekunden, / 60 = Minuten.
--
-- security_invoker = true: Die View prüft die Rechte des Abfragenden.
-- So gilt der RLS-Schutz oben auch für die Views.
-- =====================================================================

-- MTTR (Mean Time To Repair) pro Maschine
-- LEFT JOIN: Auch Maschinen ohne erledigte Störung erscheinen (mit NULL).
CREATE VIEW v_mttr_maschine WITH (security_invoker = true) AS
SELECT
    m.id                                        AS maschine_id,
    m.anlagennummer,
    m.bezeichnung                               AS maschine,
    st.name                                     AS standort,
    g.bezeichnung                               AS gebaeude,
    COUNT(w.id)                                 AS anzahl_erledigt,
    ROUND(AVG(EXTRACT(EPOCH FROM (w.ende_zeit - w.start_zeit)) / 60)::numeric, 1)        AS mttr_minuten,
    ROUND(AVG(EXTRACT(EPOCH FROM (w.ende_zeit - w.start_zeit)) / 3600)::numeric, 2)      AS mttr_stunden
FROM maschine m
JOIN gebaeude g             ON g.id = m.gebaeude_id
JOIN standort st            ON st.id = g.standort_id
LEFT JOIN stoermeldung s    ON s.maschine_id = m.id
LEFT JOIN wartungsauftrag w ON w.stoermeldung_id = s.id
                           AND w.status = 'erledigt'
                           AND w.start_zeit IS NOT NULL
GROUP BY m.id, m.anlagennummer, m.bezeichnung, st.name, g.bezeichnung;

-- Ausfallzeit pro Maschine (Summe über alle erledigten Störungen)
CREATE VIEW v_ausfallzeit_maschine WITH (security_invoker = true) AS
SELECT
    m.id                                        AS maschine_id,
    m.anlagennummer,
    m.bezeichnung                               AS maschine,
    st.name                                     AS standort,
    g.bezeichnung                               AS gebaeude,
    COUNT(s.id)                                 AS anzahl_stoerungen,
    ROUND(COALESCE(SUM(EXTRACT(EPOCH FROM (w.ende_zeit - s.zeitpunkt)) / 60)
          FILTER (WHERE w.status = 'erledigt'), 0)::numeric, 0)                          AS ausfallzeit_minuten,
    ROUND(COALESCE(SUM(EXTRACT(EPOCH FROM (w.ende_zeit - s.zeitpunkt)) / 3600)
          FILTER (WHERE w.status = 'erledigt'), 0)::numeric, 1)                          AS ausfallzeit_stunden
FROM maschine m
JOIN gebaeude g             ON g.id = m.gebaeude_id
JOIN standort st            ON st.id = g.standort_id
LEFT JOIN stoermeldung s    ON s.maschine_id = m.id
LEFT JOIN wartungsauftrag w ON w.stoermeldung_id = s.id
GROUP BY m.id, m.anlagennummer, m.bezeichnung, st.name, g.bezeichnung;

-- Kennzahlen pro Standort (Werk): Störungen, offene Aufträge, MTTR, Ausfallzeit
CREATE VIEW v_kennzahlen_standort WITH (security_invoker = true) AS
SELECT
    st.id                                       AS standort_id,
    st.kuerzel,
    st.name                                     AS standort,
    st.stadt,
    st.breitengrad,
    st.laengengrad,
    COUNT(DISTINCT g.id)                        AS anzahl_gebaeude,
    COUNT(DISTINCT m.id)                        AS anzahl_maschinen,
    COUNT(s.id)                                 AS anzahl_stoerungen,
    COUNT(s.id) FILTER (WHERE w.status <> 'erledigt')                                   AS offene_auftraege,
    ROUND((AVG(EXTRACT(EPOCH FROM (w.ende_zeit - w.start_zeit)) / 3600)
          FILTER (WHERE w.status = 'erledigt'))::numeric, 2)                            AS mttr_stunden,
    ROUND(COALESCE(SUM(EXTRACT(EPOCH FROM (w.ende_zeit - s.zeitpunkt)) / 3600)
          FILTER (WHERE w.status = 'erledigt'), 0)::numeric, 1)                         AS ausfallzeit_stunden,
    l.name                                      AS land
FROM standort st
JOIN land l                 ON l.kuerzel = st.land_kuerzel
LEFT JOIN gebaeude g        ON g.standort_id = st.id
LEFT JOIN maschine m        ON m.gebaeude_id = g.id
LEFT JOIN stoermeldung s    ON s.maschine_id = m.id
LEFT JOIN wartungsauftrag w ON w.stoermeldung_id = s.id
GROUP BY st.id, st.kuerzel, st.name, st.stadt, st.breitengrad, st.laengengrad, l.name;

-- Anzahl der Störungen pro Monat (gesamt und nach Priorität), Monate nach deutscher Zeit
CREATE VIEW v_stoerungen_monat WITH (security_invoker = true) AS
SELECT
    to_char(s.zeitpunkt AT TIME ZONE 'Europe/Berlin', 'YYYY-MM')            AS monat,   -- z. B. 2026-03 (sortierbar)
    EXTRACT(YEAR  FROM s.zeitpunkt AT TIME ZONE 'Europe/Berlin')::int        AS jahr,
    EXTRACT(MONTH FROM s.zeitpunkt AT TIME ZONE 'Europe/Berlin')::int        AS monat_nr,
    COUNT(*)                                                                 AS anzahl_stoerungen,
    COUNT(*) FILTER (WHERE s.prioritaet = 'hoch')                            AS davon_hoch,
    COUNT(*) FILTER (WHERE s.prioritaet = 'mittel')                          AS davon_mittel,
    COUNT(*) FILTER (WHERE s.prioritaet = 'niedrig')                         AS davon_niedrig
FROM stoermeldung s
GROUP BY 1, 2, 3;

-- Zusätzlich: eine flache Tabelle mit einer Zeile pro Störung.
-- Ideal als Faktentabelle in Power BI (eigene Filter nach Datum, Standort, Maschine, Techniker, Ursache).
CREATE VIEW v_stoerung_details WITH (security_invoker = true) AS
SELECT
    s.id                                                         AS meldung_id,
    w.id                                                         AS auftrag_id,
    s.zeitpunkt AT TIME ZONE 'Europe/Berlin'                     AS zeitpunkt,
    (s.zeitpunkt AT TIME ZONE 'Europe/Berlin')::date             AS datum,
    to_char(s.zeitpunkt AT TIME ZONE 'Europe/Berlin', 'YYYY-MM') AS monat,
    st.kuerzel                                                   AS standort_kuerzel,
    st.name                                                      AS standort,
    st.stadt,
    g.bezeichnung                                                AS gebaeude,
    m.id                                                         AS maschine_id,
    m.anlagennummer,
    m.bezeichnung                                                AS maschine,
    m.typ::text                                                  AS maschinentyp,
    s.ursache_kategorie::text                                    AS ursache_kategorie,
    s.prioritaet::text                                           AS prioritaet,
    s.gemeldet_von,
    w.status::text                                               AS status,
    t.name                                                       AS techniker,
    w.start_zeit AT TIME ZONE 'Europe/Berlin'                    AS start_zeit,
    w.ende_zeit  AT TIME ZONE 'Europe/Berlin'                    AS ende_zeit,
    ROUND((EXTRACT(EPOCH FROM (w.start_zeit - s.zeitpunkt)) / 60)::numeric)  AS reaktionszeit_minuten,
    ROUND((EXTRACT(EPOCH FROM (w.ende_zeit - w.start_zeit)) / 60)::numeric)  AS reparaturdauer_minuten,
    ROUND((EXTRACT(EPOCH FROM (w.ende_zeit - s.zeitpunkt)) / 60)::numeric)   AS ausfallzeit_minuten,
    l.name                                                       AS land
FROM stoermeldung s
JOIN maschine m             ON m.id = s.maschine_id
JOIN gebaeude g             ON g.id = m.gebaeude_id
JOIN standort st            ON st.id = g.standort_id
JOIN land l                 ON l.kuerzel = st.land_kuerzel
LEFT JOIN wartungsauftrag w ON w.stoermeldung_id = s.id
LEFT JOIN techniker t       ON t.id = w.techniker_id;
