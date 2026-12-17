// Budget-guarded model-callable Google Flow automation wrapper.
// Reuses the desktop Flow adapter's exact verification, single-submit receipt,
// and verified original-download import pipeline, while enforcing a hard
// per-call maxCredits cap (defaulting to 0 = free generations only).

const DEFAULT_MAX_CREDITS = 0;
const HARD_MAX_CREDITS = 500;

export const FLOW_MODELS = {
  image: ["Nano Banana 3", "Nano Banana 2.1", "Nano Banana 2 Lite", "Nano Banana Pro"],
  video: ["Omni 1.2 Flash", "Veo 3.1 - Lite"],
};

function agentError(code, message) {
  return Object.assign(new Error(message), { code });
}

export async function runFlowCreditsGenerate({
  flow,
  args = {},
  signal,
  save,
  progress = () => {},
} = {}) {
  const mode = args.mode ?? "image";
  if (mode !== "image" && mode !== "video") {
    throw agentError("FLOW_INVALID_ARGS", "mode 仅支持 image 或 video。");
  }
  const allowedModels = FLOW_MODELS[mode];
  const model = typeof args.model === "string" && args.model.trim() ? args.model.trim() : allowedModels[0];
  if (!allowedModels.includes(model)) {
    throw agentError("FLOW_INVALID_ARGS", `model 仅支持：${allowedModels.join(" / ")}。`);
  }
  const prompt = typeof args.prompt === "string" ? args.prompt.trim() : "";
  if (!prompt || prompt.length > 5000) {
    throw agentError("FLOW_INVALID_ARGS", "prompt 不能为空且长度不能超过 5000 字符。");
  }
  const maxCredits = args.maxCredits === undefined ? DEFAULT_MAX_CREDITS : args.maxCredits;
  if (!Number.isSafeInteger(maxCredits) || maxCredits < 0 || maxCredits > HARD_MAX_CREDITS) {
    throw agentError(
      "FLOW_INVALID_ARGS",
      `maxCredits 必须为 0 到 ${HARD_MAX_CREDITS} 之间的整数。`
    );
  }
  const quoteOnly = args.quoteOnly === true;
  const projectId = typeof args.projectId === "string" && args.projectId.trim()
    ? args.projectId.trim()
    : undefined;

  signal?.throwIfAborted();

  let conn = await flow.request({ action: "status", projectId }, { signal });
  if (conn.recovery) {
    throw agentError(
      "FLOW_REVIEW",
      "存在尚未核对完成的上次 Flow 生成记录。请先在 GGFlow 面板中核对或结束恢复，避免重复提交。"
    );
  }
  if (!conn.connected || !conn.linkId || conn.accountRequired) {
    if (conn.mac === "chrome") {
      throw agentError("FLOW_CHROME_MISSING", "未检测到 Google Chrome，请先安装并打开普通版 Chrome。");
    }
    if (conn.mac === "permission") {
      throw agentError(
        "FLOW_PERMISSION",
        "缺少 macOS 辅助功能权限。请在「系统设置 → 隐私与安全性 → 辅助功能」中允许 Antigravity。"
      );
    }
    if (conn.mac === "unavailable" || conn.mac === "missing") {
      throw agentError("FLOW_UNAVAILABLE", "当前环境不可用桌面免扩展模式，无法自动调用 Google Flow。");
    }
    conn = await flow.request({ action: "macConnect" }, { signal });
  }
  if (!conn.connected || !conn.linkId || conn.accountRequired) {
    throw agentError(
      "FLOW_NOT_CONNECTED",
      "未能连接到已登录的 Google Flow 项目。请在普通 Chrome 中打开目标 Flow 项目素材库并置于最前，然后重试。"
    );
  }

  signal?.throwIfAborted();
  progress(2, 100, `Google Flow · 正在查价 (${model})`);
  const quoted = await flow.request(
    {
      action: "quote",
      linkId: conn.linkId,
      projectId,
      mode,
      model,
      prompt,
      allowQueued: true,
    },
    { signal }
  );

  if (!quoted?.quoteId || !Number.isSafeInteger(quoted.credits) || quoted.credits < 0) {
    throw agentError("FLOW_QUOTE_FAILED", "未能获取有效的 Google Flow 积分报价，未提交生成。");
  }

  const baseInfo = {
    mode,
    model,
    credits: quoted.credits,
    maxCredits,
    details: quoted.details,
    account: quoted.account,
    flowProjectTitle: quoted.title || conn.title,
  };

  if (quoteOnly) {
    return {
      status: "quoted",
      withinBudget: quoted.credits <= maxCredits,
      projectId,
      ...baseInfo,
    };
  }

  if (quoted.credits > maxCredits) {
    throw agentError(
      "FLOW_BUDGET_EXCEEDED",
      `本次生成需要 ${quoted.credits} 积分（${quoted.details}），超过允许上限 maxCredits=${maxCredits}，已中止且未提交。如需允许本次扣费，请显式提高 maxCredits。`
    );
  }

  signal?.throwIfAborted();
  const saved = await flow.request(
    {
      action: "generate",
      linkId: quoted.linkId || conn.linkId,
      projectId,
      mode,
      model,
      prompt,
      quoteId: quoted.quoteId,
      credits: quoted.credits,
      allowQueued: true,
    },
    { signal, save, progress }
  );

  const savedPath = mode === "video" ? saved?.clip?.path : saved?.layer?.path;
  return {
    status: "completed",
    projectId: saved?.project?.id || projectId,
    savedPath,
    ...(saved?.layer
      ? {
          layerId: saved.layer.id,
          layerName: saved.layer.name,
          width: saved.layer.width,
          height: saved.layer.height,
        }
      : {}),
    ...(saved?.clip
      ? {
          clipId: saved.clip.id,
          clipTitle: saved.clip.title,
          durationSec: saved.clip.durationSec,
          resolution: saved.clip.resolution,
          hasNativeAudio: saved.clip.hasNativeAudio,
        }
      : {}),
    ...baseInfo,
  };
}
