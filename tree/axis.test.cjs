'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {convert}=require('../square/prefix.js');
const {axisAppearance,compact}=require('./display.js');
const project=path.resolve(__dirname,'..');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'covering-axis-'));
const exe=path.join(dir,'probe.exe');
const found=spawnSync('where.exe',['g++'],{encoding:'utf8'});
assert.equal(found.status,0);
const compiler=found.stdout.trim().split(/\r?\n/)[0];
const env={...process.env,PATH:path.dirname(compiler)+path.delimiter+process.env.PATH};
function call(source,args=[]) {
  const result=spawnSync(exe,args,{input:source,encoding:'utf8',env});
  assert.equal(result.status,0,result.stderr);return JSON.parse(result.stdout);
}
function parse(source) {const result=call(source);assert.equal(result.ok,true,result.error);return result;}
function axes(node) {
  if(node.type==='tree')return [node.axis,...node.children.flatMap(axes)];
  if(node.type==='sum')return node.terms.flatMap(axes);
  return [];
}
(async()=>{
  try {
    const build=spawnSync(compiler,['-std=c++20','-O0',path.join(project,'cpp/parser_bridge.cpp'),'-o',exe],{encoding:'utf8',env});
    assert.equal(build.status,0,build.stderr);
    for(const expression of ['2↑_0*2↑','2↑_02@2↑','2^\\uparrow\\_0{}^*{}2^\\uparrow','2↑_0{}^{*}{}2↑','2↑_0[2@2|2]↑']) {
      const doc=parse(expression);
      assert.deepEqual(axes(doc.ast),['2','2@2'],expression);
      assert.equal(doc.normalized,'2↑(*2↑(1))');
      assert.deepEqual(axes(parse(doc.normalized).ast),['2','2@2']);
      const rectangles=await convert('',{baseA:2,baseB:2,recursionDepth:3,ast:doc.ast});
      assert.equal(rectangles.length,9);
      assert.ok(rectangles.every(r=>r.n>=1&&r.m>=1));
      assert.equal(axisAppearance(compact(doc.ast).children[0]).label,'*');
    }
    assert.deepEqual(axes(parse('*2_{10}').ast),['2@2','2@2']);
    assert.deepEqual(axes(parse('2@3_{10}').ast),['2@3','2@3']);
    assert.deepEqual(axes(parse('[left|2]_{10}').ast),['left','left']);
    const other=call('2(1,0)',['rewrite','sub','*2(1,0)']);
    assert.equal(other.ok,true,other.error);
    assert.deepEqual(new Set(axes(other.after)),new Set(['2','2@2']),'different axes must not cancel');
    const same=call('2(1,0)',['rewrite','sub','2(1,0)']);
    assert.equal(same.afterText,'0');
    const starred=call('*2↑',['rewrite','unfold','']);
    assert.equal(starred.ok,true,starred.error);
    assert.deepEqual(axes(starred.after),['2@2','2@2']);
    assert.deepEqual(axes(parse(starred.afterText).ast),['2@2','2@2']);
    for(const expression of ['2@0↑','*2@3↑','{}^*{}','2↑_0*']) assert.equal(call(expression).ok,false,expression);
    await assert.rejects(convert('',{baseA:2,baseB:3,ast:parse('*2↑').ast}));
    console.log('Axis identity: native C++ aliases, round trips, paths, independent algebra, unfolding, and 2 × *2 rectangle conversion passed.');
  } finally {fs.rmSync(exe,{force:true});fs.rmdirSync(dir);}
})().catch(error=>{console.error(error);process.exitCode=1;});
