'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {model,appearance}=require('./construction.js');
const {compact}=require('./display.js');
function walk(ast,fn) {fn(ast);(ast.children||ast.terms||[]).forEach(n=>walk(n,fn));}
(async()=>{
  const create=(await import('./construction-view.mjs')).default,kernel=await create();
  const parse=source=>{const g=JSON.parse(kernel.parseConstruction(source));assert.equal(g.ok,true,g.error);return g;};
  const source=fs.readFileSync(__dirname+'/40.paper.branches.candidate.nrec','utf8');
  const graph=parse(source),view=model(graph),before=JSON.stringify(graph);
  assert.equal(graph.labels.length,25);assert.equal(Object.keys(graph.names).length,691);
  assert.ok(graph.nodes.length<2000);assert.ok(view.cost(graph.root)>=1000000);
  assert.match(graph.note,/候选/);
  const overview=view.project(graph.root);
  assert.equal(overview.terms.length,25);assert.ok(overview.terms.every(n=>n.type==='reference'));
  for(const name of graph.labels) {
    const ast=compact(view.project(graph.names[name],{windowStart:null})),ids=new Set();
    walk(ast,n=>{
      assert.ok(!ids.has(n.id),'each displayed occurrence has its own interaction identity');ids.add(n.id);
      if(n.type==='tree') {
        let expected=0;
        n.children.forEach(c=>{assert.equal(c.branchIndex,expected);expected+=c.type==='empty-run'?c.count:c.branchCount||1;});
        assert.equal(expected,n.arity,'all branch slots preserved, including empty runs and recursion');
      }
    });
    assert.ok(ids.size<1500,`${name} default projection is bounded`);
  }
  const parent=graph.names.S416,copies=view.copies(parent);
  const five=[...copies.values()].filter(c=>c.prime===7&&c.count===5);
  assert.equal(five.length,5);assert.deepEqual(five.map(c=>[c.start,c.end]),[[1,6],[7,12],[13,18],[19,24],[25,30]]);
  for(let p=0;p<graph.nodes.length;p++)for(const [i,c]of view.copies(p)) {
    assert.ok(c.end<=i);
    const child=graph.nodes[graph.nodes[p].children[i]];
    assert.deepEqual(c.positions.map(j=>child.children[j]),graph.nodes[p].children.slice(c.start-1,c.end));
  }
  const window=compact(view.project(parent,{windowStart:32}));
  let slots=0;for(const c of window.children) {assert.equal(c.branchIndex,slots);slots+=c.type==='empty-run'?c.count:c.branchCount||1;}
  assert.equal(slots,53);
  assert.ok(window.children.some(n=>n.windowStart===0));
  assert.ok(window.children.some(n=>n.copy));
  const qc=window.children.find(n=>n.copy);
  const expanded=compact(view.project(parent,{windowStart:32,expanded:new Set([qc.path])}));
  assert.equal(expanded.children.find(n=>n.branchIndex===qc.branchIndex).type,'tree');
  assert.equal(JSON.stringify(graph),before,'display never mutates the C++ graph');
  assert.notEqual(appearance(2).color,appearance(3).color);
  const shorthand=parse('list P=[1,2_{0},2_{1},3_{0}]; cover=7↑(@P,qcm(3↑,2,@P));');
  const shorthandView=model(shorthand),shortAst=shorthandView.project(0,{windowStart:null});
  assert.equal(shortAst.children.length,7);
  assert.equal([...shorthandView.copies(0).values()].filter(c=>c.count===2).length,2);
  for(const bad of ['let A=$B;cover=$A;','let A=$A;cover=$A;','cover=3↑(1,1,1);','cover=5↑(@Missing);'])
    assert.equal(JSON.parse(kernel.parseConstruction(bad)).ok,false,bad);
  const paper=parse(fs.readFileSync(__dirname+'/40.nrec','utf8')),paperView=model(paper);
  assert.equal(paper.labels.length,25);assert.equal(Object.keys(paper.names).length,615);
  assert.match(paper.note,/完整覆盖尚未验证/);
  assert.ok(paper.nodes.some(n=>n.kind==='covered'));
  assert.ok(paper.nodes.some(n=>n.kind==='product'));
  const paperBefore=JSON.stringify(paper);
  for(const name of paper.labels) {
    const tree=compact(paperView.project(paper.names[name],{windowStart:null}));
    walk(tree,n=>{
      if(n.graphId!==undefined&&paper.nodes[n.graphId].kind==='covered') {
        assert.equal(n.type,'reference');assert.equal(n.label,'x');
      }
      if(n.type==='tree')assert.equal(n.children.reduce((s,c)=>s+(c.count||c.branchCount||1),0),n.arity);
    });
  }
  const copies25=[...paperView.copies(paper.names.S423).values()].filter(c=>c.radix===25);
  assert.equal(copies25.length,4);
  assert.ok(copies25.every(c=>c.count===4&&c.power===2&&c.prime===5));
  assert.deepEqual(copies25.map(c=>[c.start,c.end]),[[1,2],[3,4],[5,6],[7,8]]);
  const paperWindow=paperView.project(paper.names.S423,{windowStart:16});
  assert.equal(paperWindow.children.filter(c=>c.label==='25↑c').length,4);
  const firstCopy=paperWindow.children.find(c=>c.label==='25↑c');
  const paperExpanded=paperView.project(paper.names.S423,{windowStart:16,expanded:new Set([firstCopy.path])});
  const expanded25=paperExpanded.children.find(c=>c.branchIndex===firstCopy.branchIndex);
  assert.equal(expanded25.head,'5^2');assert.equal(expanded25.arity,5);
  assert.equal(expanded25.children.filter(c=>c.label==='x').length,2,'qcm padding x is not zero');
  assert.equal(JSON.stringify(paper),paperBefore);
  console.log('Construction WASM: both 40 files, x/0 distinction, prime-power qcm, branch slots and immutable projections passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
