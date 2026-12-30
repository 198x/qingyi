import { createRequire } from "node:module";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { mkdirSync, cpSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import assert from "node:assert/strict";
const { chromium } = createRequire(import.meta.url)("playwright");
const release = process.argv.includes("--release");
const ext = resolve(release ? "extension" : ".work/test-extension");
mkdirSync(".work",{recursive:true});
// Headless Chromium cannot answer the native permission prompt. Grant only
// the loopback test host in a separate test copy. Expose the menu handler
// only in that copy because headless tabs have no native context menu.
if (!release) {
  cpSync(resolve("extension"), ext, {recursive:true});
  appendFileSync(resolve(ext,"worker.js"),"\nglobalThis.testSelection = translateSelection;\n");
  const manifestPath = resolve(ext,"manifest.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  manifest.host_permissions.push("http://127.0.0.1/*");
  manifest.optional_host_permissions = manifest.optional_host_permissions.filter(x=>x!=="http://127.0.0.1/*");
  writeFileSync(manifestPath, JSON.stringify(manifest));
}
const original = "This domain is for use in documentation examples without needing permission.";
const translated = "此域名可用于文档示例，无须获得许可。";
const requests = [];
let fail = false;
let delay = false;
function complete(body, auth, custom) {
  const rows = JSON.parse(body.messages.at(-1).content);
  requests.push({texts:rows.map(r=>r.text), model:body.model, custom, authMatches:auth === "Bearer " + (custom ? "local-placeholder" : "offline-placeholder"), thinking:body.thinking});
  const output = rows.map(({id,text})=>({id,text:text===original?translated:text==="Good morning."?"早上好。":text.startsWith("Unsafe")?"<b>安全显示</b>":"中文译文 " + id}));
  return JSON.stringify({choices:[{finish_reason:"stop",message:{role:"assistant",content:JSON.stringify(output.reverse())}}]});
}
const server = createServer(async(req,res)=>{
  if(req.url !== "/v1/chat/completions" || req.method!=="POST"){res.writeHead(404).end();return}
  let body="";
  for await (const chunk of req) body+=chunk;
  res.writeHead(200,{"content-type":"application/json"});
  res.end(complete(JSON.parse(body),req.headers.authorization,true));
});
await new Promise(r=>server.listen(0,"127.0.0.1",r));
const customURL="http://127.0.0.1:"+server.address().port+"/v1";
let ctx;
try {
  ctx=await chromium.launchPersistentContext("",{
    channel:"chromium",headless:true,locale:"zh-CN",
    args:["--disable-extensions-except="+ext,"--load-extension="+ext,"--no-proxy-server","--host-resolver-rules=EXCLUDE 127.0.0.1, MAP * ~NOTFOUND"]
  });
  ctx.setDefaultTimeout(4500);
  ctx.on("requestfailed",req=>console.log("Failed request:",new URL(req.url()).hostname,req.failure()?.errorText));
  const sw=ctx.serviceWorkers()[0]||await ctx.waitForEvent("serviceworker");
  const id=new URL(sw.url()).host;
  // Host permission is already present for this intercepted fixture domain.
  // A programmatically opened test tab does not receive a toolbar activeTab gesture.
  const page=ctx.pages()[0];
  await ctx.route("https://api.deepseek.com/**",async route=>{
    const req=route.request();
    if(req.url()==="https://api.deepseek.com/fixture")return route.fulfill({
      contentType:"text/html;charset=utf-8",
      body:'<!doctype html><html lang="en"><body><article><h1>Example Domain</h1><p>'+original+'</p><p>'+original+'</p><p>Unsafe markup.</p><p>这是一段中文。</p><pre>ignored code</pre><p style="display:none">ignored hidden</p><div contenteditable>ignored private</div><p>Test <code>ignored literal</code> text.</p><div style="height:1900px"></div><p id="far">Far below the viewport.</p></article></body></html>'
    });
    if(req.url()!=="https://api.deepseek.com/chat/completions")return route.abort();
    if(fail)return route.fulfill({status:401,body:"denied"});
    const body=complete(req.postDataJSON(),req.headers().authorization,false);
    if(delay)await new Promise(r=>setTimeout(r,650));
    await route.fulfill({contentType:"application/json",body}).catch(()=>{});
  });
  await page.goto("https://api.deepseek.com/fixture");
  const panel=await ctx.newPage();
  panel.on("pageerror",e=>console.log("panel error",e.name,e.message.slice(0,100)));
  async function open(){
    await page.bringToFront();
    await panel.goto("chrome-extension://"+id+"/popup.html");
    await panel.locator("#toggle:enabled").waitFor();
    assert.equal(await panel.locator("#notice.bad").count(),0,"panel failed to initialize");
  }
  const click=selector=>panel.locator(selector).click();
  const notice=async text=>panel.locator("#notice").filter({hasText:text}).waitFor();
  const shot=async name=>panel.locator("body").screenshot({path:".work/"+name+".png"});
  const card=page.locator("[data-qingyi-selection]");
  async function selectAndTranslate(selector, text) {
    const anchor = await page.locator(selector).first().evaluate((node,text)=>{
      const range=document.createRange();
      const start=node.firstChild.data.indexOf(text);
      range.setStart(node.firstChild,start);
      range.setEnd(node.firstChild,start+text.length);
      window.getSelection().removeAllRanges();
      window.getSelection().addRange(range);
      return range.getBoundingClientRect().bottom;
    },text);
    await sw.evaluate(async selectionText=>{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
      await self.testSelection({selectionText,frameId:0},tab);
    },await page.evaluate(()=>getSelection().toString()));
    await card.waitFor();
    const box=await card.boundingBox();
    assert.ok(box.y>=0 && box.y+box.height<=page.viewportSize().height);
    assert.ok(Math.abs(box.y-anchor-10)<2);
    assert.equal(await card.count(),1);
  }
  // Simulate legacy v1.0 settings, which did not distinguish local mode.
  await sw.evaluate(()=>chrome.storage.local.set({active:"deepseek"}));
  await open();
  if (release) await shot("popup");
  assert.equal(await panel.getAttribute("#local","aria-pressed"),"true");
  assert.equal(await panel.isVisible("#config"),false);
  assert.equal(await panel.isVisible("#apple"),process.platform==="darwin");
  assert.equal(await panel.locator("body").evaluate(el=>el.scrollWidth<=365),true);
  async function injectTranslator(mode) {
    await sw.evaluate(async mode=>{
      const [tab]=await chrome.tabs.query({active:true,currentWindow:true});
      await chrome.scripting.executeScript({target:{tabId:tab.id},args:[mode],func:mode=>{
        Object.defineProperty(globalThis,"Translator",{configurable:true,value:{
          availability:async()=>mode,
          create:async options=>{
            if(options.sourceLanguage!=="en" || options.targetLanguage!=="zh")throw Error("pair");
            return {translate:async t=>"本机译文 "+t.length,destroy:()=>{}};
          }
        }});
      }});
    }, mode);
  }
  await injectTranslator("available");
  if (!release) {
    await selectAndTranslate("p","documentation examples");
    await selectAndTranslate("h1","Domain");
    await page.keyboard.press("Escape");
    await card.waitFor({state:"detached"});
    assert.equal(requests.length,0);
    console.log("PASS local selection placement, replacement, Escape");
  }
  await click("#toggle");
  await page.locator("p [data-qingyi-output]").first().waitFor();
  assert.ok((await page.locator("p [data-qingyi-output]").first().textContent()).startsWith("本机译文"));
  await click("#toggle");await notice("已还原");
  await injectTranslator("unavailable");
  await click("#toggle");
  await page.getByText(/手动切换引擎/).waitFor();
  assert.equal(requests.length,0);
  await click("#toggle");await notice("已还原");
  console.log("PASS local default, legacy migration, injected translator, no cloud fallback");
  await click("#deepseek");
  assert.equal(await panel.locator("#model").inputValue(),"deepseek-flash");
  await click("#toggle");await notice("API Key");
  await panel.fill("#key","offline-placeholder");
  await click("#probe");await notice("连接成功");
  await click("#toggle");await notice("正在查找");
  await page.locator("p [data-qingyi-output]").first().waitFor();
  const out="[data-qingyi-output]";
  assert.equal(await page.getByText(translated,{exact:true}).count(),2);
  assert.equal(await page.locator(out+" b").count(),0);
  assert.equal(await page.getByText("<b>安全显示</b>",{exact:true}).count(),1);
  assert.ok(requests.every(r=>r.authMatches && r.model==="deepseek-flash" && r.thinking.type==="disabled"));
  const sent=requests.flatMap(r=>r.texts);
  assert.equal(sent.filter(t=>t===original).length,1);
  assert.ok(!sent.some(t=>/ignored|Far below|中文/.test(t)));
  if (!release) {
    const count=requests.length;
    await selectAndTranslate("p","without needing permission");
    assert.deepEqual(requests.slice(count).flatMap(r=>r.texts),["without needing permission"]);
    await page.mouse.click(2,2);
    await card.waitFor({state:"detached"});
    assert.equal(await page.getByText(translated,{exact:true}).count(),2);
    console.log("PASS cloud selection only, outside dismissal, full-page session retained");
  }
  console.log("PASS DeepSeek preset, mock translation, deduplication, hidden/code/editable exclusions, safe rendering");
  await page.evaluate(()=>document.querySelector("h1").insertAdjacentHTML("afterend","<p id='dynamic'>Dynamically inserted text.</p>"));
  await page.locator("#dynamic "+out).waitFor();
  await page.locator("#dynamic").evaluate(el=>el.firstChild.data="Changed paragraph text.");
  await page.waitForTimeout(850);
  assert.ok(requests.flatMap(r=>r.texts).includes("Changed paragraph text."));
  await page.locator("#far").scrollIntoViewIfNeeded();
  await page.locator("#far "+out).waitFor();
  await click("#toggle");await notice("已还原");
  assert.equal(await page.locator(out).count(),0);
  assert.equal(await page.locator("#dynamic").textContent(),"Changed paragraph text.");
  assert.equal(await page.getByText(original,{exact:true}).count(),2);
  console.log("PASS dynamic insert/update, scroll, restore");
  await page.locator("#far").evaluate(el=>el.textContent="A complete sentence for testing long paragraphs. ".repeat(120));
  const before = requests.length;
  await click("#toggle");
  await page.locator("#far "+out).waitFor();
  const longTexts = requests.slice(before).flatMap(r=>r.texts);
  assert.ok(longTexts.length >= 2 && longTexts.every(t=>t.length<=2800));
  assert.equal(longTexts.join(""),"A complete sentence for testing long paragraphs. ".repeat(120).trim());
  await click("#toggle");await notice("已还原");
  const protectedStorage = await sw.evaluate(async()=>{
    const [tab] = await chrome.tabs.query({active:true,currentWindow:true});
    const [access] = await chrome.scripting.executeScript({target:{tabId:tab.id},func:async()=>{
      try { return !(await chrome.storage.local.get("profiles")).profiles; } catch { return true; }
    }});
    return access.result;
  });
  assert.equal(protectedStorage,true);
  console.log("PASS long paragraph splitting and storage isolation");
  await open();
  assert.equal(await panel.locator("#key").inputValue(),"");
  if (!release) {
  await click("#custom");
  await panel.fill("#url",customURL);
  await panel.fill("#model","custom-model");
  await click("#probe");await notice("API Key");
  await panel.fill("#key","local-placeholder");
  await click("#probe");await notice("连接成功");
  await click("#save");await notice("设置已保存");
  await shot("custom");
  await click("#toggle");
  await page.locator("#far "+out).waitFor();
  assert.ok(requests.filter(r=>r.custom).length>=2);
  assert.ok(requests.filter(r=>r.custom).every(r=>r.authMatches && r.model==="custom-model" && !r.thinking));
  await click("#toggle");await notice("已还原");
  console.log("PASS custom OpenAI-compatible local HTTP server, key isolation");
  panel.once("dialog",dialog=>dialog.accept());
  await click("#remove");await notice("已清除配置");
  assert.equal(await sw.evaluate(async()=>!!(await chrome.storage.local.get("profiles")).profiles.custom),false);
  console.log("PASS clearing custom configuration");
  await click("#deepseek");
  }
  fail=true;
  await click("#toggle");await page.getByText(/401/).waitFor({timeout:7000});await notice("401");
  await click("#toggle");await notice("已还原");
  fail=false;delay=true;
  await click("#toggle");await page.waitForTimeout(250);await click("#toggle");
  await page.waitForTimeout(850);
  assert.equal(await page.locator(out).count(),0);
  console.log("PASS service failure and cancellation");
  await panel.addInitScript(()=>{
    chrome.runtime.getPlatformInfo=async()=>({os:"mac"});
  });
  await open();
  await click("#apple");
  assert.equal(await panel.locator("#extId").textContent(),id);
  assert.ok(await panel.locator("#appleTest").isVisible());
  assert.ok(!await panel.isVisible("#config"));
  if (release) await shot("apple");
  console.log("PASS simulated macOS Apple panel and extension ID");
} catch(error){
  for (const tab of ctx?.pages()||[]) if(tab.url().startsWith("chrome-extension://"))
    console.log("UI:",(await tab.locator("#notice").textContent().catch(()=>""))?.slice(0,120));
  throw error;
} finally {
  await ctx?.close();
  server.close();
}
