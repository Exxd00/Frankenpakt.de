import {carryContactCampaign, contactCampaign, whatsappDraft} from './contact-channel.js';
import {guideLabels, guideServices} from './search-routes.js';

document.documentElement.classList.add('js');
const pageUrl = new URL(location.href);
const obsoleteAmountKeys = ['vergleichcent','vergleichart'];
const params = pageUrl.searchParams;
for (const key of obsoleteAmountKeys) params.delete(key);
if (params.get('paket') === 'taxi') {
  params.delete('paket');
  params.delete('zusatz');
  if (!params.has('leistung')) params.set('service','moebeltaxi');
}
if (['one-helper','individual'].includes(params.get('hilfe'))) {
  for (const key of ['hilfe','entsorgungsweg','asn','container']) params.delete(key);
}
if (params.getAll('entsorgungsweg').length === 1 && params.get('entsorgungsweg') === 'asn') {
  params.set('entsorgungsweg','individual');
}
params.delete('asn');
if (pageUrl.href !== location.href) history.replaceState(history.state,'',pageUrl);
const campaign = contactCampaign(params);
const {source, adVariant} = campaign;
let largeType = params.get('schrift') === 'gross';
let carryPricingTopic;
const clearance = {
  entruempelung: {
    title: 'Entrümpelung planen', path: '/raeumung/',
    scope: 'Welche Räume sollen frei werden? Geben Sie an, was bleibt und was hinausgetragen werden soll. So können wir den Aufwand für Ihr Angebot einschätzen.',
    example: 'Zum Beispiel ein halb volles Kellerabteil und ein Schrank, der zu meiner Tochter soll.'
  },
  entsorgung: {
    title: 'Entsorgung anfragen', path: '/entsorgung/',
    scope: 'Was soll weg und wo steht es? Art, Menge und Zugang helfen uns zu prüfen, welche Arbeiten wir für Ihren Auftrag anbieten können.',
    example: 'Zum Beispiel eine Matratze und drei Regale im zweiten Stock, ohne Aufzug.'
  }
};
const projectServices = new Set(['umzug','seniorenumzug','moebeltaxi','transport',...Object.keys(clearance)]);
const pageInterest = projectServices.has(params.get('leistung')) ? params.get('leistung') : params.get('service');
const packageLabels = {
  drei: 'Umzugsteam · 3 Stunden',
  kompakt: 'Kompaktumzug', sieben: 'Umzugsteam · 7 Stunden'
};
const priceContextKeys = ['hilfe','entsorgungsweg','asn','container','vorhaben'];

function clearEstimateContext(url) {
  for (const key of [...priceContextKeys, 'vergleich']) url.searchParams.delete(key);
}

function serviceForPackage(pack, interest) {
  if (pack === 'moebeltaxi') return 'moebeltaxi';
  if (Object.hasOwn(packageLabels,pack) && (interest === 'moebeltaxi' || Object.hasOwn(clearance,interest))) return 'umzug';
  return projectServices.has(interest) ? interest : 'umzug';
}

function writeInterest(url, interest, pack, units) {
  for (const key of ['service','leistung','paket','zusatz']) url.searchParams.delete(key);
  if (projectServices.has(interest)) url.searchParams.set(Object.hasOwn(clearance,interest) ? 'leistung' : 'service',interest);
  if (Object.hasOwn(packageLabels,pack)) url.searchParams.set('paket',pack);
  if (['drei','sieben'].includes(pack) && /^[1-4]$/.test(units)) url.searchParams.set('zusatz',units);
}

const contactTopics = {entruempelung:'Entrümpelung',entsorgung:'Entsorgung',umzug:'Umzug',seniorenumzug:'Seniorenumzug',moebeltaxi:'Möbeltaxi',transport:'Möbeltransport'};
function updateProjectLinks(interest,pack,units,writeContext,firmTopic) {
  const selector = '.head-cta, .mast a[href^="/preise/"], .footlinks a[href^="/preise/"], .endcta a.button, .endcta [data-contact="callback"], .guide-callback, .footer-main [data-contact="callback"], [data-handoff-callback]';
  for (const link of document.querySelectorAll(selector)) {
    const url = new URL(link.getAttribute('href'), location.href);
    writeInterest(url,interest,pack,units);
    if (url.pathname === '/anfrage/' || url.pathname === '/preise/') {
      clearEstimateContext(url);
      if (writeContext) writeContext(url);
      if (url.pathname === '/preise/') {
        if (url.searchParams.has('vorhaben')) url.hash = 'richtpreis';
        else if (url.hash === '#richtpreis') url.hash = '';
      }
    }
    link.setAttribute('href',url.pathname + url.search + url.hash);
    updateLink(link);
  }
  if (location.pathname === '/preise/' || location.pathname === '/anfrage/') {
    const topicPath = '/'+new URL(location.href).searchParams.get('thema')+'/';
    const topic = firmTopic || (guideServices[topicPath] === interest && guideLabels[topicPath]) ||
      (Object.hasOwn(contactTopics,interest) ? contactTopics[interest] : '');
    for (const link of document.querySelectorAll('a[data-contact="whatsapp"][href^="https://wa.me/"]')) {
      const url = new URL(link.href);
      url.searchParams.set('text',whatsappDraft(topic));
      link.href = url.href;
    }
  }
}

function node(tag, value, className) {
  const el = document.createElement(tag);
  if (value) el.textContent = value;
  if (className) el.className = className;
  return el;
}

function updateLink(anchor) {
  const href = anchor.getAttribute('href');
  if (!href || !href.startsWith('/')) return;
  const url = new URL(href, location.href);
  if (url.origin !== location.origin) return;
  if (carryPricingTopic) carryPricingTopic(new URL(location.href),url);
  for (const key of obsoleteAmountKeys) url.searchParams.delete(key);
  carryContactCampaign(url.searchParams, campaign);
  if (largeType) url.searchParams.set('schrift', 'gross');
  else url.searchParams.delete('schrift');
  anchor.setAttribute('href', url.pathname + url.search + url.hash);
}

function applyType() {
  document.documentElement.classList.toggle('bigtype', largeType);
  const toggle = document.querySelector('.text-toggle');
  if (toggle) toggle.setAttribute('aria-pressed', String(largeType));
  document.querySelectorAll('a[href]').forEach(updateLink);
}
applyType();
const serviceJump = document.querySelector('a[href="#leistungen"]');
serviceJump?.addEventListener('click', event => {
  if (event.detail === 0) {
    requestAnimationFrame(() => document.querySelector('#leistungen .service-card')?.focus({preventScroll:true}));
  }
});
const offer = document.querySelector('[data-interest-service]');
if (offer) updateProjectLinks(offer.dataset.interestService, offer.dataset.interestPackage);
const steps = document.querySelector('.process-steps');
if (steps) {
  const narrow = matchMedia('screen and (max-width: 780px)');
  const fitSteps = () => { steps.open = !narrow.matches; };
  fitSteps();
  narrow.addEventListener('change', fitSteps);
}
document.querySelector('.text-toggle')?.addEventListener('click', () => {
  largeType = !largeType;
  applyType();
  const url = new URL(location.href);
  if (largeType) url.searchParams.set('schrift', 'gross');
  else url.searchParams.delete('schrift');
  history.replaceState(history.state, '', url);
});

const menu = document.querySelector('.menutoggle');
const nav = document.querySelector('#primary');
function setMenu(open) {
  menu.setAttribute('aria-expanded', String(open));
  nav.classList.toggle('open', open);
}
menu?.addEventListener('click', () => setMenu(menu.getAttribute('aria-expanded') === 'false'));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && menu?.getAttribute('aria-expanded') === 'true') {
    setMenu(false);
    menu.focus();
  }
});

const money = new Intl.NumberFormat('de-DE', {style: 'currency', currency: 'EUR', maximumFractionDigits: 0, minimumFractionDigits: 0});
const startingPrice = euros => 'ab ' + money.format(euros);
function enableEstimate(form) {
  const selection = document.querySelector('#paket');
  const fit = document.querySelector('#fit');
  const terms = document.querySelector('#estimate-conditions');
  const extra = document.querySelector('#estimate-extra');
  const result = document.querySelector('#estimate-result');
  const initial = Array.from(result.childNodes, n => n.cloneNode(true));
  const icon = result.querySelector('.large-icon').cloneNode(true);
  const packages = new Map();
  for (const row of document.querySelectorAll('[data-paket][data-euro]')) {
    packages.set(row.dataset.paket, {
      name: row.querySelector('h3').textContent,
      scope: row.querySelector('p').textContent,
      euro: Number(row.dataset.euro)
    });
  }
  const interest = pageInterest;
  const selected = Object.hasOwn(clearance,interest) ? null : params.get('paket');
  if (packages.has(selected) && selected !== 'extra') selection.value = selected;
  else if (interest === 'moebeltaxi') selection.value = 'moebeltaxi';
  else if (Object.hasOwn(clearance,interest)) selection.value = 'anders';
  function useSelection() {
    const units = fit.value === 'yes' ? extra.querySelector('select')?.value : '';
    updateProjectLinks(serviceForPackage(selection.value,interest), selection.value, units);
  }
  function clearResult() {
    result.replaceChildren(...initial.map(n => n.cloneNode(true)));
  }
  function showTerms() {
    clearResult();
    extra.replaceChildren();
    const pkg = packages.get(selection.value);
    terms.replaceChildren(node('p', pkg?.scope || 'Für dieses Vorhaben besprechen wir den Umfang mit Ihnen.', 'fine'));
    fit.disabled = !pkg;
    fit.value = 'unknown';
    if (['drei', 'sieben'].includes(selection.value)) {
      const label = node('label', 'Zusätzliche Zeit für dasselbe Team');
      label.htmlFor = 'extra-units';
      const units = node('select');
      units.id = 'extra-units';
      for (let halfHours = 0; halfHours <= 4; halfHours++) {
        const text = halfHours ? halfHours * 30 + ' Minuten · ' + startingPrice(halfHours * packages.get('extra').euro) : 'Keine Verlängerung einrechnen';
        const option = node('option', text);
        option.value = String(halfHours);
        units.append(option);
      }
      units.addEventListener('change', () => { clearResult(); useSelection(); });
      extra.append(label, units);
    }
  }
  selection.addEventListener('change', () => { showTerms(); useSelection(); });
  fit.addEventListener('change', () => { clearResult(); useSelection(); });
  showTerms();
  if (selected && packages.has(selected) && selected !== 'extra') {
    const initialUnits = extra.querySelector('select');
    const units = params.get('zusatz');
    if (initialUnits && /^[1-4]$/.test(units)) initialUnits.value = units;
    updateProjectLinks(serviceForPackage(selected,interest),selected,units);
  } else if (projectServices.has(interest)) updateProjectLinks(interest);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const pkg = packages.get(selection.value);
    const compatible = Boolean(pkg) && fit.value === 'yes';
    const units = Number(extra.querySelector('select')?.value || 0);
    const request = node('a', compatible ? 'Dieses Paket anfragen' : 'Umfang persönlich klären', 'button');
    const service = serviceForPackage(selection.value,interest);
    const requestUrl = new URL('/anfrage/',location.href);
    writeInterest(requestUrl,service,selection.value,compatible && units ? String(units) : '');
    request.href = requestUrl.pathname + requestUrl.search;
    updateLink(request);
    result.replaceChildren(icon.cloneNode(true));
    if (compatible) {
      const extension = units * packages.get('extra').euro;
      result.append(node('h3', pkg.name), node('p', startingPrice(pkg.euro + extension), 'sum'));
      result.append(node('p', units ? 'Paket ' + startingPrice(pkg.euro) + ' · ' + units * 30 + ' Minuten Verlängerung ' + startingPrice(extension) + '.' : pkg.scope));
      result.append(node('p', 'Unverbindliche Schätzung inklusive 19 % USt. Ihr persönliches Angebot erhalten Sie nach Prüfung Ihrer Angaben.'));
      form.dispatchEvent(new CustomEvent('fp-estimate',{bubbles:true,detail:{service}}));
    } else if (service === 'moebeltaxi') {
      result.append(node('h3', 'Ihr Möbeltransport'), node('p', 'Unser Team trägt, lädt und transportiert Ihr Möbelstück. Für Ihr Angebot nennen Sie uns bitte Maße, Strecke und Zugang an beiden Adressen.'));
    } else if (Object.hasOwn(clearance,service)) {
      result.append(node('h3', clearance[service].title), node('p', clearance[service].scope));
    } else {
      result.append(node('h3', 'Persönliche Kalkulation'), node('p', 'Für einen passenden Preis brauchen wir Angaben zu Umzugsgut, Strecke und Zugang. Beschreiben Sie Ihr Vorhaben in der Anfrage.'));
    }
    result.append(request);
    result.setAttribute('tabindex', '-1');
    result.focus({preventScroll: false});
  });
}

const form = document.querySelector('#lead-form');
const estimate = document.querySelector('#estimate');
if (estimate) enableEstimate(estimate);

if (estimate) {
  function projectPricingChoice({service,view}) {
    if (view === 'packages') {
      const pack = document.querySelector('#paket').value;
      updateProjectLinks(serviceForPackage(pack,pageInterest),pack,document.querySelector('#extra-units')?.value);
    } else if (view === 'quick') {
      updateProjectLinks(service,null,null,url => url.searchParams.set('vorhaben',service));
    } else updateProjectLinks(service);
  }
  document.addEventListener('pricing-view-change', event=>projectPricingChoice(event.detail));
  import('/assets/price-guide.js').then(({carryPriceTopic,priceGuideRoute})=>{
    carryPricingTopic=carryPriceTopic;
    projectPricingChoice(priceGuideRoute(new URL(location.href)));
  });
  import('/assets/scope-flow.js').then(({calculatorScopes}) => {
    function selection(kind) {
      let url;
      if (kind === 'moving') {
        const pack = document.querySelector('#paket').value;
        const fit = document.querySelector('#fit').value;
        url = new URL('/anfrage/',location.href);
        writeInterest(url,serviceForPackage(pack,pageInterest),pack,fit === 'yes' ? document.querySelector('#extra-units')?.value : '');
      } else {
        const anchor = document.querySelector(kind === 'comparison' ? '[data-comparison-inquiry]' : '[data-estimate-inquiry]');
        if (!anchor.hidden) url = new URL(anchor.href);
        else {
          let service = Object.hasOwn(clearance,pageInterest) ? pageInterest : 'entruempelung';
          if (kind === 'comparison') {
            const topic = document.querySelector('#comparison-topic').value;
            service = ({keller:'entruempelung',sofa:'entsorgung',kleinumzug:'umzug'})[topic] || topic;
          }
          url = new URL('/anfrage/',location.href);
          writeInterest(url,service);
        }
      }
      const link = document.createElement('a');
      link.setAttribute('href',url.pathname+url.search);
      updateLink(link);
      return {url:new URL(link.href),service:url.searchParams.get('leistung') || url.searchParams.get('service')};
    }
    calculatorScopes(selection,(selected,service) => {
      updateProjectLinks(service,selected.searchParams.get('paket'),selected.searchParams.get('zusatz'),url => {
        for (const key of priceContextKeys) {
          if (selected.searchParams.has(key)) url.searchParams.set(key,selected.searchParams.get(key));
          else url.searchParams.delete(key);
        }
      });
    });
  }).catch(() => {
    document.querySelectorAll('[data-scope-mount]').forEach(host => {
      const link = node('a','Auftragsdetails in der Anfrage eingeben');
      link.href = '/anfrage/';
      updateLink(link);
      host.replaceChildren(link);
    });
  });
}

function telephoneLooksValid(value) {
  if (!/^\+?[\d\s()./-]+$/.test(value)) return false;
  let number = value.replace(/[\s()./-]/g, '');
  if (number.startsWith('00')) number = '+' + number.slice(2);
  else if (number.startsWith('0')) number = '+49' + number.slice(1);
  return /^\+?[1-9]\d{6,14}$/.test(number);
}

// The confirmation belongs to this history entry. A bookmarked or shared URL opens the neutral page.
function goToReceipt(receipt) {
  const target = new URL('/danke/', location.href);
  carryContactCampaign(target.searchParams, campaign);
  if (largeType) target.searchParams.set('schrift', 'gross');
  const measureLead = receipt.mode === 'live' && document.querySelector('[data-statistics]')?.getAttribute('data-statistics-enabled') === 'true';
  history.pushState({frankenpacktReceipt: receipt, frankenpacktMeasureLead:measureLead}, '', target);
  location.reload();
}

// A same-document history entry can survive reload. Back/Forward must load the matching template.
if (form || document.querySelector('#receipt')) {
  const templatePath = location.pathname;
  window.addEventListener('popstate', () => {
    if (location.pathname !== templatePath) location.reload();
  });
}

function showReceipt() {
  const card = document.querySelector('#receipt');
  if (!card) return;
  const receipt = history.state?.frankenpacktReceipt;
  if (!receipt || !['phone','email'].includes(receipt.contactMethod)) return;
  const sample = receipt.mode === 'preview' && receipt.reference === null;
  const confirmed = receipt.mode === 'live' && /^AN-[A-F0-9]{16}$/.test(receipt.reference);
  if (!sample && !confirmed) return;
  const callback = receipt.callback === true;
  const topic = Object.hasOwn(clearance,receipt.service) ? clearance[receipt.service] : null;
  const title = document.querySelector('#receipt-title');
  title.textContent = sample ? 'Vorschau der Bestätigung' : callback ? 'Danke für Ihren Rückrufwunsch.' : 'Danke für Ihre Anfrage.';
  document.querySelector('#receipt-description').textContent = sample
    ? 'Sie haben den Ablauf mit Beispieldaten getestet. Es wurde keine Anfrage übermittelt und kein Rückruf ausgelöst.'
    : callback ? 'Ihr Rückrufwunsch ist bei FrankenPackt eingegangen.' : 'Ihre Anfrage ist bei FrankenPackt eingegangen.';
  if (confirmed) {
    const ref = document.querySelector('#receipt-reference');
    ref.textContent = receipt.reference;
    ref.parentElement.hidden = false;
  }
  const next = document.querySelector('#receipt-next');
  next.hidden = false;
  next.textContent = sample
    ? 'Nach einer echten Übermittlung finden Sie hier Ihre Vorgangsnummer und den nächsten Schritt.'
    : callback ? 'Wir rufen Sie unter der angegebenen Nummer an, um Ihr Anliegen zu besprechen.'
      : (receipt.contactMethod === 'phone' ? 'Wir melden uns telefonisch' : 'Wir melden uns per E-Mail') +
        ', sobald wir Ihre Angaben geprüft haben. Sie entscheiden anschließend über unser Angebot.';
  const primary = document.querySelector('#receipt-primary');
  primary.textContent = topic ? topic.title : 'Zur Preisübersicht';
  primary.href = topic ? topic.path : '/preise/';
  updateLink(primary);
  document.title = title.textContent + ' · FrankenPackt';
}
showReceipt();

const liveDialog = document.querySelector('#contact-dialog[data-contact-mode="live"]');
const liveDocument = Boolean(liveDialog);
const legalContactPage = ['/impressum/','/datenschutz/'].includes(location.pathname);
const campaignNumber = !legalContactPage && (campaign.phoneChannel === 'google' ? liveDialog?.dataset.googlePhone :
  campaign.phoneChannel === 'kleinanzeigen' ? liveDialog?.dataset.kleinanzeigenPhone : '');
function applyContactLine(config) {
  if (!liveDocument) return;
  if (campaignNumber) {
    const display = campaignNumber.replace(/^\+49911/, '+49 911 ');
    for (const link of document.querySelectorAll('[data-contact="phone"][href^="tel:"], [data-live-phone] a, [data-phone-link]')) {
      link.href = 'tel:' + campaignNumber;
      link.dataset.phoneDisplay = display;
      if (!link.matches('[data-contact="phone"]')) (link.querySelector('span') || link).textContent = display;
    }
  } else if (config?.phone && /^\+?\d{7,15}$/.test(config.phone)) {
    for (const link of document.querySelectorAll('[data-phone-link]')) {
      link.href = 'tel:' + config.phone;
      (link.querySelector('span') || link).textContent = config.phoneDisplay || config.phone;
    }
  }
}
applyContactLine();
let mode = liveDocument ? 'unavailable' : 'preview';
const needsConfiguration = form || document.querySelector('[data-phone-link]');
const canConfigure = needsConfiguration && ['http:','https:'].includes(location.protocol);
const configure = canConfigure ? fetch('/api/config', {headers: {Accept: 'application/json'}, cache: 'no-store'})
  .then(r => r.ok ? r.json() : null).then(c => {
    if (c?.mode !== 'live' || c.leadIntake !== true) return;
    mode = 'live';
    applyContactLine(c);
  }).catch(() => {}) : Promise.resolve();

function enableInquiry(form, contexts, draftTools, fileBox, mountBusinessInquiry, callback) {
  const service = form.elements.service;
  const requestedTopic = params.get('vorhaben') || params.get('vergleich');
  const business = mountBusinessInquiry(form,params,callback);
  const initialService = pageInterest || business.initialService || ({sofa:'entsorgung',keller:'entruempelung',kleinumzug:'umzug',entsorgung:'entsorgung',entruempelung:'entruempelung',umzug:'umzug'})[requestedTopic];
  const pack = contexts.length || Object.hasOwn(clearance,initialService) ? null : params.get('paket');
  const requestedService = Object.hasOwn(packageLabels,pack) ? serviceForPackage(pack,initialService) : initialService;
  const serviceOption = Array.from(service.options).find(o => o.value && o.value === requestedService);
  if (serviceOption) service.value = requestedService;
  business.update();
  const phone = form.elements.phone;
  const email = form.elements.email;
  const name = form.elements.namedItem('name');
  const summary = document.querySelector('#form-result');
  const submit = document.querySelector('#send-lead');
  const details = form.elements.details;
  const scope = document.querySelector('#service-scope');
  let guide = draftTools.inquiryTopic(params, service.value);
  const guideNote = () => guide ? 'Anfrage zu „' + guide.label + '“.' : '';
  draftTools.recoverHandoff(service.value);
  const editor = callback ? null : draftTools.inquiryScope(document.querySelector('#inquiry-job-scope'),service.value,() => new URLSearchParams(location.search));
  const savedForCallback = callback ? draftTools.savedScope(service.value) : null;
  const callbackFacts = callback ? draftTools.currentFacts(service.value,savedForCallback) : null;
  document.querySelector('#callback-draft-choice').hidden = !savedForCallback && !callbackFacts;
  function showServiceFields() {
    const topic = Object.hasOwn(clearance,service.value) ? clearance[service.value] : null;
    document.querySelector('#project-summary').textContent = service.value
      ? service.selectedOptions[0].label + ' · Details und Fotos (optional)'
      : 'Auftragsdetails und Fotos ergänzen (optional)';
    scope.textContent = [guideNote(), topic?.scope].filter(Boolean).join(' ');
    scope.hidden = !scope.textContent;
    fileBox?.showGuidance?.(service.value,guide?.slug || business.project);
  }
  showServiceFields();
  const estimate = contexts.find(context => context.params.has('hilfe'));
  const comparisonNote=node('p','','note compact');
  comparisonNote.id='comparison-context';
  details.labels[0].before(comparisonNote);
  function updateFactSummary(useScope=true){
    const orientation=draftTools.currentEstimate(service.value,useScope ? editor?.getValue() || savedForCallback : null);
    comparisonNote.hidden=!orientation;
    comparisonNote.textContent=orientation?.summary || '';
    if(orientation)details.setAttribute('aria-describedby',comparisonNote.id);
    else details.removeAttribute('aria-describedby');
    return orientation;
  }
  updateFactSummary();
  document.addEventListener('actual-job-detail-change',event=>{
    if(event.detail.service===service.value)updateFactSummary(false);
  });
  if (estimate) details.value = estimate.summary;
  if (Object.hasOwn(packageLabels, pack)) {
    const units = Number(params.get('zusatz'));
    const addition = ['drei', 'sieben'].includes(pack) && [1, 2, 3, 4].includes(units) ? ' mit ' + units * 30 + ' Minuten gewünschter Verlängerung' : '';
    details.value = 'Interesse am Paket ' + packageLabels[pack] + addition + '.';
  }
  const context = callback ? [guide?.label || serviceOption?.label, details.value].filter(Boolean).join(' · ') : '';
  const switchLink = document.querySelector('#inquiry-switch');
  const switchTarget = new URL('/anfrage/', location.href);
  if (callback) {
    document.title = 'Rückruf anfragen · FrankenPackt';
    document.querySelector('#inquiry-title').textContent = 'Rückruf anfragen';
    document.querySelector('#inquiry-lead').textContent = 'Hinterlassen Sie Ihren Namen und Ihre Telefonnummer. Wir besprechen Ihr Anliegen persönlich mit Ihnen.';
    document.querySelector('.inquiry-heading .crumb span:last-child').textContent = 'Rückruf';
    const project = document.querySelector('#project-fields');
    project.hidden = project.disabled = true;
    document.querySelector('#project-options').hidden = true;
    form.elements.contactMethod.value = 'phone';
    document.querySelector('#method-field').hidden = true;
    document.querySelector('#callback-window').hidden = false;
    form.elements.callbackTime.disabled = false;
    const hint = document.querySelector('#callback-context');
    const topic = Object.hasOwn(clearance,initialService) ? clearance[initialService] : null;
    const base = topic ? context + (context.endsWith('.') ? ' ' : '. ') + topic.scope : context;
    hint.textContent = base;
    document.querySelector('#callback-draft').addEventListener('change',event=>{
      const withFacts = event.target.checked ? updateFactSummary()?.summary : '';
      hint.textContent=[base,withFacts].filter(Boolean).join(' ');
    });
    hint.hidden = !context;
    switchLink.textContent = 'Zur ausführlichen Anfrage';
    submit.textContent = 'Musterrückruf prüfen';
  } else {
    switchTarget.searchParams.set('kontakt', 'telefon');
  }
  let currentPack = pack;
  const presetDetails = details.value;
  function writeContext(url) {
    clearEstimateContext(url);
    business.writeContext(url);
    url.searchParams.delete('thema');
    if (guide && url.pathname === '/anfrage/') url.searchParams.set('thema',guide.slug);
    for (const context of contexts) {
      for (const [key, value] of context.params) url.searchParams.set(key, value);
    }
  }
  if (params.has('vergleich') || params.has('vorhaben')) {
    const canonical = new URL(location.href);
    writeContext(canonical);
    if(serviceOption)writeInterest(canonical,serviceOption.value,currentPack,params.get('zusatz'));
    if (canonical.href !== location.href) history.replaceState(history.state,'',canonical);
  }
  function updateFormLinks(interest) {
    writeInterest(switchTarget,interest,currentPack,params.get('zusatz'));
    writeContext(switchTarget);
    switchLink.setAttribute('href',switchTarget.pathname + switchTarget.search);
    updateLink(switchLink);
    switchLink.hidden = false;
    updateProjectLinks(interest,currentPack,params.get('zusatz'),writeContext,business.projectLabel);
  }
  updateFormLinks(serviceOption?.value);
  business.toggle.addEventListener('change',()=>{
    business.update();
    showServiceFields();
    const url=new URL(location.href);
    business.writeContext(url);
    history.replaceState(history.state,'',url);
    updateFormLinks(service.value);
  });
  service.addEventListener('change', () => {
    business.update();
    if (guide && guide.service !== service.value) guide = null;
    showServiceFields();
    if (contexts.length && service.value !== contexts[0].service) {
      if (estimate) details.value = details.value.replace(estimate.summary, '').trim();
      contexts = [];
    }
    if (Object.hasOwn(packageLabels,currentPack) && serviceForPackage(currentPack,service.value) !== service.value) {
      currentPack = null;
      if (details.value === presetDetails) details.value = '';
    }
    const url = new URL(location.href);
    writeInterest(url,service.value,currentPack,params.get('zusatz'));
    writeContext(url);
    history.replaceState(history.state,'',url);
    editor?.select(service.value);
    updateFactSummary();
    updateFormLinks(service.value);
  });
  function selectContact() {
    const telephone = form.elements.contactMethod.value === 'phone';
    phone.required = telephone;
    email.required = !telephone;
    document.querySelector('#phone-rule').textContent = telephone ? '*' : '(optional)';
    document.querySelector('#email-rule').textContent = telephone ? '(optional)' : '*';
    phone.setCustomValidity('');
    email.setCustomValidity('');
  }
  form.querySelectorAll('[name="contactMethod"]').forEach(r => r.addEventListener('change', selectContact));
  selectContact();
  name.addEventListener('input', () => name.setCustomValidity(''));
  phone.addEventListener('input', () => phone.setCustomValidity(''));
  email.addEventListener('input', () => email.setCustomValidity(''));
  let lastPayload = '';
  let lastId = '';
  let finished = false;
  function finish(receipt, submittedScope) {
    finished = true;
    fileBox?.reset();
    if (submittedScope) {
      draftTools.clearDraft(submittedScope.service);
      editor?.select(submittedScope.service);
    }
    try {
      goToReceipt(receipt);
    } catch {
      summary.textContent = receipt.mode === 'live'
        ? 'Anfrage eingegangen. Ihre Vorgangsnummer: ' + receipt.reference + '. Wir melden uns über den vereinbarten Kontaktweg.'
        : 'Musteranfrage vollständig. Es wurde keine Anfrage übermittelt.';
    }
  }
  window.addEventListener('pageshow', event => {
    if (event.persisted && finished && location.pathname.startsWith('/anfrage')) {
      finished = false;
      submit.disabled = mode === 'unavailable';
      summary.textContent = '';
      selectContact();
    }
  });
  configure.then(() => {
    submit.disabled = mode === 'unavailable';
    if (mode === 'unavailable') {
      submit.textContent = 'Übermittlung derzeit nicht verfügbar';
      document.querySelector('#form-mode').textContent = 'Der Onlinekontakt ist derzeit nicht erreichbar. Bitte verwenden Sie die Kontaktdaten im Impressum.';
    } else if (mode === 'live') {
      submit.textContent = callback ? 'Rückruf anfordern' : 'Unverbindliches Angebot anfragen';
      document.querySelector('#form-mode').hidden=true;
    }
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    name.setCustomValidity(name.value.trim() ? '' : 'Bitte geben Sie Ihren Namen ein.');
    if ((phone.required || phone.value.trim()) && !telephoneLooksValid(phone.value)) phone.setCustomValidity('Bitte geben Sie eine erreichbare Telefonnummer mit Vorwahl ein.');
    if ((email.required || email.value.trim()) && !/^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/.test(email.value.trim())) email.setCustomValidity('Bitte prüfen Sie Ihre E-Mail-Adresse.');
    if (!form.reportValidity()) return;
    if (!callback && !editor.validate()) return;
    summary.textContent = '';
    submit.disabled = true;
    try {
      await configure;
      if (mode === 'unavailable') {
        summary.textContent = 'Bitte verwenden Sie vorübergehend die Kontaktdaten im Impressum.';
        return;
      }
      const attach = !callback || document.querySelector('#callback-draft').checked;
      const jobScope = callback ? (attach ? savedForCallback : null) : editor.getValue();
      const facts = attach ? draftTools.currentFacts(service.value,jobScope) : null;
      const files = fileBox ? await fileBox.ready() : [];
      if (mode !== 'live') {
        finish({mode:'preview', reference:null, callback, service:service.value, contactMethod: form.elements.contactMethod.value},jobScope||facts);
        return;
      }
      const body = Object.fromEntries(new FormData(form));
      const companyProject=business.value();
      if(companyProject)body.business=companyProject;
      if (jobScope) {
        body.jobScope = jobScope;
        const jobContext = draftTools.offerContext(jobScope.service,new URLSearchParams(location.search));
        if (jobContext) body.jobContext = jobContext;
      }
      if (facts) body.estimateFacts = facts;
      if (callback) {
        body.service = 'rueckruf';
        if (serviceOption && projectServices.has(serviceOption.value)) body.requestedService = serviceOption.value;
        body.contactMethod = 'phone';
        body.timeframe = body.callbackTime;
        body.details = [serviceOption?.label,details.value].filter(Boolean).join(' · ');
        delete body.callbackTime;
      }
      if (guide) body.details = [guideNote(),body.details].filter(Boolean).join(' ');
      body.source = source;
      document.dispatchEvent(new CustomEvent('fp-inquiry-attribution',{detail:{accept(visit){
        body.source=visit.source;body.attribution=visit.attribution;body.statisticsConsent=true;
      }}}));
      if (adVariant) body.adVariant = adVariant;
      const {attribution: optionalMeasurement,statisticsConsent,...submission}=body;
      const fingerprint = JSON.stringify([submission,files.map(f=>f.id)]);
      if (lastPayload !== fingerprint || !lastId) {
        lastPayload = fingerprint;
        lastId = crypto.randomUUID();
      }
      body.requestId = lastId;
      const response = files.length ? await fileBox.send(body,files) : await fetch('/api/leads', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify(body)});
      if (!response.ok) throw new Error(String(response.status));
      const answer = await response.json();
      if (!answer.ok || answer.mode !== 'live' || !/^AN-[A-F0-9]{16}$/.test(answer.reference)) throw new Error('invalid');
      const submittedService = service.value;
      form.reset();
      service.value = submittedService;
      business.update();
      lastId = '';
      finish({mode:'live', reference:answer.reference, callback, service:body.requestedService || body.service, contactMethod:body.contactMethod},jobScope||facts);
    } catch (error) {
      if (mode === 'live') document.dispatchEvent(new CustomEvent('fp-submit-error',{detail:{
        callback,reason:error.fileIssue?'attachment':error.message==='429'?'rate_limit':'unconfirmed'
      }}));
      summary.textContent = error.fileIssue ? error.message : error.message === '429' ? 'Bitte warten Sie einen Moment und versuchen Sie es erneut. Ihre Eingaben bleiben erhalten.' : 'Der Eingang konnte nicht bestätigt werden. Bitte prüfen Sie Ihre Angaben und versuchen Sie es erneut. Ihre Eingaben bleiben erhalten.';
    } finally {
      fileBox?.unlock();
      submit.disabled = finished || mode === 'unavailable';
      summary.focus();
    }
  });
  if (!callback) document.querySelector('#project-fields').disabled = false;
}
if (form) {
  form.addEventListener('submit',event => event.preventDefault());
  const contexts = [];
  if (params.has('hilfe') && params.has('entsorgungsweg') && Object.hasOwn(clearance, pageInterest)) {
    contexts.push(import('/assets/clearance-calculator.js').then(({inquiryEstimate}) => inquiryEstimate(params)));
  }
  const submit = form.querySelector('#send-lead');
  const callback = params.get('kontakt') === 'telefon' || pageInterest === 'rueckruf';
  const preparedFiles = callback ? null : import('/assets/inquiry-files.js')
    .then(({mountInquiryFiles}) => mountInquiryFiles(form.querySelector('#inquiry-files')));
  Promise.all([import('/assets/scope-flow.js'),Promise.allSettled(contexts),preparedFiles,import('/assets/business-inquiry.js')]).then(([draftTools,results,fileBox,{mountBusinessInquiry}]) => {
    const valid = results.filter(result => result.status === 'fulfilled' && result.value?.service === pageInterest);
    enableInquiry(form,valid.map(result => result.value),draftTools,fileBox,mountBusinessInquiry,callback);
  }).catch(() => {
    submit.disabled = true;
    document.querySelector('#form-mode').textContent = 'Die Auftragsfelder konnten nicht geladen werden. Bitte laden Sie die Seite neu.';
  });
}

