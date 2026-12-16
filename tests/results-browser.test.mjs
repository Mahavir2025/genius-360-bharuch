import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createHash } from "node:crypto";
import test from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import { fixture, fixtureCode } from "./results-fixture.mjs";

const browserPath = process.env.RESULTS_TEST_CHROMIUM ??
  "C:/Program Files/Google/Chrome/Application/chrome.exe";
const artifactRoot = resolve(process.env.RESULTS_QA_OUTPUT ?? "coverage/results-artifacts");
const downloadName = "Genius360-Result-GUJ090.png";
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

test("desktop and mobile portal, native dialog, fixed template pixels and identical PNG download", { timeout: 90_000 }, async (t) => {
  assert.ok(existsSync(browserPath), "Set RESULTS_TEST_CHROMIUM to your Chrome or Chromium executable.");
  mkdirSync(artifactRoot, { recursive: true });
  const artifacts = mkdtempSync(join(artifactRoot, "run-"));
  t.diagnostic("Browser artifacts: " + artifacts);
  const { state, start } = await fixture(t);
  const app = await start({ browser: true });
  const longName = state.rows[3][0];
  const profile = mkdtempSync(join(tmpdir(), "genius-results-browser-"));
  const chrome = spawn(browserPath, [
    "--headless=new", "--disable-gpu", "--disable-background-networking", "--no-first-run",
    "--no-default-browser-check", "--disable-extensions", "--remote-debugging-port=0",
    "--user-data-dir=" + profile, "about:blank",
  ], { windowsHide: true });
  t.after(async () => {
    if (chrome.exitCode !== null) return;
    const exit = once(chrome, "exit");
    chrome.kill();
    await exit;
  });
  let debuggerPort;
  for (let attempt = 0; attempt < 120; attempt++) {
    const path = join(profile, "DevToolsActivePort");
    if (existsSync(path)) {
      debuggerPort = readFileSync(path, "utf8").split(/\r?\n/)[0];
      if (debuggerPort) break;
    }
    await delay(100);
  }
  assert.ok(debuggerPort, "Chromium did not start.");
  const [target] = await fetch("http://127.0.0.1:" + debuggerPort + "/json/list", {
    signal: AbortSignal.timeout(5000),
  }).then((response) => response.json());
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await once(socket, "open", { signal: AbortSignal.timeout(5000) });
  t.after(() => socket.close());
  const callbacks = new Map();
  let id = 0;
  const exceptions = [];
  function send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const messageId = ++id;
      const timer = setTimeout(() => {
        callbacks.delete(messageId);
        reject(Error("DevTools command timed out: " + method));
      }, 10000);
      callbacks.set(messageId, {
        resolve: (value) => { clearTimeout(timer); resolve(value); },
        reject: (value) => { clearTimeout(timer); reject(value); },
      });
      socket.send(JSON.stringify({ id: messageId, method, params }));
    });
  }
  socket.addEventListener("message", ({ data }) => {
    const event = JSON.parse(data);
    if (event.id) {
      const handler = callbacks.get(event.id);
      callbacks.delete(event.id);
      if (event.error) handler?.reject(Error(event.error.message));
      else handler?.resolve(event.result);
    }
    if (event.method === "Runtime.exceptionThrown") exceptions.push(event.params.exceptionDetails.text);
    if (event.method === "Fetch.requestPaused") {
      const { requestId, request } = event.params;
      const local = request.url.startsWith(app.base + "/") || /^data:(image\/png|audio\/wav);/.test(request.url);
      const operation = local ? send("Fetch.continueRequest", { requestId })
        : send("Fetch.failRequest", { requestId, errorReason: "BlockedByClient" });
      void operation.catch(() => undefined);
    }
  });
  const q = JSON.stringify;
  async function evaluate(expression) {
    const response = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (response.exceptionDetails) throw Error(JSON.stringify(response.exceptionDetails));
    return response.result.value;
  }
  async function wait(expression, label, timeout = 8000) {
    const until = performance.now() + timeout;
    while (performance.now() < until) {
      if (await evaluate(expression)) return;
      await delay(35);
    }
    throw Error("Timed out waiting for " + label);
  }
  async function click(selector, scroll = true) {
    const point = await evaluate(["(() => { const e=document.querySelector(", q(selector), ");",
      "if(!e) return null;", scroll ? 'e.scrollIntoView({block:"center",behavior:"instant"});' : "",
      "const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;",
      "return e.contains(document.elementFromPoint(x,y)) ? {x,y} : null; })()"].join(""));
    assert.ok(point, "Click target missing or obscured: " + selector);
    await send("Input.dispatchMouseEvent", { type: "mousePressed", button: "left", buttons: 1, clickCount: 1, ...point });
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", button: "left", buttons: 0, clickCount: 1, ...point });
  }
  async function key(name, code) {
    const params = { key: name, code: name, windowsVirtualKeyCode: code };
    await send("Input.dispatchKeyEvent", { type: "rawKeyDown", ...params });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
  }
  async function screenshot(name) {
    const { data } = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
    writeFileSync(join(artifacts, name + ".png"), Buffer.from(data, "base64"));
  }
  const heading = "#results-dialog-title";
  const image = "dialog img[src^='blob:']";
  const select = "#results li button";
  const download = "dialog a[download]";
  const findAnother = "dialog > div > header ~ div:last-child button";
  async function find(seat) {
    await click("#result-query");
    await send("Input.insertText", { text: seat });
    await click("#results form button[type=submit]");
    await wait("!!document.querySelector(" + q(select) + ")", "student match");
  }
  async function verify({ audio = false } = {}) {
    await click(select);
    await wait("document.querySelector('dialog')?.open && document.activeElement.id === " + q(heading.slice(1)), "dialog focus");
    const captchaImage = 'dialog img[src^="data:image/png"]';
    const captchaInput = "#results-captcha-code";
    const readyImage = "document.querySelector(" + q(captchaImage) + ")?.naturalWidth === 216";
    await wait(readyImage, "server-rendered CAPTCHA image");
    assert.equal(await evaluate("document.querySelector(" + q(captchaInput) + ").inputMode"), "numeric");
    if (audio) {
      const oldImage = await evaluate("document.querySelector(" + q(captchaImage) + ").src");
      await click('dialog button[type="button"]:not([aria-label])');
      await wait(readyImage + " && document.querySelector(" + q(captchaImage) + ").src !== " + q(oldImage), "refreshed CAPTCHA");
      assert.ok(await evaluate("(async () => { const media = document.querySelector('dialog audio');" +
        "await media.play(); media.pause(); return media.duration > 1 && !!document.getElementById(media.getAttribute('aria-labelledby')); })()"));
      await click(captchaInput);
      await send("Input.insertText", { text: "9999" });
      await click("dialog button[type=submit]");
      await wait("document.querySelector('#results-captcha-notice')?.textContent.includes('Two attempts left')", "incorrect CAPTCHA feedback");
      assert.equal(await evaluate("document.querySelector(" + q(captchaInput) + ").value"), "");
    }
    await click(captchaInput);
    await send("Input.insertText", { text: fixtureCode });
    await click("dialog button[type=submit]");
  }

  await send("Runtime.enable");
  await send("Page.enable");
  await send("Network.enable");
  await send("Fetch.enable", { patterns: [{ urlPattern: "*" }] });
  await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: artifacts });
  await send("Page.addScriptToEvaluateOnNewDocument", {
    source: [
      "window.qaText=[]; window.qaRevoked=[];",
      "const fill=CanvasRenderingContext2D.prototype.fillText;",
      "CanvasRenderingContext2D.prototype.fillText=function(...args){",
      "window.qaText.push(args); return fill.apply(this,args);};",
      "const revoke=URL.revokeObjectURL;",
      "URL.revokeObjectURL=(url)=>{window.qaRevoked.push(url);return revoke.call(URL,url);};",
    ].join("\n"),
  });
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, mobile: false, deviceScaleFactor: 1 });
  await send("Page.navigate", { url: app.base + "/" });
  await wait("document.querySelector('header a[href=\"/#results\"]')?.textContent.includes('Check Result')", "desktop results CTA");
  await click('header a[href="/#results"]', false);
  await wait('location.hash==="#results" && document.activeElement.id==="results"', "homepage hash and anchor focus");
  assert.equal(await evaluate('document.querySelector("#results-title").textContent'), "Check Result");
  assert.equal(await evaluate('document.querySelector("#results [lang=gu]").textContent'), "પરિણામ જુઓ");
  await wait('document.querySelector("#post-exam-title")?.innerText.includes("Exam results are now available.")', "result announcement");
  assert.equal(await evaluate('document.querySelector("#post-exam-title [lang=gu]").textContent.trim()'), "પરીક્ષાનાં પરિણામો જાહેર થયાં છે.");
  assert.equal(await evaluate('document.querySelectorAll("main a[href^=\\"https://drive.google.com/drive/folders/\\"]").length'), 1);
  assert.equal(await evaluate('document.querySelectorAll("main a[href^=\\"https://docs.google.com/forms/\\"]").length'), 1);
  await find("GUJ090");
  await evaluate('document.querySelector("#results").scrollIntoView({block:"start",behavior:"instant"})');
  await screenshot("desktop-search");
  await verify({ audio: true });
  await wait("document.querySelector(" + q(image) + ")?.complete", "desktop result PNG");
  assert.equal(await evaluate("document.querySelector(" + q(heading) + ").innerText"), "Exam Result\nપરીક્ષાનું પરિણામ");
  assert.equal(await evaluate("document.querySelector(" + q(image) + ").alt"),
    "Exam result image for " + longName + ". The result details are listed above.");
  assert.equal(await evaluate("document.querySelector(" + q(download) + ").download"), downloadName);
  await screenshot("desktop-result");

  const preview = await evaluate(["(async()=>{",
    "const image=document.querySelector(", q(image), "), anchor=document.querySelector(", q(download), ");",
    "const base=new Image(); base.src='/images/result-template.png'; await base.decode();",
    "const canvas=document.createElement('canvas'); canvas.width=1414;canvas.height=2000;",
    "const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(base,0,0);",
    "const before=ctx.getImageData(0,0,1414,2000).data;",
    "ctx.drawImage(image,0,0);const after=ctx.getImageData(0,0,1414,2000).data;",
    "let changed=0, outside=0;",
    "for(let i=0;i<after.length;i+=4){if(before[i]===after[i]&&before[i+1]===after[i+1]&&before[i+2]===after[i+2]&&before[i+3]===after[i+3]) continue;",
    " const x=(i/4)%1414,y=Math.floor(i/4/1414);changed++;if(x<65||x>=1333||y<769||y>=1231)outside++;}",
    "const blob=await fetch(image.src).then(r=>r.blob());",
    "const binary=Array.from(new Uint8Array(await blob.arrayBuffer()),v=>String.fromCharCode(v)).join('');",
    "return {width:image.naturalWidth,height:image.naturalHeight,sameUrl:anchor.href===image.src,changed,outside,data:btoa(binary),",
    " text:window.qaText.map(args=>args[0]),font:document.fonts.check('800 48px Genius Gujarati','મીત્રા')};})()",
  ].join(""));
  assert.deepEqual([preview.width, preview.height], [1414, 2000]);
  assert.ok(preview.sameUrl && preview.font && preview.changed > 10_000);
  assert.equal(preview.outside, 0);
  assert.ok(preview.text.join(" ").includes(longName));
  for (const expected of ["GUJ090", "91.5 / 100", "12.5%", "3"]) assert.ok(preview.text.includes(expected));
  await click(download);
  const file = join(artifacts, downloadName);
  for (let attempt = 0; attempt < 120 && !existsSync(file); attempt++) await delay(50);
  assert.ok(existsSync(file), "No PNG was downloaded.");
  assert.deepEqual(readFileSync(file), Buffer.from(preview.data, "base64"));
  t.diagnostic("1414×2000; " + preview.outside + " altered pixels outside the panel; preview/download SHA-256 " + sha256(readFileSync(file)));

  await key("Escape", 27);
  await wait("!document.querySelector('dialog') && document.activeElement.matches(" + q(select) + ")", "Escape and restored focus");
  assert.equal(await evaluate("window.qaRevoked.length"), 1);
  await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, mobile: true, deviceScaleFactor: 2 });
  await send("Page.navigate", { url: app.base + "/syllabus" });
  await wait("!!document.querySelector('header a[href=\"/#results\"]')", "mobile CTA on syllabus");
  await click('button[aria-label="Open navigation menu"]', false);
  assert.ok(await evaluate('Array.from(document.querySelectorAll("nav[aria-label=\\"Mobile navigation\\"] a")).some(a=>a.textContent==="Hall Ticket")'));
  await click('nav[aria-label="Mobile navigation"] a[href="/#results"]', false);
  await wait('location.pathname==="/" && location.hash==="#results" && !!document.querySelector("#result-query")', "cross-page result link");
  assert.ok(await evaluate("document.documentElement.scrollWidth === document.documentElement.clientWidth"));
  await find("GUJ090");
  await evaluate('document.querySelector("#results").scrollIntoView({block:"start",behavior:"instant"})');
  await screenshot("mobile-search");
  await verify();
  await wait("document.querySelector(" + q(image) + ")?.complete", "mobile result PNG");
  assert.ok(await evaluate("document.querySelector('dialog').getBoundingClientRect().width <= 390 && document.querySelector(" +
    q(download) + ").getBoundingClientRect().bottom <= 844"));
  await screenshot("mobile-result");
  await click(findAnother);
  await wait("!document.querySelector('dialog') && document.activeElement.id==='result-query'", "Find Another Student resets focus");
  await send("Network.clearBrowserCookies");
  for (const [seat, label, gu] of [
    ["WAIT0", "Result Yet to Be Declared", "પરિણામ ટૂંક સમયમાં જાહેર થશે."],
    ["ABS01", "Student Absent", "વિદ્યાર્થી પરીક્ષામાં ગેરહાજર હતા."],
    ["ABS02", "Student Absent", "વિદ્યાર્થી પરીક્ષામાં ગેરહાજર હતા."],
    ["ABS03", "Student Absent", "વિદ્યાર્થી પરીક્ષામાં ગેરહાજર હતા."],
  ]) {
    await find(seat);
    await verify();
    await wait("document.querySelector(" + q(heading) + ")?.textContent === " + q(label), label);
    assert.ok(await evaluate("document.querySelector('dialog').textContent.includes(" + q(gu) + ")"));
    assert.equal(await evaluate("!!document.querySelector(" + q(image + "," + download) + ")"), false);
    await click(findAnother);
    await wait("!document.querySelector('dialog')", "reset before next student");
  }
  assert.deepEqual(exceptions, []);
});
