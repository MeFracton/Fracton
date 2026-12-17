import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Clock3, FlaskConical, Gauge, Landmark, MessagesSquare, NotebookPen, ShieldAlert, Sparkles } from 'lucide-react';
import { borrowNativeContent } from '../../lib/desktop-v2/native-content';

type PanelKey = 'overview' | 'dosing' | 'timing' | 'safety' | 'effects' | 'testing' | 'legality' | 'reports' | 'personal';
type PanelMap = Partial<Record<PanelKey, HTMLElement>>;

type ReferenceMount = {
  viewport: HTMLElement;
  panels: PanelMap;
};

type SectionConfig = {
  id: PanelKey;
  navId: string;
  number: string;
  title: string;
  description: string;
  icon: ReactNode;
};

const sections: SectionConfig[] = [
  {
    id: 'overview',
    navId: 'overview',
    number: '01',
    title: 'Overview',
    description: 'About this substance',
    icon: <BookOpen size={18} />,
  },
  {
    id: 'dosing',
    navId: 'dose',
    number: '02',
    title: 'Dose',
    description: 'Ranges by source and route',
    icon: <Gauge size={18} />,
  },
  {
    id: 'timing',
    navId: 'timing',
    number: '03',
    title: 'Timing',
    description: 'The course of an experience',
    icon: <Clock3 size={18} />,
  },
  {
    id: 'safety',
    navId: 'safety',
    number: '04',
    title: 'Safety',
    description: 'Precautions, tolerance and interactions',
    icon: <ShieldAlert size={18} />,
  },
  // Testing precedes Effects so the wide layout can pair it with Safety.
  {
    id: 'testing',
    navId: 'testing',
    number: '05',
    title: 'Testing',
    description: 'Reagent reactions and sample results',
    icon: <FlaskConical size={18} />,
  },
  {
    id: 'effects',
    navId: 'effects',
    number: '06',
    title: 'Effects',
    description: 'Explore reported effects',
    icon: <Sparkles size={18} />,
  },
  // Only on substances that dose.wiki has legality data for.
  {
    id: 'legality',
    navId: 'legality',
    number: '07',
    title: 'Legality',
    description: 'Legal status by country, from dose.wiki',
    icon: <Landmark size={18} />,
  },
  // Only on substances that dose.wiki has trip reports for.
  {
    id: 'reports',
    navId: 'reports',
    number: '07',
    title: 'Reports',
    description: 'Trip reports from dose.wiki',
    icon: <MessagesSquare size={18} />,
  },
  {
    id: 'personal',
    navId: 'personal',
    number: '08',
    title: 'Personal',
    description: 'Your notes and reference values',
    icon: <NotebookPen size={18} />,
  },
];

function NativePanelSlot({ panel }: { panel: HTMLElement }) {
  const slot = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const target = slot.current;
    if (!target || !panel.parentNode) return;
    const originalParent = panel.parentNode;
    const marker = document.createComment(`Fracton desktop reference: ${panel.dataset.dosingPanel || 'panel'}`);
    panel.before(marker);
    target.append(panel);

    return () => {
      if (marker.parentNode) marker.replaceWith(panel);
      else originalParent.appendChild(panel);
    };
  }, [panel]);

  return (
    <div
      ref={slot}
      className="dv2-reference-native-slot dosing-substance-page"
      data-dv2-native-panel={panel.dataset.dosingPanel || ''}
    />
  );
}

function ReferenceCard({ config, panel }: { config: SectionConfig; panel: HTMLElement }) {
  return (
    <section
      className="dv2-reference-card"
      data-dv2-card={config.navId}
      aria-labelledby={`dv2-reference-${config.id}-title`}
    >
      <header className="dv2-reference-card__header">
        <span className="dv2-reference-card__number" aria-hidden="true">{config.number}</span>
        <div className="dv2-reference-card__heading">
          <h2 className="dv2-reference-card__title" id={`dv2-reference-${config.id}-title`}>{config.title}</h2>
          <p className="dv2-reference-card__description">{config.description}</p>
        </div>
        <span className="dv2-reference-card__rule" aria-hidden="true" />
        <span className="dv2-reference-card__icon" aria-hidden="true">{config.icon}</span>
      </header>
      <div className="dv2-reference-card__content">
        <NativePanelSlot panel={panel} />
      </div>
    </section>
  );
}

function ReferenceLayout({ panels }: { panels: PanelMap }) {
  return (
    <div className="dv2-reference-layout">
      {sections.filter(config => panels[config.id]).map((config, index) => (
        <ReferenceCard key={config.id} config={{ ...config, number: String(index + 1).padStart(2, '0') }} panel={panels[config.id]!} />
      ))}
    </div>
  );
}

export default function ReferenceWorkspace() {
  const host = useRef<HTMLDivElement>(null);
  const [mount, setMount] = useState<ReferenceMount | null>(null);

  useLayoutEffect(() => {
    const target = host.current;
    if (!target) return;
    const release = borrowNativeContent(target, 'reference');
    const viewport = target.querySelector<HTMLElement>('[data-dosing-viewport]');
    if (!viewport) return release;

    const panels: PanelMap = {};
    viewport.querySelectorAll<HTMLElement>('[data-dosing-panel]').forEach(panel => {
      const key = panel.dataset.dosingPanel as PanelKey | undefined;
      if (key && sections.some(section => section.id === key)) panels[key] = panel;
    });
    setMount({ viewport, panels });

    return () => {
      setMount(null);
      release();
    };
  }, []);

  // Honour deep links such as /substances/mdma/#safety once the cards exist.
  useEffect(() => {
    if (!mount) return;
    const requested = decodeURIComponent(window.location.hash.replace(/^#/, ''));
    const config = sections.find(section => section.navId === requested || section.id === requested);
    const card = config && document.querySelector<HTMLElement>(`[data-dv2-card="${config.navId}"]`);
    const layout = card?.parentElement;
    if (!card || !layout) return;
    const align = () => card.scrollIntoView({ block: 'start', behavior: 'instant' });
    align();
    // Content above the card renders after mount; keep it aligned until the layout settles.
    const resizeObserver = new ResizeObserver(align);
    resizeObserver.observe(layout);
    const stop = () => {
      resizeObserver.disconnect();
      window.clearTimeout(timer);
      userEvents.forEach(type => window.removeEventListener(type, stop, true));
    };
    const userEvents = ['wheel', 'pointerdown', 'keydown', 'touchstart'] as const;
    userEvents.forEach(type => window.addEventListener(type, stop, { capture: true, passive: true }));
    const timer = window.setTimeout(stop, 2000);
    return stop;
  }, [mount]);

  return (
    <div ref={host} className="dv2-native dv2-native-reference dv2-reference-workspace">
      {mount ? createPortal(<ReferenceLayout panels={mount.panels} />, mount.viewport) : null}
    </div>
  );
}
