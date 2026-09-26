(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.CoveringTreeDisplay = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const isTerminal = node => ['leaf', 'recursion', 'empty-run', 'reference', 'notation', 'recursive-token'].includes(node.type);
  const superscript=n=>String(n).replace(/\d/g,c=>'⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(c)]);
  function tokenLabel(node) {
    return (node.arity===2?'▲':node.variant==='bare'?'◇':'◆')+((node.power||1)>1?superscript(node.power):'');
  }
  function basicToken(node) {
    if(node.type!=='tree'||!node.recursive||node.copy||node.axis&&node.axis!==String(node.arity))return null;
    const c=node.children;
    const two=node.arity===2&&c.length===2&&c[0].type==='leaf'&&c[0].value===1&&c[1].type==='recursion';
    const three=node.arity===3&&(node.power||1)===1&&c.length===3&&c[0].type==='leaf'&&c[0].value===1&&
      c[1].type==='recursive-token'&&c[1].arity===2&&(c[1].power||1)===1&&c[2].type==='recursion';
    if(!two&&!three)return null;
    const result={...node,type:'recursive-token',original:node,variant:'standard'};delete result.children;
    result.label=tokenLabel(result);result.description=`${node.arity}${(node.power||1)>1?'^'+node.power:''}↑，基本递归叶符号`;
    return result;
  }

  // Display-only compression. Do not normalize, absorb, or mutate the C++ AST.
  // Only adjacent literal zero children of the SAME branch node may be grouped.
  function compact(root) {
    if (root.type === 'sum') {
      const terms=root.terms.map(compact);
      if(root.operator==='·'&&terms.every(n=>isTerminal(n)&&!n.copyPort&&n.type!=='recursion')) {
        const labels=terms.map(n=>n.type==='leaf'?(n.value?'●':'0'):n.label||`×${n.count}`);
        return {...root,type:'notation',terms:undefined,original:root,label:labels.join('·'),description:'原文乘积：'+labels.join('·')};
      }
      if(root.operator==='·'&&terms.length>1&&terms.slice(0,-1).every(n=>n.type==='notation'&&!n.copyPort)&&terms.at(-1).type==='tree') {
        const child=terms.at(-1),factor=terms.slice(0,-1).map(n=>n.label).join('·');
        return {...child,id:root.id,originalProduct:root,head:`${factor}·${child.head||child.arity}`,
          factor,forestRoot:root.forestRoot,rootPrime:root.rootPrime};
      }
      return { ...root, terms };
    }
    if (root.type !== 'tree') return { ...root };
    const children = [];
    for (let i = 0; i < root.children.length;) {
      const child = root.children[i];
      let end = i + 1;
      const isX=n=>n.type==='notation'&&!n.copyPort&&/^x(?: ×\d+)?$/.test(n.label||'');
      if(isX(child)) {
        while(end<root.children.length&&isX(root.children[end]))end++;
        const sources=root.children.slice(i,end),count=sources.reduce((s,n)=>s+(n.branchCount||1),0);
        children.push(count>1?{...child,label:`*${count}`,branchCount:count,xRun:true,sourceNodes:sources,
          description:`连续 ${count} 个 x 分支（此前已覆盖）；不是空分支 0`}:{...child});
        i=end;continue;
      }
      if (child.type === 'leaf' && child.value === 0) {
        while (end < root.children.length && root.children[end].type === 'leaf' && root.children[end].value === 0) end++;
      }
      children.push(end - i > 1 ? {
        id: child.id, type: 'empty-run', count: end - i,
        branchIndex: child.branchIndex ?? i, sourceIds: root.children.slice(i, end).map(node => node.id)
      } : { ...compact(child), branchIndex: child.branchIndex ?? i });
      i = end;
    }
    const result={ ...root, children };
    return basicToken(result)||result;
  }

  function arrowTip(from, to, maximum = 24) {
    const dx = to.x - from.x, dy = to.y - from.y;
    const scale = Math.min(1, maximum / (Math.hypot(dx, dy) || 1));
    return { x: from.x + dx * scale, y: from.y + dy * scale };
  }

  function axisAppearance(node) {
    if(node.primeColor) {
      const appearance=globalThis.CoveringConstruction.appearance(node.arity);
      return {...appearance,label:node.head||appearance.label};
    }
    const axis = node.axis || String(node.arity);
    if (axis === String(node.arity)) return {axis, label:'', color:null, key:'plain'};
    const numbered = axis.match(/@(\d+)$/);
    const label = numbered ? (numbered[1] === '2' ? '*' : `@${numbered[1]}`) : axis;
    const colors = ['#a16e36','#537e68','#81629a','#3a8098'];
    let index = numbered ? (Number(numbered[1])-2)%colors.length : 0;
    if (!numbered) for (const char of axis) index = (index*31 + char.charCodeAt(0))%colors.length;
    return {axis, label, color:colors[index], key:`axis-${index}`};
  }

  function pointSegmentDistance(point, a, b) {
    const dx=b.x-a.x,dy=b.y-a.y;
    const t=Math.max(0,Math.min(1,((point.x-a.x)*dx+(point.y-a.y)*dy)/(dx*dx+dy*dy||1)));
    return Math.hypot(point.x-a.x-t*dx,point.y-a.y-t*dy);
  }

  // A short stub may turn outward when the original direction hugs another
  // branch. Its hit target is moved to the same endpoint; no next-level arrow.
  function clearArrow(from, toward, segments=[], occupied=[]) {
    const preferred=Math.atan2(toward.y-from.y,toward.x-from.x);
    let best=null,bestScore=Infinity;
    for (const length of [24,30]) for(let i=0;i<32;i++) {
      const angle=preferred+i*Math.PI/16;
      const tip={x:from.x+length*Math.cos(angle),y:from.y+length*Math.sin(angle)};
      const middle={x:from.x+(tip.x-from.x)*0.7,y:from.y+(tip.y-from.y)*0.7};
      const turn=Math.min(i,32-i)*Math.PI/16;
      let score=turn*turn*0.6+(length-24)*0.05;
      for(const [a,b] of segments) {
        score+=Math.max(0,9-pointSegmentDistance(tip,a,b))**2;
        score+=Math.max(0,5-pointSegmentDistance(middle,a,b))**2;
      }
      for(const point of occupied) score+=Math.max(0,24-Math.hypot(tip.x-point.x,tip.y-point.y))**2;
      if(score<bestScore) {bestScore=score;best=tip;}
    }
    return best;
  }

  return { compact, isTerminal, arrowTip, clearArrow, axisAppearance, pointSegmentDistance, tokenLabel };
});
