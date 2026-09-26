(function(root,factory) {
  const api=factory();
  if(typeof module==='object'&&module.exports) module.exports=api;
  else root.CoveringConstruction=api;
})(typeof globalThis!=='undefined'?globalThis:this,function() {
  'use strict';
  const primes=[2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53,59,61,67,71,73,79,83,89,97,101,103];
  function appearance(prime) {
    const i=primes.indexOf(Number(prime));
    const hue=((i<0?Number(prime):i)*137.508+205)%360;
    return {color:`hsl(${hue.toFixed(1)} 44% 39%)`,key:`prime-${prime}`,label:String(prime),axis:String(prime)};
  }
  function model(graph) {
    const names=new Map(),costs=new Map();
    Object.entries(graph.names).forEach(([name,id])=>{
      if(!names.has(id)) names.set(id,[]);
      names.get(id).push(name);
    });
    function cost(id) {
      if(costs.has(id))return costs.get(id);
      const value=Math.min(1000000,1+graph.nodes[id].children.reduce((sum,id)=>sum+cost(id),0));
      costs.set(id,value);return value;
    }
    cost(graph.root);
    // Exact DAG-identity comparison, not visual similarity or numerical value.
    // A qc is recognized only if its nonempty inputs equal an earlier contiguous
    // input range in this parent. Record the actual target positions as well.
    function copies(id) {
      const parent=graph.nodes[id],result=new Map();
      if(!['split','arrow'].includes(parent.kind))return result;
      parent.children.forEach((childId,index)=>{
        const child=graph.nodes[childId];
        if(!['split','arrow'].includes(child.kind))return;
        const positions=[],inputs=[];
        child.children.forEach((v,i)=>{if(!['empty','covered'].includes(graph.nodes[v].kind)){positions.push(i);inputs.push(v);}});
        const padding=child.children.map(v=>['empty','covered'].includes(graph.nodes[v].kind)?String(v):'_').join(',');
        // Single-input high-prime arrows are also genuine qc blocks (e.g. the
        // many 17↑ exits in S423). Keep simple finite paths and 2↑ unabridged.
        if(!inputs.length||inputs.length===1&&(child.kind!=='arrow'||child.prime<=3))return;
        for(let start=0;start+inputs.length<=index;start++) {
          if(inputs.every((v,j)=>v===parent.children[start+j])) {
            result.set(index,{prime:child.prime,radix:child.value||child.prime,power:child.power,padding,recursive:child.kind==='arrow',start:start+1,
              end:start+inputs.length,positions,index,graphId:childId});break;
          }
        }
      });
      let group=0;
      for(let i=0;i<parent.children.length;) {
        const first=result.get(i);if(!first){i++;continue;}
        let end=i+1,last=first;
        while(result.has(end)) {
          const next=result.get(end);
          if(next.prime!==first.prime||next.power!==first.power||next.padding!==first.padding||next.recursive!==first.recursive||next.start!==last.end+1||
            next.end-next.start!==first.end-first.start||String(next.positions)!==String(first.positions))break;
          last=next;end++;
        }
        if(end-i>1) for(let j=i;j<end;j++) Object.assign(result.get(j),{group:`${id}-${group}`,count:end-i});
        group++;i=end;
      }
      return result;
    }
    function project(id,options={}) {
      const detail=options.depth??3,expanded=options.expanded||new Set();
      let serial=0,budget=1500;
      function reference(id,path,extra={}) {
        const n=graph.nodes[id],label=(names.get(id)||[])[0]||`${n.prime||n.value||(n.kind==='sum'?'Σ':n.kind)}${n.kind==='arrow'?'↑':''}…`;
        return {id:`view-${serial++}`,type:'reference',label,graphId:id,path,displayWidth:Math.max(66,label.length*7+18),...extra};
      }
      function visit(id,depth,path,force=false) {
        const node=graph.nodes[id],uid=`view-${serial++}`;
        if(node.kind==='empty'||node.kind==='unit')return {id:uid,type:'leaf',value:node.kind==='unit'?1:0};
        if(node.kind==='covered')return reference(id,path,{label:'x',literal:true,
          description:'x：原文标注此前已覆盖的部分（不是空分支 0，也不是本页面已验证的结论）'});
        if(node.kind==='atom')return reference(id,path,{label:String(node.value),literal:true,
          description:`${node.value}：构造前端的模深度原子，保留原文记号，不表示分叉数`});
        if(node.prime>2000)return reference(id,path,{description:'分叉数超过单节点显示上限 2000；可在源式中查看'});
        if(!force&&!expanded.has(path)&&(depth>=detail||cost(id)>100&&depth>0||budget--<=0))return reference(id,path);
        if(node.kind==='sum'||node.kind==='product')return {id:uid,type:'sum',operator:node.kind==='product'?'·':'+',graphId:id,path,
          terms:node.children.map((v,i)=>visit(v,depth+1,`${path}.${i}`))};
        const qc=options.copies===false?new Map():copies(id);
        const children=node.children.map((v,i)=>{
          const copy=qc.get(i),childPath=`${path}.${i}`;
          if(copy&&!expanded.has(childPath))return reference(v,childPath,{
            label:`${copy.radix}${copy.recursive?'↑':''}c`,copy,displayWidth:68,
            subtitle:copy.start===copy.end?String(copy.start):`${copy.start}–${copy.end}`,qcmGroup:copy.group,
            description:`复制输入第 ${copy.start}–${copy.end} 项到 ${copy.radix}${copy.recursive?'↑':''} 的第 ${copy.positions.join(',')} 支；其余 x/0 保留在原子树中；此项占父节点第 ${i} 支`
          });
          return visit(v,depth+1,childPath);
        });
        const limit=node.kind==='arrow'?node.prime-1:node.prime;
        while(children.length<limit)children.push({id:`view-${serial++}`,type:'leaf',value:0});
        if(node.kind==='arrow')children.push({id:`view-${serial++}`,type:'recursion'});
        return {id:uid,type:'tree',arity:node.prime,axis:String(node.prime),recursive:node.kind==='arrow',
          children:children.map((child,i)=>({...child,branchIndex:i})),primeColor:true,
          head:node.power>1?`${node.prime}^${node.power}`:String(node.prime),graphId:id,path};
      }
      if(id===graph.root&&graph.nodes[id].kind==='sum'&&graph.labels.length>1) {
        return {id:'overview',type:'sum',terms:graph.nodes[id].children.map((v,i)=>expanded.has(`root.${i}`)
          ?visit(v,0,`root.${i}`,true):reference(v,`root.${i}`,{label:graph.labels[i]||`项 ${i+1}`,displayWidth:Math.max(78,(graph.labels[i]||'').length*7+18)}))};
      }
      const ast=visit(id,0,'root',true);
      if(ast.type==='tree'&&ast.arity>24&&options.windowStart!==null) {
        const start=options.windowStart||0,end=Math.min(ast.arity,start+16),all=ast.children;
        const hidden=(a,b)=>({id:`view-${serial++}`,type:'reference',label:`⋯ ×${b-a}`,
          subtitle:`支 ${a}–${b-1}`,displayWidth:82,branchIndex:a,branchCount:b-a,
          windowStart:Math.floor(a/16)*16,description:`第 ${a}–${b-1} 支已折叠；点击显示`});
        ast.children=[...(start?[hidden(0,start)]:[]),...all.slice(start,end),...(end<all.length?[hidden(end,all.length)]:[])];
      }
      return ast;
    }
    // Construction display: no depth budget, named-reference boxes or windows.
    // Only the documented qc/qcm operation and consecutive padding are abbreviated.
    function unfolded() {
      let serial=0;
      const copyCache=new Map();
      const rootSources=new Map();
      let simpleGroup=false;
      const make=(type,props={})=>({id:`construction-${serial++}`,type,...props});
      const padding=id=>['empty','covered'].includes(graph.nodes[id].kind);
      function visit(id,scopes=[]) {
        const n=graph.nodes[id];
        if(n.kind==='arrow'&&n.prime===3&&!n.children.length)return make('recursive-token',{
          arity:3,power:n.power,variant:'bare',graphId:id,originalGraphId:id,
          label:'◇'+(n.power>1?String(n.power).replace(/\d/g,c=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]):''),
          description:'原文无显式输入的 3↑；与 3↑(1,2↑) 的实心菱形区分'
        });
        if(n.kind==='empty'||n.kind==='unit')return make('leaf',{value:n.kind==='unit'?1:0,graphId:id});
        if(n.kind==='covered'||n.kind==='atom')return make('notation',{
          label:n.kind==='covered'?'x':String(n.value),graphId:id,
          description:n.kind==='covered'?`此前已覆盖的标记 x${n.reference?`，来源 $${n.reference}`:''}；不是空分支`:'原文模深度原子；不是分叉数'
        });
        if(n.kind==='sum'||n.kind==='product')return make('sum',{
          operator:n.kind==='sum'?'+':'·',graphId:id,terms:n.children.map(child=>visit(child,scopes))
        });
        if(!copyCache.has(id))copyCache.set(id,copies(id));
        const cp=simpleGroup?new Map():copyCache.get(id),children=[];
        let mixedCopy=false;
        for(let i=0;i<n.children.length;) {
          // A copied fan need not use a contiguous source slice: Nielsen also
          // reorders earlier inputs or mixes them with newly filled branches.
          // Keep its real fan and only mark the exact copied input sockets.
          let source=null;
          for(let j=scopes.length-1;j>=0&&!source;j--) {
            const index=scopes[j].inputs.indexOf(n.children[i]),up=scopes.length-j;
            if(index>=0)source={parent:scopes[j].id,index,up,label:`↖${up>1?`(${up})`:''}${index}`};
          }
          source=source||rootSources.get(n.children[i]);
          if(!simpleGroup && source && cost(n.children[i])>4 && !padding(n.children[i])) {
            children.push(make('notation',{label:source.label,copyPort:true,
              branchIndex:i,sourceParent:source.parent,sourceStart:source.index,sourceStep:0,sourceCount:1,
              sourceRoot:source.root,sourceUp:source.up,
              sourceGraphId:n.children[i],description:source.root?`复制根 ${source.root} 第 ${source.index} 支；源树也在同一画布中`:
                `向上数 ${source.up} 个分叉节点，复制它的第 ${source.index} 支（从 0 编号）`}));
            mixedCopy=true;i++;continue;
          }
          const c=cp.get(i);
          if(c) {
            let end=i+1;
            if(c.group)while(cp.get(end)?.group===c.group)end++;
            const m=end-i,k=c.positions.length,source=graph.nodes[n.children[i]];
            const ports=source.children.map((v,j)=>{
              const index=c.positions.indexOf(j);
              return {...(index<0?visit(v):make('notation',{
                label:`↖${c.start-1+index}${m>1?`+${k}j`:''}`,copyPort:true,
                sourceParent:id,sourceStart:c.start-1+index,sourceStep:k,sourceCount:m,
                description:`复制外层父节点的第 ${c.start-1+index}${m>1?` + ${k}j 支，j=0…${m-1}`:' 支'}（从 0 编号）`
              })),branchIndex:j};
            });
            const child=branch(source,n.children[i],ports);
            Object.assign(child,{branchIndex:i,branchCount:m,copy:c,
              head:`${child.head}c${m>1?` ×${m}`:''}`,
              description:`${m>1?'qcm':'qc'}：占父节点第 ${i}–${end-1} 支；${m>1?`j=0…${m-1}；`:''}每个输入口的 ↖ 编号指向外层父节点的输入，不是折叠子式。`});
            children.push(child);i=end;continue;
          }
          let end=i+1;
          if(padding(n.children[i]))while(end<n.children.length&&n.children[end]===n.children[i])end++;
          const child=visit(n.children[i],[...scopes,{id,inputs:n.children.slice(0,i)}]);child.branchIndex=i;
          if(end-i>1) {
            child.branchCount=end-i;
            if(child.type==='leaf'){child.type='empty-run';child.count=end-i;}
            else child.label=`x ×${end-i}`;
          }
          children.push(child);i=end;
        }
        const result=branch(n,id,children);
        if(mixedCopy)result.head+='c';
        return result;
      }
      function branch(n,id,children) {
        const limit=n.kind==='arrow'?n.prime-1:n.prime;
        if(n.children.length<limit)children.push(limit-n.children.length===1?make('leaf',{value:0,branchIndex:n.children.length}):
          make('empty-run',{count:limit-n.children.length,branchIndex:n.children.length}));
        if(n.kind==='arrow')children.push(make('recursion',{branchIndex:n.prime-1}));
        const compact=[];
        for(let i=0;i<children.length;) {
          const a=children[i];let end=i+1;
          if(a.copyPort)while(end<children.length) {
            const b=children[end];
            if(!b.copyPort||b.sourceParent!==a.sourceParent||b.sourceRoot!==a.sourceRoot||b.sourceUp!==a.sourceUp||
              b.sourceStep!==a.sourceStep||b.sourceCount!==a.sourceCount||b.sourceStart!==a.sourceStart+end-i||
              b.branchIndex!==a.branchIndex+end-i)break;
            end++;
          }
          if(end-i>1) {
            const prefix=a.sourceRoot?`${a.sourceRoot}:`:`↖${a.sourceUp>1?`(${a.sourceUp})`:''}`;
            compact.push({...a,branchCount:end-i,sourceWidth:end-i,
              sourceGraphIds:children.slice(i,end).map(c=>c.sourceGraphId),
              label:`${prefix}${a.sourceStart}…${a.sourceStart+end-i-1}${a.sourceCount>1?`+${a.sourceStep}j`:''}`,
              description:`连续 ${end-i} 个复制输入口：${a.description}，以及其后连续 ${end-i-1} 支；顺序不变`});
          } else compact.push(a);
          i=end;
        }
        return make('tree',{graphId:id,arity:n.prime,axis:String(n.prime),primeColor:true,
          head:n.power>1?`${n.prime}^${n.power}`:String(n.prime),power:n.power,fixed:n.fixed,
          recursive:n.kind==='arrow',children:compact});
      }
      function prime(id) {
        const n=graph.nodes[id];
        if(n.prime)return n.prime;
        for(const child of n.children){const p=prime(child);if(p)return p;}
        return 0;
      }
      const roots=[];
      function flatten(id) {
        if(graph.nodes[id].kind==='sum')graph.nodes[id].children.forEach(flatten);
        else roots.push({id,prime:prime(id)});
      }
      flatten(graph.root);
      roots.sort((a,b)=>a.prime-b.prime);
      const totals=new Map();roots.forEach(r=>totals.set(r.prime,(totals.get(r.prime)||0)+1));
      const terms=roots.map(({id,prime})=>{
        simpleGroup=totals.get(prime)>1;
        const label=String(prime);
        const tree={...visit(id),rootPrime:prime,rootLabel:label,forestRoot:true};
        // Cross-root qc names only actual, already displayed root input sockets.
        // Never abbreviate an arbitrary named definition or invent an AST edge.
        const n=graph.nodes[id];
        if(['split','arrow'].includes(n.kind)) {
          tree.head=label+(tree.head.endsWith('c')?'c':'');
          if(n.power>1)tree.head+=` [${n.prime}^${n.power}]`;
          if(!simpleGroup)n.children.forEach((child,index)=>{
            if(!rootSources.has(child))rootSources.set(child,{parent:id,index,root:label,label:`${label}:${index}`});
          });
        }
        return tree;
      });
      // Distribute only common finite prefixes. No absorption, no changes to
      // arrow powers, x obligations, or the original C++ graph.
      function merge(items) {
        if(items.length===1)return items[0];
        const a=items[0];
        if(items.every(n=>n.type==='tree'&&!n.recursive&&n.arity===a.arity&&n.power===a.power&&n.fixed===a.fixed)) {
          const slots=items.map(n=>n.children.flatMap(c=>c.type==='empty-run'?
            Array.from({length:c.count},(_,i)=>make('leaf',{value:0,branchIndex:c.branchIndex+i})): [c]));
          return {...a,graphIds:items.map(n=>n.graphId),children:Array.from({length:a.arity},(_,i)=>{
            const nonzero=slots.map(s=>s[i]).filter(n=>!(n.type==='leaf'&&n.value===0));
            return {...(nonzero.length?merge(nonzero):make('leaf',{value:0})),branchIndex:i};
          })};
        }
        return make('sum',{operator:'+',terms:items.map(n=>({...n,forestRoot:false})),grouped:true});
      }
      const grouped=[...totals.keys()].map(prime=>({
        ...merge(terms.filter(n=>n.rootPrime===prime)),rootPrime:prime,rootLabel:String(prime),forestRoot:true
      }));
      return make('sum',{forest:true,terms:grouped});
    }
    return {graph,names,cost,copies,project,unfolded,appearance};
  }
  return {model,appearance};
});
