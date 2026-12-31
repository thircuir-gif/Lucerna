if (window.LUX && document.documentElement.dataset.studio === "lucerna-duo") {
;(()=>{

const copy=x=>JSON.parse(JSON.stringify(x));
const waitFor=async test=>{
  const start=Date.now();
  while(!test()){
    if(Date.now()-start>45000)throw Error('The model is still being prepared. Wait for the studio preview, then try again.');
    await new Promise(done=>setTimeout(done,80));
  }
};
function part(name,m,scale=1,opt={}) {
  if(!m)throw Error('This part has not been built.');
  const xyz=m.positions||m.pos||m.P, tri=m.indices||m.idx||m.I;
  if(!xyz?.length||xyz.length%3||!tri?.length||tri.length%3||!(scale>0))throw Error('The current model has no usable triangles.');
  const positions=new Float32Array(xyz.length),indices=new Uint32Array(tri);
  const {x=0,y=0,z=0,a=0,flip=false,matrix}=opt,c=Math.cos(a),s=Math.sin(a);
  for(let i=0;i<xyz.length;i+=3){
    const X=scale*xyz[i],Y=scale*xyz[i+1],Z=scale*xyz[i+2];
    if(matrix){for(let j=0;j<3;j++)positions[i+j]=matrix[4*j]*X+matrix[4*j+1]*Y+matrix[4*j+2]*Z+matrix[4*j+3];}
    else {positions[i]=x+X*c-Y*s;positions[i+1]=y+Y*c+X*s;positions[i+2]=z+(flip?-Z:Z);}
  }
  if(flip)for(let j=0;j<indices.length;j+=3){const k=indices[j+1];indices[j+1]=indices[j+2];indices[j+2]=k;}
  return {name,positions,indices,mmPerUnit:1,up:'z'};
}
function packet(q,parts,note='',name=q.name,shrink=q.shrink){
  if(!parts.length)throw Error('Choose at least one piece before capturing.');
  return {name:name||document.title,settings:copy(q),shrink:Number(shrink)||0,parts,note};
}

const L=LUC;
window.atelierAdapter={
    snapshot(){return copy(window.LUX.P)},
    async capture(){
 const q=copy(window.LUX.P);
 let cell=({std:1.3,fine:.95,ultra:.7}[q.res]||.95)*Math.max(1,Math.sqrt(q.width*q.height)/330),f,b;
 // Stay inside the combined native study limit for unusually wide,
 // stepped shades and tall bases. Studio print resolution is independent.
 for(let tries=0;tries<4;tries++){
   f=L.build(q,{cell}); b=q.base?L.stand(f):null;
   const upper=2*f.N*(2*f.nB+3+(b?b.rows.length+b.T.length:0));
   if(upper<=2400000)break;
   if(tries===3)throw Error('Study exceeds the triangle limit. Reduce the size or the number of steps.');
   cell*=Math.sqrt(upper/2300000)*1.04;
 }

 // Fired table-lamp study, in Lucerna's Y-up coordinates. Keep the sampled
 // outside unchanged. Offsetting decorated vertices along their individual
 // normals makes the inside of tight pleats fold over and cross itself.
 const {N,A,nB,H,rows,r,P:pp}=f, m=L.shade(f), t=pp.wall, last=nB-1;
 const sin=Float64Array.from(A,Math.sin),cos=Float64Array.from(A,Math.cos);
 const y=rows.map(row=>row.h*H), x=rows.map(row=>f.cx(row.h)), z=rows.map(row=>f.cz(row.h));
 const axis=(h,dx=0,dz=0)=>({matrix:[1,0,0,dx,0,0,-1,-dz,0,1,0,h]});
 function surface(maxRows) {
   const positions=new Float32Array((maxRows*N+2)*3), indices=new Uint32Array((maxRows+1)*N*6);
   let V=0,F=0;
   function point(x,y,z){const j=3*V;positions[j]=x;positions[j+1]=y;positions[j+2]=z;return V++}
   function ring(cx,cy,cz,R){
     const start=V;
     for(let i=0;i<N;i++)point(cx+R[i]*sin[i],cy,cz+R[i]*cos[i]);
     return start;
   }
   function face(i,j,k){indices[F++]=i;indices[F++]=j;indices[F++]=k}
   function join(a,b){
     for(let i=0;i<N;i++){const e=(i+1)%N;face(a+i,a+e,b+e);face(a+i,b+e,b+i)}
   }
   function cap(a,cx,cy,cz,up){
     const c=point(cx,cy,cz);
     for(let i=0;i<N;i++){const e=(i+1)%N;up?face(c,a+i,a+e):face(c,a+e,a+i)}
   }
   return {ring,join,cap,mesh:()=>({positions:positions.subarray(0,V*3),indices:indices.subarray(0,F)})};
 }
 const s=surface(2*nB+2), full=pp.openFull&&!b, outer=[], inner=[];
 const wallStart=full?0:t;
 // Use a single pole at a closed crown. The final near-zero radius ring
 // otherwise creates a tiny well down through the top of the lamp.
 for(let j=0;j<nB;j++){
   if(!pp.openT&&j===last)break;
   const a=s.ring(x[j],y[j],z[j],r.subarray(j*N,(j+1)*N));
   if(outer.length)s.join(outer[outer.length-1],a);
   outer.push(a);
 }
 if(!pp.openT)s.cap(outer[outer.length-1],x[last],H,z[last],true);
 // At each height the cavity stays inside the exterior ring. Bound its
 // radius both by the lighting thickness estimate and the envelope of
 // neighbouring cross sections within the requested wall distance.
 const Ri=new Float64Array(N);let firstRadius=null,end=0;
 for(let j=0;j<nB;j++){
   if(y[j]<wallStart || (!pp.openT && y[j]>=H-t))continue;
   for(let i=0;i<N;i++)Ri[i]=r[j*N+i]-m.thick[j*m.nc+i];
   let lo=j,hi=j;
   while(lo>0&&y[j]-y[lo-1]<t)lo--;
   while(hi<last&&y[hi+1]-y[j]<t)hi++;
   // Bound each ray by the first sphere it meets around any nearby
   // outer sample. A radial inset alone gets thin across angled folds.
   const perRad=N/(2*Math.PI);
   for(let a=lo;a<=hi;a++){
     const dx=x[a]-x[j], dz=z[a]-z[j], d2=t*t-(y[j]-y[a])**2;
     for(let i=0;i<N;i++){
       const rr=r[a*N+i], X=rr*sin[i]+dx, Z=rr*cos[i]+dz;
       const rho2=X*X+Z*Z;
       if(rho2<=d2){ Ri[0]=0; break; }
       const centre=dx||dz?Math.atan2(X,Z)*perRad:i;
       const span=Math.asin(Math.sqrt(d2/rho2))*perRad;
       for(let l=Math.ceil(centre-span),end=Math.floor(centre+span);l<=end;l++){
         const k=(l+N)%N, across=X*cos[k]-Z*sin[k];
         Ri[k]=Math.min(Ri[k],X*sin[k]+Z*cos[k]-Math.sqrt(Math.max(0,d2-across*across)));
       }
     }
   }
   if(Ri.some(v=>v<=.05)){
     if(!pp.openT&&y[j]>H*.75)break;
     throw Error('The selected wall is too thick for this opening.');
   }
   if(!inner.length)firstRadius=Ri.slice();
   const a=s.ring(x[j],y[j],z[j],Ri);
   if(inner.length)s.join(a,inner[inner.length-1]);
   inner.push(a);end=j;
 }
 if(!inner.length)throw Error('No room for a cavity. Reduce the wall thickness.');
 const top=inner[inner.length-1];
 if(pp.openT)s.join(outer[outer.length-1],top);
 else s.cap(top,x[end],y[end],z[end],false);
 if(full)s.join(inner[0],outer[0]);
 else{
   // Reproduce the foot ring and the notches visible on the porcelain stand.
   const nt=L.twisted(pp)?L.notches(f.sec):null, R=pp.openD/2;
   const throat=Float64Array.from(A,(a,i)=>Math.min(r[i]-1,firstRadius[i]-.35,R+(nt?L.lugs(a,nt,R,1.2):0)));
   const low=s.ring(x[0],0,z[0],throat), high=s.ring(x[0],t,z[0],throat);
   s.join(low,outer[0]);s.join(high,low);s.join(inner[0],high);
 }
 const parts=[part('Shade',s.mesh(),1,axis(b?b.deck:0))];
 if(b){
   // The preview body is a solid envelope. Join its last ring to one
   // shared centre vertex so the top stays flat and closed.
   const g=L.standRings(b,false), body=surface(g.R.length);
   let prev;
   for(const row of g.R){
     const a=body.ring(0,row.y,0,row.r);
     if(prev===undefined)body.cap(a,0,row.y,0,false);
     else body.join(prev,a);
     prev=a;
   }
   body.cap(prev,0,g.R[g.R.length-1].y,0,true);
   parts.push(part('Porcelain base',body.mesh(),1,axis(0,b.cx,b.cz)));
 }

 const fit=L.fit(f,b,m), power=fit.power;
 const label=power.dc?'24 V DC':'Socket';
 const check=fit.passes?'Modeled fit only. Trial required.':power.jointErrors.concat(power.errors).join(' ');
 return packet(q,parts,label+' · '+check+' Fired study with an estimated shade wall.'+(b?' The base is a solid envelope.':'')+' Decorative light cutouts, wiring and fittings are excluded. Use the studio export for print masters.');

    },
    restore(settings){const q=copy(settings); window.LUX.open(q);
    }
  };
})();
}
