import { buildSampleHome, buildSampleDetail, sampleStatisticsSubstanceKey } from '../lib/sample-statistics.mjs';
import { decodeSampleOverview } from '../lib/sample-statistics-transport.mjs';
import { rankSearchItems, renderSubstanceResultCard } from '../lib/search/dosing-search';
import { getOrAssignSubstanceColor } from '../lib/preferences/substance-colors';

const escape = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const number = (n) => Number.isFinite(n) ? n.toLocaleString(undefined, { maximumFractionDigits: n > 0 && n < 1 ? 3 : 1 }) : '—';
const safeLink = (url, label) => { try { const u = new URL(url); return /^https?:$/.test(u.protocol) ? `<a href="${escape(u.href)}" target="_blank" rel="noopener noreferrer">${escape(label)}</a>` : escape(label); } catch { return escape(label); } };
let dataPromise, indexPromise;
const fetchJson = async (url) => { const response = await fetch(url); if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); };
const loadData = (url) => dataPromise ||= fetchJson(url).then(async (raw) => {
  if (raw.encoding === 'parts-v1') {
    const records = [];
    // Limit memory/network contention on phones while the PWA cache warms.
    for (let i = 0; i < raw.parts.length; i += 4) {
      const pages = await Promise.all(raw.parts.slice(i, i + 4).map((path) => fetchJson(new URL(path, new URL(url, location.href))).then(decodeSampleOverview)));
      pages.forEach((page) => records.push(...page.records));
    }
    return { ...raw, records };
  }
  return decodeSampleOverview(raw);
}).catch((error) => { dataPromise = null; throw error; });
const loadIndex = () => indexPromise ||= fetchJson(`${import.meta.env.BASE_URL}substance-search.json`);
const onPages = (fn) => { document.addEventListener('astro:page-load', fn); if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fn, { once: true }); else fn(); };
const sourceList = (dataset, sources) => sources.map((s) => `<div class="sample-stats-source">${safeLink(dataset.sources[s.key]?.url, s.label)}<span>n=${number(s.count)}</span></div>`).join('');
const spark = (element, values, color) => {
  if (!element || values.length < 2) return;
  const max = Math.max(...values, 1);
  const points = values.map((v, i) => `${i / (values.length - 1) * 120},${27 - v / max * 25}`);
  element.innerHTML = `<path d="M0,28 L${points.join(' L')} L120,28 Z" fill="${color}" opacity=".12"/><polyline points="${points.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linejoin="round"/>`;
};
let overviewInstalled = false, detailInstalled = false;

export const installSampleOverview = () => {
  if (overviewInstalled) return; overviewInstalled = true;
  onPages(() => {
    const root = document.querySelector('[data-sample-overview]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const shell = root.closest('[data-samples-shell]');
    let started = false;
    const load = async () => {
      if (started || shell?.dataset.activeTab !== 'stats') return; started = true;
      try {
        const data = await loadData(root.dataset.url);
        if (!root.isConnected) return;
        const overview = buildSampleHome(data);
        const set = (key, value) => { root.querySelector(`[data-stats-value="${key}"]`).textContent = value; };
        set('total', number(overview.tested.count)); set('warnings', number(overview.warnings.count));
        set('soldas', overview.tested.rates.expectedOnly === null ? 'Explore' : `${number(overview.tested.rates.expectedOnly)}%`);
        root.querySelector('[data-stats-hint="soldas"]').textContent = `n=${number(overview.tested.soldAsN)} · explore by drug`;
        root.querySelector('[data-stats-status]').hidden = true;
        root.querySelector('[data-stats-sources]').innerHTML = `<p>Tested-sample datasets</p>${sourceList(data, overview.tested.sources)}<p>Selected warning feeds</p>${sourceList(data, overview.warnings.sources)}<p>Sold-as percentage: n=${number(overview.tested.soldAsN)} assessable results. This compares reported expected and detected lists; it is not a safety or purity score.</p>`;
        const accentColor = getComputedStyle(document.documentElement).getPropertyValue('--dosing-accent-foreground').trim() || '#42a5f5';
        spark(root.querySelector('[data-stats-spark="total"]'), overview.tested.trend.slice(-24).map((r) => r.count), accentColor);
        spark(root.querySelector('[data-stats-spark="warnings"]'), overview.warnings.trend.slice(-24).map((r) => r.count), '#ff7043');
        const mdma = buildSampleDetail(data, { view: 'content', substance: 'mdma' });
        if (mdma.summary.n >= 5) {
          set('content', `${number(mdma.summary.average)} mg`);
          root.querySelector('[data-stats-hint="content"]').textContent = `MDMA tablets · n=${number(mdma.total)}`;
          root.querySelector('[data-stats-value="content"]').style.color = getOrAssignSubstanceColor('mdma');
        }
        spark(root.querySelector('[data-stats-spark="content"]'), mdma.series[0]?.points.filter((p) => p.value !== null).slice(-24).map((p) => p.value) || [], getOrAssignSubstanceColor('mdma'));
      } catch (error) { root.querySelector('[data-stats-status]').textContent = `Statistics could not load. Reopen this page to retry. (${error.message})`; started = false; }
    };
    const observer = new MutationObserver(load); if (shell) observer.observe(shell, { attributes: true, attributeFilter: ['data-active-tab'] });
    document.addEventListener('astro:before-swap', () => observer.disconnect(), { once: true }); load();
  });
};

const titles = { activity: 'Tested samples', content: 'Purity & tablet content', 'sold-as': 'Sold as expected', warnings: 'Warnings', published: 'Published totals' };
export const installSampleStatisticsDetail = () => {
  if (detailInstalled) return; detailInstalled = true;
  onPages(async () => {
    const root = document.querySelector('[data-sample-stat-detail]');
    if (!root || root.dataset.bound) return; root.dataset.bound = 'true';
    const $ = (s) => root.querySelector(s);
    const params = new URLSearchParams(location.search);
    const state = { view: Object.hasOwn(titles, params.get('view')) ? params.get('view') : 'activity', substance: params.get('substance') || '', range: 'all', unit: 'mg/tablet' };
    if (['content','sold-as'].includes(state.view) && !state.substance) state.substance = 'mdma';
    $('[data-stats-title]').textContent = titles[state.view];
    $('[data-stats-content-mode]').hidden = state.view !== 'content';
    $('[data-stats-search-wrap]').hidden = state.view === 'published';
    let dataset, index, chart, ec, current, disposed = false, resize, themeObserver;
    const indexByKey = new Map(), detectedLabels = new Map();
    const findItem = (key) => indexByKey.get(key);
    const labelFor = (key) => findItem(key)?.title || detectedLabels.get(key) || key;
    const colorFor = (key) => {
      if (key === 'total') return getComputedStyle(document.documentElement).getPropertyValue('--dosing-accent-foreground').trim() || '#42a5f5';
      const item = findItem(key);
      const slug = item?.href?.match(/\/substances\/([^/]+)/)?.[1] || item?.pwSlug || key;
      return getOrAssignSubstanceColor(slug);
    };
    const selectMeasurement = () => {
      if (state.view !== 'content' || !dataset) return;
      const key = sampleStatisticsSubstanceKey(state.substance);
      const units = new Set();
      for (const record of dataset.records) if (record.role === 'individual') for (const m of record.statisticsEvidence.measurements) if (m.substance === key) units.add(m.unit);
      if (!units.has(state.unit) && units.size) state.unit = units.has('%') ? '%' : 'mg/tablet';
      root.querySelectorAll('[data-stats-measure]').forEach((button) => { const active=button.dataset.statsMeasure===state.unit;button.classList.toggle('is-active',active);button.setAttribute('aria-selected',String(active));button.tabIndex=active?0:-1; });
    };
    const theme = () => {
      const css = getComputedStyle(document.documentElement);
      const read = (name, fallback) => css.getPropertyValue(name).trim() || fallback;
      return { text: read('--fracton-text','#e5e7eb'), axis: read('--fracton-text-muted','#9ca3af'), line: read('--fracton-surface-muted','#333'), bg: read('--fracton-surface-nav','#121620'), border: read('--fracton-border','#3a4250') };
    };
    const tooltip = (index) => {
      const i = Math.max(0, Math.min(current.labels.length - 1, Math.round(index)));
      const rows = current.series.map((s) => ({s,p:s.points[i]})).filter(({p}) => p && p.value !== null);
      if (!rows.length) return '';
      return `<div class="sample-stats-tooltip"><strong>${escape(current.labels[i])}</strong>${rows.map(({s,p}) => `<div><span><i style="background:${escape(colorFor(s.key))}"></i>${escape(s.label)}</span><b>${number(p.value)}${current.unit === '%' ? '%' : current.unit === 'mg/tablet' ? ' mg' : ''}</b></div>${['content','sold-as'].includes(state.view) ? `<small>n=${number(p.n)}${state.view === 'content' ? ` · median ${number(p.median)} · range ${number(p.min)}–${number(p.max)} ${escape(current.unit)}` : ''}</small>` : ''}${p.sources?.length ? `<small>${p.sources.map((r) => `${escape(r.label)}: n=${r.count}`).join(' · ')}</small>` : ''}`).join('')}</div>`;
    };
    const render = () => {
      if (!dataset || disposed) return;
      current = buildSampleDetail(dataset, state);
      const name = state.substance ? labelFor(sampleStatisticsSubstanceKey(state.substance)) : 'All substances';
      $('[data-stats-drug]').textContent = state.view === 'published' ? 'Published reporting periods' : name;
      $('[data-stats-all]').hidden = !state.substance || ['content','sold-as','published'].includes(state.view);
      $('[data-stats-status]').hidden = true;
      $('[data-stats-detail-sources]').innerHTML = sourceList(dataset,current.sources);
      const summary = current.summary;
      const mini = (label, value) => `<div><span class="dosely-section-label">${escape(label)}</span><strong>${escape(value)}</strong></div>`;
      if (state.view === 'content') {
        $('[data-stats-headline]').innerHTML = `<strong style="color:${escape(colorFor(current.key))}">${summary.n >= 5 ? number(summary.average) : '—'}<small>${state.unit === '%' ? '%' : 'mg / tablet'}</small></strong><span>Average ${escape(name)} ${state.unit === '%' ? 'purity' : 'content'}</span>`;
        $('[data-stats-summary]').innerHTML = mini('Median',summary.n >= 5 ? `${number(summary.median)} ${state.unit === '%' ? '%' : 'mg'}` : '—') + mini('Measured samples',number(current.total));
        $('[data-stats-method]').textContent = 'Measurements are combined across sources when the units and chemical basis are compatible. FTIR estimates and relative ratios are excluded. Each sample counts once; conflicting values are excluded. Monthly averages require n ≥ 5. Unknown salt/base purity bases are kept separate. Undated measurements appear only in all-time summaries.';
      } else if (state.view === 'sold-as') {
        $('[data-stats-headline]').innerHTML = `<strong style="color:${escape(colorFor(current.key))}">${number(summary.presentRate)}<small>%</small></strong><span>Sold as ${escape(name)} and contained ${escape(name)}</span>`;
        $('[data-stats-summary]').innerHTML = mini('Expected only',`${number(summary.onlyRate)}%`) + mini('Assessable samples',number(summary.n));
        $('[data-stats-method]').textContent = 'Only samples explicitly sold as the selected drug with conclusive findings are included. “Present” includes results with additional detected substances; “expected only” has no additional reported substance. Unknown expectations, inconclusive findings, class-only strip positives and sources without sold-as data are excluded. Rates require n ≥ 20. Test detection limits differ, so a matching result is not a safety guarantee.';
      } else {
        $('[data-stats-headline]').innerHTML = `<strong>${number(current.total)}</strong><span>${state.view === 'published' ? 'published reporting periods' : state.view === 'warnings' ? 'published warnings' : 'tested samples'}</span>`;
        $('[data-stats-summary]').innerHTML = '';
        $('[data-stats-method]').textContent = state.view === 'published' ? 'Published totals remain separate source series. They are never added to individual results where overlap is possible. Full reporting periods only; no prorating or reconstructed counts.' : state.view === 'warnings' ? 'Selected warning publications only, not general submitted-sample rates. A warning is not necessarily a single sample. Substance lines may overlap; totals count each record once.' : 'Submitted public results, excluding selected warnings and aggregate reports. Each original sample counts once. Substance lines show reported detections and may overlap. Undated records count in all-time totals but not in the trend.';
      }
      const hasPoints = current.series.some((s) => s.points.some((p) => p.value !== null));
      $('[data-stats-chart]').hidden = !hasPoints;
      $('[data-stats-chart-hint]').textContent = hasPoints ? current.labels.length > 18 ? 'Hold to inspect · drag the lower handles to change the window' : 'Hold the chart to inspect a point.' : state.view === 'content' ? 'No monthly measurements with n ≥ 5 for this substance and measurement.' : state.view === 'sold-as' ? 'No months with at least 20 assessable sold-as results.' : 'No dated results in this period.';
      $('[data-stats-legend]').innerHTML = hasPoints ? current.series.map((s) => `<span class="dosing-chart-legend__item" style="--legend-color:${escape(colorFor(s.key))}"><span class="dosing-chart-legend__dot" aria-hidden="true"></span><span class="dosing-chart-legend__label">${escape(s.label)}</span></span>`).join('') : '';
      $('[data-stats-values]').innerHTML = state.view === 'published' ? current.reports.map((r) => `<p>${safeLink(r.sourceUrl,`${r.coverage.from} – ${r.coverage.to}`)} · ${number(r.sampleCount)} samples</p>`).join('') : '';
      if (!hasPoints) { if(chart){chart.dispose();chart=null;} return; }
      if (!chart) chart = ec.init($('[data-stats-chart]'),null,{renderer:'svg'});
      const t = theme();
      const dense = current.labels.length > 18;
      chart.setOption({
        animationDuration:350,
        grid:{left:8,right:12,top:18,bottom:dense?48:32,containLabel:true},
        tooltip:{trigger:'axis',triggerOn:'none',confine:true,axisPointer:{type:'line'},backgroundColor:t.bg,borderColor:t.border,borderWidth:1,textStyle:{color:t.text},extraCssText:'border-radius:12px;box-shadow:0 10px 24px rgba(0,0,0,.3);max-width:calc(100vw - 48px);',formatter:(items)=>tooltip(items?.[0]?.dataIndex || 0)},
        xAxis:{type:'category',data:current.labels,axisTick:{show:false},axisLabel:{color:t.axis,fontSize:11,hideOverlap:true},axisLine:{lineStyle:{color:t.border}}},
        yAxis:{type:'value',min:0,max:current.unit==='%'?100:undefined,minInterval:current.unit==='reports'||current.unit==='samples'?1:undefined,axisLabel:{color:t.axis,fontSize:11},splitLine:{lineStyle:{color:t.line}}},
        dataZoom:dense?[{type:'slider',height:18,bottom:4,startValue:Math.max(0,current.labels.length-24),endValue:current.labels.length-1,borderColor:t.border,textStyle:{color:t.axis},dataBackground:{lineStyle:{color:t.axis},areaStyle:{color:t.line}}}]:[],
        series:current.series.map((s,i)=>({id:`${s.key}-${i}`,name:s.label,type:state.view==='published'?'bar':'line',data:s.points.map((p)=>p.value),connectNulls:false,smooth:false,showSymbol:current.labels.length<24,symbol:'circle',symbolSize:5,lineStyle:{color:colorFor(s.key),width:s.key==='total'?2:2.5,type:s.dashed?'dashed':'solid'},itemStyle:{color:colorFor(s.key)},areaStyle:current.series.length===1?{color:colorFor(s.key),opacity:.12}:undefined,barMaxWidth:36,emphasis:{focus:'series'}})),
      },{notMerge:true,replaceMerge:['series','dataZoom']});
      chart.__dosingHoldTooltipContent = tooltip;
      window.dosingBindHoldTooltip?.(chart);
      chart.resize();
    };
    const closePicker = () => {
      $('[data-stats-search]').value=''; $('[data-stats-search]').blur(); $('[data-stats-results]').hidden=true; $('[data-stats-detail-body]').hidden=false;
      chart?.resize();
    };
    const showPicker = () => {
      const query = $('[data-stats-search]').value.trim();
      const items = query ? rankSearchItems(index,query,{titleFields:['title'],slugFields:['pwSlug','tripSitSlug'],aliasFields:['aliases'],searchFields:['title','aliases','class']}).map((r)=>r.item) : index;
      $('[data-stats-results]').hidden = false; $('[data-stats-detail-body]').hidden = true;
      $('[data-stats-results]').innerHTML = '<button type="button" class="sample-stat-detail__cancel" data-stats-cancel>Back to graph</button>' + (items.slice(0,80).map((item)=>renderSubstanceResultCard({title:item.title,href:item.href,tags:item.tags,meta:item.class,element:'button',attributes:{'data-stats-pick':sampleStatisticsSubstanceKey(item.title)}})).join('') || '<p class="sample-stats-message">No substances found.</p>');
      $('[data-stats-cancel]').addEventListener('click',closePicker);
      $('[data-stats-results]').querySelectorAll('[data-stats-pick]').forEach((button)=>button.addEventListener('click',()=>{
        state.substance=button.dataset.statsPick;
        selectMeasurement();
        closePicker();
        const url=new URL(location.href);url.searchParams.set('substance',state.substance);history.replaceState(history.state,'',url);render();
      }));
    };
    const bindPills=(attr,field)=>root.querySelectorAll(`[${attr}]`).forEach((button)=>button.addEventListener('click',()=>{
      state[field]=button.getAttribute(attr);
      root.querySelectorAll(`[${attr}]`).forEach((b)=>{const active=b===button;b.classList.toggle('is-active',active);b.setAttribute('aria-selected',String(active));b.tabIndex=active?0:-1;});
      render();
    }));
    bindPills('data-stats-period','range'); bindPills('data-stats-measure','unit');
    $('[data-stats-all]').addEventListener('click',()=>{state.substance='';const url=new URL(location.href);url.searchParams.delete('substance');history.replaceState(history.state,'',url);render();});
    $('[data-stats-search]').addEventListener('input',()=>{if(index)showPicker();});
    $('[data-stats-search]').addEventListener('focus',()=>{if(index)showPicker();});
    $('[data-stats-search]').addEventListener('keydown',(event)=>{if(event.key==='Escape')closePicker();});
    document.addEventListener('astro:before-swap',()=>{disposed=true;resize?.disconnect();themeObserver?.disconnect();chart?.dispose();},{once:true});
    try {
      const [data,searchIndex,module]=await Promise.all([loadData(root.dataset.url),loadIndex(),import('../lib/client/echarts')]);
      if(disposed)return;dataset=data;index=searchIndex;ec=module.echarts;
      for(const item of index) for(const value of [item.title,item.pwSlug,item.tripSitSlug,...(item.aliases||[])]) { const key=sampleStatisticsSubstanceKey(value);if(key&&!indexByKey.has(key))indexByKey.set(key,item); }
      for(const record of dataset.records) for(const s of record.statisticsEvidence.detected) if(!detectedLabels.has(s.key))detectedLabels.set(s.key,s.label);
      selectMeasurement();
      render();resize=new ResizeObserver(()=>chart?.resize());resize.observe($('[data-stats-chart]'));
      themeObserver=new MutationObserver(render);themeObserver.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme','data-accent']});
    } catch(error){if(!disposed)$('[data-stats-status]').textContent=`Statistics could not load (${error.message}). Reopen this page to retry.`;}
  });
};
