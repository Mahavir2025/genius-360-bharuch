import assert from "node:assert/strict";
import test from "node:test";
import { examInfo } from "../data/exam.ts";
import { postExamInfo } from "../data/post-exam.ts";
import { getClarificationFormUrl, getExamLifecycle, getExamUpdateDelay } from "../lib/exam-lifecycle.ts";

const countdown = Date.parse(examInfo.examDate);
const completion = Date.parse(postExamInfo.completedAt);
const getState = (now) => getExamLifecycle(now, countdown, completion);

test("preserves the midnight countdown target and never displays zero early", () => {
  assert.equal(countdown, Date.parse("2026-12-12T18:30:00Z"));
  assert.deepEqual(getState(countdown - 1001), { phase: "UPCOMING", remainingSeconds: 2 });
  assert.deepEqual(getState(countdown - 1), { phase: "UPCOMING", remainingSeconds: 1 });
  assert.deepEqual(getState(countdown), { phase: "IN_PROGRESS" });
});

test("keeps the exam-day state until noon IST regardless of timestamp offset", () => {
  assert.equal(completion, Date.parse("2026-12-13T06:30:00Z"));
  assert.deepEqual(getState(Date.parse("2026-12-13T11:59:59+05:30")), { phase: "IN_PROGRESS" });
  assert.deepEqual(getState(completion - 1), { phase: "IN_PROGRESS" });
  for (const timestamp of [
    "2026-12-13T12:00:00+05:30",
    "2026-12-12T22:30:00-08:00",
    "2026-12-13T12:00:01+05:30",
    "2026-12-17T00:00:00+05:30",
  ]) {
    assert.deepEqual(getState(Date.parse(timestamp)), { phase: "COMPLETED" });
  }
  assert.deepEqual(getExamLifecycle(completion - 1, completion, completion), { phase: "UPCOMING", remainingSeconds: 1 });
  assert.deepEqual(getExamLifecycle(completion, completion, completion), { phase: "COMPLETED" });
});

test("schedules the next second or phase boundary and stops after completion", () => {
  assert.equal(getExamUpdateDelay(countdown - 2300, countdown, completion), 300);
  assert.equal(getExamUpdateDelay(countdown - 1000, countdown, completion), 1000);
  assert.equal(getExamUpdateDelay(countdown, countdown, completion), completion - countdown);
  assert.equal(getExamUpdateDelay(completion - 1, countdown, completion), 1);
  assert.equal(getExamUpdateDelay(completion, countdown, completion), null);
});

test("enables only configured Google Forms responder destinations", () => {
  const officialForm = "https://docs.google.com/forms/d/e/1FAIpQLSf7f528-kiWKZYwMEOcMKYRl2hScb9piSXuXs8jKJqM69b1Gw/viewform?usp=publish-editor";
  assert.equal(postExamInfo.clarificationFormUrl, officialForm);
  assert.equal(getClarificationFormUrl(postExamInfo.clarificationFormUrl), officialForm);
  assert.equal(getClarificationFormUrl(""), null);
  for (const url of ["https://docs.google.com/forms/d/e/TEST_ONLY/viewform?usp=sharing", "https://forms.gle/TEST_ONLY"]) {
    assert.equal(getClarificationFormUrl(url), url);
  }
  for (const url of [
    "not a link", "https://docs.google.com/forms/d/TEST_ONLY/edit",
    "http://docs.google.com/forms/d/e/TEST_ONLY/viewform",
    "https://forms.gle.example/TEST_ONLY", "https://docs.google.com/forms/",
    "https://forms.gle@elsewhere.example/TEST_ONLY", "https://editor@forms.gle/TEST_ONLY",
  ]) {
    assert.equal(getClarificationFormUrl(url), null);
  }
  assert.equal(postExamInfo.answerKeysUrl, "https://drive.google.com/drive/folders/1LaML2M6C-7ZIvz4kN7CzthK8ui_VfTwc");
});

test("configures the official result date as an informational Thursday", () => {
  assert.equal(postExamInfo.resultDate, "2026-12-17");
  assert.equal(examInfo.result.date, postExamInfo.resultDate);
  assert.equal(new Date(postExamInfo.resultDate).getUTCDay(), 4);
});
