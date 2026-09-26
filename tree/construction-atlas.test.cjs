'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs');
const Atlas=require('./construction-atlas.js');
(async()=>{
  const kernel=await (await import('./construction-view.mjs')).default();
  const parse=source=>{const g=JSON.parse(kernel.parseConstruction(source));assert.equal(g.ok,true,g.error);return g;};
  for(const filename of ['40.nrec','40.paper.branches.candidate.nrec']) {
    const graph=parse(fs.readFileSync(__dirname+'/'+filename,'utf8')),before=JSON.stringify(graph);
    const atlas=Atlas.compile(graph),scene=Atlas.layout(atlas),ids=new Set(atlas.records.map(r=>r.id));
    assert.equal(Atlas.validate(atlas),true);
    assert.equal(atlas.main.length,25);
    atlas.records.forEach(r=>atlas.dependencies(r).forEach(id=>assert.ok(ids.has(id),'every printed reference has a printed definition')));
    for(const block of scene.blocks) {
      assert.ok(block.y>=65&&block.y+block.height<=scene.height-34,'no block clipped by page boundary');
      for(const item of block.items)if(item.type==='text') {
        assert.ok(item.x>=0&&item.y<=block.height,'all text stays in block');
      }
    }
    assert.equal(JSON.stringify(graph),before,'notation never mutates the source DAG');
    assert.ok(!Atlas.posterSVG(scene).includes('…'),'no folded subtree placeholders');
    assert.equal(scene.pages.length,Atlas.layout(atlas).pages.length,'deterministic pagination');
    if(filename==='40.nrec') {
      assert.ok(scene.pages.length<=6,'density budget at 10pt body / A3 landscape');
      const parent=atlas.records.find(r=>r.label==='S416');
      const qcm=parent.segments.find(s=>s.type==='copy'&&s.start===16);
      assert.deepEqual([qcm.start,qcm.end,qcm.source,qcm.size,qcm.positions],[16,31,0,1,[2]]);
      assert.deepEqual(Atlas.cellText(qcm,atlas),['5↑c×16','[0:15]→{2}','x:{0:1,3}']);
      const final=atlas.records.find(r=>r.label==='S423').segments.find(s=>s.type==='copy'&&s.start===54);
      assert.equal(final.end,101,'only 48 of the 54 declared copies are used by S423');
      assert.match(Atlas.cellText(final,atlas)[0],/17↑c×48/);
      const changed={...qcm,source:1};
      const broken={...atlas,records:atlas.records.map(r=>r===parent?{...r,segments:r.segments.map(s=>s===qcm?changed:s)}:r)};
      assert.throws(()=>Atlas.validate(broken),/有损/,'wrong qc source fails closed');
      const derived=atlas.records.filter(r=>r.expression?.type==='derive');
      assert.equal(derived.length,4);
      const incorrect={...atlas,records:atlas.records.map(r=>r===derived[0]?{...r,expression:{...r.expression,depth:8}}:r)};
      assert.throws(()=>Atlas.validate(incorrect),/不一致/,'derivation is checked against C++ structure');
    }
  }
  const annotations=parse('let A=3↑(1,2); cover=5↑(x{$A},x{=$A},0,1);');
  const ann=annotations.nodes.filter(n=>n.kind==='covered');
  assert.equal(ann.length,2);assert.deepEqual(ann.map(n=>n.reference),['A','A']);
  assert.deepEqual(ann.map(n=>n.exactCopy),[false,true]);
  const annotationAtlas=Atlas.compile(annotations),printed=Atlas.posterSVG(Atlas.layout(annotationAtlas));
  assert.ok(printed.includes('$A:')&&printed.includes('=$A:'),'name and exact-copy marker are printed');
  for(const source of ['let A=3↑(1,2); let B=drop01($A);cover=$B;',
    'let A=5↑(4,8↑,1,2);let B=shift2(drop01($A));cover=$B;',
    'let A=3↑(x,x);let B=drop01($A);cover=$B;', 'cover=2_{11111}2↑;']) {
    assert.equal(Atlas.validate(Atlas.compile(parse(source))),true);
  }
  console.log('Atlas: both fixtures, closed references, exact qcm slots, derivations, x annotations, immutable graph and page bounds passed.');
})().catch(error=>{console.error(error);process.exitCode=1;});
