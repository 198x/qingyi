import test from "node:test";
import assert from "node:assert/strict";
import { appleTranslate } from "../extension/apple.js";
import "../extension/local.js";

test("Chrome 翻译复用英中实例，取消时释放资源", async t => {
  let destroyed = 0;
  let created = 0;
  globalThis.Translator = {
    availability: async pair => {
      assert.deepEqual(pair, { sourceLanguage: "en", targetLanguage: "zh" });
      return "available";
    },
    create: async () => {
      created++;
      return { translate: async input => input + "译", destroy() { destroyed++; } };
    }
  };
  t.after(()=>delete globalThis.Translator);
  const c = new AbortController();
  const fn = await globalThis.openQingyiTranslator(c.signal,()=>{});
  assert.deepEqual(await fn(["a","b"]),["a译","b译"]);
  assert.deepEqual(await fn(["c"]),["c译"]);
  assert.equal(created,1);
  c.abort();
  await assert.rejects(fn(["d"]));
  assert.equal(destroyed,1);
});

test("API 缺失或语言包不可用时明确提示",async t=>{
  const init=()=>globalThis.openQingyiTranslator(new AbortController().signal,()=>{});
  await assert.rejects(init(),/Chrome 138/);
  globalThis.Translator={availability:async()=>"unavailable",create:async()=>assert.fail()};
  t.after(()=>delete globalThis.Translator);
  await assert.rejects(init(),/手动切换引擎/);
});

test("模拟 Apple 本机通信，仅向指定组件发送文本，校验错误及返回条数",async t=>{
  let os="win", authorized=false, response;
  globalThis.chrome={
    permissions:{contains:async()=>authorized},
    runtime:{
      getPlatformInfo:async()=>({os}),
      sendNativeMessage:async(name,payload)=>{
        assert.equal(name,"org.qingyi.translate");
        assert.deepEqual(payload,{texts:["Hello"]});
        return response;
      }
    }
  };
  t.after(()=>delete globalThis.chrome);
  const run=()=>appleTranslate(["Hello"]);
  await assert.rejects(run(),/Mac/);
  os="mac";
  await assert.rejects(run(),/启用/);
  authorized=true;
  response={error:"languages"};
  await assert.rejects(run(),/语言包/);
  response={values:[]};
  await assert.rejects(run(),/失败/);
  response={values:["你好"]};
  assert.deepEqual(await run(),["你好"]);
});
