(function(root,factory) {
  const api=factory(typeof module==='object'&&module.exports?require('./construction.js'):root.CoveringConstruction);
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ConstructionAtlas=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(Construction) {
  'use strict';
  // A printable grammar over the C++ DAG, not another mathematical parser.
  // Every abbreviation has a finite, explicit expansion. No depth or node cap.
  const range=(a,b)=>a===b?String(a):`${a}:${b}`;
  function ranges(values) {
    const out=[];
    for(let i=0;i<values.length;) {let j=i+1;while(j<values.length&&values[j]===values[j-1]+1)j++;
      out.push(range(values[i],values[j-1]));i=j;}
    return out.join(',');
  }
  const head=n=>`${n.power>1?`${n.prime}^${n.power}`:n.prime}${n.kind==='arrow'?'↑':''}${n.fixed?'!':''}`;
  function derivations(graph) {
    const result=new Map();
    // Read only whole, C++-accepted named derivations. This is a display hint,
    // accepted only after structural comparison with the C++ result below.
    function parse(text) {
      const ref=text.trim().match(/^\$([A-Za-z_][A-Za-z_0-9]*)$/);
      if(ref&&Object.hasOwn(graph.names,ref[1]))return {type:'ref',id:graph.names[ref[1]]};
      const call=text.trim().match(/^(drop01|drop2_3|shift2|shift2_3)\((.*)\)$/s);
      if(!call)return null;const input=parse(call[2]);
      return input?{type:'derive',operation:call[1].startsWith('drop')?'D':'R',depth:call[1].endsWith('_3')?3:2,input}:null;
    }
    for(const [name,source] of Object.entries(graph.definitions)) {
      const value=parse(source);
      if(value?.type==='derive') {let base=value;while(base.type==='derive')base=base.input;
        if(base.id!==graph.names[name])result.set(graph.names[name],value);}
    }
    return result;
  }
  function compile(graph) {
    const model=Construction.model(graph),nodes=graph.nodes,order=[],seen=new Set(),uses=new Map(),weight=new Map(),derived=derivations(graph);
    function walk(id) {uses.set(id,(uses.get(id)||0)+1);if(seen.has(id))return;seen.add(id);
      if(derived.has(id)) {let base=derived.get(id);while(base.type==='derive')base=base.input;walk(base.id);}
      nodes[id].children.forEach(walk);order.push(id);}
    walk(graph.root);
    for(const id of order) {
      const n=nodes[id];weight.set(id,['unit','empty','atom'].includes(n.kind)?String(n.value||1).length:
        Math.min(10000,7+n.children.reduce((s,c)=>s+weight.get(c)+1,0)));
    }
    const main=nodes[graph.root].kind==='sum'?nodes[graph.root].children:[graph.root];
    const anchors=new Set(main.flatMap(id=>nodes[id].kind==='sum'?[id,...nodes[id].children]:[id]));
    const mainLabels=new Map(main.map((id,i)=>[id,graph.labels[i]||`S${i+1}`]));
    const chosen=new Set(),inlineSize=new Map();
    for(const id of order) {
      const n=nodes[id];
      let size=['unit','empty','atom'].includes(n.kind)?String(n.value||1).length:
        7+n.children.reduce((s,c)=>s+inlineSize.get(c)+1,0);
      if(n.kind==='split'&&n.fixed)size=5+Math.max(...n.children.map(c=>inlineSize.get(c)));
      if(size>110||uses.get(id)>1&&size>45) {chosen.add(id);size=12;}
      inlineSize.set(id,size);
    }
    main.forEach(id=>chosen.add(id));chosen.add(graph.root);
    for(const [id,e] of derived) {chosen.add(id);let at=e;while(at.type==='derive')at=at.input;chosen.add(at.id);}
    // A named x annotation must point to a definition which is printed too.
    for(const id of order)if(nodes[id].reference)nodes[id].children.forEach(c=>chosen.add(c));
    const labels=new Map();let serial=0;
    for(const id of order)if(chosen.has(id)) {
      const aliases=model.names.get(id)||[];
      labels.set(id,mainLabels.get(id)||aliases.slice().sort((a,b)=>a.length-b.length||a.localeCompare(b))[0]||`T${++serial}`);
    }
    labels.set(graph.root,'COVER');
    const records=new Map(),previous=[];
    function expr(id,defining=-1) {
      if(chosen.has(id)&&id!==defining&&!['unit','empty','atom'].includes(nodes[id].kind))return {type:'ref',id};
      if(derived.has(id))return derived.get(id);
      const n=nodes[id];
      if(n.kind==='split'&&n.fixed) {
        const path=[];let at=id;
        while(nodes[at].kind==='split'&&nodes[at].fixed&&nodes[at].prime===n.prime) {
          const next=nodes[at].children.map((c,i)=>({c,i})).filter(v=>nodes[v.c].kind!=='empty');
          if(next.length!==1)break;
          path.push({id:at,branch:next[0].i});at=next[0].c;
          if(chosen.has(at))break;
        }
        if(path.length)return {type:'path',prime:n.prime,path,tail:expr(at)};
      }
      return {type:'node',id,children:n.children.map(c=>expr(c))};
    }
    function segments(id) {
      const n=nodes[id],children=n.children,copies=model.copies(id),result=[];
      for(let i=0;i<children.length;) {
        // Prefer a long already printed interval over redisplaying its qc's.
        let shared=null;
        for(const old of previous) {
          const list=nodes[old].children;
          for(let a=0;a<list.length;a++) {
            if(list[a]!==children[i])continue;
            let k=0;while(i+k<children.length&&a+k<list.length&&children[i+k]===list[a+k])k++;
            if(k>=5&&(!shared||k>shared.count))shared={id:old,offset:a,count:k};
          }
        }
        if(shared) {result.push({type:'slice',start:i,end:i+shared.count-1,id:shared.id,offset:shared.offset});i+=shared.count;continue;}
        const copy=copies.get(i);
        if(copy) {
          let end=i+1;
          if(copy.group)while(copies.get(end)?.group===copy.group)end++;
          const template=nodes[children[i]],positions=copy.positions;
          const mask=template.children.map((c,k)=>positions.includes(k)?null:expr(c));
          result.push({type:'copy',start:i,end:end-1,source:copy.start-1,
            size:positions.length,positions,mask,template:children[i],ids:children.slice(i,end)});
          i=end;continue;
        }
        // Consecutive equal leaves retain their full multiplicity and indices.
        if(['empty','unit','covered'].includes(nodes[children[i]].kind)) {
          let end=i+1;while(children[end]===children[i]&&!copies.has(end))end++;
          if(end-i>1) {result.push({type:'repeat',start:i,end:end-1,value:expr(children[i])});i=end;continue;}
        }
        // Identical earlier input intervals may be reused; only backward links.
        let best=null;
        for(const old of previous) {
          const list=nodes[old].children;
          for(let a=0;a<list.length;a++) {
            if(list[a]!==children[i])continue;
            let k=0;while(i+k<children.length&&a+k<list.length&&children[i+k]===list[a+k]&&!copies.has(i+k))k++;
            if(k>=4&&(!best||k>best.count))best={id:old,offset:a,count:k};
          }
        }
        if(best) {result.push({type:'slice',start:i,end:i+best.count-1,id:best.id,offset:best.offset});i+=best.count;continue;}
        // A product-map is also an ordered interval, not a merged branch.
        const product=nodes[children[i]];
        if(product.kind==='product'&&product.children.length===2) {
          const factor=product.children[0];let matched=null;
          for(let a=0;a<i;a++) {
            let k=0;
            while(i+k<children.length&&a+k<i&&!copies.has(i+k)) {
              const p=nodes[children[i+k]];
              if(p.kind!=='product'||p.children.length!==2||p.children[0]!==factor||p.children[1]!==children[a+k])break;
              k++;
            }
            if(k>=3&&(!matched||k>matched.count))matched={offset:a,count:k};
          }
          if(matched) {result.push({type:'map',start:i,end:i+matched.count-1,source:matched.offset,
            factor:expr(factor),ids:children.slice(i,i+matched.count)});i+=matched.count;continue;}
        }
        result.push({type:'item',start:i,end:i,value:expr(children[i])});i++;
      }
      return result;
    }
    for(const id of order)if(chosen.has(id)) {
      const n=nodes[id],branch=['split','arrow'].includes(n.kind)&&!n.fixed&&!derived.has(id);
      const record={id,label:labels.get(id),main:main.includes(id),node:n,
        expression:branch?null:expr(id,id),segments:branch?segments(id):null};
      records.set(id,record);
      if(branch&&anchors.has(id))previous.push(id);
    }
    function dependencies(r) {
      const deps=new Set();
      function visit(e) {if(!e)return;if(e.type==='ref'){deps.add(e.id);return;}
        if(e.type==='derive')visit(e.input);else if(e.type==='path')visit(e.tail);else (e.children||[]).forEach(visit);}
      visit(r.expression);
      for(const s of r.segments||[]) {
        if(s.type==='slice')deps.add(s.id);
        if(s.type==='copy')s.mask.forEach(visit);
        visit(s.value);visit(s.factor);
      }
      return deps;
    }
    const keep=new Set();
    function retain(id) {if(keep.has(id))return;keep.add(id);dependencies(records.get(id)).forEach(retain);}
    retain(graph.root);main.forEach(retain);
    const visible=order.filter(id=>keep.has(id)).map(id=>records.get(id));
    const atlas={graph,records:visible,labels,main,dependencies,reachable:seen.size};
    validate(atlas);
    return atlas;
  }
  // Decode the printed grammar and compare every ordered edge. In particular,
  // qcm is m separate children; x masks, fixed paths and prime powers survive.
  function validate(atlas) {
    const nodes=atlas.graph.nodes,byId=new Map(atlas.records.map(r=>[r.id,r])),done=new Set(),active=new Set();
    const pool=[],interned=new Map(),signatures=new Map(),transformed=new Map();
    function intern(n,children) {
      const shape={kind:n.kind,prime:n.prime||0,power:n.power||0,value:n.value||0,fixed:!!n.fixed,
        exactCopy:!!n.exactCopy,boundReference:!!n.boundReference,reference:n.reference||'',children};
      const key=JSON.stringify(shape);if(interned.has(key))return interned.get(key);
      const id=pool.length;pool.push(shape);interned.set(key,id);return id;
    }
    function signature(id) {if(!signatures.has(id))signatures.set(id,intern(nodes[id],nodes[id].children.map(signature)));return signatures.get(id);}
    function transform(id,operation,depth) {
      const key=`${id}/${operation}/${depth}`;if(transformed.has(key))return transformed.get(key);
      const n=pool[id];let answer=id;
      if(n.kind!=='covered') {
        const exponent=n.kind==='unit'?0:n.kind==='atom'&&Number.isInteger(Math.log2(n.value))?Math.log2(n.value):null;
        if(operation==='D'&&exponent!==null&&exponent<depth)answer=intern({kind:'covered'},[id]);
        else if(operation==='D'&&n.kind==='arrow'&&n.prime===2&&n.power>=depth&&n.children.length===1&&pool[n.children[0]].kind==='unit')answer=id;
        else if(operation==='R'&&n.kind==='atom'&&n.value===2**depth)answer=intern({kind:'unit'},[]);
        else if(operation==='R'&&n.kind==='arrow'&&n.value===2**(depth+1)&&n.children.length===1&&pool[n.children[0]].kind==='unit')answer=intern({kind:'atom',value:2},[]);
        else answer=intern(n,n.children.map(c=>transform(c,operation,depth)));
      }
      transformed.set(key,answer);return answer;
    }
    function derive(e) {if(e.type==='ref'){record(e.id);return signature(e.id);}return transform(derive(e.input),e.operation,e.depth);}
    function expression(e) {
      if(e.type==='ref') {record(e.id);return e.id;}
      if(e.type==='path') {
        let tail=expression(e.tail);
        for(const part of e.path.slice().reverse()) {
          const n=nodes[part.id];
          if(!n.fixed||n.prime!==e.prime||n.children[part.branch]!==tail||
            n.children.some((c,i)=>i!==part.branch&&nodes[c].kind!=='empty'))throw Error('路径压缩有损');
          tail=part.id;
        }
        return tail;
      }
      const actual=e.children.map(expression);
      if(String(actual)!==String(nodes[e.id].children))throw Error('子式顺序改变');return e.id;
    }
    function record(id) {
      if(done.has(id))return;if(active.has(id)||!byId.has(id))throw Error(`打印定义缺失或循环: ${id}`);
      active.add(id);const r=byId.get(id),children=[];
      if(r.expression) {
        if(r.expression.type==='derive') {if(derive(r.expression)!==signature(id))throw Error('派生记号与 C++ 结构不一致');}
        else if(expression(r.expression)!==id)throw Error('定义不匹配');
      }
      else for(const s of r.segments) {
        if(s.start!==children.length)throw Error('分支区间不连续');
        const count=s.end-s.start+1;
        if(s.type==='item')children.push(expression(s.value));
        if(s.type==='repeat')children.push(...Array(count).fill(expression(s.value)));
        if(s.type==='slice') {record(s.id);children.push(...nodes[s.id].children.slice(s.offset,s.offset+count));}
        if(s.type==='map') {
          const factor=expression(s.factor);
          s.ids.forEach((child,i)=>{
            if(String(nodes[child].children)!==String([factor,children[s.source+i]]))throw Error('乘积复制有损');
          });children.push(...s.ids);
        }
        if(s.type==='copy') {
          s.ids.forEach((child,j)=>{
            const rebuilt=s.mask.map(e=>e?expression(e):null);
            s.positions.forEach((p,k)=>{rebuilt[p]=children[s.source+j*s.size+k];});
            const t=nodes[s.template],n=nodes[child];
            if(String(rebuilt)!==String(n.children)||['kind','prime','power','value','fixed','exactCopy','boundReference','reference'].some(k=>t[k]!==n[k]))throw Error('qc/qcm 压缩有损');
          });children.push(...s.ids);
        }
        if(children.length!==s.end+1)throw Error('qcm 占位数改变');
      }
      if(r.segments&&String(children)!==String(nodes[id].children))throw Error('分支丢失');
      active.delete(id);done.add(id);
    }
    atlas.records.forEach(r=>record(r.id));return true;
  }
  function expressionText(e,atlas) {
    const nodes=atlas.graph.nodes;
    if(e.type==='derive')return `${e.operation}${e.depth}(${expressionText(e.input,atlas)})`;
    if(e.type==='ref')return `@${atlas.labels.get(e.id)}`;
    if(e.type==='path')return `${e.prime}[${e.path.map(p=>p.branch).join(e.prime>10?',':'')}]${expressionText(e.tail,atlas)}`;
    const n=nodes[e.id],parts=e.children.map(c=>expressionText(c,atlas));
    if(n.kind==='empty')return '0';if(n.kind==='unit')return '●';if(n.kind==='atom')return String(n.value);
    if(n.kind==='covered')return `x${n.boundReference?'!':''}${parts.length?`{${n.exactCopy?'=':''}${n.reference?'$'+n.reference+':':''}${parts.join(',')}}`:''}`;
    if(n.kind==='sum'||n.kind==='product')return `(${parts.join(n.kind==='sum'?' + ':'·')})`;
    return `${head(n)}(${parts.join(',')})`;
  }
  function cellText(s,atlas) {
    const nodes=atlas.graph.nodes,count=s.end-s.start+1;
    if(s.type==='item')return [expressionText(s.value,atlas)];
    if(s.type==='repeat')return [`${expressionText(s.value,atlas)==='0'?'':expressionText(s.value,atlas)+' ' }×${count}`];
    if(s.type==='slice')return [`@${atlas.labels.get(s.id)}[${range(s.offset,s.offset+count-1)}]`];
    if(s.type==='map')return [`${expressionText(s.factor,atlas)}·@[${range(s.source,s.source+count-1)}]`];
    const n=nodes[s.template],line=`${head(n)}c${count>1?`×${count}`:''}`;
    const map=`[${range(s.source,s.source+s.size*count-1)}]→{${ranges(s.positions)}}`;
    const masks=new Map();
    s.mask.forEach((e,i)=>{if(e){const t=expressionText(e,atlas);if(!masks.has(t))masks.set(t,[]);masks.get(t).push(i);}});
    const remainder=Array.from(masks,([value,positions])=>`${value}:{${ranges(positions)}}`).join('; ');
    return [line,map,...(remainder?[remainder]:[])];
  }
  function color(prime) {const p=[2,3,5,7,11,13,17,19,23,29,31,37,41,43,47,53,59,61,67,71,73,79,83,89,97,101,103];
    const h=((p.indexOf(prime)<0?prime:p.indexOf(prime))*137.508+205)%360/60,c=.78*.44,m=.39-c/2;
    const x=c*(1-Math.abs(h%2-1)),rgb=h<1?[c,x,0]:h<2?[x,c,0]:h<3?[0,c,x]:h<4?[0,x,c]:h<5?[x,0,c]:[c,0,x];
    return '#'+rgb.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');}
  function textWidth(text,size=10) {return Array.from(text).reduce((n,c)=>n+(c.charCodeAt(0)>0x2e80?1:.62)*size,0);}
  function wrap(text,width,size=10) {
    const lines=[];let line='';
    // Prefer token boundaries; a very long name remains visible by hard wrap.
    for(const token of text.match(/[^ ,;]+[ ,;]*/g)||['']) {
      if(line&&textWidth(line+token,size)>width){lines.push(line.trimEnd());line='';}
      for(const char of token){if(textWidth(line+char,size)>width){lines.push(line);line='';}line+=char;}
    }
    if(line)lines.push(line.trimEnd());return lines;
  }
  function layout(atlas,options={}) {
    // Each panel is an A3 landscape page in typographic points. The full SVG
    // tiles these same panels, so paper and screen have the identical content.
    const W=1190.55,H=841.89,M=30,gap=24,colW=(W-2*M-gap)/2;
    const pages=[],blocks=[],index=new Map();let page=null,column=0,y=0;
    function text(x,y,value,size=10,fill='#26333a',weight='normal') {return {type:'text',x,y,text:value,size,fill,weight};}
    const line=(x1,y1,x2,y2,stroke='#c9d2d4',width=.6)=>({type:'line',x1,y1,x2,y2,stroke,width});
    const rect=(x,y,width,height,fill)=>({type:'rect',x,y,width,height,fill});
    function newPage() {
      page={width:W,height:H,items:[rect(0,0,W,H,'#ffffff'),text(M,32,options.title||'完整构造图谱',19,'#172d38','bold'),
        text(W-290,31,`${options.sourceName||'C++ 构造输入'} · 结构转录 / 未验证完整覆盖`,10,'#59676e'),line(M,44,W-M,44)]};
      pages.push(page);column=0;y=65;
    }
    function addBlock(block) {
      if(y+block.height>H-34){if(column===0){column=1;y=65;}else newPage();}
      const x=M+column*(colW+gap);block.x=x;block.y=y;block.page=pages.length;
      for(const item of block.items) {
        const p={...item};if(p.type==='line'){p.x1+=x;p.x2+=x;p.y1+=y;p.y2+=y;}
        else {p.x+=x;p.y+=y;}page.items.push(p);
      }
      if(block.id!==undefined&&!index.has(block.id))index.set(block.id,{page:pages.length,column:column+1});
      blocks.push(block);y+=block.height+10;
    }
    function noteBlock(title,lines) {
      const items=[text(0,12,title,12,'#172d38','bold')];let yy=29;
      lines.forEach(s=>wrap(s,colW,10).forEach(t=>{items.push(text(0,yy,t,10));yy+=14;}));
      return {height:yy,items};
    }
    newPage();
    addBlock(noteBlock('读法 / 不折叠、不省略',[
      `COVER 是 ${atlas.main.length} 个顶层项的并。所有 @ 引用的定义均在本图内；编号后的 p↑ 为递归根，p 为有限根。颜色仅辅助辨认，以数字为准。`,
      '横轨上方是从 0 开始的输入下标，下方是子树。a:b 含两端；跨行轨道仍属于同一根。箭头根的递归支为 p-1，不占输入格。',
      '● = 1；×k = k 个连续空支；A ×k = 连续 k 支均为 A。x = 原文“此前已覆盖”标注，绝不是空支或已验证结论。x{A} 保留注解，x{=A} 表示精确复制，x!{A} 表示绑定环境。注解内 $名:A 同时保留原引用名与其定义 A。',
      'p[w]A 把 A 接在固定路径 w 后；p! 为固定位置分叉。裸数与 · 保留原文模深度和乘积。p^e↑ 保留素数幂前缀，不是 p^e 叉。',
      '@D 指完整子树；@D[a:b] 取 D 的输入切片；@[a:b] 指当前根的更早输入。k·@[a:b] 逐项乘 k，仍占 b-a+1 个分支。',
      'q↑c×m 下的 [a:b]→{u:v}：把更早输入 a:b 等分为 m 组，依次复制到各 q↑ 的指定出口；再按第三行填 x/0。父轨的区间标出 m 个独立位置。未列尾部输入补 0。',
      '例：53↑ 的第 16:31 支 = 5↑c×16，[0:15]→{2}，x:{0:1,3}。即 16 棵五叉树各取一个旧输入填出口 2，其余非递归出口为 x。'
      ,'Dk：把末端 2^e (e<k，含 1) 改为 x{原末端}；已有 x、2^e↑(●) (e≥k) 不改。Rk：把裸 2^k 改为 ●、2^(k+1)↑(●) 改为 2，已有 x 的注解不改。其余结构递归保留；对应原文 drop / shift。'
      ,'辅助定义采用横轨的行内写法 p↑{a:b=子树; ...}；若逐项列出则写 p↑(A,B,...)。范围含两端，箭头的最后一支始终递归，未写尾部输入为 0。'
      ,...(atlas.graph.assumptions.length?[`源文件假设：${atlas.graph.assumptions.join(', ')}`]:[])
    ]));
    const ordered=[atlas.records.find(r=>r.id===atlas.graph.root),
      ...atlas.main.map(id=>atlas.records.find(r=>r.id===id)).filter(r=>r&&r.id!==atlas.graph.root),
      ...atlas.records.filter(r=>r.id!==atlas.graph.root&&!atlas.main.includes(r.id))];
    function recordBlocks(r) {
      const n=r.node,title=r.id===atlas.graph.root?'COVER':r.label;
      if(!r.segments||!r.main) {
        const plain=r.segments?.every(s=>s.type==='item');
        const formula=r.expression?expressionText(r.expression,atlas):plain
          ?`${head(n)}(${r.segments.map(s=>cellText(s,atlas)[0]).join(',')})`
          :`${head(n)}{${r.segments.map(s=>{
            const t=cellText(s,atlas);return `${range(s.start,s.end)}=${t[0]}${t.length>1?'('+t.slice(1).join('; ')+')':''}`;
          }).join('; ')}}`;
        const rows=wrap(`${title} = ${formula}`,colW-12,10);
        const chunks=[];
        for(let start=0;start<rows.length;start+=35) {
          const slice=rows.slice(start,start+35),items=[];
          slice.forEach((t,i)=>items.push(text(0,12+i*13,t,10)));
          chunks.push({id:r.id,height:15+(slice.length-1)*13,items});
        }
        return chunks;
      }
      return branchBlocks(r);
    }
    function branchBlocks(r) {
      const n=r.node,title=r.label;
      const rows=[];let cells=[],width=0,maxH=0;
      for(const s of r.segments) {
        const raw=cellText(s,atlas),sizes=raw.map((_,i)=>i?8.5:10);
        const cw=Math.min(colW-6,Math.max(35,...raw.map((t,i)=>textWidth(t,sizes[i])+16)));
        const lines=raw.flatMap((t,i)=>wrap(t,cw-12,sizes[i]).map(v=>({text:v,size:sizes[i],detail:i>0})));
        const ch=19+lines.reduce((h,l)=>h+l.size+3,0);
        if(width+cw>colW&&cells.length){rows.push({cells,height:maxH});cells=[];width=0;maxH=0;}
        cells.push({s,lines,width:cw,x:width});width+=cw;maxH=Math.max(maxH,ch);
      }
      if(cells.length)rows.push({cells,height:maxH});
      if(!rows.length)rows.push({cells:[],height:30});
      const chunks=[];let start=0;
      while(start<rows.length) {
        const items=[text(0,12,`${title}${start?' / 续':''}`,11,'#172d38','bold'),
          text(Math.min(colW-160,textWidth(title,11)+16),12,head(n),12,color(n.prime),'bold')];
        let yy=23,end=start;
        while(end<rows.length&&(yy+rows[end].height<520||end===start)) {
          const row=rows[end],extent=row.cells.reduce((sum,c)=>sum+c.width,0);
          items.push(line(0,yy+11,Math.max(30,extent-8),yy+11,color(n.prime),.85));
          for(const c of row.cells) {
            const xx=c.x+5;
            items.push(text(xx,yy+7,range(c.s.start,c.s.end),8,'#4d626b'));
            items.push(line(xx,yy+11,xx,yy+17,color(n.prime),.85));
            let cy=yy+29;
            for(const l of c.lines) {items.push(text(xx,cy,l.text,l.size,l.detail?'#4d626b':c.s.type==='copy'?color(nodesPrime(c.s,atlas)):'#26333a'));cy+=l.size+3;}
          }
          yy+=row.height+10;end++;
        }
        if(end===rows.length) {
          const missing=(n.kind==='arrow'?n.prime-1:n.prime)-n.children.length;
          let tail=n.kind==='arrow'?`↻ ${n.prime-1}`:'';
          if(missing>0)tail=`${range(n.children.length,(n.kind==='arrow'?n.prime-2:n.prime-1))}: ×${missing}   ${tail}`;
          if(tail){items.push(text(5,yy+7,tail,9,color(n.prime)));yy+=13;}
        }
        chunks.push({id:r.id,height:yy+5,items});start=end;
      }
      return chunks;
    }
    function nodesPrime(s,a){return a.graph.nodes[s.template].prime;}
    ordered.forEach(r=>recordBlocks(r).forEach(addBlock));
    // Printed location index makes shared definitions usable without a screen.
    const locations=ordered.slice().sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true}));
    for(let offset=0;offset<locations.length;offset+=150) {
      const part=locations.slice(offset,offset+150),count=Math.ceil(part.length/3),cw=colW/3;
      const items=[text(0,12,'定位索引 / 页码 + 左 L、右 R',12,'#172d38','bold')];
      part.forEach((r,i)=>{
        const at=index.get(r.id),x=Math.floor(i/count)*cw,yy=30+i%count*12;
        items.push(text(x,yy,r.label,8.8),text(x+cw-30,yy,`${at.page}${at.column===1?'L':'R'}`,8.8,'#526f7b'));
      });
      addBlock({height:34+count*12,items});
    }
    pages.forEach((p,i)=>{
      p.items.push(line(M,H-27,W-M,H-27),text(M,H-13,`${atlas.main.length} 顶层项 · ${atlas.records.length} 定义 · 全部引用已闭合 · 仅压缩表示，未作吸收`,9,'#59676e'),
        text(W-90,H-13,`${i+1} / ${pages.length}`,9));
    });
    return {pages,blocks,index,width:W,height:H,stats:{definitions:atlas.records.length,top:atlas.main.length,reachable:atlas.reachable}};
  }
  const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
  function svgItems(items) {return items.map(p=>p.type==='text'
    ?`<text x="${p.x}" y="${p.y}" font-size="${p.size}" fill="${p.fill}" font-weight="${p.weight}" font-family="'DejaVu Sans Mono','Cascadia Mono','Microsoft YaHei',monospace">${escape(p.text)}</text>`
    :p.type==='line'?`<line x1="${p.x1}" y1="${p.y1}" x2="${p.x2}" y2="${p.y2}" stroke="${p.stroke}" stroke-width="${p.width}"/>`
    :`<rect x="${p.x}" y="${p.y}" width="${p.width}" height="${p.height}" fill="${p.fill}"/>`).join('');}
  function pageSVG(page) {return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${page.width} ${page.height}" width="${page.width}" height="${page.height}" role="img" aria-label="完整构造图谱页面">${svgItems(page.items)}</svg>`;}
  function posterSVG(scene) {
    const columns=Math.ceil(Math.sqrt(scene.pages.length*scene.height/scene.width)),rows=Math.ceil(scene.pages.length/columns),gap=18;
    const width=columns*scene.width+(columns-1)*gap,height=rows*scene.height+(rows-1)*gap;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="完整构造图谱，全部定义同时显示"><rect width="100%" height="100%" fill="#e6ecee"/>${scene.pages.map((p,i)=>`<g transform="translate(${i%columns*(scene.width+gap)} ${Math.floor(i/columns)*(scene.height+gap)})">${svgItems(p.items)}</g>`).join('')}</svg>`;
  }
  return {compile,validate,layout,expressionText,cellText,pageSVG,posterSVG,ranges};
});
