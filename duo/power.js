// Lucerna Duo. The electrical assembly is serviceable hardware, always drawn
// at finished size and kept separate from the clay positives and mold blocks.
const DuoPower = (() => {
  const mm=n=>n.toFixed(2), pt=(r,a)=>[r*Math.sin(a),r*Math.cos(a)];
  const series={warm:'833.75.170',soft:'833.75.171',neutral:'833.75.172'};
  function reference(p) {
    return ['ledD','ledH','coolerD','coolerH','watts','driverW'].every(k=>p[k]===LUC.powerDefaults[k])
      && series[p.warm] || '';
  }
  function jointText(b,j) {
    if(!b) return 'One porcelain shade. Provide an independent support and check stability.';
    if(b.seat) return 'Lower straight into the '+b.dep+' mm seat. Gravity holds the shade. Minimum side play '+mm(j.min)+' mm.';
    return j.lugs+' tabs · '+mm(j.entry)+' mm at entry · '+mm(j.neck)+' mm at neck · '+mm(j.axial)+
      ' mm axial gap. '+(j.collar>0?'At least '+mm(j.collar)+' mm modeled wall clearance. ':'Possible interference at the inner wall. Stop before assembly. ')+
      (j.collar>0?'Align the slots, lower and turn the shade 45° counterclockwise viewed from above. No stop or detent. Reverse to lift free.':'');
  }
  // Plan views with the cable at the top of the sheet, +Z at the bottom.
  function sheet(r,title,body,caption){
    const W=Math.max(120,Math.ceil(2*r+22)), H=Math.ceil(2*r+43);
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}mm" height="${H}mm" viewBox="0 0 ${W} ${H}" role="img" aria-label="${title}">
      <g fill="#214c3d" font-family="sans-serif" font-size="3.8" text-anchor="middle">
        <text x="${W/2}" y="6">${title}</text>
        <g transform="translate(${W/2} ${r+18})" stroke="#245949" stroke-width=".35" fill="none">
          <path d="M-3 0H3 M0 -3V3"/>${body}
        </g>
        <text x="${W/2}" y="${H-15}" font-size="3.2">${caption}</text>
        <path stroke="#214c3d" stroke-width=".4" d="M6 ${H-8}v3m0 -1.5h50m0 -1.5v3"/>
        <text x="60" y="${H-5}" text-anchor="start" font-size="3">50 mm · Print at 100%</text>
      </g></svg>`;
  }
  function jointSheet(f,b){
    const L=LUC, r=f.P.openD/2, nt=b.seat?[]:L.notches(f.sec);
    const path=fn=>Array.from(f.A,a=>pt(fn(a),a).map(v=>v.toFixed(3)).join(',')).join(' ');
    let shapes='<polygon points="'+path(a=>r+L.lugs(a,nt,r,1.2))+'"/>';
    if(b.seat){
      const contour=R=>Array.from(f.A,(a,i)=>pt(R[i],a).map(mm).join(',')).join(' ');
      const lip=b.T[1+L.seatLip(b.dep).length].r;
      shapes+='<polygon points="'+contour(f.r)+'"/><polygon stroke="#ab5529" stroke-dasharray="1 .6" points="'+contour(lip)+'"/>';
      return sheet(Math.max(...lip,...f.r.subarray(0,f.N)),'Resting seat · fired plan',shapes,
        'Green · shade and opening    /    Copper · seat floor');
    }
    const lug=new Float64Array(f.N);
    b.rows.forEach((y,j)=>{
      if(y>b.H)for(let i=0;i<b.N;i++)lug[i]=Math.max(lug[i],b.r[j*b.N+i]);
    });
    shapes+='<polygon stroke="#ac5525" stroke-dasharray="1 .6" points="'+Array.from(f.A,(a,i)=>pt(lug[i],a).map(mm).join(',')).join(' ')+'"/>';
    for(const [a,label,c] of [[nt[0]-L.TURN,'A','#ac5525'],[nt[0],'B','#245949']]){
      const [x,y]=pt(r+13,a);
      shapes+=`<path stroke="${c}" stroke-width=".7" d="M${pt(r+6,a)} L${pt(r+10,a)}"/><text x="${x}" y="${y+1}" fill="${c}" stroke="none" font-size="4">${label}</text>`;
    }
    return sheet(r+15,'45° joint · top view · fired size',shapes,'A · align over tab     B · seated     Green · trim line');
  }
  const screws=v=>[0,1,2].map(i=>pt(v.boltR,i*2*Math.PI/3));
  function hatchSheet(v){
    const holes=screws(v).map(([x,z])=>`<circle cx="${x}" cy="${z}" r="1.7"/>`).join('');
    return sheet(v.lowest,'Service hatch · prototype · rear up',
      `<circle r="${v.lowest}"/>${holes}`,
      `Ø${2*v.lowest} × ${v.diskT} mm · 3 × Ø3.4 on Ø${2*v.boltR} · captive screws`);
  }
  // Vertical section through the stationary assembly. In the side view the
  // signed horizontal coordinate is Z, so the rear lead runs to the left.
  function elevation(f,b,v) {
    const p=f.P, start=v.deck+v.radiatorY, led=v.deck+v.ledY;
    const origin=Math.ceil(Math.max(v.rear+24,v.lowest+8,p.coolerD/2+8));
    const labels=Math.ceil(Math.max(v.lowest,p.coolerD/2)+14);
    const w=origin+labels+88,h=Math.ceil(led+p.ledH+54);
    const box=(x,y,width,height,color)=>`<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${color}"/>`;
    const y=v.exitY,r=v.bendR;
    const lead=`M0 ${v.under-v.retainer}V${y+r}a${r} ${r} 0 0 0 -${r} -${r}H${-v.rear-18}`;
    const items=[
      [led+p.ledH/2,p.ledD/2,'Trim Ø'+p.ledD+' × '+p.ledH],
      [start+p.coolerH/2,p.coolerD/2,'Carrier Ø'+p.coolerD+' × '+p.coolerH],
      [v.top+p.postH/2,9,'Post Ø18 × '+p.postH],
      [v.top,10,'Deck Ø11 passage · H '+v.top],
      [v.under-v.retainer/2,10,'Retainer · '+v.retainer],
      [v.under-v.retainer-v.plugH/2,5,'Termination · '+v.plugH],
      [y,0,'Rear Ø10 · H '+y+' · bend R'+r],
      [v.diskY+v.diskT/2,v.lowest,'Hatch Ø'+2*v.lowest+' × '+v.diskT]
    ];
    let last=-Infinity;
    const labelsSVG=items.map(([Y,x,label])=>{
      const cy=h-22-Y;
      last=Math.max(cy,last+6);
      return `<path d="M${x} ${cy} L${labels-4} ${last} h4" stroke="#72877f" stroke-width=".25" fill="none"/><text x="${labels+2}" y="${last+1}">${label}</text>`;
    }).join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}">
      <g font-family="sans-serif" font-size="3.5" fill="#214c3d">
      <text x="6" y="7">24 V DC · side view · rear to left · prototype allowances in mm</text>
      <text x="6" y="13">Fixed hardware only · confirm on the fired ${b?'base':'plinth'} · supply outside lamp</text>
      <g transform="translate(${origin} 0)">
        <g transform="translate(0 ${h-22}) scale(1 -1)">
          <path d="M${-origin+6} 0H${labels-6} M0 0V${led+p.ledH+5}" stroke="#789988" stroke-width=".3" stroke-dasharray="2 1"/>
          ${box(-v.lowest,v.diskY,2*v.lowest,v.diskT,'#275d54')}
          ${box(-10,v.under-v.retainer,20,v.retainer,'#275d54')}
          ${box(-5,v.under-v.retainer-v.plugH,10,v.plugH,'#36443e')}
          ${box(-5.2,v.under,10.4,v.top-v.under,'#a3aaa5')}
          ${box(-9,v.top,18,p.postH,'#275d54')}
          ${box(-p.coolerD/2,start,p.coolerD,p.coolerH,'#b87143')}
          ${box(-p.ledD/2,led,p.ledD,p.ledH,'#dfb782')}
          ${box(-v.rear-1,y-5,v.entryLength,10,'#275d54')}
          ${box(-v.rear+v.entryLength,y-4,v.gripLength,8,'#36443e')}
          <path d="${lead}" fill="none" stroke="#b87143" stroke-width="${p.leadD}"/>
        </g>${labelsSVG}
      </g>
      <path d="M6 ${h-9}v3m0 -1.5h50m0 -1.5v3" fill="none" stroke="#214c3d" stroke-width=".4"/>
      <text x="60" y="${h-6}">50 mm · Print at 100%</text></g></svg>`;
  }
  function notes(f,b,q,ceramic){
    const p=f.P,v=q.power,k=1/(1-p.shrink/100),ref=reference(p);
    const fields=[
      'LUCERNA DUO   /   '+p.name+'   /   '+p.res+'   /   seed '+p.seed,
      ceramic?'CERAMIC STUDY ONLY · No electrical assembly included.':'FIT STUDY · Prototype only. Test with a fired pair and actual hardware before production.',
      'Fired shade '+p.height+' mm · wall '+p.wall+' mm · bottom opening Ø'+p.openD+' mm.',
      'Print masters and mold STLs in mm, Z up. Shrinkage '+p.shrink+'% applied once (×'+k.toFixed(4)+'). Print at 100%. The solid positive represents the exterior. Allow about '+mm(p.wall*k)+' mm green shade wall.',
      '\nCASTING',
      'Shade · '+f.sec.length+' side parts. Invert, fill and drain through the bottom spare ('+p.spareH+' mm print). Trim at the step while leather hard. Preserve the slots on a twist shade. Clean parting marks and soften sharp edges without reducing engagement.',
      p.openT?'Trim the top cap at the step.':'',
      p.op!=='none'||p.spots.some(s=>s.type==='hole')?'Open marked decorative cutouts at leather hard.':''
    ];
    if(b) fields.push(
      'Body · '+b.H+' mm fired height, '+p.bWall+' mm fired wall (about '+mm(p.bWall*k)+' mm green). '+b.sec.length+' side pieces plus a cap. Pour and drain through the inverted open foot. Remove the '+p.spareH+' mm print spare at its step. Leave access underneath.',
      'The shallow guides are trim marks. Target Ø'+2*b.hr+' mm at the top and Ø10 mm at the rear, centre 13 mm above the foot, after firing. Gauge the chosen hardware before cutting. Keep both holes separate from the slip inlet.',
      'Remove the cap axially first, then withdraw the sides radially. Check vents, keys, straps and backing with the mold maker.',
      b.seat?'Protect the thin lip during release.':'Nearly horizontal lug undersides and deck can drag. Inspect flash and chipping on a short test collar. If it scuffs, trial a separate shoulder ring or the seat.',
      '\nFIRED JOINT · nominal radial play '+p.bGap+' mm · combined fit allowance '+v.margin+' mm',
      jointText(b,v.joint),
      b.seat?'Check for rocking on the whole seat.':'Use the removable plan to mark A and B on tape. Track the same slot from A to B. Test accidental reverse rotation and vertical retention. No permanent marks on the porcelain.',
      'Keep this pair together. Changing resolution may move the parting lines and tabs. Use one slip batch, dry evenly and fire separately on supports. Gauge in several directions after firing. Never force the joint or carry the lamp by the shade.'
    );
    if(ceramic)fields.push(...v.errors);
    else if(!v.dc)fields.push('\nSOCKET STUDY',q.bulb.name+' · '+LUC.HOLDS[p.bHold][0]+' · '+mm(q.clear)+' mm modeled path clearance.',
      'Check the exact lamp, socket, retention, cable protection, electrical insulation and temperatures with a qualified lighting professional.');
    else fields.push(
      '\n24 V DC   /   FIXED LIGHT ASSEMBLY   /   actual mm, no shrinkage',
      (b?'Fixed deck':'Independent Ø'+mm(2*v.plinth)+' × 44 mm plinth with a padded support ring')+' · total assembled height '+v.modelHeight+' mm.',
      'Isolated external SELV constant-voltage supply → matched distributor → keyed lead → 24 V DC LED. Keep all mains equipment outside the lamp.',
      p.watts+' W load ('+Math.round(v.inputA*1000)+' mA) · '+p.driverW+' W supply ('+v.supplyA.toFixed(3)+' A nominal). Verify polarity, ratings, minimum load, dimming and any derating.',
      ref?'Reference for trial · Häfele Loox5 LED 3090 '+ref+' (Ø24 × 14.5 mm), trim 833.89.224. Ø26 × 13 recess and offset Ø8 lead passage in the removable carrier only. Check the manufacturer drawing. External 833.95.008 driver with 833.77.833 distributor.':
        'Custom envelope. Confirm the matched light, trim, supply, distributor and lead before fabrication.',
      'Stationary, anti-rotation Ø18 hollow post × '+p.postH+' high. Carrier Ø'+p.coolerD+' × '+p.coolerH+' including recessed body. Exposed trim allowance Ø'+p.ledD+' × '+p.ledH+'. These are provisional outside dimensions. Verify the back clearance, cable offset and cooling path.',
      'Ø11 deck passage. Use padded washers and independent locking hardware. No threads or concentrated clamp loads in porcelain. Keep the lead and light stationary while removing the shade.',
      'Ø'+p.leadD+' cable · bend radius '+p.bendR+' · rear Ø10 with split bushing, separate '+v.gripLength+' mm internal grip. Allow '+v.retainer+' mm retainer and '+v.plugH+' mm termination clearance. Confirm the actual prewired plug will pass every opening before trimming. Keep the factory lead intact.',
      'Removable Ø'+2*v.lowest+' × 2 hatch, recessed 1 mm, three flush captive screws into a separate bonded ring fitted to the fired foot. Fit a soft isolating pad. Confirm access and pull resistance. Disconnect power before servicing.',
      'Minimum modeled radial entry room '+mm(v.gate)+' mm, path clearance '+mm(q.clear)+' mm, cable height reserve '+mm(v.slack)+' mm. Geometry estimates only.',
      'Use a qualified lighting professional. Check strain relief, insulation, tip resistance, disassembly and stabilized temperatures in the complete lamp under worst use. Furniture accent lighting needs validation in this enclosure. Do not block heat dissipation.',
      ref?'Häfele lists 45 °C maximum ambient. Check the current data sheets.\nhttps://www.hafele.com/INTERSHOP/static/WFS/Haefele-HAC-Site/-/Haefele/en_US/pim/documents/ins-doc-04431954.pdf\nhttps://www.hafele.com/INTERSHOP/static/WFS/Haefele-HAC-Site/-/Haefele/en_US/pim/documents/ins-doc-05260995.pdf':''
    );
    return fields.filter(Boolean).join('\n')+'\n';
  }
  function renderer(T,mesh,metal,black,glass,standM){
    const jade=new T.MeshStandardMaterial({color:0x1c6459,roughness:.58});
    const copper=new T.MeshStandardMaterial({color:0xba6936,metalness:.32,roughness:.45});
    return function(f,q,inside){
      const v=q.power,p=f.P, o=new T.Group();
      o.position.set(f.cx(0),0,f.cz(0));
      const cyl=(r,h,y,mat,x=0,z=0,side=false)=>{
        if(!(r>0&&h>0))return;
        const part=mesh(new T.CylinderGeometry(r,r,h,64),mat,x,y,z);
        if(side)part.rotation.x=Math.PI/2;
        o.add(part);
      };
      const ring=(r,inner,height,y,mat)=>{
        if(!(r>inner&&inner>0))return;
        const s=new T.Shape(), hole=new T.Path();
        s.absarc(0,0,r,0,2*Math.PI,false);
        hole.absarc(0,0,inner,0,2*Math.PI,true);
        s.holes.push(hole);
        const g=new T.ExtrudeGeometry(s,{depth:height,bevelEnabled:false,curveSegments:48});
        g.rotateX(-Math.PI/2);o.add(mesh(g,mat,0,y,0));
      };
      if(!p.base) {
        ring(v.plinth,v.plinth-3,v.deck-3,0,standM);
        ring(v.plinth,5.5,3,v.deck-3,standM);
      }
      // Padded flange, sleeve and retaining nut are independent of the shade.
      cyl(9,p.postH,v.top+p.postH/2,jade);
      cyl(10,1.5,v.top+.75,black);
      cyl(5.2,v.top-v.under,(v.top+v.under)/2,metal);
      cyl(10,v.retainer,v.under-v.retainer/2,jade);
      cyl(5,v.plugH,v.under-v.retainer-v.plugH/2,black);
      cyl(p.coolerD/2,p.coolerH,v.deck+v.radiatorY+p.coolerH/2,copper);
      cyl(p.ledD/2,p.ledH,v.deck+v.ledY+p.ledH/2,glass);
      cyl(v.lowest,v.diskT,v.diskY+v.diskT/2,jade);
      ring(v.lowest+1,v.lowest-9,4,v.diskY+v.diskT,metal);
      for(const [x,z] of screws(v))cyl(2.6,2.1,v.diskY+1,metal,x,z);
      const y=v.exitY,r=v.bendR,back=-v.rear;
      cyl(5,v.entryLength,y,jade,0,back+v.entryLength/2-1,true);
      cyl(4,v.gripLength,y,black,0,back+v.entryLength+v.gripLength/2,true);
      const points=[new T.Vector3(0,v.under-v.retainer,0)];
      for(let i=0;i<=24;i++){
        const a=i*Math.PI/48;
        points.push(new T.Vector3(0,y+r-r*Math.sin(a),r*(Math.cos(a)-1)));
      }
      points.push(new T.Vector3(0,y,back+9),new T.Vector3(0,y,back-9),
        new T.Vector3(0,3,back-45),new T.Vector3(32,3,back-91),new T.Vector3(600,3,back-130));
      const route=new T.CurvePath();
      for(let i=1;i<points.length;i++)route.add(new T.LineCurve3(points[i-1],points[i]));
      o.add(mesh(new T.TubeGeometry(route,480,p.leadD/2,10),inside?copper:black));
      return o;
    };
  }
  function report($,f,b,q,bulb){
    const p=f.P,v=q.power,j=v.joint,ref=reference(p);
    const status=(ok,t)=>'<div class="'+(ok?'ok':'warn')+'">'+t+'</div>';
    const problems=[...v.jointErrors,...v.errors];
    const rows=items=>'<div class="kv">'+items.map(([name,value])=>'<span>'+name+'</span><b>'+value+'</b>').join('')+'</div>';
    $('#fitMsg').innerHTML=status(q.passes,q.passes?'Modeled fit passes · trial required':problems.join(' '))+
      rows([['Straight insertion','Ø'+v.through+' / '+q.open+' mm'],['Path clearance',mm(q.clear)+' mm'],
      ...(v.dc?[['LED load',p.watts+' W · '+Math.round(v.inputA*1000)+' mA'],['Supply capacity',v.supplyA.toFixed(2)+' A'],
      ['Cable height reserve',mm(v.slack)+' mm'],['Bottom hatch','Ø'+2*v.lowest+' mm']]:[['Bulb',bulb[0].split(' · ')[0]]])]);
    $('#dcLabel').textContent=ref?'Loox5 3090 · '+ref+' · trial reference':'Custom LED · verify all dimensions';
    $('#layerNote').textContent=(b?'Fixed keyed post on the porcelain base.':'Separate 44 mm plinth required under the shade.')+
      ' The Ø11 deck passage and Ø10 rear exit carry the lead. Confirm the plug passes both. Fit a split bushing and an independent grip.';
    $('#raiseBase').hidden=!(b&&v.dc&&v.slack<v.margin&&v.minHeight+2<=250);
    $('#raiseBase').textContent='Raise base to '+(v.minHeight+2)+' mm';
    $('#useSeat').hidden=!(b&&!b.seat&&v.jointErrors.length);
    $('#fileStatus').innerHTML=status(q.passes,q.passes?(v.dc?'Includes the 24 V plan and hatch template.':'Socket study · verify actual fittings.'):problems.join(' '));
    $('#ceramicOnly').disabled=!!v.jointErrors.length;
    if(j){
      $('#jointMsg').innerHTML=status(!v.jointErrors.length,v.jointErrors.join(' ')||'Modeled joint · '+mm(j.min)+' mm minimum side play')+
        '<p class="note">'+jointText(b,j)+'</p>';
      if(b.r.subarray(0,b.N).reduce((a,r)=>a+r,0)/b.N/b.total<.15){
        $('#jointMsg').innerHTML+=status(false,'Narrow foot for this height. Widen the base or lower it and test stability.');
      }
      if(b.soft>.8)$('#jointMsg').innerHTML+=status(false,'Mold release changed the base by up to '+mm(b.soft)+' mm.');
      $('#jointPlan').innerHTML=jointSheet(f,b);
    }
    $('#alert').textContent=v.jointErrors.length?'Check the connection in Assembly.':v.errors.length?'Check fit in Power.':'';
    $('#alert').hidden=q.passes;
    $('#moldMsg').innerHTML=status(true,'Shade · '+f.sec.length+' side parts.'+(b?' Base · '+b.sec.length+' sides and a top cap.':''))+
      (f.soft>.8?status(false,'Relief eased by up to '+mm(f.soft)+' mm over '+f.softPct.toFixed(1)+'% of the shade. Try additional mold parts.'):'')+
      '<p class="note">Fill and drain through the bottom spare. Trim at the step. Check release on a trial cast.'+
      (b?' Lift the cap before drawing the sides. '+(b.seat?'Protect the seat lip.':'Test the short collar first. Flat tab undersides can drag or chip.'):'')+'</p>';
  }
  return {renderer,report,jointSheet,hatchSheet,elevation,notes,reference};
})();
