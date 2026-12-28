import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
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

const SAFETY_GAP = 16;
const SAFETY_TWO_COLUMN_MIN_WIDTH = 616;

function placeNodes(container: HTMLElement, desired: HTMLElement[]) {
  desired.forEach((node, index) => {
    const existing = container.children[index];
    if (existing !== node) container.insertBefore(node, existing ?? null);
  });
}

// The urgent card spans the full width at the top, so overdose signs are the first thing in Safety.
// Arranges the other safety topic cards into two balanced columns and places the
// "Check combos" card under the shorter column when there is open space there,
// or across a full row below both columns when they are already evenly filled.
function mountSafetyLayout(panel: HTMLElement) {
  const page = panel.querySelector<HTMLElement>('.dosing-safety-page');
  if (!page) return () => {};

  const urgent = page.querySelector<HTMLElement>(':scope > .dosing-safety-topic--urgent');
  const topics = Array.from(page.querySelectorAll<HTMLElement>(':scope > [data-safety-topic]'))
    .filter(topic => topic !== urgent);
  const combos = page.querySelector<HTMLElement>(':scope > .dosing-safety-combinations-section');
  if (!topics.length) return () => {};

  const originalNodes = Array.from(page.children);
  const columns = document.createElement('div');
  columns.className = 'dv2-safety-columns';
  const left = document.createElement('div');
  left.className = 'dv2-safety-column';
  const right = document.createElement('div');
  right.className = 'dv2-safety-column';
  columns.append(left, right);
  page.prepend(columns);
  if (urgent) page.prepend(urgent);

  const stackHeight = (heights: number[]) =>
    heights.reduce((sum, height) => sum + height, 0) + Math.max(0, heights.length - 1) * SAFETY_GAP;

  let lastWidth = -1;
  let lastHeights = '';
  let raf = 0;

  const balance = (force = false) => {
    const width = Math.round(page.clientWidth);
    const twoCol = width >= SAFETY_TWO_COLUMN_MIN_WIDTH && topics.length >= 2;

    if (!twoCol) {
      if (!force && width === lastWidth && lastHeights === 'single') return;
      lastWidth = width;
      lastHeights = 'single';
      page.dataset.dv2SafetyLayout = 'single';
      if (combos && combos.parentElement !== page) page.append(combos);
      placeNodes(left, topics);
      return;
    }

    // Seed both half-width columns before measuring so wrapped card heights match column width.
    if (page.dataset.dv2SafetyLayout !== 'two-col' || !left.childElementCount || !right.childElementCount) {
      page.dataset.dv2SafetyLayout = 'two-col';
      const mid = Math.ceil(topics.length / 2);
      if (combos && combos.parentElement !== page) page.append(combos);
      placeNodes(left, topics.slice(0, mid));
      placeNodes(right, topics.slice(mid));
    }

    const heights = topics.map(topic => Math.round(topic.getBoundingClientRect().height));
    const heightsKey = heights.join(',');
    if (!force && width === lastWidth && heightsKey === lastHeights) return;
    lastWidth = width;
    lastHeights = heightsKey;

    let bestSplit = 1;
    let bestMax = Infinity;
    let bestDiff = Infinity;
    for (let split = 1; split < topics.length; split++) {
      const leftH = stackHeight(heights.slice(0, split));
      const rightH = stackHeight(heights.slice(split));
      const maxH = Math.max(leftH, rightH);
      const diff = Math.abs(leftH - rightH);
      if (maxH < bestMax || (maxH === bestMax && diff < bestDiff)) {
        bestMax = maxH;
        bestDiff = diff;
        bestSplit = split;
      }
    }

    const leftTopics = topics.slice(0, bestSplit);
    const rightTopics = topics.slice(bestSplit);
    const leftH = stackHeight(heights.slice(0, bestSplit));
    const rightH = stackHeight(heights.slice(bestSplit));

    const leftNodes = [...leftTopics];
    const rightNodes = [...rightTopics];
    const spare = Math.abs(leftH - rightH);
    let combosColumn: 'left' | 'right' | 'full' = 'full';

    if (combos) {
      const combosH = Math.round(combos.getBoundingClientRect().height) || 50;
      if (spare >= combosH) {
        if (leftH <= rightH) {
          leftNodes.push(combos);
          combosColumn = 'left';
        } else {
          rightNodes.push(combos);
          combosColumn = 'right';
        }
      }
    }

    if (combos && combosColumn === 'full' && combos.parentElement !== page) {
      page.append(combos);
    }
    placeNodes(left, leftNodes);
    placeNodes(right, rightNodes);

    // If a long substance name wrapped taller at column width so it no longer fits
    // in the open space, restore it to a full-width row beneath both columns.
    if (combos && combosColumn !== 'full') {
      const columnCombosH = Math.round(combos.getBoundingClientRect().height);
      if (spare < columnCombosH) page.append(combos);
    }
  };

  balance(true);

  const schedule = () => {
    if (raf) return;
    raf = window.requestAnimationFrame(() => {
      raf = 0;
      balance();
    });
  };

  const observer = new ResizeObserver(schedule);
  observer.observe(page);
  topics.forEach(topic => observer.observe(topic));

  let released = false;
  const release = () => {
    if (released) return;
    released = true;
    observer.disconnect();
    if (raf) window.cancelAnimationFrame(raf);
    delete page.dataset.dv2SafetyLayout;
    originalNodes.forEach(node => page.append(node));
    columns.remove();
    window.removeEventListener('fracton:desktop-release', release);
  };
  window.addEventListener('fracton:desktop-release', release);
  return release;
}

function NativePanelSlot({ panel }: { panel: HTMLElement }) {
  const slot = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const target = slot.current;
    if (!target || !panel.parentNode) return;
    const originalParent = panel.parentNode;
    const marker = document.createComment(`Fracton desktop reference: ${panel.dataset.dosingPanel || 'panel'}`);
    panel.before(marker);
    target.append(panel);
    const releaseSafety = panel.dataset.dosingPanel === 'safety' ? mountSafetyLayout(panel) : () => {};

    return () => {
      releaseSafety();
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

// Moves cards out of a native panel into the rail, and puts them back on unmount.
function NativeNodesSlot({ nodes }: { nodes: HTMLElement[] }) {
  const slot = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const target = slot.current;
    if (!target) return;
    const moved = nodes.filter(node => node.parentNode).map(node => {
      const marker = document.createComment('Fracton desktop reference: rail');
      node.before(marker);
      target.append(node);
      return { node, marker };
    });
    return () => moved.forEach(({ node, marker }) => marker.parentNode && marker.replaceWith(node));
  }, [nodes]);

  return <div ref={slot} className="dv2-reference-native-slot dosing-substance-page dv2-reference-chemistry" data-dv2-native-panel="chemistry" />;
}

// Overview, Safety and Testing read down the main column; the rail beside them
// holds the chemistry, Dose and Timing. Every later section spans the full width.
const mainSections: PanelKey[] = ['overview', 'safety', 'testing'];
const railSections: PanelKey[] = ['dosing', 'timing'];
const railNodeSelector = '.dosing-overview-structure';

function ReferenceLayout({ panels }: { panels: PanelMap }) {
  // Rail sections have no visible header, so they take no number; the rest count
  // on in page order, like the section links at the top.
  let count = 0;
  const numbered = sections
    .filter(config => panels[config.id])
    .map(config => ({ ...config, number: railSections.includes(config.id) ? '' : String(++count).padStart(2, '0') }));
  const renderCard = (config: SectionConfig) => <ReferenceCard key={config.id} config={config} panel={panels[config.id]!} />;
  const overview = panels.overview;
  const railNodes = useMemo(
    () => (overview ? Array.from(overview.querySelectorAll<HTMLElement>(railNodeSelector)) : []),
    [overview],
  );

  return (
    <div className="dv2-reference-layout dv2-reference-layout--rail">
      <div className="dv2-reference-top">
        <div className="dv2-reference-main">
          {numbered.filter(config => mainSections.includes(config.id)).map(renderCard)}
        </div>
        <aside className="dv2-reference-rail" aria-label="Chemistry, dose and timing">
          {railNodes.length ? <NativeNodesSlot nodes={railNodes} /> : null}
          {numbered.filter(config => railSections.includes(config.id)).map(renderCard)}
        </aside>
      </div>
      {numbered.filter(config => !mainSections.includes(config.id) && !railSections.includes(config.id)).map(renderCard)}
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
    const layout = card?.closest<HTMLElement>('.dv2-reference-layout');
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
