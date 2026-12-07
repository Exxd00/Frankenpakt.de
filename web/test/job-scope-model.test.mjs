import assert from 'node:assert/strict';
import test from 'node:test';
import {validateJobScope,summarizeJobScope,summarizeJobTiming,readItems,movingServices,clearanceServices,jobSections} from '../public/assets/job-scope-model.js';
import {exampleJobScope} from '../test-support/job-scope.mjs';

test('an older pickup selection keeps its inventory and becomes a plain pickup without a container',()=>{
  const draft=exampleJobScope('entsorgung');
  draft.fields.wasteRoute='city';
  const checked=validateJobScope(draft,draft.service);
  assert.ok(checked.ok);
  assert.equal(checked.value.fields.wasteRoute,'provider');
  assert.deepEqual(readItems(checked.value.fields.items),readItems(draft.fields.items));
  const route=jobSections('entsorgung').flatMap(group=>group.fields).find(field=>field.key==='wasteRoute');
  assert.ok(!route.options.some(([id])=>id==='city'));
});

test('each supported service normalizes a scoped example and keeps address-specific access',()=>{
  for(const service of [...movingServices,...clearanceServices]){
    const scope=exampleJobScope(service);
    const result=validateJobScope(scope,service);
    assert.equal(result.ok,true,JSON.stringify(result.errors));
    assert.equal(result.value.fields.fromCarry,'24');
    assert.equal(summarizeJobTiming(result.value),'01.03.2027 bis 05.03.2027, Vormittags');
    const summary=summarizeJobScope(result.value);
    assert.match(summary,/Schrank/);assert.match(summary,/2. Obergeschoss/);
    if(movingServices.includes(service)){assert.match(summary,/3. Obergeschoss/);assert.match(summary,/24 m.*12 m.*36 m/);}
    else assert.doesNotMatch(summary,/Zieladresse und Zugang/);
  }
});

test('destination details for retained goods can be filled independently',()=>{
  const scope=exampleJobScope('entruempelung');
  const rows=readItems(scope.fields.items);
  rows.push({type:'box',quantity:'8',name:'Bücherkartons',destination:'give'});scope.fields.items=JSON.stringify(rows);
  Object.assign(scope.fields,{retainedTransport:'destination',loadWeightMode:'unknown',loadVolumeMode:'unknown'});
  let result=validateJobScope(scope,scope.service);assert.equal(result.ok,true);
  for(const [k,v] of Object.entries(exampleJobScope('umzug').fields))if(k.startsWith('to'))scope.fields[k]=v;
  assert.equal(validateJobScope(scope,scope.service).ok,true);
  scope.fields.retainedTransport='onsite';result=validateJobScope(scope,scope.service);
  assert.equal(result.ok,true);assert.equal(result.value.fields.toZip,undefined);
  scope.fields.wasteRoute='none';assert.ok(validateJobScope(scope,scope.service).errors.wasteRoute);
});
test('conditional access and measurement fields are validated without inventing zero quantities',()=>{
  const scope=exampleJobScope();Object.assign(scope.fields,{fromFloor:'multi',fromLift:'part',fromCarry:'-1',loadWeight:'',dateEnd:'2027-02-28'});
  const result=validateJobScope(scope,scope.service);
  assert.deepEqual(Object.keys(result.errors).sort(),['dateEnd','fromCarry']);
  scope.fields.fromFloor='curb';scope.fields.loadWeightMode='unknown';
  const checked=validateJobScope(scope,scope.service);for(const k of ['fromLift','fromFloorItems','loadWeight'])assert.equal(Object.hasOwn(checked.value.fields,k),false,k);
});
test('new requests never rely on customer labour even when restored from an old draft',()=>{
  const retired={fromHelpers:'all',fromHelperCount:'3',toHelpers:'load',toHelperCount:'1',clearanceWork:'carry'};
  for(const service of [...movingServices,...clearanceServices]){
    const defs=jobSections(service).flatMap(group=>group.fields);
    const scope=exampleJobScope(service);
    Object.assign(scope.fields,retired);
    const result=validateJobScope(scope,service);
    assert.ok(result.ok,JSON.stringify(result.errors));
    for(const key of Object.keys(retired)){
      assert.ok(!defs.some(def=>def.key===key));
      assert.ok(!Object.hasOwn(result.value.fields,key));
    }
    assert.doesNotMatch(summarizeJobScope(result.value),/privat[\w]* Helfer|Trageperson/i);
    if(clearanceServices.includes(service)){
      assert.ok(!defs.find(def=>def.key==='wasteRoute').options.some(([value])=>value==='self'));
      scope.fields.wasteRoute='self';
      assert.equal(validateJobScope(scope,service).value.fields.wasteRoute,'');
    }
  }
});
test('item counts and special handling details are bounded and invalid structured inputs are rejected',()=>{
  const scope=exampleJobScope();const row={type:'bulky',quantity:'1',name:'Massivholzschrank',size:'180 x 80 x 45',weight:'unbekannt'};
  scope.fields.items=JSON.stringify([row]);assert.equal(validateJobScope(scope,scope.service).ok,true);
  for(const changes of [{type:'unlisted'},{quantity:'0'},{weight:'viel'},{size:'ohne Angabe'},{unknown:'value'}]){
    scope.fields.items=JSON.stringify([{...row,...changes}]);assert.ok(validateJobScope(scope,scope.service).errors.items);
  }
  scope.fields.items='{}';assert.ok(validateJobScope(scope,scope.service).errors.items);
  assert.equal(validateJobScope({...scope,service:'entruempelung'},'umzug').ok,false);
  scope.fields.offeredPrice='42';assert.ok(validateJobScope(scope,scope.service).errors.scope);
});
test('all services accept an empty scope and show only the project details actually entered',()=>{
  for(const service of [...movingServices,...clearanceServices]){
    const empty={version:1,service,fields:{}};
    assert.ok(validateJobScope(empty,service).ok);
    assert.equal(summarizeJobScope(empty),'');
    const items=JSON.stringify([{name:'Schrank'}, {}, {quantity:'2'}, {type:'bulky'}]);
    const partial={...empty,fields:{items,fromFloor:'2',fromLift:'none'}};
    const result=validateJobScope(partial,service);
    assert.ok(result.ok,JSON.stringify(result.errors));
    assert.equal(readItems(result.value.fields.items).length,3);
    const text=summarizeJobScope(result.value);
    assert.match(text,/Schrank/);assert.match(text,/Anzahl 2/);assert.match(text,/Kein nutzbarer Aufzug/);
    assert.doesNotMatch(text,/undefined|NaN|Termin und Zeitfenster/);
  }
});
test('partially known rooms and an end date can be submitted by themselves',()=>{
  const service='entruempelung';
  const scope={version:1,service,fields:{extent:'rooms',roomBreakdown:'[{"name":"Keller"},{"area":"6,5"},{"fill":"half"}]',dateMode:'range',dateEnd:'2027-03-05',wasteRoute:'provider'}};
  assert.ok(validateJobScope(scope,service).ok);
  const summary=summarizeJobScope(scope);
  for(const phrase of ['Keller','6,5 m²','Etwa halb voll','Bis 05.03.2027'])assert.ok(summary.includes(phrase),phrase);
  assert.doesNotMatch(summary,/undefined|NaN/);
  for(const rows of [[{area:'0'}],[{fill:'invalid'}],[{extra:'x'}],[{name:5}],Array(31).fill({})]){
    scope.fields.roomBreakdown=JSON.stringify(rows);
    assert.ok(validateJobScope(scope,service).errors.roomBreakdown);
  }
});
test('street requires a house number or a named landmark when unnumbered',()=>{
  const scope=exampleJobScope();
  for(const street of ['Musterweg 2a','Am Stadtpark 12–14','Am Bach, ohne Hausnummer, Tor neben der Brücke','Einfahrt gegenüber Schule, ohne Hausnummer']){
    scope.fields.fromStreet=street;assert.equal(validateJobScope(scope,scope.service).errors.fromStreet,undefined,street);
  }
  for(const street of ['Musterweg','X','Musterweg ohne Hausnummer','12']){
    scope.fields.fromStreet=street;assert.ok(validateJobScope(scope,scope.service).errors.fromStreet,street);
  }
});
