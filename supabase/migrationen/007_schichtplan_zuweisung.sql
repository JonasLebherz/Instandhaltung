-- =====================================================================
-- Migration 007: Schichtplan und Zuweisen mit Empfehlung
--
-- 1. Neue Tabelle schichtplan: an welchem Tag welcher Techniker in welcher Schicht arbeitet
--    (eine Zeile je Techniker und Arbeitstag; kein Eintrag = frei). Das Datum ist der Kalendertag
--    am Standort (Ortszeit des Werks). Schichtzeiten: Früh 6–14, Spät 14–22, Nacht 22–6 Uhr
--    (die Nachtschicht gehört zu dem Tag, an dem sie beginnt).
-- 2. Je Werk zwei weitere Techniker (und die passenden Personen der Instandhaltung), damit alle
--    drei Schichten besetzt sind: je Werk zweimal Früh-, einmal Spät-, einmal Nachtschicht.
-- 3. Funktion schichtplan_fuellen(von, bis[, techniker]) legt den Plan nach festen Regeln an:
--      - Montag bis Freitag in der Stammschicht des Technikers (techniker.schicht)
--      - samstags Frühschicht für einen Techniker je Werk, wöchentlich wechselnd
--      - sonntags frei
--      - eine Woche Urlaub alle acht Wochen, im Werk versetzt (nie zwei gleichzeitig)
--      - der vierte Techniker eines Werks ist Springer: Er übernimmt in der Urlaubswoche eines
--        der ersten drei dessen Schicht, sonst arbeitet er in seiner Stammschicht
--    Die App ruft sie beim Anlegen eines Technikers auf (Neu anlegen → Mitarbeiter).
-- 4. Plan für die letzten 30 und die nächsten 365 Tage.
-- 5. Alle noch nicht zugewiesenen Aufträge außer den 10 neuesten werden zugewiesen – an einen
--    Techniker, der zur Zeit der Meldung Dienst hatte (sonst den mit den wenigsten offenen
--    Aufträgen), durch die Schichtleitung des Werks. Mit Verlaufseintrag und Chat-Nachricht
--    an den Techniker, wie beim Zuweisen in der App.
--
-- Erhält alle vorhandenen Daten und ist mehrfach ausführbar (vorhandene Zeilen bleiben, neue
-- kommen nur hinzu). Achtung: Ein erneuter Lauf weist wieder alles bis auf die 10 neuesten zu.
-- Ausführen: im Supabase SQL Editor den ganzen Inhalt einfügen und „Run“.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Tabelle
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS schichtplan (
    techniker_id  INTEGER NOT NULL REFERENCES techniker (id) ON UPDATE CASCADE ON DELETE CASCADE,
    datum         DATE    NOT NULL,
    schicht       schicht NOT NULL,
    PRIMARY KEY (techniker_id, datum)
);
COMMENT ON TABLE schichtplan IS 'Wer an welchem Tag in welcher Schicht arbeitet (Ortszeit des Werks; kein Eintrag = frei)';
CREATE INDEX IF NOT EXISTS idx_schichtplan_datum ON schichtplan (datum);
ALTER TABLE schichtplan ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------
-- 2. Zwei weitere Techniker je Werk (mit Person der Instandhaltung)
-- ---------------------------------------------------------------------
CREATE TEMP TABLE neue_techniker (kuerzel, name, qualifikation, schicht) AS VALUES
    ('ALB', 'Daniel Maier', 'Mechatroniker/in', 'Nachtschicht'),
    ('ALB', 'Carina Eberhardt', 'Elektroniker/in für Betriebstechnik', 'Frühschicht'),
    ('STR', 'Florian Bühler', 'Industriemechaniker/in', 'Spätschicht'),
    ('STR', 'Selin Aksoy', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('MUC', 'Andreas Huber', 'Mechatroniker/in', 'Frühschicht'),
    ('MUC', 'Theresa Moser', 'Elektroniker/in für Betriebstechnik', 'Frühschicht'),
    ('NUE', 'Sebastian Roth', 'Industriemechaniker/in', 'Nachtschicht'),
    ('NUE', 'Melanie Frank', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('KOE', 'Jan Schulte', 'Mechatroniker/in', 'Spätschicht'),
    ('KOE', 'Sarah Klein', 'Elektroniker/in für Betriebstechnik', 'Frühschicht'),
    ('DOR', 'Marcel Schmitz', 'Industriemechaniker/in', 'Frühschicht'),
    ('DOR', 'Vanessa Kowalczyk', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('HAN', 'Christian Meyer', 'Mechatroniker/in', 'Nachtschicht'),
    ('HAN', 'Lisa Hartmann', 'Elektroniker/in für Betriebstechnik', 'Frühschicht'),
    ('HAM', 'Niklas Jansen', 'Industriemechaniker/in', 'Spätschicht'),
    ('HAM', 'Hannah Peters', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('LEI', 'Philipp Lehmann', 'Mechatroniker/in', 'Frühschicht'),
    ('LEI', 'Franziska Köhler', 'Elektroniker/in für Betriebstechnik', 'Frühschicht'),
    ('BER', 'Dennis Albrecht', 'Industriemechaniker/in', 'Nachtschicht'),
    ('BER', 'Marie Schulz', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('DET', 'Kevin Wilson', 'Industriemechaniker/in', 'Nachtschicht'),
    ('DET', 'Jessica Moore', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('HOU', 'Luis Martinez', 'Elektroniker/in für Betriebstechnik', 'Spätschicht'),
    ('HOU', 'Rachel Thomas', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('QRO', 'Javier Ruiz', 'Industriemechaniker/in', 'Nachtschicht'),
    ('QRO', 'Mariana Torres', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('SHA', 'Sun Qiang', 'Industriemechaniker/in', 'Nachtschicht'),
    ('SHA', 'Xu Ling', 'Mechatroniker/in', 'Frühschicht'),
    ('SZX', 'Lin Tao', 'Elektroniker/in für Betriebstechnik', 'Spätschicht'),
    ('SZX', 'Zhou Xin', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('PNQ', 'Vikram Singh', 'Mechatroniker/in', 'Nachtschicht'),
    ('PNQ', 'Ananya Iyer', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('LYS', 'Antoine Girard', 'Industriemechaniker/in', 'Nachtschicht'),
    ('LYS', 'Manon Lefèvre', 'Elektroniker/in für Betriebstechnik', 'Frühschicht'),
    ('KLG', 'Alexei Kusnezow', 'Mechatroniker/in', 'Spätschicht'),
    ('KLG', 'Jelena Sokolowa', 'Automatisierungstechniker/in (SPS)', 'Frühschicht'),
    ('WRO', 'Paweł Zieliński', 'Elektroniker/in für Betriebstechnik', 'Nachtschicht'),
    ('WRO', 'Magdalena Lewandowska', 'Automatisierungstechniker/in (SPS)', 'Frühschicht');

INSERT INTO techniker (standort_id, name, qualifikation, schicht)
SELECT st.id, n.name, n.qualifikation, n.schicht::schicht
FROM neue_techniker n JOIN standort st ON st.kuerzel = n.kuerzel
WHERE NOT EXISTS (SELECT 1 FROM techniker t WHERE t.name = n.name AND t.standort_id = st.id);

INSERT INTO person (name, rolle, standort_id, techniker_id)
SELECT n.name, 'Instandhaltung', st.id, t.id
FROM neue_techniker n
JOIN standort st  ON st.kuerzel = n.kuerzel
JOIN techniker t  ON t.name = n.name AND t.standort_id = st.id
ON CONFLICT (name) DO NOTHING;

DROP TABLE neue_techniker;

-- ---------------------------------------------------------------------
-- 3. Regeln für den Plan (Rückgabe: Zahl der neu angelegten Tage)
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

-- ---------------------------------------------------------------------
-- 4. Plan anlegen
-- ---------------------------------------------------------------------
SELECT schichtplan_fuellen(current_date - 30, current_date + 365);

-- ---------------------------------------------------------------------
-- 5. Offene Aufträge zuweisen (alle bis auf die 10 neuesten)
-- ---------------------------------------------------------------------
CREATE TEMP TABLE zuweisung AS
WITH offen AS (
    SELECT w.id AS auftrag_id, s.zeitpunkt, g.standort_id,
           -- Ortszeit des Werks zur Zeit der Meldung (wie lib/karten/ortszeit.js)
           s.zeitpunkt AT TIME ZONE CASE
               WHEN st.stadt = 'Detroit' THEN 'America/Detroit'
               WHEN st.stadt = 'Houston' THEN 'America/Chicago'
               ELSE CASE st.land_kuerzel
                   WHEN 'FR' THEN 'Europe/Paris' WHEN 'PL' THEN 'Europe/Warsaw' WHEN 'RU' THEN 'Europe/Moscow'
                   WHEN 'US' THEN 'America/New_York' WHEN 'MX' THEN 'America/Mexico_City'
                   WHEN 'CN' THEN 'Asia/Shanghai' WHEN 'IN' THEN 'Asia/Kolkata' ELSE 'Europe/Berlin' END
           END AS ortszeit,
           row_number() OVER (ORDER BY s.zeitpunkt DESC, w.id DESC) AS neu_rang
    FROM wartungsauftrag w
    JOIN stoermeldung s ON s.id = w.stoermeldung_id
    JOIN maschine m     ON m.id = s.maschine_id
    JOIN gebaeude g     ON g.id = m.gebaeude_id
    JOIN standort st    ON st.id = g.standort_id
    WHERE w.techniker_id IS NULL AND w.status = 'gemeldet'
)
SELECT o.auftrag_id, o.zeitpunkt,
       (SELECT t.id FROM techniker t
        WHERE t.standort_id = o.standort_id
        ORDER BY
            -- 1. im Dienst zur Zeit der Meldung
            EXISTS (SELECT 1 FROM schichtplan sp WHERE sp.techniker_id = t.id AND (
                (sp.datum = o.ortszeit::date AND (
                    (sp.schicht = 'Frühschicht'  AND extract(hour FROM o.ortszeit) BETWEEN 6 AND 13) OR
                    (sp.schicht = 'Spätschicht'  AND extract(hour FROM o.ortszeit) BETWEEN 14 AND 21) OR
                    (sp.schicht = 'Nachtschicht' AND extract(hour FROM o.ortszeit) >= 22)))
                OR (sp.datum = o.ortszeit::date - 1 AND sp.schicht = 'Nachtschicht' AND extract(hour FROM o.ortszeit) < 6)
            )) DESC,
            -- 2. wenige offene Aufträge, 3. gestreut (bei jedem Lauf gleich)
            (SELECT count(*) FROM wartungsauftrag wa WHERE wa.techniker_id = t.id AND wa.status <> 'erledigt'),
            abs(hashtext(o.auftrag_id || '-' || t.id))
        LIMIT 1) AS techniker_id,
       (SELECT p.id FROM person p WHERE p.standort_id = o.standort_id AND p.rolle = 'Schichtleitung' ORDER BY p.id LIMIT 1) AS von_id
FROM offen o
WHERE o.neu_rang > 10;

DELETE FROM zuweisung WHERE techniker_id IS NULL;

UPDATE wartungsauftrag w
SET techniker_id = z.techniker_id, status = 'zugewiesen', zugewiesen_von = z.von_id
FROM zuweisung z
WHERE w.id = z.auftrag_id;

-- Verlauf: zugewiesen etwa 15 Minuten nach der Meldung (nie in der Zukunft)
INSERT INTO auftrag_verlauf (auftrag_id, person_id, zeitpunkt, aktion, details)
SELECT z.auftrag_id, z.von_id, LEAST(z.zeitpunkt + interval '15 minutes', now()), 'zugewiesen', t.name
FROM zuweisung z JOIN techniker t ON t.id = z.techniker_id;

-- Chat-Nachricht an den Techniker (gleicher Text wie in app/aktionen.js), bereits gelesen
INSERT INTO nachricht (von_id, an_id, text, auftrag_id, zeitpunkt, gelesen_am)
SELECT z.von_id, p.id,
       'Neuer Auftrag: ' || m.bezeichnung || ' (' || m.anlagennummer || ') – '
           || CASE WHEN length(s.beschreibung) > 120 THEN left(s.beschreibung, 117) || '…' ELSE s.beschreibung END,
       z.auftrag_id, LEAST(z.zeitpunkt + interval '15 minutes', now()), LEAST(z.zeitpunkt + interval '40 minutes', now())
FROM zuweisung z
JOIN person p          ON p.techniker_id = z.techniker_id
JOIN wartungsauftrag w ON w.id = z.auftrag_id
JOIN stoermeldung s    ON s.id = w.stoermeldung_id
JOIN maschine m        ON m.id = s.maschine_id
WHERE z.von_id IS NOT NULL AND z.von_id <> p.id;

DROP TABLE zuweisung;
