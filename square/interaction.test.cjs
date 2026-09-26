'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const paint = [];
function drawingContext() {
  return new Proxy({fillStyle:'',fillRect(...args){paint.push({fill:this.fillStyle,args});}}, {
    get(target,key) {return key in target ? target[key] : ()=>{};}
  });
}
function element(id) {
  return {id, width:500,height:500,style:{},listeners:{},
    getContext:()=>drawingContext(),
    getBoundingClientRect:()=>({left:0,top:0,width:500,height:500}),
    addEventListener(type,callback){(this.listeners[type] ||= []).push(callback);},
    closest(selector){return selector === '#'+id ? this : null;}
  };
}
const elements = new Map();
const get = id => {if(!elements.has(id)) elements.set(id,element(id)); return elements.get(id);};
const document = Object.assign(element('document'), {
  getElementById:get, querySelector:selector=>selector.startsWith('.scrollbar') ? null : get(selector)
});
const window = element('window');
const context = vm.createContext({document,window,console,
  canAddRectangle:(n,m)=>!context.disabled || n!==0 || m!==0,
  isRectangleDisabled:(n,m)=>Boolean(context.disabled && n===0 && m===0),
  switchTextareaToRectangleMode(){}, updateCount(){}, updateTextareaFromRects(){}, updateCoverage(){},
  performUndo(){},performRedo(){}
});
const run = code => vm.runInContext(code,context);
for(const name of ['core','drawing','matrix','rectangles','events'])
  run(fs.readFileSync(path.join(__dirname,name+'.js'),'utf8'));
run('updateAxisLabels = () => {}; updateMatrixAxisLabels = () => {};');
function emit(target,type,props={}) {
  const event = {target,clientX:200,clientY:200,preventDefault(){},...props};
  (target.listeners[type] || []).forEach(fn=>fn(event));
}
function choose(n,m) {run(`onMatrixClick({clientX:${(n+0.5)*24}*500/(gridSize*CELL_SIZE),clientY:${(m+0.5)*24}*500/(gridSize*CELL_SIZE)})`);}
function clickCanvas(x=200,y=200) {
  emit(get('canvas'),'mousedown',{clientX:x,clientY:y});
  emit(document,'mouseup');
}
assert.equal(run('currentShape'),null);
choose(0,0);
assert.equal(run('currentShape.w'),1);
clickCanvas();
assert.equal(run('rectangles.length'),1);
assert.equal(run('rectangles[0].n + rectangles[0].m + rectangles[0].x + rectangles[0].y'),0);
clickCanvas();
assert.equal(run('rectangles.length'),1,'a second canvas click must not place again');
assert.equal(run('currentShape'),null,'placing clears matrix selection');
choose(0,0);
clickCanvas();
assert.equal(run('rectangles.length'),2,'repeat placement supports duplicate whole rectangles');
assert.equal(run('selectedId'),1,'placing is not overlap cycling');
emit(document,'mousedown',{target:get('blank')});
assert.equal(run('selectedId'),null);
assert.equal(run('currentShape'),null);
clickCanvas();
assert.equal(run('rectangles.length'),2,'blank outside exits placement');
assert.equal(run('selectedId'),1);
clickCanvas();
assert.equal(run('selectedId'),0,'overlap selection cycles');
emit(document,'mousedown',{target:get('del')});
assert.equal(run('selectedId'),0,'delete button preserves selection until click');
emit(get('del'),'click');
assert.equal(run('rectangles.length'),1);
choose(1,0); choose(1,0);
assert.equal(run('currentShape'),null,'clicking same matrix cell cancels');
choose(0,0);
emit(window,'keydown',{key:'Escape'});
assert.equal(run('currentShape'),null);
run('clearAll()');
assert.equal(run('currentShape'),null);
context.disabled = true;
choose(0,0);
assert.equal(run('currentShape'),null,'level restrictions still apply');
context.disabled = false;
run('rectangles = [{id:0,n:0,m:0,x:0,y:0},{id:1,n:1,m:0,x:0,y:0}]; selectedId=null;');
paint.length=0; run('drawAll()');
const normal = JSON.stringify(paint);
assert.equal(paint.length,2,'exactly one uniform fill per source rectangle, no hatch fills');
assert.equal(paint[0].fill,paint[1].fill,'type cannot affect overlap shading');
paint.length=0; run('selectedId=0; drawAll()');
assert.equal(JSON.stringify(paint),normal,'selection cannot alter coverage depth');
run('rectangles=[]; selectedId=null; currentShape=null;');
clickCanvas(450,450);
assert.equal(run('selectedId'),null);
window.devicePixelRatio=2;
run('drawAll(); refreshMatrixGrid();');
assert.equal(get('canvas').width,1000);
assert.equal(get('matrixCanvas').width,432);
choose(1,1);clickCanvas(100,400);
assert.equal(run('rectangles[0].n'),1);
assert.equal(run('rectangles[0].m'),1);
assert.equal(run('currentShape'),null);
assert.equal(run('rectangles[0].x + rectangles[0].y'),0,'high DPI must not change logical click coordinates');
console.log('Rectangle interaction: full (0,0), independent selection, cancellation, overlap cycling, delete, restrictions and depth fill passed.');
