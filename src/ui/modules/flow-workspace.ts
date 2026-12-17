import { t } from "../i18n";
import { googleIcon } from "../google-account";

export type FlowWsMode = "image" | "video";

export const FLOW_WS_MODELS: Record<FlowWsMode, { id: string; label: string; hint: string }[]> = {
  image: [
    { id: "Nano Banana 3", label: "Nano Banana 3", hint: "0 积分 · 推荐" },
    { id: "Nano Banana 2.1", label: "Nano Banana 2.1", hint: "均衡画质" },
    { id: "Nano Banana 2 Lite", label: "Nano Banana 2 Lite", hint: "极速出图" },
    { id: "Nano Banana Pro", label: "Nano Banana Pro", hint: "专业精绘" },
  ],
  video: [
    { id: "Omni 1.2 Flash", label: "Omni 1.2 Flash", hint: "原生音画 · 推荐" },
    { id: "Veo 3.1 - Lite", label: "Veo 3.1 - Lite", hint: "轻量视频" },
  ],
};

export interface FlowConnectionSummary {
  checked: boolean;
  connected: boolean;
  title?: string;
  mac?: string;
  linkId?: string;
  remembered?: boolean;
  recovery?: boolean;
  recoveryMode?: FlowWsMode;
  account?: { email: string; credits?: number };
  images?: number;
  videos?: number;
}

export interface FlowQueueJob {
  id: string;
  prompt: string;
  mode: FlowWsMode;
  model: string;
  maxCredits: number;
  status: "queued" | "running" | "done" | "error";
  stageText: string;
  percent?: number;
  credits?: number;
  details?: string;
  savedPath?: string;
  projectId?: string;
  previewUrl?: string;
  error?: string;
  needsRecovery?: boolean;
  createdAt: number;
}

export interface FlowWorkspaceHost {
  escape: (value: string) => string;
  getProjectId: () => string | undefined;
  getConnection: () => FlowConnectionSummary;
  openConnectionModal: () => void;
  refreshConnection: () => Promise<void>;
  callQuickGenerate: (
    args: {
      mode: FlowWsMode;
      model: string;
      prompt: string;
      maxCredits: number;
      projectId?: string;
      layerName?: string;
    },
    onProgress: (percent: number, message: string) => void,
    signal: AbortSignal
  ) => Promise<any>;
  recoverPending: (
    onProgress?: (percent: number, message: string) => void
  ) => Promise<{ status: "imported" | "modal" | "none"; result?: any; title?: string; mode?: FlowWsMode; message?: string }>;
  clearPendingRecovery: () => Promise<boolean>;
  loadPreview: (filePath: string) => Promise<string | null>;
  onJobCompleted: (result: any) => void;
  openInModule: (moduleId: "extract" | "timeline") => void;
  notify: (message: string, tone: "info" | "accent" | "error") => void;
  redraw: () => void;
}

export function createFlowWorkspace(host: FlowWorkspaceHost) {
  let mode: FlowWsMode = "image";
  let model = FLOW_WS_MODELS.image[0].id;
  let maxCredits = 0;
  let batchMode = false;
  let draft = "";
  let jobs: FlowQueueJob[] = [];
  let running = false;
  let recoveringNow = false;
  let activeController: AbortController | null = null;
  let seq = 0;

  function applyRecoveredResult(res: any, fallbackTitle?: string, fallbackMode?: FlowWsMode, targetJobId?: string) {
    const recMode: FlowWsMode = fallbackMode || (res?.clip ? "video" : "image");
    const savedPath = recMode === "video" ? res?.clip?.path : res?.layer?.path;
    const target =
      (targetJobId ? jobs.find((j) => j.id === targetJobId) : undefined) ||
      jobs.find((j) => j.status === "error" && j.needsRecovery) ||
      jobs.find((j) => j.status === "error");
    let job: FlowQueueJob;
    if (target) {
      target.status = "done";
      target.needsRecovery = false;
      target.error = undefined;
      target.percent = 100;
      target.savedPath = savedPath;
      target.projectId = res?.activeProject?.id || host.getProjectId();
      target.stageText = t("已取回并导入工程", "Recovered & imported");
      job = target;
    } else {
      job = {
        id: `fq_${Date.now().toString(36)}_${++seq}`,
        prompt: fallbackTitle || res?.layer?.name || res?.clip?.title || t("已取回的 Flow 作品", "Recovered Flow result"),
        mode: recMode,
        model: FLOW_WS_MODELS[recMode][0].id,
        maxCredits: 0,
        status: "done",
        percent: 100,
        savedPath,
        projectId: res?.activeProject?.id || host.getProjectId(),
        stageText: t("已取回并导入工程", "Recovered & imported"),
        createdAt: Date.now(),
      };
      jobs = [job, ...jobs].slice(0, 60);
    }
    if (job.mode === "image" && job.savedPath) {
      void host.loadPreview(job.savedPath).then((url) => {
        if (url) {
          job.previewUrl = url;
          host.redraw();
        }
      });
    }
    host.redraw();
  }

  async function runOneClickRecovery(targetJobId?: string) {
    if (recoveringNow) return;
    recoveringNow = true;
    const job = targetJobId ? jobs.find((j) => j.id === targetJobId) : undefined;
    if (job) {
      job.status = "running";
      job.error = undefined;
      job.percent = 65;
      job.stageText = t("正在查找并取回已生成的原件…", "Locating and importing completed original…");
    }
    host.redraw();
    try {
      const outcome = await host.recoverPending((pct, msg) => {
        if (job && job.status === "running") {
          if (Number.isFinite(pct) && pct >= 0) job.percent = Math.min(99, Math.max(60, pct));
          if (msg) job.stageText = msg.replace(/^Google Flow\s*·\s*/i, "");
          updateRunningCardDom(job);
        }
      });
      if (outcome.status === "imported" && outcome.result) {
        applyRecoveredResult(outcome.result, outcome.title, outcome.mode, targetJobId);
        void drainQueue();
      } else if (outcome.status === "modal") {
        if (job) {
          job.status = "error";
          job.needsRecovery = true;
          job.error = outcome.message || t("请在核对弹窗中选择要取回的作品。", "Select the result to import in the review modal.");
        }
        host.openConnectionModal();
      } else {
        if (job) {
          job.status = "error";
          job.needsRecovery = true;
          job.error = outcome.message || t("暂未找到可自动取回的作品。", "No completed result found yet.");
        }
        if (outcome.message) host.notify(outcome.message, "info");
      }
    } catch (err: any) {
      const msg = String(err?.message || t("取回失败，请打开核对弹窗查看。", "Import failed. Open the review dialog to check.")).replace(/^\[FLOW_[A-Z_]+\]\s*/, "");
      if (job) {
        job.status = "error";
        job.needsRecovery = true;
        job.error = msg;
      }
      host.notify(msg, "error");
    } finally {
      recoveringNow = false;
      await host.refreshConnection();
      host.redraw();
    }
  }

  async function runClearRecovery() {
    if (recoveringNow) return;
    recoveringNow = true;
    host.redraw();
    try {
      const ok = await host.clearPendingRecovery();
      if (ok) {
        jobs.forEach((j) => {
          if (j.status === "error" && j.needsRecovery) j.needsRecovery = false;
        });
        host.notify(t("已清除旧的待核对锁定，队列可继续生成。", "Cleared stale recovery lock. Queue is ready."), "accent");
      }
    } catch (err: any) {
      host.notify(String(err?.message || t("未能清除锁定。", "Could not clear recovery lock.")), "error");
    } finally {
      recoveringNow = false;
      await host.refreshConnection();
      host.redraw();
      void drainQueue();
    }
  }

  function parsePrompts(text: string): string[] {
    if (!batchMode) {
      const single = text.trim();
      return single ? [single] : [];
    }
    return text
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:[-*•]|\d+[.)、])\s*/, "").trim())
      .filter(Boolean);
  }

  function enqueueExternal(opts: { mode: FlowWsMode; model?: string; prompt: string; maxCredits?: number }) {
    const text = String(opts.prompt || "").trim();
    if (!text) return null;
    const jobMode: FlowWsMode = opts.mode === "video" ? "video" : "image";
    const allowed = FLOW_WS_MODELS[jobMode];
    const jobModel = opts.model && allowed.some((m) => m.id === opts.model) ? opts.model : allowed[0].id;
    const cap = Number.isSafeInteger(opts.maxCredits) && (opts.maxCredits as number) >= 0
      ? (opts.maxCredits as number)
      : jobMode === "video" ? 30 : 0;
    const now = Date.now();
    const job: FlowQueueJob = {
      id: `fq_${now.toString(36)}_${++seq}`,
      prompt: text,
      mode: jobMode,
      model: jobModel,
      maxCredits: cap,
      status: "queued",
      stageText: t("排队等待中…", "Queued…"),
      createdAt: now,
    };
    jobs = [job, ...jobs].slice(0, 60);
    host.redraw();
    host.notify(
      jobMode === "video"
        ? t("已加入 Flow 视频生成队列（无需弹窗确认）", "Added to Flow video queue (no modal needed)")
        : t("已加入 Flow 生图队列", "Added to Flow image queue"),
      "info"
    );
    void drainQueue();
    return job;
  }

  function getJobs(filterMode?: FlowWsMode): FlowQueueJob[] {
    return filterMode ? jobs.filter((j) => j.mode === filterMode) : [...jobs];
  }

  function enqueue(prompts: string[]) {
    if (!prompts.length) return;
    const now = Date.now();
    const added: FlowQueueJob[] = prompts.map((prompt) => ({
      id: `fq_${now.toString(36)}_${++seq}`,
      prompt,
      mode,
      model,
      maxCredits,
      status: "queued",
      stageText: t("排队等待中…", "Queued…"),
      createdAt: now,
    }));
    jobs = [...added.reverse(), ...jobs].slice(0, 60);
    draft = "";
    host.redraw();
    if (prompts.length > 1) {
      host.notify(t(`已批量加入 ${prompts.length} 个生成任务`, `Queued ${prompts.length} prompts`), "info");
    }
    void drainQueue();
  }

  async function drainQueue() {
    if (running) return;
    running = true;
    try {
      while (true) {
        // FIFO: pick the oldest queued item (towards the end of jobs array)
        const next = [...jobs].reverse().find((j) => j.status === "queued");
        if (!next) break;
        next.status = "running";
        next.percent = 4;
        next.stageText = t("正在核对账号与模型…", "Checking account & model…");
        next.error = undefined;
        host.redraw();

        const controller = new AbortController();
        activeController = controller;
        try {
          const res = await host.callQuickGenerate(
            {
              mode: next.mode,
              model: next.model,
              prompt: next.prompt,
              maxCredits: next.maxCredits,
              projectId: host.getProjectId(),
              layerName: next.prompt.slice(0, 36),
            },
            (pct, msg) => {
              if (next.status !== "running") return;
              if (Number.isFinite(pct) && pct >= 0) next.percent = Math.min(99, Math.max(4, pct));
              if (msg) next.stageText = msg.replace(/^Google Flow\s*·\s*/i, "");
              updateRunningCardDom(next);
            },
            controller.signal
          );
          next.status = "done";
          next.percent = 100;
          next.credits = typeof res?.credits === "number" ? res.credits : undefined;
          next.details = res?.details || next.model;
          next.savedPath = res?.savedPath;
          next.projectId = res?.projectId;
          next.stageText = t("已完成并导入工程", "Completed & imported");
          host.onJobCompleted(res);
          if (next.mode === "image" && next.savedPath) {
            void host.loadPreview(next.savedPath).then((url) => {
              if (url) {
                next.previewUrl = url;
                host.redraw();
              }
            });
          }
          host.redraw();
        } catch (err: any) {
          const rawMsg = String(err?.message || t("生成失败", "Generation failed"));
          const errCode = String(err?.structuredContent?.errorCode || "");
          const isRecover =
            errCode === "FLOW_RECOVER" ||
            errCode === "FLOW_REVIEW" ||
            errCode === "FLOW_UNCERTAIN" ||
            /^\[FLOW_(?:RECOVER|REVIEW|UNCERTAIN)\]/.test(rawMsg) ||
            rawMsg.includes("尚未核对完成") ||
            rawMsg.includes("未能自动取回") ||
            rawMsg.includes("尚未确认导入");
          next.status = "error";
          next.needsRecovery = isRecover;
          next.error = rawMsg.replace(/^\[FLOW_[A-Z_]+\]\s*/, "");
          next.stageText = isRecover ? t("待取回原件", "Needs import") : t("未完成", "Failed");
          if (isRecover) {
            void host.refreshConnection();
            host.redraw();
            break;
          }
          host.redraw();
        } finally {
          if (activeController === controller) activeController = null;
        }
      }
    } finally {
      running = false;
      host.redraw();
    }
  }

  function updateRunningCardDom(job: FlowQueueJob) {
    document.querySelectorAll<HTMLElement>(`[data-fq-card="${job.id}"]`).forEach((card) => {
      const stageEl = card.querySelector<HTMLElement>("[data-fq-stage]");
      if (stageEl) stageEl.textContent = job.stageText;
      const barEl = card.querySelector<HTMLElement>("[data-fq-bar]");
      if (barEl && typeof job.percent === "number") barEl.style.width = `${job.percent}%`;
      const pctEl = card.querySelector<HTMLElement>("[data-fq-pct]");
      if (pctEl && typeof job.percent === "number") pctEl.textContent = `${Math.round(job.percent)}%`;
    });
  }

  function renderJobCard(job: FlowQueueJob): string {
    const esc = host.escape;
    const modeTag = job.mode === "video" ? t("视频", "Video") : t("图片", "Image");
    const costTag =
      typeof job.credits === "number"
        ? `${job.credits} ${t("积分", "cr")}`
        : job.maxCredits === 0
        ? t("≤0 积分", "≤0 cr")
        : `≤${job.maxCredits} ${t("积分", "cr")}`;

    let mediaHtml = "";
    if (job.status === "done") {
      if (job.mode === "image" && job.previewUrl) {
        mediaHtml = `<div class="cf-fq-media"><img src="${job.previewUrl}" alt="${esc(job.prompt.slice(0, 40))}" /></div>`;
      } else if (job.mode === "video") {
        mediaHtml = `<div class="cf-fq-media cf-fq-media--video">
          <div class="cf-fq-video-badge">MP4</div>
          <span>${esc(job.details || job.model)}</span>
        </div>`;
      } else {
        mediaHtml = `<div class="cf-fq-media cf-fq-media--loading"><span>${t("已导入工程", "Imported")}</span></div>`;
      }
    } else if (job.status === "running") {
      const pct = Math.round(job.percent ?? 8);
      mediaHtml = `<div class="cf-fq-media cf-fq-media--running">
        <div class="cf-fq-orb" aria-hidden="true"></div>
        <div class="cf-fq-run-meta">
          <strong data-fq-pct class="mono">${pct}%</strong>
          <span data-fq-stage>${esc(job.stageText)}</span>
        </div>
        <div class="cf-fq-progress-track"><div class="cf-fq-progress-fill" data-fq-bar style="width:${pct}%"></div></div>
      </div>`;
    } else if (job.status === "queued") {
      mediaHtml = `<div class="cf-fq-media cf-fq-media--queued">
        <span class="cf-fq-queue-pulse" aria-hidden="true"></span>
        <span>${t("队列等待中 · 按序自动提交", "Waiting in queue · auto-submitting")}</span>
      </div>`;
    } else {
      mediaHtml = `<div class="cf-fq-media cf-fq-media--error">
        <strong>${t("未能完成", "Did not complete")}</strong>
        <p>${esc(job.error || "")}</p>
      </div>`;
    }

    const actionsHtml =
      job.status === "done"
        ? `<button type="button" class="cf-fq-action" data-fq-open="${job.mode === "video" ? "timeline" : "extract"}">${job.mode === "video" ? t("去剪辑", "Timeline") : t("去拆图层", "Edit layers")}</button>
           <button type="button" class="cf-fq-action" data-fq-reuse="${esc(job.id)}">${t("复用", "Reuse")}</button>`
        : job.status === "queued"
        ? `<button type="button" class="cf-fq-action" data-fq-remove="${esc(job.id)}">${t("移出队列", "Remove")}</button>`
        : job.status === "error" && job.needsRecovery
        ? `<button type="button" class="cf-fq-action is-primary" data-fq-recover="${esc(job.id)}" ${recoveringNow ? "disabled" : ""}>${recoveringNow ? t("取回中…", "Importing…") : t("一键取回作品", "Import result")}</button>
           <button type="button" class="cf-fq-action" data-fq-open-conn="1">${t("核对弹窗", "Review")}</button>
           <button type="button" class="cf-fq-action" data-fq-remove="${esc(job.id)}">${t("删除", "Dismiss")}</button>`
        : job.status === "error"
        ? `<button type="button" class="cf-fq-action is-primary" data-fq-retry="${esc(job.id)}">${t("重试", "Retry")}</button>
           <button type="button" class="cf-fq-action" data-fq-remove="${esc(job.id)}">${t("删除", "Dismiss")}</button>`
        : `<span class="cf-fq-running-tag">${t("执行中", "Running")}</span>`;

    return `
      <article class="cf-fq-card is-${job.status}" data-fq-card="${esc(job.id)}">
        ${mediaHtml}
        <div class="cf-fq-body">
          <div class="cf-fq-tags">
            <span class="cf-fq-tag">${modeTag}</span>
            <span class="cf-fq-tag mono">${esc(job.model)}</span>
            <span class="cf-fq-tag mono">${costTag}</span>
          </div>
          <p class="cf-fq-prompt" title="${esc(job.prompt)}">${esc(job.prompt)}</p>
          <div class="cf-fq-foot">${actionsHtml}</div>
        </div>
      </article>
    `;
  }

  function render(): string {
    const esc = host.escape;
    const conn = host.getConnection();
    const models = FLOW_WS_MODELS[mode];
    if (!models.some((m) => m.id === model)) model = models[0].id;
    const queuedCount = jobs.filter((j) => j.status === "queued").length;
    const runningCount = jobs.filter((j) => j.status === "running").length;
    const doneCount = jobs.filter((j) => j.status === "done").length;
    const parsed = parsePrompts(draft);

    const statusBar = `
      <div class="cf-fws-bar">
        <div class="cf-fws-bar-left">
          <span class="cf-fws-title">${googleIcon}<span>Google Flow ${t("创作队列", "Studio Queue")}</span></span>
          ${
            conn.recovery
              ? `<button type="button" class="cf-fws-recovery-pill" id="btn-fws-recover-pill" ${recoveringNow ? "disabled" : ""}>${recoveringNow ? t("正在取回作品…", "Importing result…") : t("存在待取回作品 · 一键取回", "Pending result · Import now")}</button>`
              : conn.connected
              ? `<span class="cf-fws-proj-pill"><span class="cf-fws-dot is-live"></span>${esc(conn.title || "Flow")}</span>`
              : `<button type="button" class="cf-fws-connect-pill" id="btn-fws-connect">${t("尚未连接 Chrome 项目 · 点击连接", "Not connected · Connect Chrome project")}</button>`
          }
        </div>
        <div class="cf-fws-bar-right">
          <span class="cf-fws-stats mono">
            ${runningCount ? `<span class="is-running">${t("生成中", "Active")} ${runningCount}</span> · ` : ""}
            ${t("排队", "Queue")} ${queuedCount} · ${t("已完成", "Done")} ${doneCount}
          </span>
          ${doneCount > 0 ? `<button type="button" class="cf-chip" id="btn-fws-clear-done">${t("清空已完成", "Clear done")}</button>` : ""}
          <button type="button" class="cf-chip" id="btn-fws-conn-settings">${t("连接与账号", "Connection")}</button>
        </div>
      </div>
    `;

    const emptyGallery = `
      <div class="cf-fws-empty">
        <div class="cf-fws-empty-icon">${googleIcon}</div>
        <h3>${t("持续发送提示词，像官网一样自动排队出图与视频", "Queue prompts continuously like Google Flow")}</h3>
        <p>${t(
          "在下方选择模型并直接发送，无需每次手动点「查价 → 确认」。支持单条连续发送或切到「按行批量」一次提交多条提示词，成图会自动落盘到当前工程。",
          "Pick a model below and submit directly—no repeated quote-and-confirm dialog. Queue prompts back-to-back or switch to Line Batch to submit multiple prompts at once."
        )}</p>
        <div class="cf-fws-presets">
          <button type="button" class="cf-chip" data-fq-preset="${esc(t("晨雾中的江南水乡，一叶乌篷船缓缓划过青石桥，电影级柔和晨光", "Misty riverside town at dawn, wooden boat gliding under an arched stone bridge, soft cinematic morning light"))}">${t("示例：水乡晨雾", "Try: Misty dawn")}</button>
          <button type="button" class="cf-chip" data-fq-preset="${esc(t("极简玻璃香水瓶置身白色大理石台面，晨光折射琥珀色焦散光影，商业棚拍", "Minimalist glass perfume bottle on white marble with warm amber caustics, editorial studio photography"))}">${t("示例：商业静物", "Try: Studio product")}</button>
          <button type="button" class="cf-chip" data-fq-preset-batch="1">${t("试试按行批量填入 3 条提示词", "Try 3-line batch sample")}</button>
        </div>
      </div>
    `;

    const capOptions = [
      { value: 0, label: t("免费直出 (0 积分)", "Free only (≤0 cr)") },
      { value: 30, label: t("≤30 积分直出", "Auto ≤30 cr") },
      { value: 100, label: t("≤100 积分直出", "Auto ≤100 cr") },
      { value: 500, label: t("≤500 积分直出", "Auto ≤500 cr") },
    ];

    const recoveryBanner = conn.recovery
      ? `<div class="cf-fws-recovery-banner">
          <div class="cf-fws-recovery-copy">
            <strong>${t("检测到上次已提交但尚未导入工程的 Flow 作品", "A previously submitted Flow result is ready to import")}</strong>
            <span>${t("无需重新生成或再次扣分，点右侧「一键取回」将自动切回 Chrome 中的 Flow 标签页并导入原件。", "No new generation or credits needed. Click Import now to locate the Flow tab in Chrome and pull the original into this project.")}</span>
          </div>
          <div class="cf-fws-recovery-actions">
            <button type="button" class="cf-btn cf-btn-primary" id="btn-fws-recover-now" ${recoveringNow ? "disabled" : ""}>${recoveringNow ? t("正在取回…", "Importing…") : t("一键取回已生成作品", "Import completed result")}</button>
            <button type="button" class="cf-btn" id="btn-fws-recover-modal" ${recoveringNow ? "disabled" : ""}>${t("打开核对弹窗", "Review dialog")}</button>
            <button type="button" class="cf-btn cf-btn-ghost" id="btn-fws-clear-recovery" ${recoveringNow ? "disabled" : ""}>${t("清除锁定", "Clear lock")}</button>
          </div>
        </div>`
      : "";

    return `
      <div class="cf-fws">
        ${statusBar}
        ${recoveryBanner}
        <div class="cf-fws-feed">
          ${jobs.length ? `<div class="cf-fq-grid">${jobs.map(renderJobCard).join("")}</div>` : emptyGallery}
        </div>
        <div class="cf-fws-composer-wrap">
          <div class="cf-fws-composer">
            <div class="cf-fws-composer-top">
              <div class="cf-seg">
                <button type="button" class="cf-seg-btn ${mode === "image" ? "is-active" : ""}" data-fws-mode="image">${t("生图", "Image")}</button>
                <button type="button" class="cf-seg-btn ${mode === "video" ? "is-active" : ""}" data-fws-mode="video">${t("生视频", "Video")}</button>
              </div>
              <select class="cf-select cf-fws-select" id="flow-ws-model" aria-label="${t("选择模型", "Select model")}">
                ${models.map((m) => `<option value="${esc(m.id)}" ${m.id === model ? "selected" : ""}>${esc(m.label)} · ${esc(m.hint)}</option>`).join("")}
              </select>
              <div class="cf-seg">
                <button type="button" class="cf-seg-btn ${!batchMode ? "is-active" : ""}" data-fws-batch="single">${t("单条", "Single")}</button>
                <button type="button" class="cf-seg-btn ${batchMode ? "is-active" : ""}" data-fws-batch="batch">${t("按行批量", "Batch")}</button>
              </div>
              <select class="cf-select cf-fws-select cf-fws-cap" id="flow-ws-cap" aria-label="${t("单条自动放行积分上限", "Auto-approve credit cap")}">
                ${capOptions.map((o) => `<option value="${o.value}" ${o.value === maxCredits ? "selected" : ""}>${esc(o.label)}</option>`).join("")}
              </select>
            </div>
            <div class="cf-fws-composer-main">
              <textarea
                id="flow-ws-prompt"
                class="cf-prompt-textarea cf-fws-textarea"
                rows="${batchMode ? 4 : 2}"
                maxlength="20000"
                placeholder="${
                  batchMode
                    ? t("每行一条提示词（支持一次粘贴多条），按 ⌘+Enter 批量加入生成队列…", "One prompt per line — press ⌘+Enter to queue all lines…")
                    : t("描述你想生成的画面，按 ⌘+Enter 直接加入生成队列（生成中也可继续连续发送）…", "Describe what to generate — press ⌘+Enter to queue (keep sending while others run)…")
                }"
              >${esc(draft)}</textarea>
              <button
                type="button"
                class="cf-btn cf-btn-primary cf-fws-send"
                id="flow-ws-submit"
                ${parsed.length === 0 ? "disabled" : ""}
              >
                ${
                  batchMode && parsed.length > 1
                    ? t(`批量加入 ${parsed.length} 条`, `Queue ${parsed.length}`)
                    : t("加入队列", "Queue")
                }
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function bind() {
    document.getElementById("btn-fws-connect")?.addEventListener("click", () => host.openConnectionModal());
    document.getElementById("btn-fws-recover-pill")?.addEventListener("click", () => void runOneClickRecovery());
    document.getElementById("btn-fws-recover-now")?.addEventListener("click", () => void runOneClickRecovery());
    document.getElementById("btn-fws-recover-modal")?.addEventListener("click", () => host.openConnectionModal());
    document.getElementById("btn-fws-clear-recovery")?.addEventListener("click", () => void runClearRecovery());
    document.getElementById("btn-fws-conn-settings")?.addEventListener("click", () => host.openConnectionModal());
    document.getElementById("btn-fws-clear-done")?.addEventListener("click", () => {
      jobs = jobs.filter((j) => j.status !== "done");
      host.redraw();
    });

    document.querySelectorAll<HTMLElement>("[data-fws-mode]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.dataset.fwsMode as FlowWsMode;
        if (nextMode === mode) return;
        mode = nextMode;
        model = FLOW_WS_MODELS[mode][0].id;
        // Helpful default cap: 0 for free image models, 30 for video models
        if (mode === "video" && maxCredits === 0) maxCredits = 30;
        if (mode === "image" && maxCredits === 30) maxCredits = 0;
        host.redraw();
      });
    });

    document.querySelectorAll<HTMLElement>("[data-fws-batch]").forEach((btn) => {
      btn.addEventListener("click", () => {
        batchMode = btn.dataset.fwsBatch === "batch";
        host.redraw();
      });
    });

    const modelSel = document.getElementById("flow-ws-model") as HTMLSelectElement | null;
    modelSel?.addEventListener("change", () => {
      model = modelSel.value;
    });

    const capSel = document.getElementById("flow-ws-cap") as HTMLSelectElement | null;
    capSel?.addEventListener("change", () => {
      maxCredits = Number(capSel.value) || 0;
    });

    const textarea = document.getElementById("flow-ws-prompt") as HTMLTextAreaElement | null;
    const submitBtn = document.getElementById("flow-ws-submit") as HTMLButtonElement | null;
    if (textarea) {
      textarea.addEventListener("input", () => {
        draft = textarea.value;
        const count = parsePrompts(draft).length;
        if (submitBtn) {
          submitBtn.disabled = count === 0;
          submitBtn.textContent =
            batchMode && count > 1 ? t(`批量加入 ${count} 条`, `Queue ${count}`) : t("加入队列", "Queue");
        }
      });
      textarea.addEventListener("keydown", (e) => {
        if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
          e.preventDefault();
          enqueue(parsePrompts(draft));
        }
      });
    }

    submitBtn?.addEventListener("click", () => {
      enqueue(parsePrompts(draft));
    });

    document.querySelectorAll<HTMLElement>("[data-fq-preset]").forEach((el) => {
      el.addEventListener("click", () => {
        batchMode = false;
        draft = el.dataset.fqPreset || "";
        host.redraw();
        (document.getElementById("flow-ws-prompt") as HTMLTextAreaElement | null)?.focus();
      });
    });

    document.querySelectorAll<HTMLElement>("[data-fq-preset-batch]").forEach((el) => {
      el.addEventListener("click", () => {
        batchMode = true;
        draft = t(
          "1. 清晨雾气中的古代客栈大堂，木桌上一盏青铜油灯，电影广角镜头\n2. 穿青衣的书生站在石桥上回望灯火，细雨微落，胶片颗粒质感\n3. 特写：雨水顺着黑漆屋檐滴落，倒映出远处暖黄灯笼光晕",
          "1. Ancient wooden inn hall at misty dawn, single bronze lantern on oak table, wide cinematic shot\n2. Scholar in indigo robe standing on a stone bridge in light rain, 35mm film grain\n3. Close-up of raindrops falling from dark roof tiles reflecting warm amber lantern light"
        );
        host.redraw();
        (document.getElementById("flow-ws-prompt") as HTMLTextAreaElement | null)?.focus();
      });
    });

    document.querySelectorAll<HTMLElement>("[data-fq-remove]").forEach((el) => {
      el.addEventListener("click", () => {
        const id = el.dataset.fqRemove!;
        jobs = jobs.filter((j) => j.id !== id || j.status === "running");
        host.redraw();
      });
    });

    document.querySelectorAll<HTMLElement>("[data-fq-recover]").forEach((el) => {
      el.addEventListener("click", () => {
        void runOneClickRecovery(el.dataset.fqRecover);
      });
    });

    document.querySelectorAll<HTMLElement>("[data-fq-open-conn]").forEach((el) => {
      el.addEventListener("click", () => host.openConnectionModal());
    });

    document.querySelectorAll<HTMLElement>("[data-fq-retry]").forEach((el) => {
      el.addEventListener("click", () => {
        const job = jobs.find((j) => j.id === el.dataset.fqRetry);
        if (!job) return;
        job.status = "queued";
        job.error = undefined;
        job.percent = undefined;
        job.stageText = t("排队等待中…", "Queued…");
        host.redraw();
        void drainQueue();
      });
    });

    document.querySelectorAll<HTMLElement>("[data-fq-reuse]").forEach((el) => {
      el.addEventListener("click", () => {
        const job = jobs.find((j) => j.id === el.dataset.fqReuse);
        if (!job) return;
        mode = job.mode;
        model = job.model;
        draft = job.prompt;
        host.redraw();
        (document.getElementById("flow-ws-prompt") as HTMLTextAreaElement | null)?.focus();
      });
    });

    document.querySelectorAll<HTMLElement>("[data-fq-open]").forEach((el) => {
      el.addEventListener("click", () => {
        const target = el.dataset.fqOpen as "extract" | "timeline";
        host.openInModule(target);
      });
    });
  }

  function stats() {
    return {
      queued: jobs.filter((j) => j.status === "queued").length,
      running: jobs.filter((j) => j.status === "running").length,
      done: jobs.filter((j) => j.status === "done").length,
    };
  }

  return { render, bind, stats, onRecovered: applyRecoveredResult, enqueueExternal, getJobs, recoverPending: runOneClickRecovery };
}
