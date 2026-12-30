import { test } from "node:test";
import assert from "node:assert/strict";
import { decode, profile, endpoint, defaults, translate, UserError } from "../extension/engine.js";

test("默认使用 DeepSeek 官方端点，忽略覆盖地址", () => {
  const p = profile({kind: "deepseek", model: "deepseek-flash", key: "placeholder", url: "https://example.org/"});
  assert.equal(p.url, "https://api.deepseek.com/chat/completions");
  assert.equal(p.model, defaults.deepseek.model);
});

test("自定义服务支持基础 URL、完整端点和本机服务", () => {
  for (const path of ["/v1", "/v1/", "/v1/chat/completions", "/v1/chat/completions/"])
    assert.equal(endpoint("https://example.org" + path).url, "https://example.org/v1/chat/completions");
  assert.equal(endpoint("http://localhost:8181/v1").origin, "http://localhost/*");
});

test("拒绝不安全的地址与隐含身份信息", () => {
  for (const url of ["http://host.test", "ftp://localhost", "https://a@host.test", "https://host.test?q=1", "https://host.test/#x", "javascript:void(0)"])
    assert.throws(() => endpoint(url), UserError);
});

test("更换域名、端口或路径时不沿用原 Key", () => {
  const saved = {url: "https://example.org/v1/chat/completions", key:"placeholder"};
  const input = {kind:"custom", url:"https://example.org/v1", model:"test"};
  assert.equal(profile(input, saved).key, saved.key);
  for (const url of ["https://example.org/v2", "https://example.org:3000/v1","https://example.net/v1"])
    assert.throws(() => profile({...input,url}, saved), UserError);
});

test("重排批量结果，拒绝缺失、重复或空结果", () => {
  const json = JSON.stringify([{id: 1, text:"二"},{id:0,text:"一"}]);
  assert.deepEqual(decode(json,2),["一","二"]);
  assert.deepEqual(decode("单条译文",1),["单条译文"]);
  for(const body of ["[]","无效文本",'[{"id":0,"text":"a"},{"id":0,"text":"b"}]', '[{"id":0,"text":" "},{"id":1,"text":"b"}]'])
    assert.throws(() => decode(body,2),UserError);
});

test("接口错误不会透传响应体",async t => {
  t.mock.method(globalThis,"fetch",async()=>new Response("private diagnostic",{status:401}));
  await assert.rejects(translate({...defaults.deepseek,key:"placeholder"},["Test"]),e=>e.message.includes("401")&&!e.message.includes("diagnostic"));
});
