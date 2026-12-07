import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createCloudIntake} from '../intake/intake.mjs';
import {exampleJobScope} from '../test-support/job-scope.mjs';
import {renderLeadMail} from '../lib/lead-mail.mjs';

const origin='https://frankenpakt.vercel.app';
test('cloud intake keeps consented campaign data on a lead without breaking retry identity',async()=>{
  const {api,submitted}=endpoint();
  const callback={service:'rueckruf',requestedService:'entsorgung',source:'google',requestId:randomUUID(),contactMethod:'phone',name:'Test',phone:'09110000001'};
  const attribution={landing:'/sofa-entsorgen/',medium:'cpc',campaign:'1234567891234567890',keyword:'sofa entsorgen nürnberg'};
  assert.equal((await api(request({...callback,attribution}))).status,201);
  assert.equal(submitted[0].p_lead.attribution,undefined);
  assert.equal((await api(request({...callback,attribution:{...attribution,q:'private'},statisticsConsent:true}))).status,201);
  assert.deepEqual(submitted[1].p_lead.attribution,attribution);
  assert.equal(submitted[0].p_fingerprint,submitted[1].p_fingerprint);
});
function request(data,path='leads') {
  return new Request('https://edge.invalid/frankenpakt-intake/'+path,{
    method:'POST',headers:{Origin:origin,'Content-Type':'application/json'},body:JSON.stringify(data)
  });
}
test('WhatsApp-tagged quotes and callbacks keep their source; placement requires statistics consent',async()=>{
  const {api,submitted}=endpoint();
  const clean={landing:'/entsorgung/',medium:'messenger',campaign:'katalog'};
  for (const service of ['entsorgung','rueckruf']) {
    for (const consent of [false,true]) {
      const lead={requestId:randomUUID(),service,source:'whatsapp',name:'Test',contactMethod:'phone',phone:'09110000001',
        statisticsConsent:consent,attribution:{...clean,keyword:'privat',gclid:'Private_123'}};
      if (service==='entsorgung') lead.jobScope=exampleJobScope(service);
      assert.equal((await api(request(lead))).status,201);
      assert.equal(submitted.at(-1).p_lead.source,'whatsapp');
      assert.deepEqual(submitted.at(-1).p_lead.attribution,consent?clean:undefined);
    }
  }
});
function endpoint(active=true){
  const submitted=[];
  const api=createCloudIntake({SUPABASE_URL:'https://db.invalid',SUPABASE_SERVICE_ROLE_KEY:'local-only'},async(url,init)=>{
    const action=new URL(url).pathname.split('/').pop();
    switch(action){
      case 'fp_intake_live':return Response.json(active);
      case 'fp_office_gate':return Response.json(true);
      case 'fp_intake_submit':submitted.push(JSON.parse(init.body));return Response.json({reference:'AN-1122334455667788',created:true});
      default:throw new Error(action);
    }
  });
  return {api,submitted};
}
test('company quote fields reach the private case and escaped staff email, separately from attribution',async()=>{
  const {api,submitted}=endpoint();
  const raw={requestId:randomUUID(),service:'umzug',contactMethod:'email',email:'einkauf@example.invalid',name:'Testperson',jobScope:exampleJobScope('umzug'),source:'google'};
  const business={project:'bueroumzug',company:'Firma <Büro>',reference:'Einkauf 23',offerBy:'2027-01-20',logistics:'Empfang ab 08 Uhr',recipient:'Muster GmbH\nEinkauf'};
  const post=async extra=>(await api(request({...raw,...extra}))).status;
  const landing='/bueroumzug-nuernberg/';
  assert.equal(await post({business,statisticsConsent:true,attribution:{landing,company:business.company}}),201);
  const lead=submitted[0].p_lead;
  assert.deepEqual(lead.business,business);
  assert.deepEqual(lead.attribution,{landing});
  const msg=renderLeadMail({service:lead.service,person:lead});
  assert.equal(msg.subject,'Firmenanfrage · Büroumzug');
  for(const phrase of ['Firma &lt;Büro&gt;','20.01.2027',business.reference,business.logistics,'Muster GmbH Einkauf'])assert.ok(msg.html.includes(phrase));
  assert.ok(!msg.html.includes('Firma <Büro>'));
  assert.equal(await post({business:{...business,company:' '}}),201);
  assert.equal(submitted.at(-1).p_lead.business.company,'');
  assert.equal(await post({business:{...business,project:'hausverwaltung'}}),400);
  assert.equal(await post({business:{...business,offerBy:'2027-02-31'}}),400);
  assert.equal(await post({business:{...business,project:'toString'}}),400);
  assert.equal(await post({}),201);
  assert.equal(submitted.at(-1).p_lead.business,undefined);
  assert.deepEqual(lead.priceOrientation,submitted.at(-1).p_lead.priceOrientation);
});
test('company callback allows a short contact request and discards offer-only fields',async()=>{
  const {api,submitted}=endpoint();
  const callback={service:'rueckruf',requestedService:'entsorgung',requestId:randomUUID(),contactMethod:'phone',name:'Test',phone:'09110000001',business:{project:'bueromoebel',reference:'stale'}};
  assert.equal((await api(request(callback))).status,201);
  const lead=submitted[0].p_lead;
  assert.deepEqual(lead.business,{project:'bueromoebel',company:''});
  const mail=renderLeadMail({service:lead.service,person:lead});
  assert.match(mail.subject,/Firmenrückruf/);
  assert.match(mail.text,/Büromöbel/);
  assert.equal(lead.attribution,undefined);
});
test('cloud uses edited scope to derive the starting price and ignores an injected client amount',async()=>{
  const {api,submitted}=endpoint();
  const jobScope=exampleJobScope('entruempelung');
  const base={service:'entruempelung',requestId:randomUUID(),source:'google',name:'Beispiel',contactMethod:'email',email:'a@example.invalid',jobScope,priceOrientation:{estimatedCents:1}};
  const r=await api(request(base));
  assert.equal(r.status,201);assert.equal(submitted.length,1);
  assert.equal(submitted[0].p_lead.priceOrientation.estimatedCents,14800);
  assert.equal(submitted[0].p_test,false);assert.deepEqual(submitted[0].p_files,[]);
  jobScope.fields.areaSqm='10';
  assert.equal((await api(request({...base,requestId:randomUUID()}))).status,201);
  assert.equal(submitted[1].p_lead.priceOrientation.estimatedCents,34800);
});
test('cloud gates editor-only QA and accepts an ordinary service inquiry without a scope',async()=>{
  const {api,submitted}=endpoint();
  const callback={service:'rueckruf',requestId:randomUUID(),contactMethod:'phone',name:'Test',phone:'09110000001'};
  assert.equal((await api(request(callback,'pruefung'))).status,403);
  assert.equal((await api(request({...callback,service:'umzug'}))).status,201);
  const active=await api(request(callback));assert.equal(active.status,201);assert.equal(submitted.length,2);
  assert.equal((await endpoint(false).api(request(callback))).status,503);
  assert.equal((await api(request({},'flush'))).status,403);
});

test('contact alone reaches the same quote intake and email without a service, postal code, estimated price or company',async()=>{
  const {api,submitted}=endpoint();
  for(const [method,value] of [['phone','+499110000001'],['email','probe@example.invalid']]){
    const input={requestId:randomUUID(),name:'Probe',contactMethod:method,[method]:value};
    assert.equal((await api(request(input))).status,201);
    const saved=submitted.at(-1).p_lead;
    assert.equal(saved.contact,value);
    assert.equal(saved.service,'unbekannt');
    assert.equal(saved.zipFrom,'');
    for(const field of ['jobScope','estimateFacts','priceOrientation','requestedService'])assert.equal(saved[field],undefined);
    assert.equal(renderLeadMail({service:saved.service,person:saved}).subject,'Neue Anfrage');
    assert.equal((await api(request({...input,service:''}))).status,201);
    assert.equal(submitted.at(-1).p_fingerprint,submitted.at(-2).p_fingerprint);
    assert.equal((await api(request({...input,name:''}))).status,400);
    assert.equal((await api(request({...input,[method]:''}))).status,400);
    assert.equal((await api(request({...input,business:{}}))).status,201);
    const company=submitted.at(-1).p_lead;
    assert.equal(renderLeadMail({service:company.service,person:company}).subject,'Firmenanfrage');
  }
});

test('partially entered scope reaches staff and an invalid supplied postcode is rejected',async()=>{
  const {api,submitted}=endpoint();
  const base={requestId:randomUUID(),name:'Probe',contactMethod:'email',email:'probe@example.invalid',service:'umzug'};
  const jobScope={version:1,service:'umzug',fields:{fromFloor:'ground',moveRooms:'3'}};
  assert.equal((await api(request({...base,jobScope,zipFrom:'90453'}))).status,201);
  const saved=submitted.at(-1).p_lead;
  assert.equal(saved.jobScope.fields.moveRooms,'3');
  assert.equal(saved.zipFrom,'90453');
  assert.equal(saved.priceOrientation,undefined);
  assert.match(renderLeadMail({service:saved.service,person:saved}).text,/3 Zimmer/);
  assert.equal((await api(request({...base,jobScope,zipFrom:'94'}))).status,400);
});

test('a contact-only quote can include a file without choosing a service',async()=>{
  const {api,submitted}=endpoint();
  const form=new FormData();
  form.append('inquiry',JSON.stringify({name:'Probe',requestId:randomUUID(),contactMethod:'email',email:'probe@example.invalid'}));
  form.append('attachment',new Blob(['Inventar'],{type:'text/plain'}),'Liste.txt');
  const response=await api(new Request('https://edge.invalid/frankenpakt-intake/leads',{
    method:'POST',headers:{Origin:origin},body:form
  }));
  assert.equal(response.status,201);
  assert.equal(submitted[0].p_lead.service,'unbekannt');
  assert.deepEqual(submitted[0].p_files,[{name:'Liste.txt',mime:'text/plain',content:'SW52ZW50YXI='}]);
});
