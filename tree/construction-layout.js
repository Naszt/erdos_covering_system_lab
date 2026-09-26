(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.ConstructionLayout=api;})(globalThis,function(){
  'use strict';
  // Tidy contours let shallow leaves occupy otherwise unused space. All roots
  // stay on one canvas; row placement is geometry, never a navigation page.
  function compute(root,{gap=0,levelGap=56,rowWidth=1600,hit=12}={}) {
    const nodes=new Map(),edges=[],sums=[],groups=new Map(),levels=new Map(),roots=[];
    const children=n=>n.terms||n.children||[];
    function measure(n) {
      const kids=children(n),label=n.label||n.head|| (n.type==='empty-run'?`×${n.count}`:'');
      const textWidth=label.length*7;
      const half=Math.max(hit,textWidth/2+2),shape={left:[-half],right:[half],textWidth,offsets:[],children:[]};
      let left=[],right=[];
      for(const child of kids) {
        const c=measure(child);let shift=0;
        for(let d=0;d<c.left.length;d++)if(right[d]!==undefined)shift=Math.max(shift,right[d]+gap-c.left[d]);
        shape.offsets.push(shift);shape.children.push(c);
        for(let d=0;d<c.left.length;d++) {
          left[d]=Math.min(left[d]??Infinity,c.left[d]+shift);
          right[d]=Math.max(right[d]??-Infinity,c.right[d]+shift);
        }
      }
      const center=kids.length?(shape.offsets[0]+shape.offsets.at(-1))/2:0;
      shape.offsets=shape.offsets.map(x=>x-center);
      for(let d=0;d<left.length;d++){shape.left.push(left[d]-center);shape.right.push(right[d]-center);}
      shape.min=Math.min(...shape.left);shape.max=Math.max(...shape.right);return shape;
    }
    let x=0,y=0,row=0,rowHeight=0,width=0,fanGap=levelGap;
    function place(n,shape,baseX,depth,parentId,order,rootId) {
      const kids=children(n),childIds=kids.map(c=>c.id),baseY=y+(depth?fanGap+(depth-1)*levelGap:0);
      const entry={id:n.id,ast:{...n,displayWidth:shape.textWidth},type:n.type,baseX,baseY,depth,parentId,order,childIds,
        rootId,row,minX:baseX+shape.min,maxX:baseX+shape.max,
        firstTerminalId:kids.length?null:n.id,lastTerminalId:kids.length?null:n.id};
      nodes.set(n.id,entry);
      const key=`${row}:${depth}`;
      if(!levels.has(key))levels.set(key,[]);levels.get(key).push(n.id);
      if(kids.length) {
        groups.set(n.id,childIds);
        kids.forEach((child,i)=>place(child,shape.children[i],baseX+shape.offsets[i],depth+1,n.id,i,rootId));
        entry.firstTerminalId=nodes.get(childIds[0]).firstTerminalId;
        entry.lastTerminalId=nodes.get(childIds.at(-1)).lastTerminalId;
        if(n.type==='sum')sums.push({id:n.id,operator:n.operator||'+',termIds:childIds,root:false,separators:[]});
        else childIds.forEach(to=>edges.push({from:n.id,to,recursive:false}));
      }
    }
    for(const tree of root.terms) {
      const shape=measure(tree),w=shape.max-shape.min+72;
      fanGap=levelGap+Math.min(40,Math.max(0,(w-600)/16));
      const h=shape.left.length*levelGap+110+(fanGap-levelGap);
      if(x&&x+w>rowWidth){y+=rowHeight;x=0;row++;rowHeight=0;}
      const baseX=x+36-shape.min;
      place(tree,shape,baseX,0,root.id,roots.length,tree.id);
      roots.push({id:tree.id,prime:tree.rootPrime,x:x+36,y,width:w-72,height:h,row});
      x+=w;rowHeight=Math.max(rowHeight,h);width=Math.max(width,x);
    }
    levels.forEach(ids=>ids.sort((a,b)=>nodes.get(a).baseX-nodes.get(b).baseX));
    nodes.set(root.id,{id:root.id,ast:root,type:'sum',baseX:0,baseY:0,depth:0,parentId:null,childIds:roots.map(r=>r.id)});
    return {rootId:root.id,nodes,edges,sums,groups,levels,roots,width,
      maximumDepth:Math.max(0,...roots.map(r=>r.height/levelGap)),maximumY:y+rowHeight};
  }
  return {compute};
});
