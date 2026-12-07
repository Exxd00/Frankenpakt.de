import {InputError,isGoogleAdVariant} from './inputs.mjs';
import {cleanAttribution} from '../public/assets/campaign-attribution.js';
import {trafficSources} from '../public/assets/contact-channel.js';
import {validateJobScope,summarizeJobTiming} from '../public/assets/job-scope-model.js';
import {factsFromEditedScope} from '../public/assets/estimate-scope.js';
import {scopeConditionNotes,normalizeJobContext} from '../public/assets/job-scope-conditions.js';
import {normalizeActualJob,evaluateActualJob} from '../public/assets/actual-job.js';
import {businessProjects} from '../public/assets/business-projects.js';

const services = new Set(['entruempelung','entsorgung','umzug','moebeltaxi','seniorenumzug','rueckruf','transport']);
export const sources = new Set([...trafficSources,'unbekannt']);
const contactMethods = new Set(['phone','email']);
const contactClicks = new Set(['phone_click','whatsapp_click','callback_click']);
const requestIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const emailPattern = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
const phonePattern = /^\+?[\d\s().\/-]+$/;
export function string(value,max,label,{required=false}={}){
  if(value==null||value===''){if(required)throw new InputError(label+' fehlt.');return '';}
  if(typeof value!=='string'||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))throw new InputError(label+' bitte prüfen.');
  const trimmed=value.trim();
  if(required&&!trimmed)throw new InputError(label+' fehlt.');
  return trimmed;
}
export function mobileNumber(phone){
  if(!phonePattern.test(phone))return '';
  const plain=phone.replace(/[\s().\/-]/g,'');
  const e164=plain.startsWith('00')?'+'+plain.slice(2):plain.startsWith('0')?'+49'+plain.slice(1):plain;
  return /^\+?[1-9][0-9]{6,14}$/.test(e164)?e164:'';
}
// Keep the service identifiers from older form submissions for receipt replays.
const formerTopics = new Map([['sofa','entsorgung'],['keller','entruempelung'],['kleinumzug','umzug']]);
function businessInquiry(input,service,requestedService){
  if(!input || typeof input!=='object' || Array.isArray(input))
    throw new InputError('Firmenvorhaben bitte prüfen.');
  const project=string(input.project,80,'Firmenvorhaben')||'firmenkunden';
  if(!Object.hasOwn(businessProjects,project))throw new InputError('Firmenvorhaben bitte prüfen.');
  const intended=businessProjects[project].service;
  const selected=service==='rueckruf'?requestedService:service;
  if(intended && selected && selected!=='unbekannt' && selected!==intended)throw new InputError('Firmenvorhaben und Leistung passen nicht zusammen.');
  const business={project,company:string(input.company,140,'Unternehmen')};
  if(service==='rueckruf')return business;
  for(const [key,max,label] of [['reference',80,'Projekt- oder Objektnummer'],['recipient',160,'Angebotsempfänger'],['logistics',420,'Organisation vor Ort'],['offerBy',10,'Angebotsfrist']]){
    const entered=string(input[key],max,label);
    if(entered)business[key]=entered;
  }
  if(business.offerBy){
    const day=new Date(business.offerBy+'T12:00:00Z');
    if(!/^\d{4}-\d\d-\d\d$/.test(business.offerBy) || !Number.isFinite(day.valueOf()) || day.toISOString().slice(0,10)!==business.offerBy)
      throw new InputError('Angebotsfrist bitte prüfen.');
  }
  return business;
}
export function validate(body){
  if(!body||Array.isArray(body)||typeof body!=='object')throw new InputError('Anfrage bitte prüfen.');
  if(body.website)throw new InputError('Anfrage bitte prüfen.');
  const {contactMethod,requestId}=body;
  const service=string(body.service,40,'Leistung')||'unbekannt';
  if(typeof requestId!=='string'||!requestIdPattern.test(requestId))throw new InputError('Anfragenummer ungültig.');
  if(service!=='unbekannt'&&!services.has(service))throw new InputError('Leistung bitte prüfen.');
  if(!contactMethods.has(contactMethod))throw new InputError('Kontaktweg bitte prüfen.');
  if(service==='rueckruf'&&contactMethod!=='phone')throw new InputError('Für einen Rückruf bitte eine Telefonnummer angeben.');
  let jobScope;
  if(Object.hasOwn(body,'jobScope')){
    const scopeService=service==='rueckruf'?body.requestedService:service;
    if(!services.has(scopeService)||scopeService==='rueckruf')throw new InputError('Gewünschte Leistung für die Auftragsdetails angeben.');
    const checked=validateJobScope(body.jobScope,scopeService);
    if(!checked.ok)throw new InputError(Object.values(checked.errors)[0]||'Auftragsdetails bitte prüfen.');
    jobScope=checked.value;
    if((body.zipFrom && jobScope.fields.fromZip && body.zipFrom!==jobScope.fields.fromZip)||(body.zipTo && jobScope.fields.toZip && body.zipTo!==jobScope.fields.toZip))
      throw new InputError('Die Postleitzahlen müssen mit den Einsatzadressen übereinstimmen.');
  }
  const zipFrom=string(jobScope?.fields.fromZip||body.zipFrom,5,'PLZ des Einsatzorts');
  const zipTo=string(jobScope?.fields.toZip||body.zipTo,5,'Ziel-PLZ');
  if((zipFrom&&!/^\d{5}$/.test(zipFrom))||(zipTo&&!/^\d{5}$/.test(zipTo)))throw new InputError('Bitte eine fünfstellige PLZ angeben.');
  const name=string(body.name,120,'Name',{required:true});
  const phoneInput=string(body.phone,55,'Telefon',{required:contactMethod==='phone'});
  const phone=phoneInput?mobileNumber(phoneInput):'';
  const email=string(body.email,254,'E-Mail',{required:contactMethod==='email'}).toLowerCase();
  if((phoneInput&&!phone)||(email&&!emailPattern.test(email)))throw new InputError('Kontaktangabe bitte prüfen.');
  const contact=contactMethod==='phone'?phone:email;
  const details=string(body.details,2000,'Nachricht');
  const scopedTime=service!=='rueckruf' && summarizeJobTiming(jobScope);
  const timeframe=scopedTime||string(body.timeframe,120,'Zeitraum');
  const source=sources.has(body.source)?body.source:'unbekannt';
  const lead={requestId:requestId.toLowerCase(),service,name,contactMethod,contact,zipFrom,zipTo,details,timeframe,source};
  if(contactMethod==='phone'&&email)lead.email=email;
  if(contactMethod==='email'&&phone)lead.phone=phone;
  const attribution=body.statisticsConsent===true && cleanAttribution(body.attribution,source);
  if(attribution)lead.attribution=attribution;
  if(jobScope){
    lead.jobScope=jobScope;
    const ctx=normalizeJobContext(body.jobContext,jobScope.service);
    if(ctx)lead.jobContext=ctx;
  }
  if(source==='google' && isGoogleAdVariant(body.adVariant))lead.adVariant=body.adVariant;
  if(service==='rueckruf' && body.requestedService!=null && body.requestedService!==''){
    if(!services.has(body.requestedService)||body.requestedService==='rueckruf')throw new InputError('Gewünschte Leistung bitte prüfen.');
    lead.requestedService=body.requestedService;
  }
  const requestedService=lead.requestedService||service;
  if(Object.hasOwn(body,'business'))lead.business=businessInquiry(body.business,service,lead.requestedService);
  if(body.vorhaben!=null){
    if(!['umzug','entsorgung','entruempelung'].includes(requestedService)||(formerTopics.get(body.vorhaben)||body.vorhaben)!==requestedService)throw new InputError('Das Vorhaben passt nicht zur ausgewählten Leistung.');
    lead.vorhaben=body.vorhaben;
  }
  const facts=normalizeActualJob(body.estimateFacts,requestedService);
  if(body.estimateFacts!=null&&!facts)throw new InputError('Bitte die Angaben für die Preiseinschätzung prüfen.');
  if(facts)lead.estimateFacts=facts;
  return lead;
}
export function validateContactClick(body){
  if(!body||Array.isArray(body)||typeof body!=='object'||body.consent!==true||
    !contactClicks.has(body.event)||!sources.has(body.source)||typeof body.eventId!=='string'||
    !requestIdPattern.test(body.eventId)||Object.keys(body).some(k=>!['event','source','eventId','consent'].includes(k))){
    throw new InputError('Kontaktmessung bitte prüfen.');
  }
  return {event:body.event,source:body.source,eventId:body.eventId.toLowerCase()};
}

export function addCalculatedScope(person,service){
  const effectiveService=person.requestedService||service;
  const estimateFacts=person.jobScope
    ? normalizeActualJob(factsFromEditedScope(person.estimateFacts||null,person.jobScope),effectiveService)
    : person.estimateFacts;
  if(estimateFacts){
    person.estimateFacts=estimateFacts;
    const estimate=evaluateActualJob(estimateFacts,effectiveService);
    if(estimate)person.priceOrientation={estimatedCents:estimate.estimatedCents,summary:estimate.summary};
  }else delete person.estimateFacts;
  if(person.jobContext){
    const checks=scopeConditionNotes(person.jobScope,new URLSearchParams(person.jobContext));
    if(checks.length)person.jobConditionNotes=checks;
  }
  return person;
}
