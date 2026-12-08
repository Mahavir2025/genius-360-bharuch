import assert from "node:assert/strict";
import { blankOptionalRows, makeScript, fixtureEnv } from "./hall-ticket-fixtures.mjs";

const script = makeScript(process.env.HALL_TICKET_FIXTURE_BLANK_OPTIONAL === "1" ? blankOptionalRows : undefined, {
  HALL_TICKET_REQUEST_WINDOW_SECONDS: process.env.HALL_TICKET_FIXTURE_WINDOW_SECONDS,
});
const realFetch = globalThis.fetch;
const redirects = new Map();

globalThis.fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);

  if (url.href === fixtureEnv.HALL_TICKET_APPS_SCRIPT_URL) {
    assert.equal(init.method, "POST");
    assert.equal(init.redirect, "manual");
    const { payload } = JSON.parse(init.body);
    const { input: query } = JSON.parse(payload);
    if (query.name === "Network Failure") throw new Error("fixture offline");
    if (query.name === "Upstream Timeout") throw new DOMException("fixture timeout", "TimeoutError");
    if (query.name === "Invalid Response") return Response.json({ ok: true, dataset: "genius360", data: "unexpected" });
    if (query.name === "Bad Redirect") return new Response(null, { status: 302, headers: { Location: "https://example.invalid/" } });
    if (query.name === "Login Page") return new Response("<html></html>", { headers: { "Content-Type": "text/html" } });

    const result = script.post(init.body);
    const location = `https://script.googleusercontent.com/macros/echo?fixture=${crypto.randomUUID()}`;
    redirects.set(location, result);
    return new Response(null, { status: 302, headers: { Location: location } });
  }

  if (redirects.has(url.href)) {
    assert.equal(init.method ?? "GET", "GET");
    assert.equal(init.body, undefined);
    const response = redirects.get(url.href);
    redirects.delete(url.href);
    return Response.json(response);
  }

  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error("External network is disabled in Hall Ticket integration tests");
  }
  return realFetch(input, init);
};
