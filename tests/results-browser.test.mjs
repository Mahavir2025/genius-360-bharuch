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
const viewportWidths = [320, 360, 375, 390, 430, 768, 1024, 1440, 1920];
const sha256 = (data) => createHash("sha256").update(data).digest("hex");

test("final results, responsive layout, keyboard and audio, manual publication gate and identical PNG downloads", { timeout: 120_000 }, async (t) => {
  assert.ok(existsSync(browserPath), "Set RESULTS_TEST_CHROMIUM to your Chrome or Chromium executable.");
  mkdirSync(artifactRoot, { recursive: true });
  const artifacts = mkdtempSync(join(artifactRoot, "run-"));
  t.diagnostic("Browser artifacts: " + artifacts);
  const { state, start } = await fixture(t);
  state.rows[0][1] = "STD 8";
  state.rows[3][1] = "STD 8";
  const longEnglish = "W".repeat(185) + " Fictional Student Annex";
  const longGujarati = "મીત્રા કાલ્પનિક વિદ્યાર્થી પરીક્ષણ નમૂના લાંબું સંપૂર્ણ નામ ".repeat(3).trim();
  state.rows.push(
    [longEnglish, "Std. 8", "LONG01", "0", "15", ""],
    [longGujarati, "STD 8", "LONG02", "85.25", "", "847123456789"],
  );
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
  const artworkRequests = [];
  let statusDate = new Date("2026-12-16T12:00:00+05:30");
  let publicationOpen = true;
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
      if (request.url.startsWith(app.base + "/images/result-template.png")) artworkRequests.push(request.url);
      const local = request.url.startsWith(app.base + "/") || /^data:(image\/png|audio\/wav);/.test(request.url);
      const operation = request.url === app.base + "/api/results/status" ? (async () => {
        const response = await fetch(request.url);
        const body = await response.json();
        if (!publicationOpen) Object.assign(body, { open: false, refreshIn: 1 });
        await send("Fetch.fulfillRequest", {
          requestId,
          responseCode: response.status,
          responseHeaders: [
            { name: "Content-Type", value: "application/json" },
            { name: "Cache-Control", value: "no-store" },
            { name: "Date", value: statusDate.toUTCString() },
          ],
          body: Buffer.from(JSON.stringify(body)).toString("base64"),
        });
      })() : local ? send("Fetch.continueRequest", { requestId })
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
    const dialogState = await evaluate("document.querySelector('dialog')?.innerText.slice(0, 240)");
    throw Error("Timed out waiting for " + label + (dialogState ? "\n" + dialogState : ""));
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
    await send("Input.dispatchKeyEvent", name === "Enter"
      ? { type: "keyDown", text: "\r", unmodifiedText: "\r", ...params }
      : { type: "rawKeyDown", ...params });
    await send("Input.dispatchKeyEvent", { type: "keyUp", ...params });
  }
  async function screenshot(name) {
    const { data } = await send("Page.captureScreenshot", { format: "png", fromSurface: true });
    writeFileSync(join(artifacts, name + ".png"), Buffer.from(data, "base64"));
  }
  async function viewport(width) {
    const mobile = width <= 430;
    await send("Emulation.setDeviceMetricsOverride", {
      width, height: mobile ? 844 : 900, mobile, deviceScaleFactor: mobile ? 2 : 1,
    });
    await wait("innerWidth === " + width, width + " px viewport");
  }
  async function checkLayout(width, root, controls) {
    await viewport(width);
    const bounds = await evaluate(`(() => {
      const node = document.querySelector(${q(root)});
      const box = node.getBoundingClientRect();
      return {
        fits: box.left >= 0 && box.right <= innerWidth && node.scrollWidth <= node.clientWidth + 1,
        overflowingDescendants: Array.from(node.querySelectorAll("form, figure, dl, [data-result-preview], aside"))
          .filter((element) => element.scrollWidth > element.clientWidth + 1).map((element) => element.tagName),
        controls: Array.from(node.querySelectorAll(${q(controls)}))
          .map((element) => { const {width, height} = element.getBoundingClientRect(); return Math.floor(Math.min(width, height)); }),
      };
    })()`);
    assert.ok(bounds.fits, root + " overflows at " + width + " px");
    assert.deepEqual(bounds.overflowingDescendants, [], root + " has overflowing content at " + width + " px");
    assert.ok(bounds.controls.length > 0 && bounds.controls.every((size) => size >= 44),
      root + " has a small touch target at " + width + " px: " + bounds.controls.join(", "));
  }
  const heading = "#results-dialog-title";
  const image = "dialog img[src^='blob:']";
  const select = "#results li button";
  const download = "dialog a[download]";
  const findAnother = "dialog > div > div:last-child button";
  const note = "[data-final-result-announcement]";
  const captchaImage = 'dialog img[src^="data:image/png"]';
  async function find(seat) {
    await click("#result-query");
    await send("Input.insertText", { text: seat });
    await click("#results form button[type=submit]");
    await wait("!!document.querySelector(" + q(select) + ")", "student match");
  }
  async function openVerification() {
    await click(select);
    await wait("document.querySelector('dialog')?.open && document.activeElement.id === " + q(heading.slice(1)), "dialog focus");
    await wait("document.querySelector(" + q(captchaImage) + ")?.naturalWidth === 216", "server-rendered CAPTCHA image");
  }
  async function verify({ audio = false, alreadyOpen = false, keyboard = false } = {}) {
    if (!alreadyOpen) await openVerification();
    const captchaInput = "#results-captcha-code";
    const readyImage = "document.querySelector(" + q(captchaImage) + ")?.naturalWidth === 216";
    await wait(readyImage, "server-rendered CAPTCHA image");
    assert.equal(await evaluate("document.querySelector(" + q(captchaInput) + ").inputMode"), "numeric");
    if (audio) {
      const oldImage = await evaluate("document.querySelector(" + q(captchaImage) + ").src");
      await click('dialog form button[type="button"]:not([aria-controls])');
      await wait(readyImage + " && document.querySelector(" + q(captchaImage) + ").src !== " + q(oldImage), "refreshed CAPTCHA");
      await click('dialog button[aria-controls="results-captcha-audio"]');
      await wait("document.querySelector('dialog audio').duration > 1 && !document.querySelector('dialog audio').paused", "accessible audio playback");
      await click('dialog button[aria-controls="results-captcha-audio"]');
      await wait("document.querySelector('dialog audio').paused && document.querySelector('dialog button[aria-controls]').textContent.includes('Listen')", "paused code audio");
      await click(captchaInput);
      await send("Input.insertText", { text: "9999" });
      await wait("document.querySelector(" + q(captchaInput) + ").value === '9999' && !document.querySelector('dialog button[type=submit]').disabled", "incorrect code ready to submit");
      await click("dialog button[type=submit]");
      await wait("document.querySelector('#results-captcha-notice')?.textContent.includes('Two attempts left')", "incorrect CAPTCHA feedback");
      assert.equal(await evaluate("document.querySelector(" + q(captchaInput) + ").value"), "");
    }
    await click(captchaInput);
    await send("Input.insertText", { text: fixtureCode });
    assert.equal(await evaluate("document.querySelector(" + q(captchaInput) + ").value"), fixtureCode);
    if (keyboard) await key("Enter", 13);
    else await click("dialog button[type=submit]");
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
  const announcementText = [
    "નોંધ: શિષ્યવૃત્તિની વિગતો અને વિદ્યાર્થીઓના અંતિમ ક્રમાંક (રેન્ક) ગુરુવાર, ૨૪ ડિસેમ્બર ૨૦૨૬ના રોજ જાહેર કરવામાં આવશે.",
    "Note: Scholarship details and final student ranks will be displayed on Thursday, 24/12/2026.",
  ];
  async function checkAnnouncements() {
    assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("#results > div > header [data-final-result-announcement] p"), p => p.textContent.replace(/\\s+/g, " ").trim())'), announcementText);
    if (await evaluate('!!document.querySelector("dialog [data-result-preview]")')) {
      assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("dialog [data-final-result-announcement] p"), p => p.textContent.replace(/\\s+/g, " ").trim())'), announcementText);
      assert.deepEqual(await evaluate('Array.from(document.querySelectorAll("dialog [data-final-result-announcement] time"), t => t.dateTime)'), ["2026-12-24", "2026-12-24"]);
    }
    assert.equal(await evaluate('Array.from(document.querySelectorAll("h1,h2,h3")).some(h => /Provisional Result|કામચલાઉ પરિણામ/.test(h.textContent))'), false);
    assert.equal(await evaluate('!!document.querySelector("#final-result-announcement, #results-important-note")'), false);
  }
  await viewport(1440);
  await send("Page.navigate", { url: app.base + "/" });
  await wait("document.querySelector('header a[href=\"/#results\"]')?.textContent.includes('Check Result')", "desktop results CTA");
  await click('header a[href="/#results"]', false);
  await wait('location.hash==="#results" && document.activeElement.id==="results"', "homepage hash and anchor focus");
  assert.equal(await evaluate('document.querySelector("#results-title").textContent'), "Final Result");
  assert.equal(await evaluate('document.querySelector("#results [lang=gu]").textContent'), "અંતિમ પરિણામ");
  assert.equal(await evaluate('document.querySelectorAll("#results header a").length'), 0);
  assert.equal(await evaluate('!!document.querySelector("#final-result-announcement")'), false);
  assert.ok(await evaluate('["Hall Ticket", "Answer Key"].every(label => Array.from(document.querySelectorAll(\'nav[aria-label="Main navigation"] a\')).some(a => a.textContent.trim() === label))'));
  await wait('document.querySelector("#post-exam-title")?.innerText.includes("Exam results are now available.")', "result announcement");
  assert.equal(await evaluate('document.querySelector("#post-exam-title [lang=gu]").textContent.trim()'), "પરીક્ષાનાં પરિણામો જાહેર થયાં છે.");
  assert.equal(await evaluate('document.querySelectorAll("main a[href^=\\"https://drive.google.com/drive/folders/\\"]").length'), 1);
  assert.equal(await evaluate('document.querySelectorAll("main a[href^=\\"https://docs.google.com/forms/\\"]").length'), 1);
  await evaluate('document.querySelector("#results input[value=seat]").focus()');
  await key("ArrowRight", 39);
  assert.equal(await evaluate('document.querySelector("#results input:checked").value'), "name");
  await find(longName);
  assert.ok(await evaluate('document.querySelector("#results li").innerText.includes("Standard 8")'));
  for (const width of viewportWidths) {
    await checkLayout(width, "#results", 'input[type=radio] + span, button[type=submit], li button');
  }
  await viewport(1440);
  await evaluate('document.querySelector("#results").scrollIntoView({block:"start",behavior:"instant"})');
  await checkAnnouncements();
  await screenshot("desktop-search");
  await openVerification();
  for (const width of viewportWidths) {
    await checkLayout(width, "dialog", "button, #results-captcha-code");
  }
  await viewport(1440);
  await screenshot("desktop-captcha");
  await verify({ audio: true, alreadyOpen: true, keyboard: true });
  await wait("document.querySelector(" + q(image) + ")?.complete", "desktop result PNG");
  assert.equal(await evaluate("document.querySelector(" + q(heading) + ").innerText"), "Final Result\nઅંતિમ પરિણામ");
  assert.equal(await evaluate("document.querySelector(" + q(image) + ").alt"),
    "Exam result artwork for " + longName);
  assert.equal(await evaluate("!!document.querySelector(" + q(note) + ")"), true);
  for (const width of viewportWidths) {
    await checkLayout(width, "dialog", "button, a[download], a[target=_blank]");
    assert.ok(await evaluate("document.querySelector(" + q(download) + ").getBoundingClientRect().bottom <= innerHeight"));
  }
  await viewport(1440);
  assert.equal(await evaluate("document.querySelector(" + q(download) + ").download"), downloadName);
  await checkAnnouncements();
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
    " draws:window.qaText,font:document.fonts.check('800 48px Genius Gujarati','મીત્રા')};})()",
  ].join(""));
  assert.deepEqual([preview.width, preview.height], [1414, 2000]);
  assert.ok(preview.sameUrl && preview.font && preview.changed > 10_000);
  assert.equal(preview.outside, 0);
  const drawn = preview.draws.map(([text]) => text);
  assert.ok(drawn.join(" ").includes(longName));
  for (const expected of ["GUJ090", "Standard", "8", "91.5", "out of 100", "12.5%", "3"]) assert.ok(drawn.includes(expected));
  assert.ok(!drawn.includes("91.5 / 100"));
  for (const [label, value] of [["Seat Number", "GUJ090"], ["Standard", "8"]]) {
    const [, labelX, labelY] = preview.draws.find(([text]) => text === label);
    const [, valueX, valueY] = preview.draws.find(([text]) => text === value);
    assert.ok(labelX < valueX && Math.abs(labelY - valueY) < 20, label + " is inline with its value");
  }
  await click(download);
  const file = join(artifacts, downloadName);
  for (let attempt = 0; attempt < 120 && !existsSync(file); attempt++) await delay(50);
  assert.ok(existsSync(file), "No PNG was downloaded.");
  assert.deepEqual(readFileSync(file), Buffer.from(preview.data, "base64"));
  const png = readFileSync(file);
  assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
  assert.deepEqual([png.readUInt32BE(16), png.readUInt32BE(20)], [1414, 2000]);
  t.diagnostic("1414×2000; " + preview.outside + " altered pixels outside the panel; preview/download SHA-256 " + sha256(png));

  await key("Escape", 27);
  await wait("!document.querySelector('dialog') && document.activeElement.matches(" + q(select) + ")", "Escape and restored focus");
  assert.equal(await evaluate("window.qaRevoked.length"), 1);
  await viewport(390);
  await send("Page.navigate", { url: app.base + "/syllabus" });
  await wait("!!document.querySelector('header a[href=\"/#results\"]')", "mobile CTA on syllabus");
  await click('button[aria-label="Open navigation menu"]', false);
  assert.ok(await evaluate('Array.from(document.querySelectorAll(\'nav[aria-label="Mobile navigation"] a\')).some(a => a.textContent.trim() === "Answer Key")'));
  assert.ok(await evaluate('Array.from(document.querySelectorAll("nav[aria-label=\\"Mobile navigation\\"] a")).some(a=>a.textContent==="Hall Ticket")'));
  await click('nav[aria-label="Mobile navigation"] a[href="/#results"]', false);
  await wait('location.pathname==="/" && location.hash==="#results" && !!document.querySelector("#result-query")', "cross-page result link");
  assert.ok(await evaluate("document.documentElement.scrollWidth === document.documentElement.clientWidth"));
  await find("GUJ090");
  await evaluate('document.querySelector("#results").scrollIntoView({block:"start",behavior:"instant"})');
  await screenshot("mobile-search");
  await openVerification();
  await screenshot("mobile-captcha");
  await verify({ alreadyOpen: true });
  await wait("document.querySelector(" + q(image) + ")?.complete", "mobile result PNG");
  assert.ok(await evaluate("document.querySelector('dialog').getBoundingClientRect().width <= 390 && document.querySelector(" +
    q(download) + ").getBoundingClientRect().bottom <= 844"));
  await checkAnnouncements();
  await screenshot("mobile-result");
  await evaluate("document.querySelector(" + q(image) + ").scrollIntoView({block:'center',behavior:'instant'})");
  await screenshot("mobile-artwork");
  const mobileDownloads = join(artifacts, "mobile-downloads");
  mkdirSync(mobileDownloads);
  await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: mobileDownloads });
  await click(download);
  const mobileFile = join(mobileDownloads, downloadName);
  for (let attempt = 0; attempt < 120 && !existsSync(mobileFile); attempt++) await delay(50);
  assert.ok(existsSync(mobileFile), "No mobile PNG was downloaded.");
  const mobilePreview = await evaluate(`(async () => {
    const image = document.querySelector(${q(image)});
    const anchor = document.querySelector(${q(download)});
    const bytes = new Uint8Array(await fetch(image.src).then(r => r.arrayBuffer()));
    return { width: image.naturalWidth, height: image.naturalHeight,
      sameUrl: image.src === anchor.href, data: btoa(Array.from(bytes, v => String.fromCharCode(v)).join("")) };
  })()`);
  assert.deepEqual([mobilePreview.width, mobilePreview.height], [1414, 2000]);
  assert.ok(mobilePreview.sameUrl);
  assert.deepEqual(readFileSync(mobileFile), Buffer.from(mobilePreview.data, "base64"));
  assert.deepEqual(readFileSync(mobileFile), png, "Desktop and mobile download the same native-resolution PNG.");
  await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: artifacts });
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
  await send("Network.clearBrowserCookies");
  for (const [seat, name, values] of [
    ["LONG01", longEnglish, ["0", "out of 100", "15%", "To Be Declared"]],
    ["LONG02", longGujarati, ["85.25", "out of 100", "847123456789", "Selected"]],
  ]) {
    await evaluate("window.qaText=[]");
    await find(seat);
    await verify();
    await wait("document.querySelector(" + q(image) + ")?.complete", "long-name PNG for " + seat);
    const text = await evaluate("window.qaText");
    const drawnName = text.filter(([, x, y]) => x >= 383 && x < 420 && y >= 773 && y <= 851).map(([line]) => line).join("");
    assert.equal(drawnName.replaceAll(" ", ""), name.replaceAll(" ", ""), seat + " full name");
    for (const value of values) assert.ok(text.some(([line]) => line === value), seat + " value " + value);
    await checkLayout(320, "dialog", "button, a[download]");
    await click(findAnother);
    await wait("!document.querySelector('dialog')", "reset after long-name result");
  }

  await evaluate("window.qaText=[]");
  await find("08EM001");
  await verify();
  await wait("document.querySelector(" + q(image) + ")?.complete", "sample with pending scholarship and rank");
  const sampleText = await evaluate("window.qaText");
  const [, nameLabelX, nameLabelY] = sampleText.find(([text]) => text === "Student Name");
  const [, nameX, nameY] = sampleText.find(([text]) => text === "Arya Fixture");
  assert.ok(nameLabelX < nameX && Math.abs(nameLabelY - nameY) < 26, "The student name and its label are inline");
  const [, marksX, marksY] = sampleText.find(([text]) => text === "85");
  const [, maximumX, maximumY] = sampleText.find(([text]) => text === "out of 100");
  assert.ok(marksX === maximumX && marksY < maximumY, "The marks denominator is below the score");
  assert.equal(sampleText.filter(([text]) => text === "To Be Declared").length, 1);
  assert.ok(sampleText.some(([text]) => text === "Scholarship"));
  assert.ok(sampleText.some(([text]) => text === "Selected"));
  assert.ok(sampleText.some(([text]) => text === "Rank"));
  assert.ok(!sampleText.some(([text]) => text === "Scholarship Percentage"));
  assert.deepEqual(await evaluate(`Array.from(document.querySelectorAll('dialog dl[aria-label="Result summary"] > div'),
    card => [card.querySelector('dt').textContent.trim(), card.querySelector('dd').textContent.trim()])`),
    [["Marks Obtained", "85out of 100"], ["Scholarship", "Selected"], ["Rank", "To Be Declared"]]);
  await click(download);
  const sampleFile = join(artifacts, "Genius360-Result-08EM001.png");
  for (let attempt = 0; attempt < 120 && !existsSync(sampleFile); attempt++) await delay(50);
  assert.ok(existsSync(sampleFile), "The pending scholarship and rank sample was downloaded");
  const samplePreviewHash = await evaluate(`(async () => {
    const blob = await fetch(document.querySelector(${q(image)}).src);
    const hash = await crypto.subtle.digest("SHA-256", await blob.arrayBuffer());
    return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, "0")).join("");
  })()`);
  assert.equal(sha256(readFileSync(sampleFile)), samplePreviewHash);

  for (const date of ["2000-01-01T00:00:00Z", "2099-01-01T00:00:00Z"]) {
    statusDate = new Date(date);
    await viewport(1024);
    await send("Page.navigate", { url: app.base + "/?check=date-independent&date=" + date + "#results" });
    await wait('document.querySelector("#results-title")?.textContent === "Final Result"', "final heading regardless of date");
    assert.equal(await evaluate('!!document.querySelector("#final-result-announcement")'), false);
    await find("GUJ090");
    await verify();
    await wait("document.querySelector(" + q(image) + ")?.naturalWidth === 1414", "final PNG regardless of date");
    assert.equal(await evaluate("document.querySelector(" + q(heading) + ").innerText"), "Final Result\nઅંતિમ પરિણામ");
    assert.equal(await evaluate("!!document.querySelector(" + q(note) + ")"), true);
    assert.ok(await evaluate("!!document.querySelector(" + q(download) + ")"));
    await checkAnnouncements();
  }
  publicationOpen = false;
  await send("Page.navigate", { url: app.base + "/?check=closed-gate#results" });
  await wait('document.querySelector("#results-title")?.textContent === "Results are currently closed."', "closed server gate despite future date");
  await delay(1500);
  assert.equal(await evaluate('!!document.querySelector("#result-query")'), false);
  assert.equal(await evaluate('document.querySelector("#results-title").textContent'), "Results are currently closed.");
  publicationOpen = true;
  await wait('document.querySelector("#results-title")?.textContent === "Final Result" && !!document.querySelector("#result-query")',
    "publication follows the server gate without a date transition");
  assert.equal(await evaluate('document.querySelector("#post-exam-title")?.innerText.includes("Final")'), false);
  t.diagnostic("Checked search, verification and result layout at " + viewportWidths.join(", ") + " px.");
  const artworkVersion = sha256(readFileSync("public/images/result-template.png")).slice(0, 16);
  assert.ok(artworkRequests.some(url => url.endsWith("?v=" + artworkVersion)), "Preview and download load the current version of the official artwork");
  assert.deepEqual(exceptions, []);
});
