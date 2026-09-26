(function () {
  'use strict';

  const Syntax = window.CoveringCppParser;
  const TreeDisplay = window.CoveringTreeDisplay;
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const STORAGE_KEY = 'covering-expression-tree-v3';
  const SETTINGS_KEY = 'covering-tree-settings-v3';
  const DEFAULT_SETTINGS = Object.freeze({
    nodeRadius: 4,
    levelGap: 56,
    treeGap: 12,
    sumGap: 36,
    maxNudge: 40,
    verticalFlex: 10,
    elasticity: 60
  });
  const SIDE_PADDING = 44;
  const SUM_HUB_OFFSET = 28;
  const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function loadSettings() {
    try {
      let saved = JSON.parse(localStorage.getItem(SETTINGS_KEY));
      if (!saved) {
        const old = JSON.parse(localStorage.getItem('covering-tree-settings-v2'));
        if (old) saved = { ...old,
          nodeRadius: clamp(Math.round((old.nodeRadius || 12) / 3), 2, 10),
          levelGap: old.levelGap === 92 ? 56 : old.levelGap,
          treeGap: old.treeGap === 18 ? 12 : old.treeGap,
          sumGap: old.sumGap === 54 ? 36 : old.sumGap
        };
      }
      return Object.assign({}, DEFAULT_SETTINGS, saved || {});
    } catch (error) {
      return Object.assign({}, DEFAULT_SETTINGS);
    }
  }

  let settings = loadSettings();

  function hitRadius() {
    return Math.max(12, settings.nodeRadius + 6);
  }

  function orderGap() {
    return hitRadius() * 2;
  }

  function nodeSeparation(leftId,rightId) {
    const width=id=>Math.max(orderGap()-4,layout.nodes.get(id).ast.displayWidth||0);
    return Math.max(orderGap(),(width(leftId)+width(rightId))/2+4);
  }

  function verticalAllowance() {
    return Math.min(settings.verticalFlex, Math.max(0, (settings.levelGap - 28) / 2));
  }

  function physicsSettings() {
    const elasticity = clamp(settings.elasticity / 100, 0, 1);
    return {
      edgeSpring: 0.044 + elasticity * 0.024,
      edgeReaction: 0.008 + elasticity * 0.007,
      rootSpring: 0.12 + elasticity * 0.04,
      dragSpring: 0.28 + elasticity * 0.1,
      restoreSpring: 0.016 - elasticity * 0.006,
      freeDamping: 0.80 + elasticity * 0.1,
      rootDamping: 0.70 + elasticity * 0.07,
      dragDamping: 0.68 + elasticity * 0.07,
      maxSpeed: 14 + elasticity * 8
    };
  }

  const elements = {
    form: document.getElementById('expression-form'),
    input: document.getElementById('expression'),
    message: document.getElementById('parse-message'),
    reset: document.getElementById('reset-layout'),
    settingsToggle: document.getElementById('settings-toggle'),
    settingsPanel: document.getElementById('settings-panel'),
    settingsReset: document.getElementById('settings-reset'),
    viewport: document.getElementById('canvas-viewport'),
    svg: document.getElementById('tree-canvas'),
    proofTimeline: document.getElementById('proof-timeline'),
    proofPrevious: document.getElementById('proof-previous'),
    proofPlay: document.getElementById('proof-play'),
    proofNext: document.getElementById('proof-next'),
    proofRule: document.getElementById('proof-rule'),
    proofEquation: document.getElementById('proof-equation'),
    proofDetailToggle: document.getElementById('proof-detail-toggle'),
    proofDetail: document.getElementById('proof-detail'),
    proofStatus: document.getElementById('proof-status'),
    automaticWorkbench: document.getElementById('automatic-workbench'),
    automaticStrategies: document.getElementById('automatic-strategies'),
    manualWorkbench: document.getElementById('manual-workbench'),
    finiteExit: document.getElementById('finite-exit'),
    summaryPlus: document.getElementById('summary-plus'),
    summarySub: document.getElementById('summary-sub'),
    summaryDistinct: document.getElementById('summary-distinct'),
    summaryFinite: document.getElementById('summary-finite'),
    auditMessage: document.getElementById('audit-message'),
    auditCones: document.getElementById('audit-cones'),
    manualStateLabel: document.getElementById('manual-state-label'),
    manualExpression: document.getElementById('manual-expression'),
    manualTerms: document.getElementById('manual-terms'),
    manualPlus: document.getElementById('manual-plus'),
    manualSub: document.getElementById('manual-sub'),
    manualComplement: document.getElementById('manual-complement'),
    manualUnfold: document.getElementById('manual-unfold'),
    manualSimplify: document.getElementById('manual-simplify'),
    manualUndo: document.getElementById('manual-undo'),
    manualReset: document.getElementById('manual-reset'),
    manualHistory: document.getElementById('manual-history'),
    formalCommand: document.getElementById('formal-command'),
    formalIdField: document.getElementById('formal-id-field'),
    formalId: document.getElementById('formal-id'),
    formalBlockField: document.getElementById('formal-block-field'),
    formalBlock: document.getElementById('formal-block'),
    formalFirstField: document.getElementById('formal-first-field'),
    formalFirstLabel: document.querySelector('#formal-first-field span'),
    formalFirst: document.getElementById('formal-first'),
    formalSecondField: document.getElementById('formal-second-field'),
    formalSecondLabel: document.querySelector('#formal-second-field span'),
    formalSecond: document.getElementById('formal-second'),
    formalThirdField: document.getElementById('formal-third-field'),
    formalThirdLabel: document.querySelector('#formal-third-field span'),
    formalThird: document.getElementById('formal-third'),
    formalInputField: document.getElementById('formal-input-field'),
    formalInput: document.getElementById('formal-input'),
    formalRun: document.getElementById('formal-run'),
    formalCancel: document.getElementById('formal-cancel'),
    formalDownload: document.getElementById('formal-download'),
    formalRunStatus: document.getElementById('formal-run-status'),
    formalOutput: document.getElementById('formal-output')
  };

  let ast = null;
  let layout = null;
  let particles = new Map();
  let offsets = new Map();
  let rootOffset = { x: 0, y: 68 };
  let scene = null;
  let arrowPoints = new Map();
  let drag = null;
  let frame = null;
  let lastFrameTime = null;
  let resizeTimer = null;
  let settingsTimer = null;
  let parseController = null;
  let proofFrames = [];
  let proofIndex = 0;
  let proofTimer = null;
  let formalAnalysis = null;
  let proofTrack = 'plus';
  let workbenchMode = 'auto';
  let manualState = null;
  let formalWorker = null;
  let formalRequestId = 0;
  let formalArtifact = '';
  let construction = null;
  let constructionWorker = null;
  let constructionScale = 1;
  let constructionRootY = new Map();
  let constructionRefresh = null;
  let previousExpression = '';


  function svgElement(name, attributes) {
    const element = document.createElementNS(SVG_NS, name);
    Object.entries(attributes || {}).forEach(([key, value]) => element.setAttribute(key, value));
    return element;
  }

  function clamp(value, minimum, maximum) {
    return Math.max(minimum, Math.min(maximum, value));
  }

  function stableJitter(id) {
    let value = 0;
    for (let index = 0; index < id.length; index += 1) value = (value * 31 + id.charCodeAt(index)) | 0;
    return (Math.abs(value) % 11) - 5;
  }

  function computeLayout(root) {
    root = TreeDisplay.compact(root);
    if(root.forest)return window.ConstructionLayout.compute(root,{
      gap:Math.max(0,settings.treeGap-12),levelGap:settings.levelGap,hit:hitRadius(),rowWidth:1600
    });
    const nodes = new Map();
    const edges = [];
    const sums = [];
    const groups = new Map();
    const levels = new Map();
    let maximumDepth = 0;
    let terminalCount = 0;
    let sumSeparators = 0;

    (function count(node) {
      if (TreeDisplay.isTerminal(node)) {
        terminalCount += 1;
        return;
      }
      const children = node.type === 'sum' ? node.terms : node.children;
      if (node.type === 'sum') sumSeparators += Math.max(0, children.length - 1);
      children.forEach(count);
    })(root);

    const diameter = orderGap() - 4;
    const requestedStride = diameter + Math.max(5, settings.treeGap * 0.46);
    const minimumStride = diameter + 4;
    const requestedSumGap = Math.max(22, settings.sumGap * 0.68);
    const minimumSumGap = 18;
    const availableWidth = Math.max(320, (elements.viewport.clientWidth || 900) - SIDE_PADDING * 2);
    const requestedWidth = Math.max(diameter,
      (terminalCount - 1) * requestedStride + sumSeparators * requestedSumGap + diameter);
    const minimumWidth = Math.max(diameter,
      (terminalCount - 1) * minimumStride + sumSeparators * minimumSumGap + diameter);
    const compression = requestedWidth <= availableWidth || requestedWidth === minimumWidth
      ? 1
      : clamp((availableWidth - minimumWidth) / (requestedWidth - minimumWidth), 0, 1);
    const terminalStride = minimumStride + (requestedStride - minimumStride) * compression;
    const localSumGap = minimumSumGap + (requestedSumGap - minimumSumGap) * compression;
    let cursor = settings.nodeRadius;

    function place(node, depth, parentId, order) {
      maximumDepth = Math.max(maximumDepth, depth);

      if (TreeDisplay.isTerminal(node)) {
        const extra = Math.max(0,(node.displayWidth || diameter)-diameter);
        const baseX = cursor + extra/2;
        cursor += terminalStride + extra;
        const entry = {
          id: node.id,
          ast: node,
          type: node.type,
          baseX,
          minX: baseX - (diameter+extra) / 2,
          maxX: baseX + (diameter+extra) / 2,
          firstTerminalId: node.id,
          lastTerminalId: node.id,
          depth,
          parentId,
          order
        };
        nodes.set(node.id, entry);
        return node.id;
      }

      const children = node.type === 'sum' ? node.terms : node.children;
      const childIds = [];
      children.forEach((child, childIndex) => {
        if (node.type === 'sum' && childIndex > 0) cursor += localSumGap;
        const childId = place(child, node.type === 'sum' ? depth : depth + 1, node.id, childIndex);
        childIds.push(childId);
      });

      const first = nodes.get(childIds[0]);
      const last = nodes.get(childIds[childIds.length - 1]);
      const entry = {
        id: node.id,
        ast: node,
        type: node.type,
        baseX: (first.baseX + last.baseX) / 2,
        minX: first.minX,
        maxX: last.maxX,
        firstTerminalId: first.firstTerminalId,
        lastTerminalId: last.lastTerminalId,
        depth,
        parentId,
        order,
        childIds
      };
      nodes.set(node.id, entry);
      groups.set(node.id, childIds);

      if (node.type === 'sum') sums.push({
        id: node.id,
        operator: node.operator || '+',
        termIds: childIds,
        root: parentId === null,
        separators: childIds.slice(0, -1).map((leftId, index) => ({
          leftTerminalId: nodes.get(leftId).lastTerminalId,
          rightTerminalId: nodes.get(childIds[index + 1]).firstTerminalId
        }))
      });
      else childIds.forEach((childId) => edges.push({
        from: node.id,
        to: childId,
        recursive: node.recursivePathChild === nodes.get(childId).ast.branchIndex
      }));
      return node.id;
    }

    place(root, 0, null, 0);
    nodes.forEach((node) => {
      if (node.type === 'sum') return;
      if (!levels.has(node.depth)) levels.set(node.depth, []);
      levels.get(node.depth).push(node.id);
    });
    levels.forEach((ids) => ids.sort((leftId, rightId) => {
      const difference = nodes.get(leftId).baseX - nodes.get(rightId).baseX;
      return difference || leftId.localeCompare(rightId);
    }));

    return {
      rootId: root.id,
      nodes,
      edges,
      sums,
      groups,
      levels,
      width: Math.max(diameter, nodes.get(root.id).maxX),
      maximumDepth,
      maximumY: maximumDepth * settings.levelGap
    };
  }

  function particleFor(id) {
    return particles.get(id);
  }

  function displayPoint(id) {
    const particle = particleFor(id);
    const node = layout.nodes.get(id);
    if (node?.type === 'recursion' && node.parentId) {
      return arrowPoints.get(id) || TreeDisplay.arrowTip(particleFor(node.parentId), particle);
    }
    if (node && node.type === 'sum') {
      const sum = layout.sums.find((item) => item.id === id);
      if (sum && !sum.root && !construction) return { x: particle.x, y: particle.y - SUM_HUB_OFFSET };
    }
    return particle;
  }

  function targetX(node) {
    let result = node.baseX + rootOffset.x;
    let current = node;
    while (current) {
      result += offsets.get(current.id) || 0;
      current = current.parentId ? layout.nodes.get(current.parentId) : null;
    }
    return result;
  }

  function targetY(node) {
    return (node.baseY ?? node.depth * settings.levelGap) + rootOffset.y + (constructionRootY.get(node.rootId)||0);
  }

  function setSvgSize() {
    const viewportWidth = Math.max(elements.viewport.clientWidth, 320);
    const viewportHeight = construction ? 640 : Math.max(elements.viewport.clientHeight, 520);
    const width = Math.max(viewportWidth, layout.width + SIDE_PADDING * 2);
    const height = Math.max(viewportHeight, layout.maximumY + 160);
    elements.svg.setAttribute('width', width);
    elements.svg.setAttribute('height', height);
    elements.svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
    elements.svg.style.width=construction?`${width*constructionScale}px`:'';
    elements.svg.style.height=construction?`${height*constructionScale}px`:'';
    return { width, height };
  }

  function resetPhysicalState() {
    arrowPoints = new Map();
    offsets = new Map();
    constructionRootY = new Map();
    const size = setSvgSize();
    rootOffset = {
      x: (size.width - layout.width) / 2,
      y: Math.max(52, Math.min(76, (size.height - layout.maximumY) * 0.25))
    };
    particles = new Map();

    layout.nodes.forEach((node) => {
      const jitter = construction || prefersReducedMotion || node.type === 'sum' ? 0 : stableJitter(node.id);
      const verticalJitter = construction || prefersReducedMotion || node.type === 'sum' || settings.verticalFlex === 0
        ? 0
        : stableJitter(`${node.id}-vertical`) * Math.min(0.55, verticalAllowance() / 18);
      particles.set(node.id, {
        x: targetX(node) + jitter,
        y: targetY(node) + verticalJitter,
        vx: prefersReducedMotion ? 0 : -jitter * 0.16,
        vy: prefersReducedMotion ? 0 : -verticalJitter * 0.12
      });
    });
  }

  function nodeDescription(node) {
    if(node.ast.description)return node.ast.description;
    if(node.type === 'notation' || node.type === 'reference') return node.ast.label;
    if (node.type === 'empty-run') return `连续 ${node.ast.count} 个空分支（第 ${node.ast.branchIndex} 至 ${node.ast.branchIndex + node.ast.count - 1} 支）`;
    if (node.type === 'leaf') return node.ast.value === 0 ? '空分支 0' : '黑色叶子 1';
    if (node.type === 'recursion') return '递归箭头';
    if (node.type === 'sum') return '局部加法节点';
    return `${TreeDisplay.axisAppearance(node.ast).axis} 轴，${node.ast.arity} 叉分支节点`;
  }

  function createScene() {
    elements.svg.replaceChildren();
    // Viewport clipping is only a rendering optimisation: the full AST, layout,
    // navigation and export remain available; no subtree is folded or replaced.
    const drawNodes=new Map();
    const visibleEdges=construction?layout.edges.filter(edge=>{
      const a=particleFor(edge.from),b=particleFor(edge.to);
      const l=elements.viewport.scrollLeft/constructionScale-120,t=elements.viewport.scrollTop/constructionScale-120;
      return Math.max(a.x,b.x)>=l && Math.min(a.x,b.x)<=l+elements.viewport.clientWidth/constructionScale+240
        && Math.max(a.y,b.y)>=t && Math.min(a.y,b.y)<=t+elements.viewport.clientHeight/constructionScale+240;
    }):layout.edges;
    if(construction) {
      const l=elements.viewport.scrollLeft/constructionScale-120,t=elements.viewport.scrollTop/constructionScale-120;
      layout.nodes.forEach(n=>{
        const p=particleFor(n.id);
        if(n.id!==layout.rootId&&p.x>=l&&p.x<=l+elements.viewport.clientWidth/constructionScale+240
          &&p.y>=t&&p.y<=t+elements.viewport.clientHeight/constructionScale+240)drawNodes.set(n.id,n);
      });
      visibleEdges.forEach(e=>{drawNodes.set(e.from,layout.nodes.get(e.from));drawNodes.set(e.to,layout.nodes.get(e.to));});
      [...drawNodes.values()].forEach(n=>{
        while(n.parentId && n.parentId!==layout.rootId){n=layout.nodes.get(n.parentId);drawNodes.set(n.id,n);}
      });
    } else layout.nodes.forEach((n,id)=>drawNodes.set(id,n));
    const definitions = svgElement('defs');
    const appearances = new Map([['plain', {color:null}]]);
    drawNodes.forEach(node => {
      if(node.type === 'tree') {
        const appearance=TreeDisplay.axisAppearance(node.ast);
        appearances.set(appearance.key,appearance);
      }
    });
    appearances.forEach((appearance,key) => {
    const marker = svgElement('marker', {
      id: `recursive-arrow-${key}`,
      markerWidth: '6',
      markerHeight: '6',
      refX: '5.5',
      refY: '3',
      orient: 'auto',
      markerUnits: 'userSpaceOnUse'
    });
    marker.appendChild(svgElement('path', { class: 'recursive-arrowhead', d: 'M0,0 L6,3 L0,6 Z',
      ...(appearance.color ? {style:`fill:${appearance.color}`} : {}) }));
    definitions.appendChild(marker);
    });
    const edgeLayer = svgElement('g', { 'aria-hidden': 'true' });
    const sumLayer = svgElement('g', { 'aria-hidden': 'true' });
    const leafLayer = svgElement('g');
    const hitLayer = svgElement('g');
    elements.svg.append(definitions, edgeLayer, sumLayer, leafLayer, hitLayer);

    const edgeItems = visibleEdges.map((edge) => {
      const arrow = layout.nodes.get(edge.to).type === 'recursion';
      const recursive = arrow || edge.recursive;
      const appearance = TreeDisplay.axisAppearance(layout.nodes.get(edge.from).ast);
      const element = svgElement('line', {
        class: `tree-edge${recursive ? ' recursive' : ''}${appearance.color ? ' axis-marked' : ''}`,
        ...(appearance.color ? {style:`stroke:${appearance.color}`} : {}),
        ...(arrow ? { 'marker-end': `url(#recursive-arrow-${appearance.key})` } : {})
      });
      edgeLayer.appendChild(element);
      return { edge, element };
    });

    const sumItems = layout.sums.filter(sum=>drawNodes.has(sum.id)).map((sum) => {
      const group = svgElement('g', { class: `sum-group${sum.root ? ' root-sum' : ''}` });
      const connectors = sum.root ? [] : sum.termIds.map(() => {
        const connector = svgElement('path', { class: 'sum-branch' });
        group.appendChild(connector);
        return connector;
      });
      const symbolCount = sum.root ? sum.separators.length : 1;
      const symbols = Array.from({ length: symbolCount }, () => {
        const symbol = svgElement('text', {
          class: 'sum-symbol',
          'text-anchor': 'middle',
          'dominant-baseline': 'middle',
          'aria-hidden': 'true'
        });
        symbol.textContent = sum.operator;
        group.appendChild(symbol);
        return symbol;
      });
      sumLayer.appendChild(group);
      return { sum, group, connectors, symbols, elements: connectors.concat(symbols) };
    });

    const leafItems = new Map();
    const emptyItems = new Map();
    const axisItems = new Map();
    const referenceItems = new Map();
    const indexItems = new Map();
    drawNodes.forEach((node) => {
      if(construction&&Number.isInteger(node.ast.branchIndex)&&
        ((layout.nodes.get(node.parentId)?.ast.arity||0)>=5||node.ast.copyPort||(node.ast.branchCount||node.ast.count||1)>1)) {
        const label=svgElement('text',{'text-anchor':'middle',class:'construction-branch-index'});
        const count=node.ast.branchCount||node.ast.count||1;
        label.textContent=count>1?`${node.ast.branchIndex}–${node.ast.branchIndex+count-1}`:String(node.ast.branchIndex);
        leafLayer.appendChild(label);indexItems.set(node.id,label);
      }
      if(node.type === 'reference' || node.type === 'notation' || node.type==='recursive-token') {
        const group=svgElement('g',{class:'construction-reference'});
        const width=node.ast.displayWidth;
        const appearance=node.ast.copy ? window.CoveringConstruction.appearance(node.ast.copy.prime) : null;
        if(node.type==='reference')group.appendChild(svgElement('rect',{x:-width/2,y:-13,width,height:node.ast.subtitle?39:26,rx:5,
          ...(appearance?{style:`stroke:${appearance.color}`}:{})}));
        const label=svgElement('text',{'text-anchor':'middle','dominant-baseline':'middle',
          ...(node.type==='recursive-token'?{class:'recursive-token',style:`fill:${window.CoveringConstruction.appearance(node.ast.arity).color}`}:{})});
        label.textContent=node.ast.label;group.appendChild(label);
        if(node.ast.subtitle) {
          const sub=svgElement('text',{y:17,'text-anchor':'middle',class:'copy-range'});
          sub.textContent=node.ast.subtitle;group.appendChild(sub);
        }
        const title=svgElement('title');title.textContent=nodeDescription(node);group.appendChild(title);
        leafLayer.appendChild(group);referenceItems.set(node.id,group);
      }
      if(node.type === 'tree') {
        const appearance = TreeDisplay.axisAppearance(node.ast);
        if(appearance.label) {
          const label = svgElement('text', {class:'axis-marker','text-anchor':'middle',
            style:`fill:${appearance.color}`,role:'img','aria-label':`${appearance.axis} 轴标记`});
          label.textContent=appearance.label;
          leafLayer.appendChild(label);axisItems.set(node.id,label);
        }
      }
      if (node.type === 'empty-run' || (node.id === layout.rootId && node.type === 'leaf' && node.ast.value === 0)) {
        const label = svgElement('text', {
          class: 'empty-run', 'text-anchor': 'middle', 'dominant-baseline': 'middle',
          role: 'img', 'aria-label': nodeDescription(node)
        });
        label.textContent = node.type === 'empty-run' ? `×${node.ast.count}` : '0';
        leafLayer.appendChild(label);
        emptyItems.set(node.id, label);
      }
      if (node.type !== 'leaf' || node.ast.value !== 1) return;
      const circle = svgElement('circle', {
        class: 'leaf-circle one',
        r: settings.nodeRadius,
        role: 'img',
        'aria-label': '1，黑色叶子'
      });
      leafLayer.appendChild(circle);
      leafItems.set(node.id, circle);
    });

    const hitItems = new Map();
    const hittableNodes = Array.from(drawNodes.values())
      .filter((node) => node.type !== 'sum' || node.ast.forestRoot || (!construction&&node.id === layout.rootId))
      .sort((left, right) => left.id === layout.rootId ? 1 : right.id === layout.rootId ? -1 : 0);

    hittableNodes.forEach((node) => {
      const hit = svgElement(node.type==='reference'?'rect':'circle', {
        class: 'node-hit',
        ...(node.type==='reference'?{width:node.ast.displayWidth,height:node.ast.subtitle?42:30,rx:5}:{r:hitRadius()}),
        tabindex: '0',
        role: 'button',
        'aria-label': `${nodeDescription(node)}，可拖动`
      });
      hit.dataset.nodeId = node.id;
      if(construction) {
        const title=svgElement('title');title.textContent=nodeDescription(node);hit.appendChild(title);
      }
      bindHitEvents(hit, node);
      hitLayer.appendChild(hit);
      hitItems.set(node.id, hit);
    });

    const neighbors = layout.neighbors || new Map();
    const copyGroups=new Map();
    drawNodes.forEach(node=>{
      if(!node.ast.qcmGroup)return;
      const key=`${node.parentId}-${node.ast.qcmGroup}`;
      if(!copyGroups.has(key))copyGroups.set(key,[]);
      copyGroups.get(key).push(node.id);
    });
    const copyItems=[];
    const consecutiveGroups=[];
    copyGroups.forEach(ids=>{
      let run=[];
      ids.forEach(id=>{
        if(run.length&&layout.nodes.get(id).ast.branchIndex!==layout.nodes.get(run[run.length-1]).ast.branchIndex+1) {
          consecutiveGroups.push(run);run=[];
        }
        run.push(id);
      });
      if(run.length)consecutiveGroups.push(run);
    });
    consecutiveGroups.forEach(ids=>{
      if(ids.length<2)return;
      const group=svgElement('g',{class:'qcm-bracket'}),path=svgElement('path');
      const text=svgElement('text',{'text-anchor':'middle'}),copy=layout.nodes.get(ids[0]).ast.copy;
      text.textContent=`${copy.radix||copy.prime}${copy.recursive?'↑':''}c ×${ids.length}`;
      group.append(path,text);leafLayer.appendChild(group);copyItems.push({ids,path,text});
    });
    if(!layout.neighbors)layout.levels.forEach(ids => ids.forEach((id,index)=>neighbors.set(id,ids.slice(Math.max(0,index-2),index+3))));
    layout.neighbors=neighbors;
    scene = { drawNodes, edgeItems, sumItems, leafItems, emptyItems, axisItems, hitItems, neighbors, referenceItems, copyItems, indexItems };
    updateScene();
  }

  function incidentElements(nodeId) {
    const result = [];
    scene.edgeItems.forEach((item) => {
      if (item.edge.from === nodeId || item.edge.to === nodeId) result.push(item.element);
    });
    scene.sumItems.forEach((item) => {
      if (item.sum.id === nodeId || item.sum.termIds.includes(nodeId)) result.push(...item.elements);
    });
    return result;
  }

  function bindHitEvents(hit, node) {
    hit.addEventListener('pointerenter', () => incidentElements(node.id).forEach((element) => element.classList.add('active')));
    hit.addEventListener('pointerleave', () => {
      if (!drag || drag.nodeId !== node.id) incidentElements(node.id).forEach((element) => element.classList.remove('active'));
    });
    hit.addEventListener('pointerdown', (event) => beginDrag(event, node, hit));
    hit.addEventListener('keydown', (event) => nudgeWithKeyboard(event, node));
  }

  function svgPoint(event) {
    const rect = elements.svg.getBoundingClientRect();
    const width = Number(elements.svg.getAttribute('width'));
    const height = Number(elements.svg.getAttribute('height'));
    return {
      x: (event.clientX - rect.left) * width / rect.width,
      y: (event.clientY - rect.top) * height / rect.height
    };
  }

  function beginDrag(event, node, hit) {
    event.preventDefault();
    const point = svgPoint(event);
    const particle = particleFor(node.id);
    drag = {
      nodeId: node.id,
      pointerId: event.pointerId,
      root: node.id === layout.rootId || node.ast.forestRoot,
      forestRoot: !!node.ast.forestRoot,
      grabX: point.x - particle.x,
      grabY: point.y - particle.y,
      pointerX: particle.x,
      pointerY: particle.y,
      lastX: particle.x,
      lastTime: performance.now()
    };
    hit.setPointerCapture(event.pointerId);
    incidentElements(node.id).forEach((element) => element.classList.add('active'));
    wake();
  }

  function rootBounds() {
    const width = Number(elements.svg.getAttribute('width'));
    const height = Number(elements.svg.getAttribute('height'));
    return {
      minX: 28,
      maxX: Math.max(28, width - layout.width - 28),
      minY: 28,
      maxY: Math.max(28, height - layout.maximumY - 28)
    };
  }

  function siblingTarget(id) {
    return particleFor(id).x;
  }

  function setNodeOffset(node, desiredX) {
    const existingOffset = offsets.get(node.id) || 0;
    const base = targetX(node) - existingOffset;
    let minimum = base - settings.maxNudge;
    let maximum = base + settings.maxNudge;
    const siblings = node.parentId ? layout.groups.get(node.parentId) : null;

    if (siblings) {
      const index = siblings.indexOf(node.id);
      if (index > 0) minimum = Math.max(minimum, siblingTarget(siblings[index - 1]) + nodeSeparation(siblings[index-1],node.id));
      if (index + 1 < siblings.length) maximum = Math.min(maximum, siblingTarget(siblings[index + 1]) - nodeSeparation(node.id,siblings[index+1]));
    }
    if (minimum > maximum) {
      const middle = (minimum + maximum) / 2;
      minimum = middle;
      maximum = middle;
    }
    const constrained = clamp(desiredX, minimum, maximum);
    offsets.set(node.id, constrained - base);
    return constrained;
  }

  function moveDrag(event) {
    if (!drag || event.pointerId !== drag.pointerId) return;
    event.preventDefault();
    const node = layout.nodes.get(drag.nodeId);
    const point = svgPoint(event);

    if (drag.forestRoot) {
      drag.pointerX=setNodeOffset(node,point.x-drag.grabX);
      const y=clamp(point.y-drag.grabY-(node.baseY+rootOffset.y),-28,28);
      constructionRootY.set(node.id,y);drag.pointerY=targetY(node);
    } else if (drag.root) {
      const bounds = rootBounds();
      rootOffset.x = clamp(point.x - drag.grabX - node.baseX, bounds.minX, bounds.maxX);
      rootOffset.y = clamp(point.y - drag.grabY - node.depth * settings.levelGap, bounds.minY, bounds.maxY);
      drag.pointerX = node.baseX + rootOffset.x;
      drag.pointerY = node.depth * settings.levelGap + rootOffset.y;
    } else {
      drag.pointerX = setNodeOffset(node, point.x - drag.grabX);
    }

    const particle = particleFor(node.id);
    const now = performance.now();
    const elapsed = Math.max(8, now - drag.lastTime);
    const pointerVelocity = (drag.pointerX - drag.lastX) / elapsed * 16.67;
    particle.vx = particle.vx * 0.58 + pointerVelocity * 0.42;
    drag.lastX = drag.pointerX;
    drag.lastTime = now;
    wake();
  }

  function endDrag(event) {
    if (!drag || (event.pointerId !== undefined && event.pointerId !== drag.pointerId)) return;
    incidentElements(drag.nodeId).forEach((element) => element.classList.remove('active'));
    drag = null;
    wake();
  }

  function nudgeWithKeyboard(event, node) {
    const step = event.shiftKey ? 2 : 8;
    if (node.ast.forestRoot && ['ArrowUp','ArrowDown'].includes(event.key)) {
      event.preventDefault();constructionRootY.set(node.id,clamp((constructionRootY.get(node.id)||0)+(event.key==='ArrowUp'?-step:step),-28,28));wake();return;
    }
    if (node.id === layout.rootId) {
      if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return;
      event.preventDefault();
      const bounds = rootBounds();
      if (event.key === 'ArrowLeft') rootOffset.x = clamp(rootOffset.x - step, bounds.minX, bounds.maxX);
      if (event.key === 'ArrowRight') rootOffset.x = clamp(rootOffset.x + step, bounds.minX, bounds.maxX);
      if (event.key === 'ArrowUp') rootOffset.y = clamp(rootOffset.y - step, bounds.minY, bounds.maxY);
      if (event.key === 'ArrowDown') rootOffset.y = clamp(rootOffset.y + step, bounds.minY, bounds.maxY);
      wake();
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    setNodeOffset(node, targetX(node) + (event.key === 'ArrowLeft' ? -step : step));
    wake();
  }

  function enforceOrder() {
    layout.levels.forEach((allIds) => {
      const ids=construction?allIds.filter(id=>scene.drawNodes.has(id)):allIds;
      if (ids.length < 2) return;
      const lockedIndex = drag ? ids.indexOf(drag.nodeId) : -1;

      if (lockedIndex >= 0) {
        for (let index = lockedIndex + 1; index < ids.length; index += 1) {
          const previous = particleFor(ids[index - 1]);
          const current = particleFor(ids[index]);
          current.x = Math.max(current.x, previous.x + nodeSeparation(ids[index-1],ids[index]));
        }
        for (let index = lockedIndex - 1; index >= 0; index -= 1) {
          const current = particleFor(ids[index]);
          const next = particleFor(ids[index + 1]);
          current.x = Math.min(current.x, next.x - nodeSeparation(ids[index],ids[index+1]));
        }
      } else {
        const centerBefore = ids.reduce((sum, id) => sum + particleFor(id).x, 0) / ids.length;
        for (let index = 1; index < ids.length; index += 1) {
          const previous = particleFor(ids[index - 1]);
          const current = particleFor(ids[index]);
          current.x = Math.max(current.x, previous.x + nodeSeparation(ids[index-1],ids[index]));
        }
        const centerAfter = ids.reduce((sum, id) => sum + particleFor(id).x, 0) / ids.length;
        const correction = centerBefore - centerAfter;
        ids.forEach((id) => { particleFor(id).x += correction; });
      }

      for (let index = 1; index < ids.length; index += 1) {
        const previous = particleFor(ids[index - 1]);
        const current = particleFor(ids[index]);
        if (current.x - previous.x > nodeSeparation(ids[index-1],ids[index]) + 0.01) continue;
        const closingSpeed = previous.vx - current.vx;
        if (closingSpeed <= 0) continue;
        const impulse = closingSpeed * 0.42;
        previous.vx -= impulse;
        current.vx += impulse;
      }
    });

    // 加法节点是不可见的虚拟锚点；把它限制在首末项之间，避免父边穿过相邻树。
    layout.sums.forEach((sum) => {
      const first = particleFor(sum.termIds[0]);
      const last = particleFor(sum.termIds[sum.termIds.length - 1]);
      const particle = particleFor(sum.id);
      const minimum = Math.min(first.x, last.x);
      const maximum = Math.max(first.x, last.x);
      if (particle.x < minimum) {
        particle.x = minimum;
        particle.vx = Math.max(0, particle.vx);
      } else if (particle.x > maximum) {
        particle.x = maximum;
        particle.vx = Math.min(0, particle.vx);
      }
    });
  }

  function updateScene() {
    if (!scene) return;
    arrowPoints = new Map();
    const arrowBuckets = new Map();
    scene.drawNodes.forEach(node => {
      if(node.type !== 'recursion' || !node.parentId) return;
      const parent=layout.nodes.get(node.parentId),from=particleFor(parent.id);
      const segments=[],occupied=[];
      const near = new Set([parent.id,...(scene.neighbors.get(parent.id)||[])]);
      if(parent.parentId && !parent.ast.forestRoot) segments.push([particleFor(parent.parentId),from]);
      near.forEach(id=>{
        const neighbor=layout.nodes.get(id), point=particleFor(id);
        if(id!==parent.id && Math.hypot(point.x-from.x,point.y-from.y)>80) return;
        if(id!==parent.id) occupied.push(point);
        (neighbor.childIds||[]).forEach(childId=>{
          if(layout.nodes.get(childId).type === 'recursion') {
            if(arrowPoints.has(childId)) occupied.push(arrowPoints.get(childId));
          } else {
            const child=displayPoint(childId);
            segments.push([point,child]);
            if(Math.hypot(child.x-from.x,child.y-from.y)<80) occupied.push(child);
          }
        });
      });
      // Reserve the small axis label above a tagged root as well.
      if(TreeDisplay.axisAppearance(parent.ast).label) occupied.push({x:from.x,y:from.y-13});
      const bx=Math.floor(from.x/64),by=Math.floor(from.y/64);
      for(let x=bx-1;x<=bx+1;x++) for(let y=by-1;y<=by+1;y++) occupied.push(...(arrowBuckets.get(`${x}:${y}`)||[]));
      const tip=TreeDisplay.clearArrow(from,particleFor(node.id),segments,occupied);
      arrowPoints.set(node.id,tip);
      const bucket=`${Math.floor(tip.x/64)}:${Math.floor(tip.y/64)}`;
      if(!arrowBuckets.has(bucket))arrowBuckets.set(bucket,[]);
      arrowBuckets.get(bucket).push(tip);
    });
    scene.edgeItems.forEach(({ edge, element }) => {
      const from = displayPoint(edge.from);
      let to = displayPoint(edge.to);
      // Leave clear space behind the ×k label instead of drawing through it.
      if (['empty-run','reference','notation'].includes(layout.nodes.get(edge.to).type)) {
        const length = Math.hypot(to.x - from.x, to.y - from.y);
        to = TreeDisplay.arrowTip(from, to, Math.max(0, length - 13));
      }
      element.setAttribute('x1', from.x);
      element.setAttribute('y1', from.y);
      element.setAttribute('x2', to.x);
      element.setAttribute('y2', to.y);
    });
    scene.sumItems.forEach(({ sum, connectors, symbols }) => {
      if (sum.root) {
        sum.separators.forEach((separator, index) => {
          const left = particleFor(separator.leftTerminalId);
          const right = particleFor(separator.rightTerminalId);
          symbols[index].setAttribute('x', (left.x + right.x) / 2);
          symbols[index].setAttribute('y', particleFor(sum.id).y + 1);
        });
        return;
      }

      const hub = displayPoint(sum.id);
      symbols[0].setAttribute('x', hub.x);
      symbols[0].setAttribute('y', hub.y);
      sum.termIds.forEach((termId, index) => {
        const term = displayPoint(termId);
        const controlY = hub.y + (term.y - hub.y) * 0.54;
        connectors[index].setAttribute('d', `M ${hub.x} ${hub.y + 8} Q ${(hub.x + term.x) / 2} ${controlY} ${term.x} ${term.y}`);
      });
    });
    scene.leafItems.forEach((circle, id) => {
      const particle = particleFor(id);
      circle.setAttribute('cx', particle.x);
      circle.setAttribute('cy', particle.y);
    });
    scene.hitItems.forEach((hit, id) => {
      const particle = displayPoint(id);
      if(layout.nodes.get(id).type==='reference') {
        hit.setAttribute('x',particle.x-layout.nodes.get(id).ast.displayWidth/2);
        hit.setAttribute('y',particle.y-15);
      } else {
        hit.setAttribute('cx', particle.x);
        hit.setAttribute('cy', particle.y);
      }
    });
    scene.emptyItems.forEach((label, id) => {
      const particle = displayPoint(id);
      label.setAttribute('x', particle.x);
      label.setAttribute('y', particle.y);
    });
    scene.axisItems.forEach((label,id)=>{
      const point=particleFor(id);
      label.setAttribute('x',point.x);
      label.setAttribute('y',point.y-10);
    });
    scene.referenceItems.forEach((group,id)=>{
      const point=particleFor(id);group.setAttribute('transform',`translate(${point.x},${point.y})`);
    });
    scene.indexItems.forEach((label,id)=>{
      const node=layout.nodes.get(id),point=displayPoint(id);
      label.setAttribute('x',point.x);label.setAttribute('y',point.y+(node.ast.subtitle?39:node.type==='reference'?27:20));
    });
    scene.copyItems.forEach(({ids,path,text})=>{
      const points=ids.map(particleFor),x1=points[0].x-30,x2=points[points.length-1].x+30;
      const y=Math.min(...points.map(p=>p.y))-24;
      path.setAttribute('d',`M${x1},${y+4} V${y} H${x2} V${y+4}`);
      text.setAttribute('x',(x1+x2)/2);text.setAttribute('y',y-5);
    });
  }

  function animate(timestamp) {
    frame = null;
    const timeStep = lastFrameTime === null
      ? 1
      : clamp((timestamp - lastFrameTime) / 16.67, 0.5, 2);
    lastFrameTime = timestamp;
    let moving = Boolean(drag);
    const physics = physicsSettings();
    const physicsNodes=construction?scene.drawNodes:layout.nodes;
    const forcesX = new Map();
    const forcesY = new Map();
    physicsNodes.forEach((node) => {
      forcesX.set(node.id, 0);
      forcesY.set(node.id, 0);
    });

    const rootNode = layout.nodes.get(layout.rootId);
    const rootParticle = particleFor(layout.rootId);
    forcesX.set(layout.rootId, (targetX(rootNode) - rootParticle.x) * physics.rootSpring);
    forcesY.set(layout.rootId, (targetY(rootNode) - rootParticle.y) * physics.rootSpring);

    physicsNodes.forEach((node) => {
      if (!node.parentId || node.ast.forestRoot) {
        forcesX.set(node.id,(targetX(node)-particleFor(node.id).x)*physics.rootSpring);
        forcesY.set(node.id,(targetY(node)-particleFor(node.id).y)*physics.rootSpring);return;
      }
      const particle = particleFor(node.id);
      const parentNode = layout.nodes.get(node.parentId);
      const parent = particleFor(node.parentId);
      const restDistance = node.baseX - parentNode.baseX + (offsets.get(node.id) || 0);
      const horizontalStretch = parent.x + restDistance - particle.x;
      const verticalDistance = targetY(node)-targetY(parentNode);
      const verticalStretch = parent.y + verticalDistance - particle.y;
      forcesX.set(node.id, forcesX.get(node.id) + horizontalStretch * physics.edgeSpring);
      forcesX.set(node.parentId, forcesX.get(node.parentId) - horizontalStretch * physics.edgeReaction);
      forcesX.set(node.id, forcesX.get(node.id) + (targetX(node) - particle.x) * physics.restoreSpring);
      forcesY.set(node.id, forcesY.get(node.id) + verticalStretch * physics.edgeSpring * 0.9);
      forcesY.set(node.parentId, forcesY.get(node.parentId) - verticalStretch * physics.edgeReaction * 0.55);
      forcesY.set(node.id, forcesY.get(node.id) + (targetY(node) - particle.y) * 0.035);
    });

    layout.sums.filter(sum=>physicsNodes.has(sum.id)).forEach((sum) => {
      const first = particleFor(sum.termIds[0]);
      const last = particleFor(sum.termIds[sum.termIds.length - 1]);
      const particle = particleFor(sum.id);
      const midpoint = (first.x + last.x) / 2;
      forcesX.set(sum.id, forcesX.get(sum.id) + (midpoint - particle.x) * 0.045);
    });

    if (drag) {
      const particle = particleFor(drag.nodeId);
      forcesX.set(drag.nodeId, forcesX.get(drag.nodeId) + (drag.pointerX - particle.x) * physics.dragSpring);
      if (drag.root) {
        forcesY.set(drag.nodeId, forcesY.get(drag.nodeId) + (drag.pointerY - particle.y) * physics.dragSpring);
      }
    }

    physicsNodes.forEach((node) => {
      const particle = particleFor(node.id);
      const isDragged = Boolean(drag && drag.nodeId === node.id);
      const isRoot = node.id === layout.rootId || node.ast.forestRoot;
      const damping = prefersReducedMotion
        ? 0.62
        : isDragged
          ? physics.dragDamping
          : isRoot
            ? physics.rootDamping
            : physics.freeDamping;
      particle.vx = clamp(
        (particle.vx + forcesX.get(node.id) * timeStep) * Math.pow(damping, timeStep),
        -physics.maxSpeed,
        physics.maxSpeed
      );
      particle.x += particle.vx * timeStep;
      particle.vy = clamp(
        (particle.vy + forcesY.get(node.id) * timeStep) * Math.pow(Math.min(damping, 0.84), timeStep),
        -physics.maxSpeed * 0.45,
        physics.maxSpeed * 0.45
      );
      particle.y += particle.vy * timeStep;

      const verticalTarget = targetY(node);
      const minimumY = verticalTarget - verticalAllowance();
      const maximumY = verticalTarget + verticalAllowance();
      if (particle.y < minimumY || particle.y > maximumY) {
        particle.y = clamp(particle.y, minimumY, maximumY);
        particle.vy *= -0.16;
      }
      if (settings.verticalFlex === 0) {
        particle.y = verticalTarget;
        particle.vy = 0;
      }

      if (
        Math.abs(particle.vx) > 0.025 ||
        Math.abs(particle.vy) > 0.025 ||
        Math.abs(forcesX.get(node.id)) > 0.012 ||
        Math.abs(forcesY.get(node.id)) > 0.012
      ) moving = true;
    });

    enforceOrder();
    updateScene();
    if (moving) frame = requestAnimationFrame(animate);
    else lastFrameTime = null;
  }

  function wake() {
    if (frame === null) {
      lastFrameTime = null;
      frame = requestAnimationFrame(animate);
    }
  }

  function countKinds(root) {
    const counts = { tree: 0, leaf: 0, sum: 0, recursion: 0 };
    function visit(node) {
      counts[node.type] += 1;
      if (node.type === 'tree') node.children.forEach(visit);
      if (node.type === 'sum') node.terms.forEach(visit);
    }
    visit(root);
    return counts;
  }

  function rerenderLayout(announce, transition) {
    if (!ast) return;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    lastFrameTime = null;
    layout = computeLayout(ast);
    resetPhysicalState();
    createScene();
    if(!construction)wake();
    if (transition && !prefersReducedMotion && typeof elements.svg.animate === 'function') {
      elements.svg.animate([
        { opacity: 0.24, transform: 'translateY(9px) scale(0.992)' },
        { opacity: 1, transform: 'translateY(0) scale(1)' }
      ], { duration: 430, easing: 'cubic-bezier(.2,.75,.25,1)' });
    }
    if (announce) {
      elements.message.classList.remove('error');
      elements.message.textContent = announce;
    }
  }

  function shortExpression(value, limit) {
    const text = String(value || '');
    const maximum = limit || 150;
    if (text.length <= maximum) return text;
    const side = Math.floor((maximum - 3) / 2);
    return `${text.slice(0, side)}…${text.slice(-side)}`;
  }

  function formalErrorText(value) {
    return String(value || '')
      .replace('[sub] Recursive tail needs a finite-exit or truncation certificate', '递归尾需要有限退出解释或截断证书')
      .replace('[sub] Same coordinate has incompatible tree shapes', '同一坐标上的两棵树形状不兼容');
  }

  function stopProofPlayback() {
    if (proofTimer !== null) window.clearTimeout(proofTimer);
    proofTimer = null;
    elements.proofPlay.textContent = '播放';
  }

  function clearProof(message) {
    stopProofPlayback();
    formalAnalysis = null;
    proofFrames = [];
    proofIndex = 0;
    elements.proofTimeline.replaceChildren();
    elements.proofPrevious.disabled = true;
    elements.proofPlay.disabled = true;
    elements.proofNext.disabled = true;
    elements.proofRule.textContent = '等待 C++ 轨迹';
    elements.proofEquation.textContent = '解析表达式后生成可重放的 plus / sub 步骤。';
    elements.proofDetailToggle.hidden = true;
    elements.proofDetailToggle.setAttribute('aria-expanded', 'false');
    elements.proofDetail.hidden = true;
    elements.proofDetail.querySelector('code').textContent = '';
    elements.auditCones.replaceChildren();
    elements.auditMessage.textContent = '';
    [elements.summaryPlus, elements.summarySub, elements.summaryDistinct, elements.summaryFinite].forEach((item) => {
      item.textContent = '等待';
      delete item.dataset.state;
    });
    manualState = null;
    elements.manualTerms.replaceChildren();
    elements.manualHistory.replaceChildren();
    elements.manualExpression.textContent = '0';
    elements.manualStateLabel.textContent = 'U =';
    elements.proofStatus.textContent = message || '';
  }

  function proofDetailText(frame) {
    if (!frame.step) return frame.detail || frame.equation;
    const step = frame.step;
    const subtracting = step.kind === 'subtract';
    const symbol = subtracting ? 'R' : 'U';
    const operator = subtracting ? '-' : '+';
    const lines = [`${symbol}_${step.index} = (${step.beforeText}) ${operator} (${step.termText})`];
    if (step.expandedText && step.expandedText !== step.afterText) lines.push(`    = ${step.expandedText}`);
    lines.push(`    = ${step.afterText}`);
    return lines.join('\n');
  }

  function updateProofSelection(renderTree) {
    if (!proofFrames.length) return;
    const frameData = proofFrames[proofIndex];
    if (renderTree) {
      ast = frameData.ast;
      rerenderLayout(null, true);
    }
    elements.proofTimeline.querySelectorAll('.proof-step').forEach((button, index) => {
      button.setAttribute('aria-pressed', String(index === proofIndex));
    });
    elements.proofRule.textContent = frameData.rule;
    elements.proofEquation.textContent = frameData.equation;
    const detail = proofDetailText(frameData);
    elements.proofDetail.querySelector('code').textContent = detail;
    elements.proofDetail.hidden = true;
    elements.proofDetailToggle.setAttribute('aria-expanded', 'false');
    elements.proofDetailToggle.textContent = '查看内部等式';
    elements.proofDetailToggle.hidden = !detail || detail === frameData.equation;
    elements.proofPrevious.disabled = proofIndex === 0;
    elements.proofNext.disabled = proofIndex + 1 >= proofFrames.length;
  }

  function selectProofFrame(index, renderTree) {
    if (!proofFrames.length) return;
    stopProofPlayback();
    proofIndex = clamp(index, 0, proofFrames.length - 1);
    updateProofSelection(renderTree !== false);
  }

  function renderProofTimeline() {
    elements.proofTimeline.replaceChildren();
    proofFrames.forEach((frameData, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'proof-step';
      button.setAttribute('role', 'listitem');
      button.setAttribute('aria-pressed', String(index === proofIndex));
      button.textContent = frameData.label;
      button.addEventListener('click', () => selectProofFrame(index));
      elements.proofTimeline.appendChild(button);
    });
    elements.proofPlay.disabled = proofFrames.length < 2;
    updateProofSelection(false);
  }

  function startProofPlayback() {
    if (proofTimer !== null) {
      stopProofPlayback();
      return;
    }
    if (proofIndex + 1 >= proofFrames.length) proofIndex = 0;
    elements.proofPlay.textContent = '暂停';
    const advance = () => {
      proofTimer = null;
      if (proofIndex + 1 >= proofFrames.length) {
        stopProofPlayback();
        return;
      }
      proofIndex += 1;
      updateProofSelection(true);
      elements.proofPlay.textContent = '暂停';
      proofTimer = window.setTimeout(advance, prefersReducedMotion ? 350 : 1250);
    };
    proofTimer = window.setTimeout(advance, 180);
  }

  function setSummary(element, text, state) {
    element.textContent = text;
    if (state) element.dataset.state = state;
    else delete element.dataset.state;
  }

  function renderVerifierSummary(analysis) {
    setSummary(
      elements.summaryPlus,
      analysis.plus.finished ? '1 · 已覆盖' : shortExpression(analysis.plus.resultText, 34),
      analysis.plus.finished ? 'pass' : 'fail'
    );
    if (!analysis.sub.ok) {
      setSummary(elements.summarySub, analysis.finiteExit ? '未完成' : '严格语义不适用', 'warning');
    } else {
      setSummary(
        elements.summarySub,
        analysis.sub.finished ? '0 · 空缺消失' : shortExpression(analysis.sub.resultText, 34),
        analysis.sub.finished ? 'pass' : 'fail'
      );
    }
    setSummary(
      elements.summaryDistinct,
      analysis.audit.distinct.ok ? `${analysis.audit.cones.length} 族互异` : `族 ${analysis.audit.distinct.left}/${analysis.audit.distinct.right} 碰撞`,
      analysis.audit.distinct.ok ? 'pass' : 'fail'
    );
    const finite = analysis.audit.finiteExit;
    if (!finite.checked && !analysis.audit.shape.onlyRecursive) {
      setSummary(elements.summaryFinite, '不适用 · 有限树', null);
    } else if (!finite.checked) setSummary(elements.summaryFinite, '当前形状未检查', 'warning');
    else setSummary(
      elements.summaryFinite,
      `${finite.covered}/${finite.total}${finite.ok ? ' · 全覆盖' : ''}`,
      finite.ok ? 'pass' : 'fail'
    );
  }

  function renderAudit(analysis) {
    const audit = analysis.audit;
    const messages = [];
    if (audit.distinct.ok) messages.push(`所有 ${audit.cones.length} 个深度族两两不交。`);
    else messages.push(`深度族 ${audit.distinct.left} 与 ${audit.distinct.right} 在 ${audit.distinct.collisionText} 处碰撞。`);
    if (audit.finiteExit.checked) {
      messages.push(audit.finiteExit.ok
        ? `所有 ${audit.finiteExit.total} 个有限退出类型均被覆盖。`
        : `有限退出反例：${audit.finiteExit.holeText || '存在未覆盖出口'}。`);
    } else if (!audit.shape.onlyRecursive) {
      messages.push('当前含普通有限树；覆盖等式由 plus/sub 直接验证，有限退出枚举只用于纯递归骨架。');
    } else if (audit.finiteExit.why) messages.push(audit.finiteExit.why);
    if (!analysis.script.complete) messages.push(`仍有未消去假设：${analysis.script.assumptions.join('、')}。`);
    elements.auditMessage.textContent = messages.join(' ');
    elements.auditCones.replaceChildren();
    const visible = audit.cones.slice(0, 1000);
    visible.forEach((cone) => {
      const row = document.createElement('tr');
      [cone.index, cone.text, cone.from || '根'].forEach((value) => {
        const cell = document.createElement('td');
        cell.textContent = value;
        row.appendChild(cell);
      });
      elements.auditCones.appendChild(row);
    });
    if (visible.length < audit.cones.length) {
      const row = document.createElement('tr');
      const cell = document.createElement('td');
      cell.colSpan = 3;
      cell.textContent = `其余 ${audit.cones.length - visible.length} 个深度族未在表格中展开。`;
      row.appendChild(cell);
      elements.auditCones.appendChild(row);
    }
  }

  function proofFramesForTrace(analysis, track) {
    const trace = analysis[track];
    const adding = track === 'plus';
    const symbol = adding ? 'U' : 'R';
    const operator = adding ? '+' : '−';
    const initialValue = adding ? 0 : 1;
    const generated = [];
    trace.steps.forEach((step) => {
      const hasIntermediate = Boolean(step.expanded && step.expandedText && step.expandedText !== step.afterText);
      if (hasIntermediate) {
        generated.push({
          label: `${operator} T${step.index}`,
          rule: adding ? '分配 · 吸收' : '分配 · 差集',
          equation: `${symbol}${step.index - 1} ${operator} T${step.index}  →  ${shortExpression(step.expandedText)}`,
          ast: step.expanded,
          step
        });
        generated.push({
          label: '规范化',
          rule: adding ? '完整分支合并' : '空分支消去',
          equation: `${shortExpression(step.expandedText)}  →  ${shortExpression(step.afterText)}`,
          detail: `${step.expandedText}\n    = ${step.afterText}`,
          ast: step.after
        });
      } else {
        generated.push({
          label: `${operator} T${step.index}`,
          rule: adding
            ? (step.beforeText === '0' ? '0 + A = A' : '加入项 · 内部化简')
            : '扣除项 · 内部化简',
          equation: `${symbol}${step.index} = ${symbol}${step.index - 1} ${operator} T${step.index}  →  ${shortExpression(step.afterText)}`,
          ast: step.after,
          step
        });
      }
    });
    return [
      {
        label: '原式',
        rule: '输入',
        equation: `E = ${shortExpression(analysis.input)}`,
        detail: analysis.input,
        ast: analysis.inputAst
      },
      {
        label: `${symbol}₀`,
        rule: '初值',
        equation: `${symbol}₀ = ${initialValue}`,
        detail: adding ? 'plus 从空集 U₀ = 0 开始累计覆盖。' : 'sub 从全集 R₀ = 1 开始维护尚未覆盖区域。',
        ast: { id: `proof-${track}-initial`, type: 'leaf', value: initialValue }
      },
      ...generated
    ];
  }

  function renderAutomaticTrack(track) {
    if (!formalAnalysis) return;
    proofTrack = track;
    document.querySelectorAll('[data-proof-track]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.proofTrack === track));
    });
    proofFrames = proofFramesForTrace(formalAnalysis, track);
    proofIndex = 0;
    renderProofTimeline();
    const trace = formalAnalysis[track];
    if (!trace.ok) elements.proofStatus.textContent = `${track} 在当前语义下未执行：${formalErrorText(trace.error)}`;
    else if (trace.finished) elements.proofStatus.textContent = track === 'plus'
      ? 'covering.hpp 已把累计覆盖严格归约为 1。'
      : 'covering.hpp 已把剩余空缺严格归约为 0。';
    else elements.proofStatus.textContent = `${track} 的当前归约结果为 ${shortExpression(trace.resultText, 110)}。`;
  }

  function manualInitialAst(strategy) {
    return { id: `manual-${strategy}-initial`, type: 'leaf', value: strategy === 'plus' ? 0 : 1 };
  }

  function pushManualSnapshot(label, equation) {
    if (manualState.history.length && manualState.historyIndex < manualState.history.length - 1) {
      manualState.history.splice(manualState.historyIndex + 1);
    }
    const snapshot = {
      label,
      equation,
      strategy: manualState.strategy,
      expression: manualState.expression,
      ast: manualState.ast,
      used: Array.from(manualState.used),
      selected: manualState.selected
    };
    manualState.history.push(snapshot);
    manualState.historyIndex = manualState.history.length - 1;
  }

  function restoreManualSnapshot(index, trim) {
    if (!manualState || index < 0 || index >= manualState.history.length) return;
    const snapshot = manualState.history[index];
    manualState.strategy = snapshot.strategy;
    manualState.expression = snapshot.expression;
    manualState.ast = snapshot.ast;
    manualState.used = new Set(snapshot.used);
    manualState.selected = snapshot.selected;
    manualState.historyIndex = index;
    if (trim) manualState.history.splice(index + 1);
    renderManualState(true);
  }

  function resetManual(strategy) {
    if (!formalAnalysis) return;
    const nextStrategy = strategy || 'plus';
    manualState = {
      strategy: nextStrategy,
      expression: nextStrategy === 'plus' ? '0' : '1',
      ast: manualInitialAst(nextStrategy),
      terms: formalAnalysis.terms,
      selected: formalAnalysis.terms.length ? formalAnalysis.terms[0].index : null,
      used: new Set(),
      history: [],
      historyIndex: 0
    };
    pushManualSnapshot(nextStrategy === 'plus' ? 'U₀ = 0' : 'R₀ = 1', '初值');
    renderManualState(false);
  }

  function renderManualTerms() {
    elements.manualTerms.replaceChildren();
    if (!manualState) return;
    manualState.terms.forEach((term) => {
      const button = document.createElement('button');
      const used = manualState.used.has(term.index);
      button.type = 'button';
      button.className = 'manual-term';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(term.index === manualState.selected));
      button.dataset.used = String(used);
      button.disabled = used;
      button.textContent = `T${term.index} · ${shortExpression(term.text, 62)}`;
      button.addEventListener('click', () => {
        manualState.selected = term.index;
        renderManualTerms();
      });
      elements.manualTerms.appendChild(button);
    });
  }

  function renderManualHistory() {
    elements.manualHistory.replaceChildren();
    if (!manualState) return;
    manualState.history.forEach((snapshot, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.setAttribute('role', 'listitem');
      if (index === manualState.historyIndex) button.setAttribute('aria-current', 'step');
      const label = document.createElement('span');
      label.textContent = snapshot.label;
      const equation = document.createElement('span');
      equation.textContent = shortExpression(snapshot.equation, 140);
      button.append(label, equation);
      button.addEventListener('click', () => restoreManualSnapshot(index, false));
      elements.manualHistory.appendChild(button);
    });
  }

  function renderManualState(renderTree) {
    if (!manualState) return;
    elements.manualStateLabel.textContent = manualState.strategy === 'plus' ? 'U =' : 'R =';
    elements.manualExpression.textContent = manualState.expression;
    renderManualTerms();
    renderManualHistory();
    elements.manualUndo.disabled = manualState.historyIndex === 0;
    const selected = manualState.terms.find((term) => term.index === manualState.selected);
    const selectable = Boolean(selected && !manualState.used.has(selected.index));
    elements.manualPlus.disabled = !selectable || (manualState.strategy !== 'plus' && manualState.history.length > 1);
    elements.manualSub.disabled = !selectable || (manualState.strategy !== 'sub' && manualState.history.length > 1);
    if (renderTree) {
      ast = manualState.ast;
      rerenderLayout(null, true);
    }
  }

  function selectedManualTerm() {
    if (!manualState) return null;
    return manualState.terms.find((term) => term.index === manualState.selected) || null;
  }

  async function applyManualTerm(operation) {
    if (!manualState || !formalAnalysis) return;
    if (manualState.strategy !== operation) {
      if (manualState.history.length === 1) resetManual(operation);
      else {
        elements.proofStatus.textContent = '要切换 U/R，请先使用“转为补集”或重置手动证明。';
        return;
      }
    }
    const term = selectedManualTerm();
    if (!term || manualState.used.has(term.index)) return;
    elements.proofStatus.textContent = `正在由 covering.hpp ${operation === 'plus' ? '并入' : '扣除'} T${term.index}…`;
    try {
      const before = manualState.expression;
      const result = await Syntax.rewriteDocument(
        operation,
        before,
        term.text,
        { finiteExit: elements.finiteExit.checked },
        parseController && parseController.signal
      );
      manualState.expression = result.afterText;
      manualState.ast = result.after;
      manualState.used.add(term.index);
      const operator = operation === 'plus' ? '+' : '−';
      pushManualSnapshot(`${operator} T${term.index}`, `${before} ${operator} ${term.text} = ${result.afterText}`);
      const next = manualState.terms.find((item) => !manualState.used.has(item.index));
      manualState.selected = next ? next.index : null;
      renderManualState(true);
      const finished = operation === 'plus' ? result.afterText === '1' : result.afterText === '0';
      elements.proofStatus.textContent = finished
        ? `手动证明完成：${operation === 'plus' ? 'U = 1' : 'R = 0'}。`
        : `已按 covering.hpp 的 ${operation} 规则完成一步；可按任意顺序继续。`;
    } catch (error) {
      if (error.name === 'AbortError') return;
      elements.proofStatus.textContent = `手动步骤失败：${formalErrorText(error.message)}`;
    }
  }

  async function applyManualRewrite(operation, label) {
    if (!manualState) return;
    elements.proofStatus.textContent = `正在执行“${label}”…`;
    try {
      const before = manualState.expression;
      const result = await Syntax.rewriteDocument(
        operation,
        before,
        '',
        { finiteExit: elements.finiteExit.checked },
        parseController && parseController.signal
      );
      manualState.expression = result.afterText;
      manualState.ast = result.after;
      if (operation === 'complement') manualState.strategy = manualState.strategy === 'plus' ? 'sub' : 'plus';
      pushManualSnapshot(label, `${before} → ${result.afterText}`);
      renderManualState(true);
      elements.proofStatus.textContent = `已由 covering.hpp 完成“${label}”。`;
    } catch (error) {
      if (error.name === 'AbortError') return;
      elements.proofStatus.textContent = `“${label}”失败：${formalErrorText(error.message)}`;
    }
  }

  function applyFormalAnalysis(analysis) {
    formalAnalysis = analysis;
    renderVerifierSummary(analysis);
    renderAudit(analysis);
    resetManual('plus');
    renderAutomaticTrack(proofTrack);
    if (analysis.plus.finished && proofTrack === 'plus') {
      const suffix = analysis.audit.distinct.ok
        ? '同时，深度族互异检查通过。'
        : '但模深度发生碰撞，不能据此得到合法覆盖系统。';
      elements.proofStatus.textContent = `plus 已证明 E = 1。${suffix}`;
    }
  }

  function setWorkbenchMode(mode) {
    workbenchMode = mode;
    document.querySelectorAll('[data-workbench-mode]').forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.workbenchMode === mode));
    });
    const manual = mode === 'manual';
    elements.automaticWorkbench.hidden = manual;
    elements.automaticStrategies.hidden = manual;
    elements.manualWorkbench.hidden = !manual;
    elements.proofPlay.parentElement.hidden = manual;
    if (!formalAnalysis) return;
    if (manual) renderManualState(true);
    else {
      renderAutomaticTrack(proofTrack);
      updateProofSelection(true);
    }
  }

  const FORMAL_INPUT_DEFAULTS = Object.freeze({
    'verify-expression': '',
    'proof-expression': '',
    ring: 'Z[i]:(1+i)*{0}+(1+i)*{1}',
    free: '2 5 5 9 13 13',
    box: `# 经典覆盖的有限 Box 写法
axes: 2=2 3=3
cover:
  box{2:[0]}
  + box{2:[1,0]}
  + box{3:[0]}
  + box{2:[1], 3:[1]}
  + box{2:[1,1], 3:[2]}`,
    'suggest-box': `axes: 2=2 3=3
cover:
  box{2:[0]}
  + box{2:[1,0]}
  + box{3:[0]}`
  });

  const FORMAL_PARAMETER_META = Object.freeze({
    'cover-exact': [['状态上限', 2000000]],
    'placement-mass': [['状态上限', 2000000]],
    'obligations-exact': [['状态上限', 2000000]],
    'solve-x': [['CSP 节点', 20000000]],
    place: [['预算', 100000]],
    'place-point': [['样本', 2048], ['轮数', 3]],
    assign: [['样本缩放', 64]],
    'construct-context': [['见证数', 512], ['轮数', 3], ['背景数', 512]],
    'construct-reps': [['见证数', 512], ['轮数', 3], ['背景数', 2048]],
    'solve-reps': [['见证数', 1024], ['路径数', 8192], ['CSP 节点', 2000000]]
  });

  const FORMAL_BLOCK_COMMANDS = new Set(['diagnose-x', 'solve-x', 'place', 'place-point']);
  const FORMAL_NO_ID_COMMANDS = new Set([
    'verify-expression', 'proof-expression', 'ring', 'free', 'box', 'suggest-box',
    'upgrade44', 'self-test'
  ]);

  function formalInputCommand(command) {
    return Object.prototype.hasOwnProperty.call(FORMAL_INPUT_DEFAULTS, command);
  }

  function configureFormalCommand() {
    const command = elements.formalCommand.value;
    const usesInput = formalInputCommand(command);
    elements.formalInputField.hidden = !usesInput;
    elements.formalIdField.hidden = FORMAL_NO_ID_COMMANDS.has(command);
    elements.formalBlockField.hidden = !FORMAL_BLOCK_COMMANDS.has(command);
    const fields = [
      [elements.formalFirstField, elements.formalFirstLabel, elements.formalFirst],
      [elements.formalSecondField, elements.formalSecondLabel, elements.formalSecond],
      [elements.formalThirdField, elements.formalThirdLabel, elements.formalThird]
    ];
    const meta = FORMAL_PARAMETER_META[command] || [];
    fields.forEach(([field, label, input], index) => {
      const parameter = meta[index];
      field.hidden = !parameter;
      if (parameter) {
        label.textContent = parameter[0];
        input.value = parameter[1];
      }
    });
    if (usesInput) {
      const defaultValue = FORMAL_INPUT_DEFAULTS[command];
      elements.formalInput.value = defaultValue || elements.input.value;
    }
    if (command === 'upgrade44') elements.formalId.value = '44';
    elements.formalDownload.hidden = true;
    formalArtifact = '';
  }

  function destroyFormalWorker() {
    if (formalWorker) formalWorker.terminate();
    formalWorker = null;
  }

  function ensureFormalWorker() {
    if (formalWorker) return formalWorker;
    const url = new URL('tree/formal-worker.js?v=20260906b', document.baseURI);
    formalWorker = new Worker(url, { type: 'module' });
    formalWorker.addEventListener('error', (event) => {
      elements.formalRun.disabled = false;
      elements.formalCancel.disabled = true;
      elements.formalRunStatus.textContent = '高级形式化内核载入失败。';
      elements.formalOutput.textContent = event.message || 'Worker error';
      destroyFormalWorker();
    });
    return formalWorker;
  }

  function formalResultStatus(result) {
    if (!result.ok) return '执行失败';
    if (result.code === 0) return '验证通过';
    if (result.code === 3) return '结构通过，代表元仍待定';
    return '验证未通过';
  }

  function runFullFormalVerifier() {
    const command = elements.formalCommand.value;
    const requestId = ++formalRequestId;
    const worker = ensureFormalWorker();
    elements.formalRun.disabled = true;
    elements.formalCancel.disabled = false;
    elements.formalDownload.hidden = true;
    formalArtifact = '';
    elements.formalRunStatus.textContent = '正在浏览器工作线程中载入并运行原 C++ 验证器…';
    elements.formalOutput.textContent = '运行中；大型构造会生成数十万到上百万个深度族，请稍候。';
    const handle = (event) => {
      if (!event.data || event.data.requestId !== requestId) return;
      worker.removeEventListener('message', handle);
      elements.formalRun.disabled = false;
      elements.formalCancel.disabled = true;
      const result = event.data.result || { ok: false, code: 1, output: '', error: '没有返回结果' };
      elements.formalRunStatus.textContent = formalResultStatus(result);
      elements.formalOutput.textContent = [result.output, result.error].filter(Boolean).join('\n');
      formalArtifact = result.artifact || '';
      elements.formalDownload.hidden = !formalArtifact;
    };
    worker.addEventListener('message', handle);
    worker.postMessage({
      requestId,
      command,
      input: elements.formalInput.value,
      id: Number(elements.formalId.value),
      block: elements.formalBlock.value.trim(),
      first: Number(elements.formalFirst.value) || 0,
      second: Number(elements.formalSecond.value) || 0,
      third: Number(elements.formalThird.value) || 0
    });
  }

  function cancelFullFormalVerifier() {
    if (!formalWorker) return;
    ++formalRequestId;
    destroyFormalWorker();
    elements.formalRun.disabled = false;
    elements.formalCancel.disabled = true;
    elements.formalRunStatus.textContent = '已停止；下次运行会重新载入高级内核。';
    elements.formalOutput.textContent += '\n\n[已停止]';
  }

  function downloadLeanArtifact() {
    if (!formalArtifact) return;
    const blob = new Blob([formalArtifact], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `Cover${elements.formalId.value}.lean`;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  async function renderExpression(source, announce) {
    // Keep ordinary let/cover scripts on their existing proof path. The richer
    // construction dialect is selected by its list syntax or explicit import.
    if(/^\s*list\s/m.test(source)||/\b(?:qcm|repeat|map)\s*\(/.test(source)||
      construction&&/^\s*(?:let\s|cover\s*=|assume\s)/m.test(source)) {
      await loadConstruction(source,'粘贴的构造');return;
    }
    exitConstruction(false);
    if (parseController) parseController.abort();
    parseController = new AbortController();
    const currentController = parseController;
    clearProof('等待表达式解析。');
    try {
      elements.message.classList.remove('error');
      elements.message.textContent = '正在解析与检查…';
      const analysis = await Syntax.analyzeDocument(
        source,
        { finiteExit: elements.finiteExit.checked },
        currentController.signal
      );
      if (currentController !== parseController) return;
      ast = analysis.inputAst;
      rerenderLayout();
      const counts = countKinds(ast);
      elements.message.classList.remove('error');
      elements.message.textContent = announce || `分叉 ${counts.tree} · 叶子 ${counts.leaf} · 递归 ${counts.recursion}`;
      try {
        localStorage.setItem(STORAGE_KEY, source);
      } catch (error) {
        // Local persistence is optional.
      }
      applyFormalAnalysis(analysis);
    } catch (error) {
      if (error.name === 'AbortError' || currentController !== parseController) return;
      const position = Number.isInteger(error.position) ? `第 ${error.position + 1} 个字符：` : '';
      elements.message.classList.add('error');
      elements.message.textContent = `${position}${error.message}`;
    }
  }

  const constructionElement=id=>document.getElementById(`construction-${id}`);
  let constructionSvgURL=null;

  function refreshConstructionViewport() {
    if(!construction||!layout)return;
    // Bring newly exposed nodes to the same saved drag targets before painting.
    layout.nodes.forEach(node=>{
      if(scene?.drawNodes.has(node.id)&&drag)return;
      const p=particleFor(node.id);p.x=targetX(node);p.y=targetY(node);p.vx=0;p.vy=0;
    });
    createScene();
  }

  function setConstructionZoom() {
    if(!construction)return;
    const old=constructionScale;
    constructionScale=Number(constructionElement('zoom').value)/100;
    const x=(elements.viewport.scrollLeft+elements.viewport.clientWidth/2)/old;
    const y=(elements.viewport.scrollTop+elements.viewport.clientHeight/2)/old;
    setSvgSize();
    elements.viewport.scrollLeft=x*constructionScale-elements.viewport.clientWidth/2;
    elements.viewport.scrollTop=y*constructionScale-elements.viewport.clientHeight/2;
    constructionElement('zoom-value').value=`${Math.round(constructionScale*100)}%`;
    refreshConstructionViewport();
  }

  function locateConstructionRoot(id) {
    if(!construction)return;
    const root=layout.roots.find(r=>r.id===id);if(!root)return;
    const p=particleFor(id);
    elements.viewport.scrollLeft=Math.max(0,(root.x+root.width/2+rootOffset.x)*constructionScale-elements.viewport.clientWidth/2);
    elements.viewport.scrollTop=Math.max(0,(p.y-45)*constructionScale);
    constructionElement('root').value=id;
    refreshConstructionViewport();
  }

  function renderConstructionView() {
    ast=construction.unfolded();
    rerenderLayout();
    elements.viewport.scrollLeft=0;elements.viewport.scrollTop=0;
    const select=constructionElement('root');select.replaceChildren();
    const primes=[...new Set(layout.roots.map(r=>r.prime))];
    primes.forEach(prime=>{
      const roots=layout.roots.filter(r=>r.prime===prime);
      roots.forEach(r=>select.appendChild(new Option(String(prime),r.id)));
    });
    constructionElement('status').textContent=`${primes.length} 组素数根 · ${layout.nodes.size.toLocaleString()} 节点 · 完整覆盖尚未验证`;
    elements.message.textContent='';
    refreshConstructionViewport();
  }

  function exitConstruction(restore=true) {
    if(parseController)parseController.abort();
    if(constructionWorker)constructionWorker.terminate();constructionWorker=null;
    if(!construction)return;
    if(frame!==null)cancelAnimationFrame(frame);frame=null;
    construction=null;constructionRootY=new Map();constructionScale=1;
    document.body.classList.remove('showing-construction');
    elements.svg.style.width='';elements.svg.style.height='';
    if(constructionSvgURL)URL.revokeObjectURL(constructionSvgURL);constructionSvgURL=null;
    constructionElement('panel').hidden=true;
    document.querySelector('.proof-panel').hidden=false;
    elements.form.querySelector('.render-button').textContent='解析并验证';
    if(restore) {elements.input.value=previousExpression;renderExpression(previousExpression);}
  }

  function exportConstructionTree() {
    if(!construction)return;
    // Export the complete scene, not just the viewport DOM. Same node positions,
    // edges and notation as the interactive canvas; no formula-table fallback.
    const escape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
    const width=Number(elements.svg.getAttribute('width')),height=Number(elements.svg.getAttribute('height'));
    const parts=[`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><title>40 构造分叉树；完整覆盖尚未验证</title><rect width="100%" height="100%" fill="white"/><g font-family="Segoe UI, sans-serif" font-size="12" text-anchor="middle">`];
    const point=id=>({x:targetX(layout.nodes.get(id)),y:targetY(layout.nodes.get(id))});
    layout.edges.forEach(e=>{
      const a=point(e.from),n=layout.nodes.get(e.to),p=point(e.to),color=TreeDisplay.axisAppearance(layout.nodes.get(e.from).ast).color||'#27343a';
      let b=p;
      if(n.type==='recursion')b=TreeDisplay.arrowTip(a,p,24);
      else if(['notation','empty-run'].includes(n.type))b=TreeDisplay.arrowTip(a,p,Math.max(0,Math.hypot(p.x-a.x,p.y-a.y)-13));
      parts.push(`<path d="M${a.x},${a.y} L${b.x},${b.y}" fill="none" stroke="${color}" stroke-width="${n.type==='recursion'?1.8:1.25}"/>`);
      if(n.type==='recursion') {
        const angle=Math.atan2(b.y-a.y,b.x-a.x),back={x:b.x-5*Math.cos(angle),y:b.y-5*Math.sin(angle)};
        parts.push(`<path d="M${back.x+2.5*Math.sin(angle)},${back.y-2.5*Math.cos(angle)} L${b.x},${b.y} L${back.x-2.5*Math.sin(angle)},${back.y+2.5*Math.cos(angle)}" fill="none" stroke="${color}"/>`);
      }
    });
    layout.sums.forEach(sum=>{
      const p=point(sum.id),y=p.y;
      parts.push(`<text x="${p.x}" y="${y+4}" fill="#657473">${escape(sum.operator)}</text>`);
      sum.termIds.forEach(id=>{const c=point(id);parts.push(`<path d="M${p.x},${y+8} Q${(p.x+c.x)/2},${y+(c.y-y)*.54} ${c.x},${c.y}" fill="none" stroke="#657473"/>`);});
    });
    layout.nodes.forEach(n=>{
      if(n.id===layout.rootId)return;
      const p=point(n.id);
      if(n.type==='leaf'&&n.ast.value===1)parts.push(`<circle cx="${p.x}" cy="${p.y}" r="${settings.nodeRadius}" fill="#27343a"/>`);
      if(n.type==='tree')parts.push(`<text x="${p.x}" y="${p.y-10}" fill="${TreeDisplay.axisAppearance(n.ast).color}">${escape(n.ast.head)}</text>`);
      if(['notation','empty-run','recursive-token'].includes(n.type))parts.push(`<text x="${p.x}" y="${p.y+4}" fill="${n.type==='recursive-token'?window.CoveringConstruction.appearance(n.ast.arity).color:'#343d40'}">${escape(n.ast.label||'×'+n.ast.count)}</text>`);
      if(Number.isInteger(n.ast.branchIndex)&&((layout.nodes.get(n.parentId)?.ast.arity||0)>=5||n.ast.copyPort||(n.ast.branchCount||n.ast.count||1)>1)){
        const count=n.ast.branchCount||n.ast.count||1,label=count>1?`${n.ast.branchIndex}–${n.ast.branchIndex+count-1}`:n.ast.branchIndex;
        const at=n.type==='recursion'?TreeDisplay.arrowTip(point(n.parentId),p,24):p;
        parts.push(`<text x="${at.x}" y="${at.y+20}" font-size="9" fill="#8a8d89">${label}</text>`);
      }
    });
    parts.push('</g></svg>');
    if(constructionSvgURL)URL.revokeObjectURL(constructionSvgURL);
    constructionSvgURL=URL.createObjectURL(new Blob(parts,{type:'image/svg+xml;charset=utf-8'}));
    const link=constructionElement('svg');link.href=constructionSvgURL;
  }

  async function loadConstruction(source,label) {
    if(parseController)parseController.abort();
    parseController=new AbortController();const controller=parseController;
    if(constructionWorker)constructionWorker.terminate();
    clearProof('构造浏览只显示结构，不执行覆盖验证。');
    elements.message.classList.remove('error');elements.message.textContent='正在读取共享构造…';
    const worker=new Worker('tree/construction-worker.js?v=20260908b');constructionWorker=worker;
    try {
      const graph=await new Promise((resolve,reject)=>{
        const timeout=setTimeout(()=>{worker.terminate();reject(new Error('构造读取超时，请缩小文件后重试'));},45000);
        const cleanup=()=>clearTimeout(timeout);
        controller.signal.addEventListener('abort',()=>{cleanup();worker.terminate();reject(new DOMException('Aborted','AbortError'));},{once:true});
        worker.onmessage=event=>{cleanup();resolve(event.data);};
        worker.onerror=event=>{cleanup();reject(new Error(event.message||'构造内核载入失败'));};
        worker.postMessage({source});
      });
      worker.terminate();if(constructionWorker===worker)constructionWorker=null;
      if(controller!==parseController)return;
      if(!graph.ok)throw new Error(graph.error);
      if(!construction) {
        previousExpression=elements.input.value;
        if(/^\s*(?:let\s|list\s|cover\s*=)/m.test(previousExpression)) {
          previousExpression='2↑';
          try {previousExpression=localStorage.getItem(STORAGE_KEY)||previousExpression;}catch(error) { /* optional storage */ }
        }
      }
      construction=window.CoveringConstruction.model(graph);
      constructionScale=1;
      constructionElement('zoom').value='100';
      document.body.classList.add('showing-construction');
      elements.input.value=source;
      elements.form.querySelector('.render-button').textContent='显示构造';
      document.querySelector('.proof-panel').hidden=true;
      constructionElement('panel').hidden=false;
      constructionElement('note').textContent=`来源：${label}\n${graph.note}${graph.assumptions.length?'假设：'+graph.assumptions.join(', '):''}`;
      renderConstructionView();
      constructionElement('source').textContent=graph.cover;
      constructionElement('map-help').hidden=!Object.hasOwn(graph.names,'S423');
      constructionElement('map').innerHTML=window.NielsenMap.svg();
    } catch(error) {
      worker.terminate();
      if(error.name==='AbortError'||controller!==parseController)return;
      elements.message.classList.add('error');elements.message.textContent=error.message;
    }
  }

  async function loadBuiltinConstruction() {
    try {
      const response=await fetch('tree/40.nrec');
      if(!response.ok)throw new Error('40 构造文件读取失败');
      await loadConstruction(await response.text(),'40.nrec（论文构造转录，完整覆盖尚未验证）');
    } catch(error) {elements.message.classList.add('error');elements.message.textContent=error.message;}
  }

  document.getElementById('load-construction').addEventListener('click',loadBuiltinConstruction);
  constructionElement('file').addEventListener('change',async event=>{
    const file=event.target.files[0];if(!file)return;
    if(file.size>4*1024*1024) {elements.message.textContent='请选择不超过 4 MiB 的构造文件';return;}
    await loadConstruction(await file.text(),file.name);event.target.value='';
  });

  constructionElement('root').addEventListener('change',e=>locateConstructionRoot(e.target.value));
  constructionElement('zoom').addEventListener('input',setConstructionZoom);
  constructionElement('home').addEventListener('click',()=>{
    constructionElement('zoom').value='100';setConstructionZoom();
    elements.viewport.scrollLeft=0;elements.viewport.scrollTop=0;refreshConstructionViewport();
  });
  constructionElement('svg').addEventListener('click',exportConstructionTree);
  constructionElement('close').addEventListener('click',()=>exitConstruction());
  constructionElement('map').addEventListener('click',e=>{
    const prime=Number(e.target.closest('[data-prime]')?.dataset.prime);
    const root=layout?.roots.find(r=>r.prime===prime);if(root)locateConstructionRoot(root.id);
  });
  constructionElement('map').addEventListener('keydown',e=>{
    if(!['Enter',' '].includes(e.key))return;
    const prime=Number(e.target.closest('[data-prime]')?.dataset.prime),root=layout?.roots.find(r=>r.prime===prime);
    if(root){e.preventDefault();locateConstructionRoot(root.id);}
  });
  elements.viewport.addEventListener('scroll',()=>{
    if(!construction||drag)return;
    clearTimeout(constructionRefresh);
    constructionRefresh=setTimeout(refreshConstructionViewport,70);
  });

  function syncSettingsControls() {
    document.querySelectorAll('[data-setting]').forEach((input) => {
      const key = input.dataset.setting;
      input.value = settings[key];
      const output = input.parentElement.querySelector('output');
      if (output) output.value = settings[key];
    });
  }

  function persistSettings() {
    try {
      localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (error) {
      // Local persistence is optional.
    }
  }

  function scheduleSettingsRender() {
    window.clearTimeout(settingsTimer);
    settingsTimer = window.setTimeout(() => {
      rerenderLayout('设置已更新。');
    }, 55);
  }

  elements.form.addEventListener('submit', (event) => {
    event.preventDefault();
    renderExpression(elements.input.value);
  });

  elements.proofPrevious.addEventListener('click', () => selectProofFrame(proofIndex - 1));
  elements.proofNext.addEventListener('click', () => selectProofFrame(proofIndex + 1));
  elements.proofPlay.addEventListener('click', startProofPlayback);
  elements.proofDetailToggle.addEventListener('click', () => {
    const opening = elements.proofDetail.hidden;
    elements.proofDetail.hidden = !opening;
    elements.proofDetailToggle.setAttribute('aria-expanded', String(opening));
    elements.proofDetailToggle.textContent = opening ? '收起内部等式' : '查看内部等式';
  });

  document.querySelectorAll('[data-workbench-mode]').forEach((button) => {
    button.addEventListener('click', () => setWorkbenchMode(button.dataset.workbenchMode));
  });

  document.querySelectorAll('[data-proof-track]').forEach((button) => {
    button.addEventListener('click', () => renderAutomaticTrack(button.dataset.proofTrack));
  });

  elements.finiteExit.addEventListener('change', () => {
    renderExpression(
      elements.input.value,
      elements.finiteExit.checked
        ? '已启用有限退出解释；sub 可忽略永不退出的递归尾。'
        : '已恢复严格无限递归语义。'
    );
  });

  elements.manualPlus.addEventListener('click', () => applyManualTerm('plus'));
  elements.manualSub.addEventListener('click', () => applyManualTerm('sub'));
  elements.manualComplement.addEventListener('click', () => applyManualRewrite('complement', '转为补集'));
  elements.manualUnfold.addEventListener('click', () => applyManualRewrite('unfold', '展开箭头一层'));
  elements.manualSimplify.addEventListener('click', () => applyManualRewrite('simplify', '规范化'));
  elements.manualUndo.addEventListener('click', () => {
    if (!manualState || manualState.historyIndex === 0) return;
    restoreManualSnapshot(manualState.historyIndex - 1, true);
  });
  elements.manualReset.addEventListener('click', () => resetManual('plus'));

  elements.formalCommand.addEventListener('change', configureFormalCommand);
  elements.formalRun.addEventListener('click', runFullFormalVerifier);
  elements.formalCancel.addEventListener('click', cancelFullFormalVerifier);
  elements.formalDownload.addEventListener('click', downloadLeanArtifact);

  elements.input.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      renderExpression(elements.input.value);
    }
  });

  elements.settingsToggle.addEventListener('click', () => {
    const opening = elements.settingsPanel.hidden;
    elements.settingsPanel.hidden = !opening;
    elements.settingsToggle.setAttribute('aria-expanded', String(opening));
  });

  document.querySelectorAll('[data-setting]').forEach((input) => {
    input.addEventListener('input', () => {
      const key = input.dataset.setting;
      settings[key] = Number(input.value);
      const output = input.parentElement.querySelector('output');
      if (output) output.value = input.value;
      persistSettings();
      scheduleSettingsRender();
    });
  });

  elements.settingsReset.addEventListener('click', () => {
    settings = Object.assign({}, DEFAULT_SETTINGS);
    syncSettingsControls();
    persistSettings();
    scheduleSettingsRender();
  });

  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || elements.settingsPanel.hidden) return;
    elements.settingsPanel.hidden = true;
    elements.settingsToggle.setAttribute('aria-expanded', 'false');
    elements.settingsToggle.focus();
  });

  elements.reset.addEventListener('click', () => {
    if (!ast) return;
    if (frame !== null) cancelAnimationFrame(frame);
    frame = null;
    lastFrameTime = null;
    resetPhysicalState();
    updateScene();
    wake();
    elements.message.classList.remove('error');
    elements.message.textContent = '布局已复位。';
  });

  elements.svg.addEventListener('pointermove', moveDrag);
  elements.svg.addEventListener('pointerup', endDrag);
  elements.svg.addEventListener('pointercancel', endDrag);

  window.addEventListener('resize', () => {
    window.clearTimeout(resizeTimer);
    resizeTimer = window.setTimeout(() => {
      if (!ast) return;
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      lastFrameTime = null;
      if(!construction){layout = computeLayout(ast);resetPhysicalState();}
      setSvgSize();createScene();
      if(!construction)wake();
    }, 150);
  });

  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) elements.input.value = saved;
  } catch (error) {
    // Local persistence is optional.
  }
  syncSettingsControls();
  configureFormalCommand();
  setWorkbenchMode(workbenchMode);
  if(new URLSearchParams(location.search).get('construction')==='40')loadBuiltinConstruction();
  else renderExpression(elements.input.value);
})();
