const fs=require('fs'),path=require('path'), d=path.join(__dirname,'../duo')+'/',src=n=>fs.readFileSync(d+n+'.js','utf8'),js=src('studio');
const assert=require('node:assert/strict');
const {L,LAMPS,full,SL,keep,DuoPower,fromSettings}=Function(src('engine')+'\n'+src('power')+'\n'+js.slice(js.indexOf('const LAMPS'),js.indexOf('// ---------- print weight'))+'\nconst ROOT={};'+js.slice(js.indexOf('const $ = s =>'),js.indexOf('const inp ='))+js.slice(js.indexOf('function keep('),js.indexOf('// a third of'))+';const inp=Object.fromEntries(Object.values(SL).flat().map(([k,l,min,max])=>[k,{el:{min,max}}]));'+js.slice(js.indexOf('function fromSettings('),js.indexOf('const last=get('))+';return {L,LAMPS,full,SL,keep,DuoPower,fromSettings};')();
const cases=[];
for(const [name,p] of Object.entries(Object.assign({},...Object.values(LAMPS)))){
 for(let mode of ['twist','seat','one']){
    const q=Object.assign(keep(full(name,p)),{base:mode!=='one',bJoint:mode==='one'?'twist':mode});
    const cell=.95*Math.max(1,Math.sqrt(q.width*q.height)/330), f=L.build(q,{cell,print:1}),b=q.base?L.stand(f,{print:1}):null,F=L.fit(f,b),v=F.power;

    assert.equal(q.powerSystem,'dc24');
    assert.equal(v.dc,true);
    assert.ok(Math.abs(v.inputA-.05)<1e-8);
    assert.equal(v.modelHeight,b?b.total:q.height+44);
    assert.equal(v.through,34);
    assert.ok(v.lowest>0 && v.boltR+1.7<v.lowest);
    assert.ok(Number.isFinite(F.clear));
    if(!F.passes) cases.push(name+'/'+mode);
    const notes=DuoPower.notes(f,b,F,false);
    assert.doesNotMatch(notes,/undefined|NaN|Infinity|E27|8 W,/);
    assert.match(notes,/24 V DC/);
    for (const svg of [DuoPower.hatchSheet(v),DuoPower.elevation(f,b,v),...(b?[DuoPower.jointSheet(f,b)]:[])]){
      assert.doesNotMatch(svg,/undefined|NaN|Infinity/);
      assert.match(svg,/width="[0-9]+mm"/);
    }
    if(name==='Moon on a Slab'&&mode==='seat'){
      assert.equal(v.minHeight,50);
      const fixed=L.fit(L.build({...q,bH:52},{cell,print:1}));
      assert.ok(fixed.passes);assert.equal(fixed.power.slack,2.5);
    }
    if(['Knot Lamp','Draped Rings','Flame Lamp'].includes(name)){
      if(mode==='twist')assert.ok(v.jointErrors.length && v.joint.collar<0);
      else assert.ok(F.passes);
    }
 }
}
console.log('Corrections required',cases);
assert.deepEqual(cases.sort(),['Draped Rings/twist','Flame Lamp/twist','Knot Lamp/twist','Moon on a Slab/seat']);
const p=full('Lotus Stem',LAMPS['On a porcelain body']['Lotus Stem']);
const trial=opts=>L.fit(L.build({...p,...opts},{cell:.95}));
for(const o of [{fitBudget:1},{leadD:5},{coolerD:81},{driverW:1},{bH:30,bJoint:'seat'},{bHold:'sunk'}])assert.ok(!trial(o).passes);
const socket=opts=>trial({powerSystem:'socket',...opts});
assert.ok(!socket({bulb:'g95',openD:66}).passes);
assert.ok(!socket({bulb:'mod',openD:66}).passes);
assert.equal(socket({bulb:'g45',bJoint:'seat',bH:30,bHold:'sunk'}).power.holderBottom,-10);
assert.ok(!socket({bulb:'g45',bJoint:'seat',bH:30,bHold:'sunk'}).passes);
const old={...p,autoBulb:false,bulb:'c35',bHold:'sunk'};
delete old.powerSystem;
const restored=fromSettings(old);
assert.equal(restored.powerSystem,'socket');
assert.equal(restored.socketMount,'sunk');
assert.equal(restored.bulb,'c35');
assert.equal(fromSettings({...p,postH:44}).postH,44);
assert.equal(DuoPower.reference({...p,warm:'soft'}),'833.75.171');
assert.equal(DuoPower.reference({...p,watts:4}),'');
console.log('Passed electrical, fired joint sweep, drawing and restore tests.');
