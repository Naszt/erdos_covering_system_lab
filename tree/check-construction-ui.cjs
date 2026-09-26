const {chromium}=require(process.env.PLAYWRIGHT_PACKAGE||'C:/Users/Naszt/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path=require('node:path');
const assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({channel:'msedge',headless:true});
 const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto('http://127.0.0.1:4173/tree.html?construction=40');
 await page.locator('#construction-root option').first().waitFor({state:'attached'});
 await page.selectOption('#construction-root',{label:'11'});
 await page.locator('#canvas-viewport').scrollIntoViewIfNeeded();
 await page.screenshot({path:path.join(__dirname,'../tmp/11-'+(process.argv[2]||'check')+'.png')});
 console.log(await page.evaluate(()=>({status:document.querySelector('#construction-status').textContent,
   canvas:document.querySelector('#tree-canvas').getAttribute('viewBox'),
   nodes:document.querySelectorAll('.node-hit').length,
   root:document.querySelector('#construction-root').value})));
 if(process.argv[2]!=='before'){
  const names=await page.locator('#construction-root option').allTextContents();
  assert.equal(names.length,27);assert.ok(!names.some(n=>/[.·]/.test(n)));
  const id=await page.locator('#construction-root').inputValue();
  const root=page.locator(`[data-node-id="${id}"]`),before=await root.boundingBox();
  await page.mouse.move(before.x+before.width/2,before.y+before.height/2);
  await page.mouse.down();await page.mouse.move(before.x+before.width/2+15,before.y+before.height/2+15,{steps:8});await page.mouse.up();
  await page.waitForTimeout(600);
  const after=await root.boundingBox();assert.ok(after.x>before.x+5&&after.y>before.y+5);
  assert.equal(await page.locator('#tree-canvas').evaluate(n=>n.innerHTML.includes('NaN')),false);
  await page.screenshot({path:path.join(__dirname,'../tmp/11-drag.png')});
  await page.selectOption('#construction-root',{label:'3'});
  await page.screenshot({path:path.join(__dirname,'../tmp/3-group.png')});
  await page.selectOption('#construction-root',{label:'53'});
  assert.ok((await page.locator('#tree-canvas .construction-reference text').allTextContents()).some(t=>/^\*\d+$/.test(t)));
  await page.locator('#construction-close').click();
  await page.locator('#expression').fill('2↑+3↑');
  await page.locator('.render-button').click();
  await page.locator('.recursive-token').first().waitFor();
  assert.deepEqual(await page.locator('.recursive-token').allTextContents(),['▲','◆']);
  assert.equal(await page.locator('.node-hit').first().getAttribute('r'),'12');
 }
 assert.deepEqual(errors,[]);
 console.log({errors});await browser.close();
})().catch(e=>{console.error(e);process.exitCode=1;});
