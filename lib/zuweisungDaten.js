/**
 * lib/zuweisungDaten.js – Techniker mit Auslastung und Schichtplan laden (für lib/zuweisung.js)
 *
 * Eine Abfrage: alle Techniker der angegebenen Werke, je Techniker die Zahl offener Aufträge
 * und die Schichtplan-Tage um heute (zwei Tage zurück wegen Nachtschicht und Zeitzonen,
 * neun Tage voraus für „nächste Schicht“). Das Datum kommt als Text JJJJ-MM-TT.
 */
import { sql } from '@/lib/db';

export function technikerMitPlan(standortIds) {
  if (!standortIds.length) return Promise.resolve([]);
  return sql`
    SELECT t.id, t.name, t.qualifikation, t.schicht::text AS schicht, t.standort_id,
           (SELECT count(*) FROM wartungsauftrag w WHERE w.techniker_id = t.id AND w.status <> 'erledigt')::int AS offene,
           (SELECT COALESCE(json_agg(json_build_object('datum', sp.datum::text, 'schicht', sp.schicht) ORDER BY sp.datum), '[]')
            FROM schichtplan sp
            WHERE sp.techniker_id = t.id AND sp.datum BETWEEN current_date - 2 AND current_date + 9) AS plan
    FROM techniker t
    WHERE t.standort_id IN ${sql(standortIds)}
    ORDER BY t.name`;
}
