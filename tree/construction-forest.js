(function(root,factory){const api=factory(typeof module==='object'&&module.exports?require('./construction.js'):root.CoveringConstruction);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ConstructionForest=api;})(globalThis,function(Construction){
  'use strict';
  const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  const span=(a,b)=>a===b?String(a):`${a}:${b}`;
  function project(graph,roots){
    const model=Construction.model(graph),nodes=graph.nodes;let serial=0;
    function make(type,props={}){return {uid:serial++,type,children:[],...props};}
    function visit(id){const n=nodes[id];
      if(n.kind==='empty')return make('empty',{graphId:id});
      if(n.kind==='unit')return make('unit',{graphId:id});
      if(n.kind==='covered')return make('covered',{graphId:id,title:n.reference?`x${n.exactCopy?'=':''}{$${n.reference}}`:'x：原文此前已覆盖的标记'});
      if(n.kind==='atom')return make('atom',{graphId:id,label:String(n.value)});
      if(n.kind==='sum'||n.kind==='product')return make('operator',{graphId:id,label:n.kind==='sum'?'+':'·',children:n.children.map(visit)});
      const copy=model.copies(id),children=[];
      for(let i=0;i<n.children.length;){const cp=copy.get(i);
        if(cp){let end=i+1;if(cp.group)while(copy.get(end)?.group===cp.group)end++;
          const child=nodes[n.children[i]],m=end-i,k=cp.positions.length;
          const ports=child.children.map((c,j)=>{
            const pos=cp.positions.indexOf(j);
            return pos<0?visit(c):make('copy-port',{label:m===1?String(cp.start-1+pos):`${cp.start-1+pos}+${k}j`,
              source:cp.start-1+pos,step:k,count:m});
          });
          children.push(branch(child,n.children[i],ports,{start:i,end:end-1,count:m,
            copy:true,source:cp.start-1,sourceEnd:cp.start-1+k*m-1,title:`qc / qcm；复制当前父节点输入 ${span(cp.start-1,cp.start-2+k*m)}，每组 ${k} 项，共 ${m} 组。`}));i=end;
        }else {const c=visit(n.children[i]);c.start=i;c.end=i;children.push(c);i++;}
      }
      return branch(n,id,children);
    }
    function compact(children){const result=[];
      for(let i=0;i<children.length;){let j=i+1;const a=children[i];
        if(['empty','covered'].includes(a.type))while(j<children.length&&children[j].type===a.type&&children[j].graphId===a.graphId)j++;
        if(j-i>1)result.push(make('run',{label:`${a.type==='covered'?'x ':''}×${j-i}`,start:a.start,end:children[j-1].end,
          originalType:a.type,count:j-i,graphId:a.graphId}));else result.push(a);i=j;
      }return result;
    }
    function branch(n,id,children,extra={}){
      children=children.map((c,i)=>({...c,start:c.start??i,end:c.end??i}));
      const limit=n.kind==='arrow'?n.prime-1:n.prime;
      if(n.children.length<limit)children.push(make('run',{label:`×${limit-n.children.length}`,start:n.children.length,end:limit-1,originalType:'empty',count:limit-n.children.length}));
      if(n.kind==='arrow')children.push(make('recursion',{start:n.prime-1,end:n.prime-1}));
      return make('branch',{graphId:id,prime:n.prime,power:n.power,arity:n.prime,recursive:n.kind==='arrow',fixed:n.fixed,
        label:n.power>1?`${n.prime}^${n.power}`:String(n.prime),children:compact(children),...extra});
    }
    const trees=roots.map(visit);return {trees,displayNodes:serial};
  }
  function layout(projection){
    const leafGap=11,level=43;
    function measure(n){n.height=level;
      if(!n.children.length){n.width=Math.max(leafGap,(n.label||'').length*5.5+8);return;}
      n.children.forEach(measure);n.width=Math.max(26,n.children.reduce((s,c)=>s+c.width,0)+Math.max(0,n.children.length-1)*8);
      n.height=level+Math.max(...n.children.map(c=>c.height));
    }
    projection.trees.forEach(measure);let width=40,height=0;
    projection.trees.forEach(t=>{width+=t.width+36;height=Math.max(height,t.height);});
    const positioned=[],edges=[];
    function place(n,left,depth){n.x=left+n.width/2;n.y=55+depth*level;positioned.push(n);
      let at=left;for(const c of n.children){place(c,at,depth+1);edges.push({from:n,to:c});at+=c.width+8;}
    }
    let x=20;projection.trees.forEach(t=>{place(t,x,0);x+=t.width+36;});
    return {width:Math.ceil(width),height:Math.ceil(height+85),nodes:positioned,edges,roots:projection.trees};
  }
  function svg(scene){
    const parts=[];
    for(const {from:a,to:b} of scene.edges){const color=a.type==='branch'?Construction.appearance(a.prime).color:'#5e6c72';
      if(b.type==='recursion'){
        const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy),x=a.x+dx/len*23,y=a.y+dy/len*23;
        parts.push(`<path d="M${a.x},${a.y} L${x},${y}" stroke="${color}" stroke-width="1.8" marker-end="url(#tree-recursion)"/>`);continue;
      }
      parts.push(`<path d="M${a.x},${a.y} L${b.x},${b.y}" stroke="${color}" stroke-width="1"/>`);
      if(a.type==='branch'&&(a.prime>3||b.end>b.start||b.type==='copy-port'))parts.push(`<text x="${b.x}" y="${b.y-10}" text-anchor="middle" font-size="7.5" fill="#73858c">${span(b.start,b.end)}</text>`);
    }
    for(const n of scene.nodes){let body='';
      if(n.type==='unit')body=`<circle cx="${n.x}" cy="${n.y}" r="2.7" fill="#192e38"/>`;
      if(n.type==='branch'){
        const c=Construction.appearance(n.prime).color;
        body=`<text x="${n.x}" y="${n.y-7}" text-anchor="middle" fill="${c}" font-size="10" font-weight="600">${esc(n.label)}${n.copy?'c':''}${n.count>1?' ×'+n.count:''}</text>`;
        if(n.count>1)body+=`<text x="${n.x}" y="${n.y-20}" text-anchor="middle" fill="#6c7e85" font-size="7.5">j=0:${n.count-1}</text>`;
      }
      if(['operator','atom','covered','run'].includes(n.type))body=`<text x="${n.x}" y="${n.y+3}" text-anchor="middle" fill="${n.type==='covered'?'#879298':'#273e49'}" font-size="${n.type==='operator'?13:9}">${esc(n.type==='covered'?'x':n.label)}</text>`;
      if(n.type==='copy-port')body=`<path d="M${n.x},${n.y-3} l3,3 -3,3 -3,-3 Z" fill="none" stroke="#78909b"/><text x="${n.x}" y="${n.y+15}" text-anchor="middle" fill="#56727f" font-size="7.5">${esc(n.label)}</text>`;
      parts.push(`<g data-node="${n.uid}" data-graph-id="${n.graphId??''}"><title>${esc(n.title||n.label||n.type)}</title>${body}</g>`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${scene.width}" height="${scene.height}" viewBox="0 0 ${scene.width} ${scene.height}" role="img" aria-label="完整分叉树，未使用折叠子式" style="font-family:system-ui,sans-serif"><defs><marker id="tree-recursion" viewBox="0 0 6 6" refX="5" refY="3" markerWidth="4" markerHeight="4" orient="auto"><path d="M0,0 L6,3 L0,6" fill="none" stroke="context-stroke" stroke-width="1"/></marker></defs><rect width="100%" height="100%" fill="white"/><g fill="none">${parts.join('')}</g></svg>`;
  }
  return {project,layout,svg};
});
