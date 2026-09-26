(function(root,factory){const api=factory();if(typeof module==='object'&&module.exports)module.exports=api;else root.NielsenMap=api;})(globalThis,function(){
  'use strict';
  // Hand transcription of the unnumbered diagram on printed p. 664 (PDF p. 25).
  // These edges describe the paper's hole-filling plan, NOT AST child slots.
  const points=[
    ['b0',480,35],['3',270,110],['b1',690,95],['b2',165,165],
    ['11',120,250],['13',205,250],['19',270,250],['23',345,250],['b3',415,230],
    ['47',270,355],['37',345,355],['53',415,355],['59',345,435],['89',345,515],
    ['7',480,190],['b4',885,165],['29',440,285],['31',520,285],['b5',640,345],
    ['71',555,435],['73',630,435],['79',705,435],['83',780,435],
    ['5',755,250],['67',755,355],['b6',955,200],['b7',1025,235],
    ['17',920,335],['2',1095,335],['41',850,435],['43',970,435],['103',1095,435],
    ['97',850,515],['101',850,595],['61',970,515]
  ];
  const edges=[['b0','3'],['b0','b1'],['3','b2'],['b2','11'],['b2','13'],['3','19'],['19','47'],['3','23'],
    ['3','b3'],['b3','37'],['b3','53'],['37','59'],['59','89'],['b1','7'],['b1','b4'],['7','29'],['7','31'],
    ['7','b5'],['b5','71'],['b5','73'],['b5','79'],['b5','83'],['b4','5'],['5','67'],['b4','b6'],
    ['b6','17'],['b6','b7'],['b7','17'],['b7','2'],['17','41'],['17','43'],['17','103'],['41','97'],['97','101'],['43','61']];
  function svg(){const at=new Map(points.map(p=>[p[0],p]));
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="65 0 1100 635" role="img" aria-label="Nielsen 第 664 页填洞路线总图"><rect x="65" width="1100" height="635" fill="white"/>
      <g fill="none" stroke="#9caeb6" stroke-width="1.6">${edges.map(([a,b])=>`<path d="M${at.get(a)[1]},${at.get(a)[2]} L${at.get(b)[1]},${at.get(b)[2]}" data-from="${a}" data-to="${b}"/>`).join('')}</g>
      ${points.filter(p=>!p[0].startsWith('b')).map(([p,x,y])=>`<g data-prime="${p}" tabindex="0" role="button" aria-label="定位素数根 ${p}"><circle cx="${x}" cy="${y}" r="21" fill="white" stroke="#708994" stroke-width="1.2"/><text x="${x}" y="${y+6}" text-anchor="middle" fill="#223c47" font-family="Georgia,serif" font-size="20">${p}</text></g>`).join('')}</svg>`;
  }
  function groups(graph){
    const result=new Map();
    function add(id){const n=graph.nodes[id];if(n.kind==='sum'){n.children.forEach(add);return;}
      let at=n;while(at.kind==='product')at=graph.nodes[at.children[0]];
      const prime=at.prime||0;if(!result.has(prime))result.set(prime,[]);result.get(prime).push(id);
    }
    add(graph.root);return [...result].sort((a,b)=>a[0]-b[0]).map(([prime,roots])=>({prime,roots}));
  }
  return {svg,groups,points,edges};
});
