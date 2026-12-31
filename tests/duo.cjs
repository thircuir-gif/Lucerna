const fs=require('fs'),assert=require('assert');
const src=n=>fs.readFileSync(require('path').join(__dirname,'..','duo',n+'.js'),'utf8');
const js=src('studio');
const {L,LAMPS,full,SL,keep}=Function(src('engine')+'\n'+js.slice(js.indexOf('const LAMPS'),js.indexOf('// ---------- print weight'))+'\nconst ROOT={};'+js.slice(js.indexOf('const $ = s =>'),js.indexOf('const inp ='))+js.slice(js.indexOf('function keep('),js.indexOf('// a third of'))+';return {L,LAMPS,full,SL,keep};')();
console.log(Object.keys(LAMPS), Object.values(LAMPS).map(a=>Object.keys(a).length));
assert.equal(Object.keys(L.BASES).length,10);
const start=full('Lotus Stem', LAMPS['On a porcelain body']['Lotus Stem']);
const fit = q => {
 const f=L.build(q,{cell:.95,print:1});
 return L.standFit(f,L.stand(f,{print:1}));
};
const twist=fit(start);
assert(twist.ok && twist.lugs===3 && twist.heldEach.every(len=>len>0));
assert(Math.abs(twist.neck-.75)<.01 && Math.abs(twist.entry-1)<.01);
assert(Math.abs(fit({...start,bJoint:'seat'}).min-1)<.01);
assert(!fit({...start,bHold:'sunk',bGap:2.5,openD:45}).ok);
for (const style of Object.keys(L.BASES)){
 const q=L.setStyle({...start,bShoulder:3,bWaist:-4,bHeel:5},style);
 const f=L.build(q,{cell:1.3,print:1}), b=L.stand(f,{print:1});
 assert(L.standFit(f,b).ok,style);
 assert(L.standMesh(b,1).positions.every(Number.isFinite),style);
}
let tried=0,bad=0;
for(const [name,p] of Object.entries(Object.assign({},...Object.values(LAMPS)))){
 const current=full(name,p);
 for(let [key] of Object.values(SL).flat()) if(!Number.isFinite(current[key])) {console.log('not numeric',key,current[key]);process.exit(1)}
 for(let mode of ['twist','seat','one']){
    const q=Object.assign(keep(full(name,p)),{base:mode!=='one',bJoint:mode==='one'?'twist':mode});
    assert.equal(q.kind,'table');
    try{
    const cell=.95*Math.max(1,Math.sqrt(q.width*q.height)/330), f=L.build(q,{cell,print:1}), m=L.positive(f), c=L.check(f,m);
    const b=q.base?L.stand(f,{print:1}):null, bm=b&&L.standMesh(b,1), bc=b&&L.standCheck(b,bm), j=b&&L.standFit(f,b);
    tried++;
    if(c.badPct>0||b&&(!j.ok||bc.badPct>0)||!m.positions.every(Number.isFinite)||bm&&!bm.positions.every(Number.isFinite)){console.log('Issue',name,mode,c.badPct,bc?.badPct,j);bad++;}
    }catch(e){console.log('Error',name,mode,e);bad++}
 }
 console.log('Built',name);
}
console.log('Tested',tried,'issues',bad);

assert.equal(tried,87); assert.equal(bad,0);
