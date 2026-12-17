import assert from "node:assert/strict";
import test from "node:test";
import { runFlowCreditsGenerate } from "../src/engines/flow-agent.mjs";

function makeMockFlow({
  status = { connected: true, linkId: "mac-1", title: "Demo Flow", mac: "ready" },
  connect = { connected: true, linkId: "mac-2", title: "Front Flow", mac: "ready" },
  quote = { linkId: "mac-1", quoteId: "q-1", credits: 0, details: "Nano Banana 3 · 2K · 16:9", account: { email: "user@example.com", credits: 1000 } },
  saved = { project: { id: "cf_proj_1" }, layer: { id: "layer_1", name: "KF1", path: "/tmp/kf1.png", width: 1024, height: 576 } },
} = {}) {
  const calls = [];
  const flow = {
    async request(args, opts) {
      calls.push(args);
      if (args.action === "status") return status;
      if (args.action === "macConnect") return connect;
      if (args.action === "quote") return { ...quote, linkId: args.linkId };
      if (args.action === "generate") {
        if (opts?.save) await opts.save("/tmp/source.bin", args.mode);
        return saved;
      }
      throw new Error("unexpected action: " + args.action);
    },
  };
  return { flow, calls };
}

test("flow_credits_generate completes 0-credit image generation by default and returns savedPath", async () => {
  const { flow, calls } = makeMockFlow();
  const result = await runFlowCreditsGenerate({
    flow,
    args: { prompt: "a red fox in snow", projectId: "cf_proj_1", layerName: "KF1" },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.mode, "image");
  assert.equal(result.credits, 0);
  assert.equal(result.maxCredits, 0);
  assert.equal(result.savedPath, "/tmp/kf1.png");
  assert.equal(result.projectId, "cf_proj_1");
  assert.equal(result.layerId, "layer_1");
  assert.deepEqual(calls.map(c => c.action), ["status", "quote", "generate"]);
});

test("flow_credits_generate blocks paid generation when credits exceed default maxCredits=0", async () => {
  const { flow, calls } = makeMockFlow({
    quote: { quoteId: "q-vid", credits: 24, details: "Omni 1.2 Flash · 16:9 · 720p · 8 秒", account: { email: "user@example.com", credits: 1000 } },
  });
  await assert.rejects(
    runFlowCreditsGenerate({ flow, args: { prompt: "waves crashing", mode: "video" } }),
    { code: "FLOW_BUDGET_EXCEEDED" }
  );
  assert.deepEqual(calls.map(c => c.action), ["status", "quote"]);
});

test("flow_credits_generate allows paid video generation when maxCredits covers the quote", async () => {
  const { flow, calls } = makeMockFlow({
    quote: { quoteId: "q-vid", credits: 24, details: "Omni 1.2 Flash · 16:9 · 720p · 8 秒", account: { email: "user@example.com", credits: 1000 } },
    saved: { project: { id: "cf_vid_1" }, clip: { id: "clip_1", title: "Google Flow · 8.0s", path: "/tmp/clip_1.mp4", durationSec: 8, resolution: "1280×720", hasNativeAudio: true } },
  });
  const result = await runFlowCreditsGenerate({
    flow,
    args: { prompt: "waves crashing", mode: "video", maxCredits: 24 },
  });
  assert.equal(result.status, "completed");
  assert.equal(result.mode, "video");
  assert.equal(result.credits, 24);
  assert.equal(result.savedPath, "/tmp/clip_1.mp4");
  assert.equal(result.clipId, "clip_1");
  assert.equal(result.durationSec, 8);
  assert.deepEqual(calls.map(c => c.action), ["status", "quote", "generate"]);
});

test("flow_credits_generate quoteOnly returns exact quote and withinBudget without submitting", async () => {
  const { flow, calls } = makeMockFlow({
    status: { connected: false, mac: "ready" },
    quote: { quoteId: "q-2", credits: 24, details: "Omni 1.2 Flash · 16:9 · 720p · 8 秒", account: { email: "user@example.com", credits: 1000 } },
  });
  const result = await runFlowCreditsGenerate({
    flow,
    args: { prompt: "preview cost", mode: "video", quoteOnly: true },
  });
  assert.equal(result.status, "quoted");
  assert.equal(result.credits, 24);
  assert.equal(result.withinBudget, false);
  assert.equal(result.flowProjectTitle, "Front Flow");
  assert.deepEqual(calls.map(c => c.action), ["status", "macConnect", "quote"]);
});

test("flow_credits_generate fails closed on pending recovery, missing Chrome/permission, and invalid args", async () => {
  const pending = makeMockFlow({ status: { connected: false, mac: "ready", recovery: { mode: "image" } } });
  await assert.rejects(runFlowCreditsGenerate({ flow: pending.flow, args: { prompt: "test" } }), { code: "FLOW_REVIEW" });

  const noPerm = makeMockFlow({ status: { connected: false, mac: "permission" } });
  await assert.rejects(runFlowCreditsGenerate({ flow: noPerm.flow, args: { prompt: "test" } }), { code: "FLOW_PERMISSION" });

  const noChrome = makeMockFlow({ status: { connected: false, mac: "chrome" } });
  await assert.rejects(runFlowCreditsGenerate({ flow: noChrome.flow, args: { prompt: "test" } }), { code: "FLOW_CHROME_MISSING" });

  const normal = makeMockFlow();
  await assert.rejects(runFlowCreditsGenerate({ flow: normal.flow, args: { prompt: "   " } }), { code: "FLOW_INVALID_ARGS" });
  await assert.rejects(runFlowCreditsGenerate({ flow: normal.flow, args: { prompt: "ok", maxCredits: -1 } }), { code: "FLOW_INVALID_ARGS" });
  await assert.rejects(runFlowCreditsGenerate({ flow: normal.flow, args: { prompt: "ok", maxCredits: 501 } }), { code: "FLOW_INVALID_ARGS" });
  await assert.rejects(runFlowCreditsGenerate({ flow: normal.flow, args: { prompt: "ok", mode: "audio" } }), { code: "FLOW_INVALID_ARGS" });
  await assert.rejects(runFlowCreditsGenerate({ flow: normal.flow, args: { prompt: "ok", mode: "image", model: "Veo 3.1 - Lite" } }), { code: "FLOW_INVALID_ARGS" });
  assert.equal(normal.calls.length, 0);
});

test("flow_credits_generate forwards explicit model selection to quote and generate", async () => {
  const { flow, calls } = makeMockFlow({
    quote: { quoteId: "q-nb21", credits: 0, details: "Nano Banana 2.1 · 2K · 16:9", account: { email: "user@example.com", credits: 1000 } },
  });
  const result = await runFlowCreditsGenerate({
    flow,
    args: { prompt: "mountain mist", mode: "image", model: "Nano Banana 2.1" },
  });
  assert.equal(result.model, "Nano Banana 2.1");
  assert.equal(calls.find(c => c.action === "quote")?.model, "Nano Banana 2.1");
  assert.equal(calls.find(c => c.action === "generate")?.model, "Nano Banana 2.1");
});
