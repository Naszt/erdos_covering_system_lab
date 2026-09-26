'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const {model}=require('./construction.js'),{compact}=require('./display.js'),{compute}=require('./construction-layout.js');
(async()=>{
  const kernel=await(await import('./construction-view.mjs')).default();
  const parse=s=>{const g=JSON.parse(kernel.parseConstruction(s));assert.equal(g.ok,true,g.error);return g;};
  const graph=parse(fs.readFileSync(__dirname+'/40.nrec','utf8')),before=JSON.stringify(graph);
  const ast=compact(model(graph).unfolded()),ids=new Set();let ports=0,groups=0;
  function walk(n,parent,grandparent){
    assert.ok(!ids.has(n.id));ids.add(n.id);
    assert.notEqual(n.type,'reference','no folded named subtree');
    assert.equal(n.windowStart,undefined);assert.equal(n.path,undefined);
    if(n.type==='tree') {
      let slot=0;
      for(const c of n.children){assert.equal(c.branchIndex,slot);slot+=c.branchCount||c.count||1;}
      assert.equal(slot,n.arity,'all ordered slots represented');
      if(n.copy && n.branchCount>1)groups++;
    }
    if(n.copyPort){
      ports++;
      assert.ok(n.sourceParent!==null&&n.sourceParent!==undefined);
      if(n.sourceGraphId!==undefined) {
        const sources=n.sourceGraphIds||[n.sourceGraphId];
        sources.forEach((id,i)=>assert.equal(graph.nodes[n.sourceParent].children[n.sourceStart+i],id));
      }
      else {
        assert.ok(parent.copy);
        // Expand every qcm occurrence: each port must point at the exact C++
        // graph input of the corresponding (not just the first) copied fan.
        for(let j=0;j<n.sourceCount;j++) {
          const originalId=graph.nodes[grandparent.graphId].children[parent.branchIndex+j];
          for(let i=0;i<(n.sourceWidth||1);i++)assert.equal(graph.nodes[originalId].children[n.branchIndex+i],
            graph.nodes[n.sourceParent].children[n.sourceStart+n.sourceStep*j+i]);
        }
      }
    }
    (n.children||n.terms||[]).forEach(c=>walk(c,n,parent));
  }
  walk(ast);
  assert.equal(ast.terms.length,27);assert.equal(new Set(ast.terms.map(n=>n.rootPrime)).size,27);
  assert.equal(ast.terms.find(n=>n.rootPrime===3).type,'tree','common finite 3 prefixes are combined');
  assert.equal(ast.terms.find(n=>n.rootPrime===3).arity,3);
  assert.ok(ast.terms.every(n=>!/^\d+\.\d+$/.test(n.rootLabel)));
  assert.deepEqual(ast.terms.map(n=>n.rootPrime),ast.terms.map(n=>n.rootPrime).sort((a,b)=>a-b));
  assert.ok(ports>100);assert.ok(groups>10);assert.ok(ids.size<12000);
  assert.equal(JSON.stringify(graph),before,'display cannot mutate formal input');
  const scene=compute(ast);
  assert.equal(scene.nodes.size,ids.size);assert.equal(scene.roots.length,27);
  assert.ok(scene.roots.find(r=>r.prime===11).width<1400,'11 must fit a normal desktop viewport without tiny scaling');
  for(const n of scene.nodes.values())assert.ok(Number.isFinite(n.baseX)&&Number.isFinite(n.baseY));
  scene.levels.forEach(level=>{
    for(let i=1;i<level.length;i++)assert.ok(scene.nodes.get(level[i]).baseX>scene.nodes.get(level[i-1]).baseX);
  });
  const a=parse('let A=3↑(2↑,3↑(1,2↑));let B=5↑(1,2↑,3↑,0);cover=7↑($A,$B,5↑($B,$A,1,0),0);');
  const reordered=model(a).unfolded().terms[0].children[2];
  assert.equal(reordered.type,'tree');
  assert.deepEqual(reordered.children.slice(0,2).map(c=>c.sourceStart),[1,0]);
  assert.ok(reordered.head.endsWith('c'));
  const joined=model(parse('cover=3(1,0,0)+3(0,1,0);')).unfolded();
  assert.equal(joined.terms.length,1);assert.equal(joined.terms[0].arity,3);
  assert.deepEqual(joined.terms[0].children.map(n=>n.value),[1,1,0]);
  const overlap=model(parse('cover=3(1,0,0)+3(1,0,0);')).unfolded();
  assert.equal(overlap.terms[0].children[0].type,'sum','grouping must not absorb duplicate contributions');
  assert.equal(overlap.terms[0].children[0].terms.length,2);
  console.log(`Construction trees: ${ids.size} nodes, 27 grouped roots; no folded references; every copied port and qcm slot checked against C++.`);
})().catch(e=>{console.error(e);process.exitCode=1;});
