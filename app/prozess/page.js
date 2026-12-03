/**
 * app/prozess/page.js – Prozessmodelle: der Störungsprozess als EPK und BPMN
 *
 * Zeigt den Ablauf „Störung melden → zuweisen → reparieren (ggf. Ersatzteil) → abschließen“
 * genau so, wie PitStop 01 ihn umsetzt. Jeder Schritt lässt sich anklicken bzw. mit
 * „Weiter“ durchgehen (ProzessModelle.js, Daten in modelle.js). Keine Datenbankabfrage.
 * ?modell=bpmn öffnet direkt das BPMN-Diagramm, ?modell=ablauf die Animation (ProzessAblauf.js).
 */
import { benutzerPflicht } from '@/lib/auth';
import { uebersetzer, seitentitel } from '@/lib/sprache/server';
import ProzessModelle from './ProzessModelle';

export const dynamic = 'force-dynamic';
export const generateMetadata = () => seitentitel('Prozessmodelle');

export default async function ProzessSeite({ searchParams }) {
  await benutzerPflicht();
  const t = await uebersetzer();
  const q = await searchParams;

  return (
    <>
      <div className="seitenkopf">
        <h1>{t('Prozessmodelle')}</h1>
        <p>{t('Störungsbehebung in PitStop 01 – als EPK, BPMN und Ablauf')}</p>
      </div>
      <ProzessModelle start={['bpmn', 'ablauf'].includes(q?.modell) ? q.modell : 'epk'} />
    </>
  );
}
