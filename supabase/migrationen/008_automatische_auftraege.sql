-- =====================================================================
-- Migration 008: Automatische Aufträge (Simulation des laufenden Betriebs)
--
-- Damit die Daten nicht veralten, legt die Datenbank selbst jeden Tag
-- neue Störmeldungen an (Standard: 9 pro Tag) und bearbeitet sie weiter,
-- wie es die Werke tun würden:
--   gemeldet → zugewiesen (Techniker im Dienst, Chat-Nachricht)
--            → in Arbeit → erledigt (mit Maßnahme)
--
-- Herz ist die Funktion simulation_takt(). Sie wird stündlich über die
-- Supabase-Erweiterung pg_cron aufgerufen. Jeder Aufruf holt nach, was
-- seit dem letzten Aufruf fehlt – auch mehrere Tage, falls die Datenbank
-- pausiert war (höchstens 60 Tage zurück).
--
-- Eingaben des Teams werden nie verändert: Die Simulation bearbeitet nur
-- Meldungen, die sie selbst angelegt hat (Spalte stoermeldung.simuliert).
--
-- Ausführen: Supabase → SQL Editor → Inhalt einfügen → "Run".
-- Mehrfach ausführbar, vorhandene Daten bleiben erhalten.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Kennzeichen für automatisch angelegte Meldungen
-- ---------------------------------------------------------------------
ALTER TABLE stoermeldung ADD COLUMN IF NOT EXISTS simuliert BOOLEAN NOT NULL DEFAULT false;
COMMENT ON COLUMN stoermeldung.simuliert IS 'Automatisch angelegt von simulation_takt() (nur diese Meldungen bearbeitet die Simulation weiter)';

-- ---------------------------------------------------------------------
-- 2. Aufträge weiterführen: gemeldet → zugewiesen → in Arbeit → erledigt
-- ---------------------------------------------------------------------
-- bis: alle Schritte, deren Zeitpunkt bis dahin erreicht ist, werden ausgeführt
-- Ergebnis: {zugewiesen, begonnen, erledigt}
CREATE OR REPLACE FUNCTION simulation_weiterfuehren(bis TIMESTAMPTZ)
RETURNS INTEGER[]
LANGUAGE plpgsql
AS $$
DECLARE
    a           RECORD;        -- laufender simulierter Auftrag
    zone        TEXT;
    ort         TIMESTAMP;     -- Ortszeit des Werks
    letzte      TIMESTAMPTZ;   -- letzter Eintrag im Verlauf
    t_zuweisen  TIMESTAMPTZ;
    t_beginn    TIMESTAMPTZ;
    t_ende      TIMESTAMPTZ;
    tech_id     INTEGER;
    tech_name   TEXT;
    tech_person INTEGER;
    leitung_id  INTEGER;
    n_zugewiesen INTEGER := 0;
    n_begonnen  INTEGER := 0;
    n_erledigt  INTEGER := 0;
BEGIN

    -- -----------------------------------------------------------------
    -- B. Simulierte Aufträge weiterführen
    -- -----------------------------------------------------------------
    -- Die Zeiten je Schritt stehen von Anfang an fest (aus der Auftrags-ID
    -- per hashtext, also bei jedem Lauf gleich) und liegen im Bereich der
    -- Testdaten: Reaktion je nach Priorität, Reparatur 0,5 bis 6,5 Stunden.
    FOR a IN
        SELECT w.id, w.status, w.techniker_id, w.start_zeit, s.zeitpunkt, s.prioritaet, s.beschreibung,
               ma.bezeichnung, ma.anlagennummer, g.standort_id, st.stadt, st.land_kuerzel
        FROM wartungsauftrag w
        JOIN stoermeldung s ON s.id = w.stoermeldung_id
        JOIN maschine ma    ON ma.id = s.maschine_id
        JOIN gebaeude g     ON g.id = ma.gebaeude_id
        JOIN standort st    ON st.id = g.standort_id
        WHERE s.simuliert AND w.status IN ('gemeldet', 'zugewiesen', 'in Arbeit')
        ORDER BY s.zeitpunkt
    LOOP
        -- Geplante Zeiten (Bruchteil 0…1 aus dem Hash)
        t_zuweisen := a.zeitpunkt + CASE a.prioritaet
            WHEN 'hoch'   THEN interval '5 minutes'  + interval '25 minutes' * (abs(hashtext(a.id || '-z')) % 1000) / 1000.0
            WHEN 'mittel' THEN interval '15 minutes' + interval '75 minutes' * (abs(hashtext(a.id || '-z')) % 1000) / 1000.0
            ELSE               interval '1 hour'     + interval '5 hours'    * (abs(hashtext(a.id || '-z')) % 1000) / 1000.0 END;
        t_beginn := t_zuweisen + CASE a.prioritaet
            WHEN 'hoch'   THEN interval '10 minutes' + interval '20 minutes' * (abs(hashtext(a.id || '-b')) % 1000) / 1000.0
            WHEN 'mittel' THEN interval '30 minutes' + interval '90 minutes' * (abs(hashtext(a.id || '-b')) % 1000) / 1000.0
            ELSE               interval '2 hours'    + interval '6 hours'    * (abs(hashtext(a.id || '-b')) % 1000) / 1000.0 END;

        -- 1. Zuweisen (Schichtleitung des Werks, Techniker im Dienst)
        IF a.status = 'gemeldet' AND a.techniker_id IS NULL THEN
            SELECT max(zeitpunkt) INTO letzte FROM auftrag_verlauf av WHERE av.auftrag_id = a.id;
            t_zuweisen := greatest(t_zuweisen, coalesce(letzte, a.zeitpunkt) + interval '5 minutes');
            CONTINUE WHEN t_zuweisen > bis;

            -- Ortszeit des Werks (wie lib/karten/ortszeit.js und Migration 007)
            zone := CASE
                WHEN a.stadt = 'Detroit' THEN 'America/Detroit'
                WHEN a.stadt = 'Houston' THEN 'America/Chicago'
                ELSE CASE a.land_kuerzel
                    WHEN 'FR' THEN 'Europe/Paris' WHEN 'PL' THEN 'Europe/Warsaw' WHEN 'RU' THEN 'Europe/Moscow'
                    WHEN 'US' THEN 'America/New_York' WHEN 'MX' THEN 'America/Mexico_City'
                    WHEN 'CN' THEN 'Asia/Shanghai' WHEN 'IN' THEN 'Asia/Kolkata' ELSE 'Europe/Berlin' END
            END;
            ort := t_zuweisen AT TIME ZONE zone;

            -- wie die Empfehlung der App: im Dienst → wenige offene Aufträge → gestreut
            SELECT t.id, t.name INTO tech_id, tech_name
            FROM techniker t
            WHERE t.standort_id = a.standort_id
            ORDER BY
                EXISTS (SELECT 1 FROM schichtplan sp WHERE sp.techniker_id = t.id AND (
                    (sp.datum = ort::date AND (
                        (sp.schicht = 'Frühschicht'  AND extract(hour FROM ort) BETWEEN 6 AND 13) OR
                        (sp.schicht = 'Spätschicht'  AND extract(hour FROM ort) BETWEEN 14 AND 21) OR
                        (sp.schicht = 'Nachtschicht' AND extract(hour FROM ort) >= 22)))
                    OR (sp.datum = ort::date - 1 AND sp.schicht = 'Nachtschicht' AND extract(hour FROM ort) < 6)
                )) DESC,
                (SELECT count(*) FROM wartungsauftrag wa WHERE wa.techniker_id = t.id AND wa.status <> 'erledigt'),
                abs(hashtext(a.id || '-' || t.id))
            LIMIT 1;
            CONTINUE WHEN tech_id IS NULL;

            SELECT p.id INTO leitung_id FROM person p
            WHERE p.standort_id = a.standort_id AND p.rolle = 'Schichtleitung' ORDER BY p.id LIMIT 1;
            SELECT p.id INTO tech_person FROM person p WHERE p.techniker_id = tech_id ORDER BY p.id LIMIT 1;

            UPDATE wartungsauftrag SET techniker_id = tech_id, status = 'zugewiesen', zugewiesen_von = leitung_id
            WHERE id = a.id;
            INSERT INTO auftrag_verlauf (auftrag_id, person_id, zeitpunkt, aktion, details)
            VALUES (a.id, leitung_id, t_zuweisen, 'zugewiesen', tech_name);
            -- Chat an den Techniker wie beim Zuweisen in der App (gelesen, sobald er beginnt)
            IF leitung_id IS NOT NULL AND tech_person IS NOT NULL AND leitung_id <> tech_person THEN
                INSERT INTO nachricht (von_id, an_id, text, auftrag_id, zeitpunkt)
                VALUES (leitung_id, tech_person,
                        left('Neuer Auftrag: ' || a.bezeichnung || ' (' || a.anlagennummer || ') – ' || a.beschreibung, 300),
                        a.id, t_zuweisen);
            END IF;
            a.status := 'zugewiesen';
            a.techniker_id := tech_id;
            n_zugewiesen := n_zugewiesen + 1;
        END IF;

        -- Person des Technikers (für den Verlauf)
        SELECT p.id INTO tech_person FROM person p WHERE p.techniker_id = a.techniker_id ORDER BY p.id LIMIT 1;

        -- 2. Reparatur beginnen
        IF a.status = 'zugewiesen' THEN
            SELECT max(zeitpunkt) INTO letzte FROM auftrag_verlauf av WHERE av.auftrag_id = a.id;
            t_beginn := greatest(t_beginn, coalesce(letzte, a.zeitpunkt) + interval '5 minutes');
            CONTINUE WHEN t_beginn > bis;
            UPDATE wartungsauftrag SET status = 'in Arbeit', start_zeit = coalesce(start_zeit, t_beginn) WHERE id = a.id
            RETURNING start_zeit INTO a.start_zeit;
            INSERT INTO auftrag_verlauf (auftrag_id, person_id, zeitpunkt, aktion, details)
            VALUES (a.id, tech_person, t_beginn, 'status', 'in Arbeit');
            UPDATE nachricht n SET gelesen_am = t_beginn WHERE n.auftrag_id = a.id AND n.an_id = tech_person AND gelesen_am IS NULL;
            a.status := 'in Arbeit';
            n_begonnen := n_begonnen + 1;
        END IF;

        -- 3. Abschließen (Maßnahme aus einem erledigten Auftrag mit derselben Beschreibung)
        IF a.status = 'in Arbeit' THEN
            SELECT max(zeitpunkt) INTO letzte FROM auftrag_verlauf av WHERE av.auftrag_id = a.id;
            t_ende := greatest(coalesce(a.start_zeit, t_beginn)
                               + interval '30 minutes' + interval '6 hours' * power((abs(hashtext(a.id || '-e')) % 1000) / 1000.0, 2),
                               coalesce(letzte, a.zeitpunkt) + interval '5 minutes');
            CONTINUE WHEN t_ende > bis;
            UPDATE wartungsauftrag w SET
                status = 'erledigt',
                start_zeit = coalesce(w.start_zeit, t_beginn),
                ende_zeit = t_ende,
                massnahme = coalesce(w.massnahme, (
                    SELECT w2.massnahme FROM wartungsauftrag w2 JOIN stoermeldung s2 ON s2.id = w2.stoermeldung_id
                    WHERE NOT s2.simuliert AND s2.beschreibung = a.beschreibung AND w2.massnahme IS NOT NULL
                    ORDER BY abs(hashtext(w2.id || '-' || a.id)) LIMIT 1), 'Störung behoben, Probelauf ohne Befund.')
            WHERE w.id = a.id;
            INSERT INTO auftrag_verlauf (auftrag_id, person_id, zeitpunkt, aktion, details)
            VALUES (a.id, tech_person, t_ende, 'status', 'erledigt');
            n_erledigt := n_erledigt + 1;
        END IF;
    END LOOP;


    RETURN ARRAY[n_zugewiesen, n_begonnen, n_erledigt];
END;
$$;
COMMENT ON FUNCTION simulation_weiterfuehren(TIMESTAMPTZ) IS 'Führt automatisch angelegte Aufträge bis zum angegebenen Zeitpunkt weiter';

-- ---------------------------------------------------------------------
-- 3. Ein Takt der Simulation (stündlich über pg_cron)
-- ---------------------------------------------------------------------
-- jetzt:   bis zu welchem Zeitpunkt simuliert wird (Standard: jetzt; für Tests änderbar)
-- pro_tag: Störmeldungen pro Kalendertag (deutsche Zeit), Eingaben des Teams zählen mit
-- Ergebnis: Zahl der angelegten und weitergeführten Aufträge als JSON
CREATE OR REPLACE FUNCTION simulation_takt(jetzt TIMESTAMPTZ DEFAULT now(), pro_tag INTEGER DEFAULT 9)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    heute       DATE := (jetzt AT TIME ZONE 'Europe/Berlin')::date;
    erster_tag  DATE;
    tag         DATE;
    beginn      TIMESTAMPTZ;   -- 0 Uhr deutscher Zeit am Tag
    ende        TIMESTAMPTZ;   -- 0 Uhr am Folgetag bzw. jetzt
    soll        INTEGER;
    ist         INTEGER;
    zeit        TIMESTAMPTZ;
    m           RECORD;        -- gewählte Maschine
    v           RECORD;        -- Vorlage (erledigter Auftrag derselben Maschinenart)
    melder      RECORD;
    neue_meldung INTEGER;
    neuer_auftrag INTEGER;
    schritte    INTEGER[];
    n_neu       INTEGER := 0;
    n_zugewiesen INTEGER := 0;
    n_begonnen  INTEGER := 0;
    n_erledigt  INTEGER := 0;
BEGIN
    -- Nie zwei Läufe gleichzeitig (z. B. pg_cron und ein Aufruf von Hand)
    PERFORM pg_advisory_xact_lock(hashtext('simulation_takt'));

    -- -----------------------------------------------------------------
    -- A. Fehlende Störmeldungen anlegen
    -- -----------------------------------------------------------------
    -- Ab welchem Tag? Läuft die Simulation schon: ab ihrem ersten Tag.
    -- Beim ersten Lauf: nach dem letzten Tag mit mindestens 3 Meldungen
    -- (= Ende der Testdaten), damit die Lücke bis heute gefüllt wird.
    SELECT min((zeitpunkt AT TIME ZONE 'Europe/Berlin')::date) INTO erster_tag
    FROM stoermeldung WHERE simuliert;
    IF erster_tag IS NULL THEN
        SELECT max(d) + 1 INTO erster_tag
        FROM (SELECT (zeitpunkt AT TIME ZONE 'Europe/Berlin')::date AS d
              FROM stoermeldung
              WHERE zeitpunkt > jetzt - interval '61 days' AND zeitpunkt <= jetzt
              GROUP BY 1 HAVING count(*) >= 3) x;
    END IF;
    erster_tag := greatest(coalesce(erster_tag, heute - 60), heute - 60);

    tag := erster_tag;
    WHILE tag <= heute LOOP
        beginn := tag::timestamp AT TIME ZONE 'Europe/Berlin';
        ende   := least((tag + 1)::timestamp AT TIME ZONE 'Europe/Berlin', jetzt);
        -- Heute nur anteilig (um 12 Uhr etwa die Hälfte), damit es über den Tag verteilt bleibt
        soll := CASE WHEN tag < heute THEN pro_tag
                     ELSE floor(pro_tag * extract(epoch FROM ende - beginn) / 86400)::int END;
        SELECT count(*)::int INTO ist FROM stoermeldung WHERE zeitpunkt >= beginn AND zeitpunkt < ende;

        FOR i IN 1 .. greatest(soll - ist, 0) LOOP
            -- Zeitpunkt: zufällig im Tag; heute nach der letzten Meldung der Simulation
            zeit := greatest(beginn, coalesce((SELECT max(zeitpunkt) FROM stoermeldung
                                                WHERE simuliert AND zeitpunkt >= beginn AND zeitpunkt < ende), beginn));
            zeit := zeit + random() * (ende - zeit);

            -- Maschine: zufällig, ohne offenen Auftrag; Berlin hat bewusst keine offenen Störungen
            SELECT ma.id, ma.typ, g.standort_id INTO m
            FROM maschine ma
            JOIN gebaeude g  ON g.id = ma.gebaeude_id
            JOIN standort st ON st.id = g.standort_id
            WHERE st.kuerzel <> 'BER'
              AND NOT EXISTS (SELECT 1 FROM stoermeldung s2 JOIN wartungsauftrag w2 ON w2.stoermeldung_id = s2.id
                              WHERE s2.maschine_id = ma.id AND w2.status <> 'erledigt')
            ORDER BY random() LIMIT 1;
            EXIT WHEN NOT FOUND;

            -- Vorlage: ein erledigter Auftrag einer Maschine gleicher Art
            -- (Beschreibung, Ursache und Priorität passen so zur Maschine)
            SELECT s.beschreibung, s.ursache_kategorie, s.prioritaet INTO v
            FROM stoermeldung s
            JOIN wartungsauftrag w ON w.stoermeldung_id = s.id
            JOIN maschine ma       ON ma.id = s.maschine_id
            WHERE NOT s.simuliert AND w.status = 'erledigt' AND w.massnahme IS NOT NULL
            ORDER BY (ma.typ = m.typ) DESC, random() LIMIT 1;
            EXIT WHEN NOT FOUND;

            -- Gemeldet von einer Person der Produktion im Werk
            SELECT p.id, p.name INTO melder FROM person p
            WHERE p.standort_id = m.standort_id AND p.rolle = 'Produktion'
            ORDER BY random() LIMIT 1;

            INSERT INTO stoermeldung (maschine_id, gemeldet_von, zeitpunkt, beschreibung, ursache_kategorie, prioritaet, simuliert)
            VALUES (m.id, coalesce(melder.name, 'Produktion'), zeit, v.beschreibung, v.ursache_kategorie, v.prioritaet, true)
            RETURNING id INTO neue_meldung;
            INSERT INTO wartungsauftrag (stoermeldung_id, status) VALUES (neue_meldung, 'gemeldet')
            RETURNING id INTO neuer_auftrag;
            INSERT INTO auftrag_verlauf (auftrag_id, person_id, zeitpunkt, aktion)
            VALUES (neuer_auftrag, melder.id, zeit, 'gemeldet');
            n_neu := n_neu + 1;
        END LOOP;
        -- Aufträge bis zum Ende dieses Tages weiterführen (so werden bei einer
        -- langen Lücke die Maschinen wieder frei, wie im echten Betrieb)
        schritte := simulation_weiterfuehren(ende);
        n_zugewiesen := n_zugewiesen + schritte[1];
        n_begonnen   := n_begonnen   + schritte[2];
        n_erledigt   := n_erledigt   + schritte[3];
        tag := tag + 1;
    END LOOP;

    -- Zum Schluss alles bis jetzt weiterführen (auch wenn heute nichts neu war)
    schritte := simulation_weiterfuehren(jetzt);
    n_zugewiesen := n_zugewiesen + schritte[1];
    n_begonnen   := n_begonnen   + schritte[2];
    n_erledigt   := n_erledigt   + schritte[3];

    RETURN jsonb_build_object('neu', n_neu, 'zugewiesen', n_zugewiesen, 'begonnen', n_begonnen, 'erledigt', n_erledigt);
END;
$$;
COMMENT ON FUNCTION simulation_takt(TIMESTAMPTZ, INTEGER) IS 'Legt fehlende Störmeldungen an (Standard 9 pro Tag) und führt simulierte Aufträge weiter';
-- Nur die App bzw. der Datenbank-Benutzer darf die Funktion aufrufen, nicht die öffentlichen Supabase-Rollen
REVOKE ALL ON FUNCTION simulation_weiterfuehren(TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION simulation_takt(TIMESTAMPTZ, INTEGER) FROM PUBLIC;
DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
        REVOKE ALL ON FUNCTION simulation_weiterfuehren(TIMESTAMPTZ) FROM anon, authenticated;
        REVOKE ALL ON FUNCTION simulation_takt(TIMESTAMPTZ, INTEGER) FROM anon, authenticated;
    END IF;
END $$;

-- ---------------------------------------------------------------------
-- 4. Stündlich ausführen (pg_cron, bei Supabase in jedem Tarif enthalten)
-- ---------------------------------------------------------------------
-- Gibt es pg_cron nicht (z. B. lokal), läuft die Migration trotzdem durch;
-- dann simulation_takt() bei Bedarf von Hand aufrufen.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_available_extensions WHERE name = 'pg_cron') THEN
        RAISE NOTICE 'pg_cron ist nicht verfügbar – simulation_takt() wird nicht automatisch ausgeführt.';
        RETURN;
    END IF;
    CREATE EXTENSION IF NOT EXISTS pg_cron WITH SCHEMA pg_catalog;
    -- Gleicher Name = Auftrag wird ersetzt, nicht doppelt angelegt
    PERFORM cron.schedule('pitstop-simulation', '7 * * * *', 'SELECT simulation_takt()');
EXCEPTION WHEN OTHERS THEN
    RAISE NOTICE 'pg_cron konnte nicht eingerichtet werden: % – in Supabase unter Database → Extensions „pg_cron“ einschalten und die Migration erneut ausführen.', SQLERRM;
END $$;

-- ---------------------------------------------------------------------
-- 5. Lücke bis heute sofort füllen
-- ---------------------------------------------------------------------
-- Die zweite Spalte zeigt, ob der stündliche Aufruf eingerichtet ist
-- (Hinweise mit RAISE NOTICE zeigt der SQL Editor nicht immer an)
SELECT simulation_takt() AS ergebnis,
       CASE WHEN to_regclass('cron.job') IS NULL
            THEN 'pg_cron fehlt: Database → Extensions → pg_cron einschalten, Migration erneut ausführen'
            ELSE 'stündlich eingerichtet' END AS automatisch;
