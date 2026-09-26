'use strict';
const assert = require('node:assert/strict');
const { compact, isTerminal, arrowTip } = require('./display.js');
let sequence = 0;
const leaf = value => ({id: `n${sequence++}`, type: 'leaf', value});
const tree = (...children) => ({id: `n${sequence++}`, type: 'tree', arity: children.length, children});
const recur = () => ({id: `n${sequence++}`, type: 'recursion'});
function freeze(node) {
  Object.values(node).forEach(value => {if(value && typeof value === 'object') freeze(value);});
  return Object.freeze(node);
}
function signatures(node) {
  if(node.type === 'empty-run') return Array(node.count).fill('0');
  if(node.type === 'leaf') return [String(node.value)];
  if(node.type === 'recursion') return ['↑'];
  return [JSON.stringify((node.children || node.terms).flatMap(signatures))];
}
const root = freeze(tree(leaf(0), leaf(0), leaf(1), leaf(0), leaf(0), leaf(0), tree(leaf(0), leaf(1)), recur()));
const view = compact(root);
assert.deepEqual(view.children.map(n => n.type), ['empty-run','leaf','empty-run','tree','recursion']);
assert.deepEqual(view.children.map(n => n.branchIndex), [0,2,3,6,7]);
assert.equal(view.children[0].count, 2);
assert.equal(view.children[2].count, 3);
assert.deepEqual(view.children[2].sourceIds, root.children.slice(3,6).map(n=>n.id));
assert.deepEqual(signatures(root), signatures(view));
assert.equal(root.children.length, 8);
assert.equal(view.arity, 8);
assert.equal(compact(tree(leaf(0), leaf(1), leaf(0))).children.length, 3);
const sum = {id: 'sum', type: 'sum', terms: [leaf(0), leaf(0)]};
assert.equal(compact(sum).terms.length, 2, 'addition is not an empty branch run');
const recursive = freeze({...tree(leaf(0),leaf(0),leaf(1),recur()), recursive:true, recursivePathChild:3});
const reduced = compact(recursive);
assert.equal(reduced.children.at(-1).branchIndex, reduced.recursivePathChild);
const wide = tree(...Array.from({length:113},()=>leaf(0)));
assert.equal(compact(wide).children[0].count, 113);
assert.ok(isTerminal(compact(wide).children[0]));
for(const to of [{x:0,y:56},{x:100,y:56},{x:-12,y:100},{x:0,y:0}]) {
  const tip = arrowTip({x:0,y:0},to);
  assert.ok(Math.hypot(tip.x,tip.y) <= 24.000001);
  assert.ok(Number.isFinite(tip.x) && Number.isFinite(tip.y));
}
console.log('Tree display: zero runs, branch order, recursion indices, immutable AST and short arrows passed.');
const {clearArrow,pointSegmentDistance,axisAppearance}=require('./display.js');
const origin={x:0,y:0}, branch=[origin,{x:13,y:56}];
const tip=clearArrow(origin,{x:12,y:56},[branch]);
assert.ok(pointSegmentDistance(tip,...branch)>=8,'arrowhead clears the adjacent nearly parallel branch');
const other=clearArrow({x:24,y:0},{x:30,y:56},[branch],[tip,origin]);
assert.ok(Math.hypot(tip.x-other.x,tip.y-other.y)>=24,'nearby arrows have separate click regions');
assert.ok(Math.hypot(tip.x,tip.y)<=30.000001);
assert.equal(axisAppearance({arity:2,axis:'2'}).label,'');
assert.equal(axisAppearance({arity:2,axis:'2@2'}).label,'*');
assert.equal(axisAppearance({arity:2,axis:'2@3'}).label,'@3');
assert.notEqual(axisAppearance({arity:2,axis:'2@2'}).color,axisAppearance({arity:2,axis:'2@3'}).color);
console.log('Arrow avoidance and independent-axis display passed.');
const binary={...tree(leaf(1),recur()),recursive:true,axis:'2'};
const ternary={...tree(leaf(1),binary,recur()),recursive:true,axis:'3'};
assert.equal(compact(binary).label,'▲');
assert.equal(compact(ternary).label,'◆');
assert.equal(compact({...binary,axis:'2@2'}).type,'tree','independent axes must retain their identity');
assert.equal(compact({...binary,power:3}).label,'▲³');
const covered=(reference)=>({id:`n${sequence++}`,type:'notation',label:'x',graphId:reference});
const allX=tree(covered(1),covered(2),covered(2),leaf(0));
const xView=compact(allX);
assert.equal(xView.children[0].label,'*3');
assert.equal(xView.children[0].branchCount,3);
assert.deepEqual(xView.children[0].sourceNodes.map(n=>n.graphId),[1,2,2],'x obligations retained separately');
assert.equal(xView.children[1].value,0,'x is not zero');
assert.equal(compact({...allX,copy:{prime:5}}).children[0].label,'*3','copy fans use the same x compaction');
console.log('Recursive glyphs, independent axes, prime powers and uniform x runs passed.');
