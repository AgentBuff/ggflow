import type { PanelHost } from "./studio-panels";
import { t, isEn } from "../i18n";

const VOICE_EN_LABELS: Record<string, string> = {
  Kore: "Kore · Calm & Articulate",
  Puck: "Puck · Bright & Natural",
  Charon: "Charon · Deep & Resonant",
  Aoede: "Aoede · Warm Narrator",
  Fenrir: "Fenrir · Cinematic Trailer",
  Zephyr: "Zephyr · Crisp & Airy",
  Leda: "Leda · Soft & Relaxed",
  Orus: "Orus · Sharp Broadcast",
};

const MiB = 1024 * 1024;
type MusicModel = "lyria-4" | "lyria-3.5";
type AudioSource = "flow" | "music" | "tts";
type SessionAction = "inspect" | "draft" | "confirmSend" | "collect" | "forget";
const MUSIC_CHECK_DELAYS = [12_000, 18_000, 25_000, 35_000];
interface MusicCheck {
  attempt: number;
  deadline: number;
  timer?: ReturnType<typeof setTimeout>;
}
interface MusicConnection {
  connectionId: string;
  profile: string;
  model: string | null;
  credits: number | null;
  plan: string | null;
  grantPending: boolean;
}
interface AudioDraft {
  projectId?: string;
  source: AudioSource;
  model: MusicModel;
  instrumental: boolean;
  reference?: File;
  editTrackId?: string;
  editPrompt?: string;
  flowConnection?: MusicConnection;
  flowPrompt?: string;
  flowPromptProfile?: string;
  flowApproval?: { id: string; expiresAt: number; prompt: string };
  flowPending?: string;
  flowNote?: string;
  flowCheck?: MusicCheck;
}

function hasGeminiKey(state: any) {
  const api = state.apiStatus;
  return api?.configured && api.effectiveAuthMode !== "vertex_adc" && api.hasApiKey !== false;
}

// A Vertex user can choose the already configured Google key on this one
// request. Never route a key from a custom gateway to the official service.
function canChooseKeyOnce(state: any) {
  const api = state.apiStatus;
  return api?.effectiveAuthMode === "vertex_adc" && api.hasApiKey === true &&
    api.baseUrl === "https://generativelanguage.googleapis.com";
}

function draftFor(state: any): AudioDraft {
  // A file selection, editing context or prompt must never follow the user to another project.
  if (!state.audDraft || state.audDraft.projectId !== state.project?.id) {
    if (state.audDraft) {
      stopMusicChecks(state.audDraft);
      state.audMusicPrompt = state.audTtsText = "";
    }
    state.audDraft = {
      projectId: state.project?.id,
      source: state.audioTab === "tts" ? "tts" : hasGeminiKey(state) ? "music" : "flow",
      model: "lyria-4",
      instrumental: true,
    };
  }
  return state.audDraft;
}

function editable(track: any) {
  return track?.kind === "music" && track.model === "lyria-4" && track.canEdit === true;
}

const MUSIC_PRESETS = [
  {
    zhTitle: "电影感轻柔钢琴",
    enTitle: "Cinematic Solo Piano",
    zhPrompt: "轻柔的电影感钢琴独奏，带柔和弦乐铺底，温暖治愈氛围，无人声",
    enPrompt: "Soft cinematic solo piano with warm subtle strings, intimate and healing atmosphere, instrumental",
  },
  {
    zhTitle: "国风竹笛与古筝",
    enTitle: "Chinese Flute & Guzheng",
    zhPrompt: "东方国风配乐，悠扬竹笛与清脆古筝交织，江南晨雾意境，慢板 76 BPM，纯器乐",
    enPrompt: "Atmospheric Chinese instrumental with bamboo flute and guzheng, misty dawn mood, slow 76 BPM",
  },
  {
    zhTitle: "赛博霓虹合成器",
    enTitle: "Cyberpunk Synthwave",
    zhPrompt: "复古未来赛博朋克合成器，深沉脉冲贝斯与霓虹琶音，96 BPM，夜景片头感，无人声",
    enPrompt: "Retro-futuristic cyberpunk synthwave with pulsing analog bass and neon arpeggios, 96 BPM, instrumental",
  },
  {
    zhTitle: "史诗预告片管弦",
    enTitle: "Epic Trailer Strings",
    zhPrompt: "由静入动的史诗电影预告片管弦乐，低音大提琴铺垫后逐步推高铜管与史诗鼓点，无人声",
    enPrompt: "Building epic cinematic trailer orchestra starting with low cellos and rising into brass and taiko drums, instrumental",
  },
];

const DISC_SVG = `<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.6"/><path d="M12 6a6 6 0 0 1 5.2 3"/></svg>`;
const WAVE_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 12v0"/><path d="M8 8v8"/><path d="M12 5v14"/><path d="M16 9v6"/><path d="M20 12v0"/></svg>`;
const LINK_SVG = `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>`;

function renderMusicPresets(esc: (v: string) => string) {
  return `<div class="cf-fm-presets">
    ${MUSIC_PRESETS.map(
      (p) =>
        `<button type="button" class="cf-fm-preset-chip" data-aud-preset="${esc(t(p.zhPrompt, p.enPrompt))}">
          <span class="cf-fm-preset-dot" aria-hidden="true"></span>
          <span>${esc(t(p.zhTitle, p.enTitle))}</span>
        </button>`
    ).join("")}
  </div>`;
}

function renderFlowStageBody({ esc }: PanelHost, draft: AudioDraft, enabled: boolean) {
  const { flowConnection: page, flowPending, flowApproval } = draft;
  const balance = page?.credits == null ? t("未知", "unknown") : page.credits.toLocaleString();

  if (!enabled) {
    return `<div class="cf-fm-hero">
      <div class="cf-fm-disc-badge">${DISC_SVG}</div>
      <h2>Google Flow Music · ${t("免 Key", "No API key")}</h2>
      <p>${t(
        "在官网选择 Lyria 4，生成并下载音乐，再导入右侧工程音轨。可按需授权 Google One 会员权益。音乐积分与图片、视频积分分开计算。",
        "Choose Lyria 4 on the site, generate and download your track, then import it here. Google One access is optional. Music credits are separate from image and video credits."
      )}</p>
    </div>`;
  }

  const blocks: string[] = [];

  if (!page && !flowPending) {
    blocks.push(`
      <div class="cf-fm-hero">
        <div class="cf-fm-disc-badge is-animated">${DISC_SVG}</div>
        <h2>${t("连接 Google Flow Music，对话式创作配乐", "Connect Google Flow Music to compose in chat")}</h2>
        <p>${t(
          "先在 Chrome 中打开并选中已登录的 Flow Music 对话页，再点击上方「连接当前音乐对话」即可免 Key 读取模型与音乐积分、一键写草稿并自动取回 MP3 原曲。",
          "Select your signed-in Flow Music chat tab in Chrome, then connect above to read your model & music credits, draft prompts, and automatically pull finished MP3 tracks."
        )}</p>
        <div class="cf-fm-hero-meta">
          <span class="cf-fm-meta-pill">Lyria 4 · 48 kHz</span>
          <span class="cf-fm-meta-pill">${t("免 API Key · 走音乐积分", "No API key · Music credits")}</span>
          <span class="cf-fm-meta-pill">${t("自动取回 MP3 原曲", "Auto-import original MP3")}</span>
        </div>
      </div>
    `);
  }

  if (page) {
    blocks.push(`
      <div class="cf-fm-session-card">
        <div class="cf-fm-session-top">
          <div class="cf-fm-avatar" aria-hidden="true">${esc(page.profile.slice(0, 1).toUpperCase())}</div>
          <div class="cf-fm-session-info">
            <div class="cf-fm-session-name">
              <strong>@${esc(page.profile)} · ${esc(page.model || t("未识别模型", "Model unknown"))}${page.plan ? " · " + esc(page.plan) : ""}</strong>
              <span class="cf-fm-badge is-model">${t("已连接", "Connected")}</span>
            </div>
            <div class="cf-fm-session-sub">
              <span class="cf-fm-credits-pill mono">${t("音乐积分余额", "Music credit balance")} ${esc(balance)} · ${t("单次扣点未知", "Cost per request unknown")}</span>
              <span>${t("余额可能延迟更新，与图片/视频积分分开计算", "Balance updates may be delayed and are separate from image/video credits")}</span>
            </div>
          </div>
        </div>
        ${
          page.grantPending
            ? `<div class="cf-fm-grant-tip">
                <span class="cf-fm-grant-dot" aria-hidden="true"></span>
                <span>${t(
                  "官网提示尚未授权 Google One 会员权益（可选，不影响当前积分直接生歌；若需关联权益可在官网点「Grant access」后重连）。",
                  "Google One access is pending on the site (optional — does not block using your current credits; grant access on the site and reconnect if needed)."
                )}</span>
              </div>`
            : ""
        }
      </div>
    `);
  }

  if (draft.flowNote) {
    blocks.push(`<div class="cf-fm-status-bubble" role="status">${WAVE_SVG}<span>${esc(draft.flowNote)}</span></div>`);
  }

  if (flowPending) {
    blocks.push(`
      <div class="cf-fm-pending-card">
        <div class="cf-fm-eq" aria-hidden="true"><span></span><span></span><span></span><span></span><span></span></div>
        <div class="cf-fm-pending-copy">
          <strong>${draft.flowCheck ? t("Flow Music 正在创作并等待自动取回…", "Flow Music is composing & awaiting auto-import…") : t("待取回 Flow Music 音轨", "Flow Music track ready to check")}</strong>
          <p>${
            draft.flowCheck
              ? t("正在等待自动取回。请保持本面板打开，并在 Chrome 选中原对话。手动检查会停止自动查收。", "Waiting to retrieve your music automatically. Keep this panel open with the original Chrome chat selected. Manual checks stop automatic polling.")
              : t("请选中原对话，点击「检查作品」取回配乐，也可手动导入。", "Select the original chat and check for your track, or import manually.")
          }</p>
          <p class="cf-fm-fineprint">${t("只下载唯一匹配的 MP3，最多 60 秒内只识别本次下载。时间线没有配乐时自动加入，已有配乐时仅保存到工程音轨。结束跟踪后无法再自动取回，不会取消官网创作。", "Only a unique MP3 match is downloaded (watched up to 60s). If the timeline already has music, the new track stays in Project tracks. Otherwise it goes straight to the timeline. Stopping tracking prevents retrieval here. Creation on the site will continue.")}</p>
        </div>
        <div class="cf-fm-pending-actions">
          <button type="button" class="cf-btn cf-btn-primary" id="btn-music-collect">${t("检查作品", "Check track")}</button>
          <button type="button" class="cf-chip" id="btn-music-forget">${t("结束本机跟踪", "Stop tracking locally")}</button>
        </div>
      </div>
    `);
  } else if (flowApproval) {
    blocks.push(`
      <div class="cf-fm-approval-card">
        <div class="cf-fm-approval-head">
          <span class="cf-fm-approval-pill">${t("草稿已写入官网 · 待确认发送", "Draft ready on site · Confirm send")}</span>
        </div>
        <p class="cf-fm-approval-prompt">“${esc(flowApproval.prompt)}”</p>
        <p class="cf-fm-fineprint">${t("请核对账号和描述。发送可能消耗音乐积分，随后会自动取回唯一匹配的 MP3（最多监听 60 秒）。时间线没有配乐时自动加入，已有配乐时仅保存到工程音轨。", "Check your account and description. Sending may spend music credits and starts automatic MP3 retrieval (up to 60s). If the timeline already has music, the new track stays in Project tracks. Otherwise it goes straight to the timeline.")}</p>
        <div class="cf-fm-approval-actions">
          <button type="button" class="cf-btn cf-btn-primary" id="btn-music-send">${t("发送一次 · 扣点未知", "Send once · cost unknown")}</button>
        </div>
      </div>
    `);
  } else if (page?.model) {
    blocks.push(`
      <div class="cf-fm-starter">
        <div class="cf-fm-starter-head">${t("快速灵感配方（点击填入下方创作框）", "Quick producer starters (click to fill composer)")}</div>
        ${renderMusicPresets(esc)}
      </div>
    `);
  } else if (page) {
    blocks.push(`<div class="cf-fm-status-bubble">${t("请在官网选择 Lyria 4 后重新连接。", "Choose Lyria 4 on the site and reconnect.")}</div>`);
  }

  return blocks.join("");
}

function renderFlowComposer({ esc }: PanelHost, draft: AudioDraft, enabled: boolean) {
  if (!enabled || draft.flowPending || !draft.flowConnection?.model) return "";
  const promptLabel = t("配乐描述", "Music description");
  return `
    <div class="cf-fm-composer-wrap">
      <div class="cf-fm-composer">
        <div class="cf-fm-composer-top">
          <span class="cf-fm-composer-tag">${WAVE_SVG}<span>Flow Music · ${esc(draft.flowConnection.model)}</span></span>
          <span class="cf-fm-composer-hint">${
            draft.flowApproval
              ? t("草稿已在官网就绪，可直接在上方点击「发送一次」", "Draft ready on site — confirm send above")
              : t("第一步：写入官网输入框（不自动扣点）", "Step 1: fill the site composer without sending")
          }</span>
        </div>
        <div class="cf-fm-composer-main">
          <textarea id="inp-music-prompt" class="cf-prompt-textarea cf-fm-textarea" rows="2" maxlength="4000" aria-label="${promptLabel}"
            placeholder="${t("描述你想生成的配乐风格、乐器、情绪与节奏（例如：轻柔钢琴独奏，无人声）…", "Describe genre, instruments, mood & tempo (e.g. soft solo piano without vocals)…")}">${esc(draft.flowPrompt || "")}</textarea>
          ${
            draft.flowApproval
              ? ""
              : `<button type="button" class="cf-btn cf-btn-primary cf-fm-send-btn" id="btn-music-draft">${t("准备官网草稿", "Prepare draft")}</button>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderMusicApiStage({ state, esc }: PanelHost, draft: AudioDraft) {
  const edit = state.project?.audioTracks?.find((tr: any) => tr.id === draft.editTrackId && editable(tr));
  const editing = Boolean(draft.editTrackId);
  return `
    <div class="cf-fm-hero cf-fm-hero--compact">
      <div class="cf-fm-disc-badge">${DISC_SVG}</div>
      <h2>${editing ? t("Lyria 4 音轨局部重编", "Lyria 4 Track Revision") : t("Lyria API · 直连专业配乐生成", "Lyria API · Direct Studio Generation")}</h2>
      <p>${
        editing
          ? edit
            ? t(`正在基于「${edit.title}」生成修改版本，描述你想替换的乐器、段落或情绪即可。`, `Revising "${edit.title}" — describe instruments, sections, or mood changes below.`)
            : t("原音轨不可用，请退出修改。", "Original track unavailable. Exit editing.")
          : t("支持 Lyria 4（48 kHz 高解析 + 器乐参考）与 Lyria 3.5，适合需要精确控制 BPM、情绪或局部修改的专业配乐。", "Supports Lyria 4 (48 kHz + instrumental reference) and Lyria 3.5 for precise BPM, mood, and revision control.")
      }</p>
      ${editing ? `<div class="cf-fm-hero-meta"><button class="cf-chip" id="btn-aud-cancel-edit">${t("退出修改", "Exit edit")}</button></div>` : renderMusicPresets(esc)}
    </div>
  `;
}

function renderMusicApiComposer({ state, esc, icons }: PanelHost, draft: AudioDraft) {
  const v4 = draft.model === "lyria-4";
  const oneTimeKey = v4 && canChooseKeyOnce(state);
  const ready = v4 ? hasGeminiKey(state) || oneTimeKey : state.apiStatus?.configured;
  const gateway = state.apiStatus?.baseUrl && state.apiStatus.baseUrl !== "https://generativelanguage.googleapis.com" &&
    state.apiStatus.effectiveAuthMode !== "vertex_adc";
  const billing = gateway
    ? t("当前使用自定义网关，实际费用以网关为准。", "Your custom gateway sets the actual price.")
    : v4
    ? t("Gemini API 每次生成或修改 $0.10，不使用会员积分。", "Gemini API charges $0.10 per generation or edit. Membership credits do not apply.")
    : state.apiStatus?.effectiveAuthMode === "vertex_adc"
    ? t("Vertex AI 单独计费，不使用会员积分。", "Vertex AI bills separately from membership credits.")
    : t("Gemini API 每次生成 $0.08，不使用会员积分。", "Gemini API charges $0.08 per generation. Membership credits do not apply.");
  const edit = state.project?.audioTracks?.find((tr: any) => tr.id === draft.editTrackId && editable(tr));
  const editing = Boolean(draft.editTrackId);
  const placeholder = editing
    ? t("例如把第 20–30 秒的鼓点换成轻打击乐，保留旋律", "Change the drums at 0:20–0:30 to light percussion. Keep the melody.")
    : t("描述配乐风格，例如温暖的合成器铺底，鼓点由慢到快", "Describe the sound, e.g. warm synth pads and a gradually building beat");
  return `
    <div class="cf-fm-composer-wrap">
      <div class="cf-fm-composer">
        <div class="cf-fm-composer-top">
          <select class="cf-select cf-fws-select" id="sel-aud-model" aria-label="${t("配乐模型", "Music model")}" ${editing ? "disabled" : ""}>
            <option value="lyria-4" ${v4 ? "selected" : ""}>Lyria 4 · 48 kHz</option>
            <option value="lyria-3.5" ${v4 ? "" : "selected"}>Lyria 3.5 · 44.1 kHz</option>
          </select>
          ${
            editing
              ? `<span class="cf-fm-composer-tag">${edit ? t("修改", "Edit") + " · " + esc(edit.title) : t("原音轨不可用", "Unavailable")}</span>`
              : `
                <input id="inp-aud-mood" class="cf-input cf-fm-mini-input" value="${esc(state.audMood || "")}" placeholder="${t("情绪（可选）", "Mood (optional)")}" aria-label="${t("情绪", "Mood")}" />
                <label class="cf-aud-inline"><input id="inp-aud-bpm" class="cf-input mono cf-fm-bpm-input" type="number" min="1" value="${esc(String(state.audBpm ?? ""))}" /> BPM</label>
                <label class="cf-aud-inline"><input type="checkbox" id="inp-aud-instrumental" ${draft.instrumental ? "checked" : ""} />${t("纯音乐", "Instrumental")}</label>
                ${
                  v4
                    ? `<input type="file" id="inp-aud-ref" accept=".mp3,.wav" hidden />
                       ${
                         draft.reference
                           ? `<span class="cf-aud-name">${esc(draft.reference.name)}</span><button class="cf-chip" id="btn-aud-remove-ref">${t("移除参考", "Remove reference")}</button>`
                           : `<button class="cf-chip" id="btn-aud-ref">${t("＋ 器乐参考", "+ Instrumental ref")}</button>`
                       }`
                    : ""
                }
              `
          }
        </div>
        <div class="cf-fm-composer-main">
          <textarea id="inp-aud-prompt" class="cf-prompt-textarea cf-fm-textarea" rows="2" aria-label="${editing ? t("修改指令", "Edit instructions") : t("配乐描述", "Music description")}"
            placeholder="${esc(placeholder)}">${esc((editing ? draft.editPrompt : state.audMusicPrompt) || "")}</textarea>
          ${
            ready
              ? `<button class="cf-btn cf-btn-primary cf-fm-send-btn" id="btn-aud-run" ${editing && !edit ? "disabled" : ""}>${icons.spark} ${oneTimeKey ? t("用 Gemini Key 生成", "Generate with Gemini key") : editing ? t("生成新版本", "Create revision") : t("生成配乐", "Generate music")}</button>`
              : `<button class="cf-btn cf-fm-send-btn" id="btn-aud-settings">${t("打开 API 设置", "API settings")}</button>`
          }
        </div>
        <div class="cf-fm-composer-foot">
          <span>${oneTimeKey ? t("本次使用已配置的 Gemini Key，其他工具仍用 Vertex。", "Uses your Gemini key for this request only. Other tools stay on Vertex. ") : ""}${billing}${!ready && v4 ? t(" 需使用已开通付费的 Gemini API Key。", " Requires a paid Gemini API key.") : ""}</span>
        </div>
      </div>
    </div>
  `;
}

function renderVoiceStage() {
  return `
    <div class="cf-fm-hero cf-fm-hero--compact">
      <div class="cf-fm-disc-badge">${WAVE_SVG}</div>
      <h2>${t("Gemini 3.8 Flash TTS · 专业 AI 旁白", "Gemini 3.8 Flash TTS · AI Voiceover")}</h2>
      <p>${t("输入中英文口播或旁白文稿，选择音色即可合成高清 WAV 旁白音轨并一键挂入时间线。API 单独计费。", "Enter a Chinese or English narration script and pick a voice to synthesize a crisp WAV voiceover track for your timeline. API charges apply.")}</p>
    </div>
  `;
}

function renderVoiceComposer({ state, esc, icons }: PanelHost) {
  const voices = state.ttsVoices?.length ? state.ttsVoices : Object.keys(VOICE_EN_LABELS).map(id => ({ id, label: id }));
  return `
    <div class="cf-fm-composer-wrap">
      <div class="cf-fm-composer">
        <div class="cf-fm-composer-top">
          <select id="sel-aud-voice" class="cf-select cf-fws-select" aria-label="${t("旁白音色", "Voice")}">
            ${voices.map((v: any) => `<option value="${esc(v.id)}" ${(state.audVoice || "Kore") === v.id ? "selected" : ""}>${esc(isEn() ? v.enLabel || VOICE_EN_LABELS[v.id] || v.label || v.id : v.label)}</option>`).join("")}
          </select>
          <span class="cf-fm-composer-hint">${t("Gemini 3.8 Flash TTS · 无损 WAV 输出", "Gemini 3.8 Flash TTS · Lossless WAV")}</span>
        </div>
        <div class="cf-fm-composer-main">
          <textarea id="inp-aud-tts" class="cf-prompt-textarea cf-fm-textarea" rows="3" aria-label="${t("旁白文稿", "Voiceover script")}"
            placeholder="${t("输入中文或英文旁白文稿…", "Enter a voiceover script in Chinese or English…")}">${esc(state.audTtsText || "")}</textarea>
          ${
            state.apiStatus?.configured
              ? `<button class="cf-btn cf-btn-primary cf-fm-send-btn" id="btn-aud-run">${icons.spark} ${t("生成 WAV 旁白", "Generate voiceover")}</button>`
              : `<button class="cf-btn cf-fm-send-btn" id="btn-aud-settings">${t("打开 API 设置", "API settings")}</button>`
          }
        </div>
      </div>
    </div>
  `;
}

function renderTrack({ state, esc }: PanelHost, track: any, idx: number) {
  const src = state.imageCache.get(track.path);
  const field = track.kind === "music" ? "bgmPath" : "voicePath";
  const assigned = state.project?.timeline?.[field] === track.path;
  const label = track.musicJobId ? "Flow Music" : track.kind === "tts" ? t("旁白", "Voice")
    : track.model === "lyria-4" ? "Lyria 4"
    : track.model === "lyria-3.5" ? "Lyria 3.5"
    : track.operation === "import" ? t("本地", "Local") : t("配乐", "Music");
  const seconds = Math.round(track.durationSec);
  const duration = Number.isFinite(seconds) && seconds > 0
    ? Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0") : "";
  const swatch = `cf-fm-art-${idx % 4}`;
  return `<article class="cf-fm-track ${assigned ? "is-assigned" : ""}">
    <div class="cf-fm-track-top">
      <div class="cf-fm-track-art ${swatch}" aria-hidden="true">${DISC_SVG}</div>
      <div class="cf-fm-track-meta">
        <strong class="cf-aud-name" title="${esc(track.path)}">${esc(track.title)}</strong>
        <div class="cf-fm-track-tags">
          <span class="cf-role-pill">${label}</span>
          ${duration ? `<span class="mono cf-fm-dur">${duration}</span>` : ""}
        </div>
      </div>
    </div>
    ${src ? `<audio class="cf-fm-audio" controls preload="metadata" aria-label="${esc(track.title)}" src="${esc(src)}"></audio>` : ""}
    <div class="cf-fm-track-actions">
      ${src ? "" : `<button class="cf-chip" data-aud-load="${esc(track.path)}">${state.assetErrors?.has(track.path) ? t("重试试听", "Retry preview") : t("试听", "Listen")}</button>`}
      ${editable(track) ? `<button class="cf-chip" data-aud-edit="${esc(track.id)}">${t("修改 · API", "Edit · API")}</button>` : ""}
      <button class="cf-chip ${assigned ? "is-active" : ""}" data-aud-assign="${esc(track.id)}" ${assigned ? "disabled" : ""}>${assigned ? t("已挂入时间线", "On timeline") : t("挂入时间线", "Add to timeline")}</button>
    </div>
  </article>`;
}

export function renderAudioView(host: PanelHost): string {
  const draft = draftFor(host.state);
  const tracks = host.state.project?.audioTracks || [];
  const enabled = host.state.runtimeHealth?.musicSession === true;
  const page = draft.flowConnection;
  const sources = [["flow", "Flow Music"], ["music", "Lyria API"], ["tts", t("旁白", "Voice")]];

  const flowHeaderActions =
    draft.source === "flow"
      ? `
        ${
          enabled
            ? `<button type="button" class="cf-btn ${page || draft.flowPending ? "" : "cf-btn-primary"}" id="btn-music-connect" title="${t("先在 Chrome 选中已登录的 Flow Music 对话", "Select your signed-in Flow Music chat in Chrome first")}">
                ${LINK_SVG}
                <span>${page ? t("重新检查连接", "Reconnect") : t("连接当前音乐对话", "Connect current music chat")}</span>
              </button>`
            : ""
        }
        <button type="button" class="cf-btn" id="btn-aud-open">${t("打开 Flow Music ↗", "Open Flow Music ↗")}</button>
        <button type="button" class="cf-btn ${enabled ? "" : "cf-btn-primary"}" id="btn-aud-import">${t("导入本地音乐", "Import audio")}</button>
        <input type="file" id="inp-aud-import" accept=".mp3,.wav" hidden />
      `
      : "";

  const stageBody =
    draft.source === "flow"
      ? renderFlowStageBody(host, draft, enabled)
      : draft.source === "music"
      ? renderMusicApiStage(host, draft)
      : renderVoiceStage();

  const stageComposer =
    draft.source === "flow"
      ? renderFlowComposer(host, draft, enabled)
      : draft.source === "music"
      ? renderMusicApiComposer(host, draft)
      : renderVoiceComposer(host);

  return `
    <div class="cf-fm-studio cf-aud-studio">
      <div class="cf-fm-bar">
        <div class="cf-fm-bar-left">
          <span class="cf-fm-title">${DISC_SVG}<span>${t("音轨工坊", "Audio Studio")}</span></span>
          <div class="cf-seg" role="group" aria-label="${t("音频来源", "Audio source")}">
            ${sources.map(([id, label]) => `<button class="cf-seg-btn ${draft.source === id ? "is-active" : ""}" id="btn-aud-${id}" aria-pressed="${draft.source === id}">${label}</button>`).join("")}
          </div>
        </div>
        <div class="cf-fm-bar-right">${flowHeaderActions}</div>
      </div>

      <div class="cf-fm-body">
        <section class="cf-fm-stage">
          <div class="cf-fm-feed">${stageBody}</div>
          ${stageComposer}
        </section>

        <aside class="cf-fm-library">
          <div class="cf-fm-lib-head">
            <h3>${t("工程音轨", "Project tracks")}</h3>
            <span class="cf-fm-lib-count mono">${tracks.length}</span>
          </div>
          <div class="cf-fm-lib-list">
            ${
              tracks.length
                ? [...tracks].reverse().map((track, idx) => renderTrack(host, track, idx)).join("")
                : `<div class="cf-fm-lib-empty">
                    <div class="cf-fm-lib-empty-icon">${WAVE_SVG}</div>
                    <strong>${t("暂无工程音轨", "No tracks yet")}</strong>
                    <p>${t("导入或生成音轨后，可在这里试听并一键挂入时间线。", "Import or generate a track to preview it and add it to the timeline.")}</p>
                    <span class="cf-fm-lib-hint">${t("支持 MP3 / WAV · 最大 64 MiB · 本地处理", "MP3 or WAV up to 64 MiB · Local only")}</span>
                  </div>`
            }
          </div>
        </aside>
      </div>
    </div>
  `;
}

function validateAudio(file: File, maxMiB: number) {
  if (!/\.(mp3|wav)$/i.test(file.name) || !file.size || file.size > maxMiB * MiB)
    throw new Error(t(`请选择非空的 MP3 或 WAV 文件，最大 ${maxMiB} MiB。`, `Choose a non-empty MP3 or WAV up to ${maxMiB} MiB.`));
}

function readAudio(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error(t("无法读取音频文件。", "Could not read the audio file.")));
    reader.readAsDataURL(blob);
  });
}

function requireCurrent(state: any, draft: AudioDraft, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (state.project?.id !== draft.projectId || state.audDraft !== draft)
    throw new Error(t("工程已切换，操作已停止。", "The project changed. Operation stopped."));
}

// Bounded frames keep large WAV files out of a single MCP message.
async function importMusic(host: PanelHost, draft: AudioDraft, file: File, signal?: AbortSignal) {
  const partSize = 3 * MiB;
  const { callTool, state } = host;
  const projectId = draft.projectId;
  let transferId: string | undefined;
  try {
    for (let offset = 0; offset < file.size; offset += partSize) {
      requireCurrent(state, draft, signal);
      const part = await readAudio(file.slice(offset, offset + partSize));
      requireCurrent(state, draft, signal);
      const res = await callTool("studio_flow_music", {
        action: "import", projectId, name: file.name, total: file.size, offset, transferId, chunk: part.split(",")[1],
      });
      if (res.audio && offset + partSize >= file.size) return res;
      transferId = res.transferId || transferId;
      if (!transferId || res.offset !== offset + partSize)
        throw new Error(t("导入进度不一致，请重新选择文件。", "Import interrupted. Choose your file again."));
    }
    throw new Error(t("音频导入未完成。", "Audio import incomplete."));
  } catch (error) {
    if (transferId) await callTool("studio_flow_music", { action: "cancel", transferId }).catch(() => {});
    throw error;
  }
}

async function generateTrack(host: PanelHost, draft: AudioDraft, signal?: AbortSignal) {
  const { state, callTool } = host;
  const { projectId, source, model, reference, editTrackId } = draft;
  requireCurrent(state, draft, signal);
  if (source === "tts") {
    return callTool("generate_audio", {
      projectId, kind: "tts", prompt: state.audTtsText.trim(), voiceName: state.audVoice || "Kore",
    });
  }
  const oneTimeKey = model === "lyria-4" && canChooseKeyOnce(state);
  if (source !== "music" || (!oneTimeKey && (!state.apiStatus?.configured || (model === "lyria-4" && !hasGeminiKey(state)))))
    throw new Error(t("请先检查 API 设置。", "Check API settings first."));
  const args: Record<string, unknown> = { projectId, kind: "music", model };
  if (oneTimeKey) args.useGeminiKey = true;
  if (editTrackId) {
    if (model !== "lyria-4" || !state.project?.audioTracks?.some((tr: any) => tr.id === editTrackId && editable(tr)))
      throw new Error(t("原音轨不可用，无法修改。", "The original track is unavailable for editing."));
    args.prompt = draft.editPrompt?.trim();
    args.editTrackId = editTrackId;
  } else {
    args.prompt = state.audMusicPrompt.trim();
    args.mood = state.audMood?.trim() || undefined;
    args.bpm = state.audBpm || undefined;
    args.instrumental = draft.instrumental;
    if (model === "lyria-4" && reference) {
      const mime = /\.mp3$/i.test(reference.name) ? "audio/mpeg" : "audio/wav";
      args.referenceDataUrl = await readAudio(reference.slice(0, reference.size, mime));
      requireCurrent(state, draft, signal);
    }
  }
  return callTool("generate_audio", args);
}

async function runAudio(host: PanelHost, draft: AudioDraft, file?: File) {
  const { state, setBusy, getBusySignal, clearBusy, toast, ensureAsset, hydrate } = host;
  if (state.busy || state.audDraft !== draft || draft.projectId !== state.project?.id) return;
  const voice = draft.source === "tts";
  if (file) {
    if (draft.source !== "flow") return;
    try { validateAudio(file, 64); } catch (e: any) { return toast(e.message, "error"); }
  } else {
    if (draft.source === "flow") return;
    const prompt = voice ? state.audTtsText : draft.editTrackId ? draft.editPrompt : state.audMusicPrompt;
    if (!prompt?.trim()) return toast(voice ? t("请输入旁白文稿。", "Enter a voiceover script.") :
      draft.editTrackId ? t("请输入修改指令。", "Enter edit instructions.") : t("请输入配乐描述。", "Describe the music."), "error");
  }

  const model = draft.model === "lyria-4" ? "Lyria 4" : "Lyria 3.5";
  if (file) setBusy(t("Flow Music · 正在导入本地音乐", "Flow Music · Importing local music"), file.name);
  else if (voice) setBusy(t("Gemini 3.8 Flash TTS 正在合成旁白", "Generating voiceover with Gemini 3.8 Flash TTS"), "WAV");
  else setBusy(t(`${model} 正在创作配乐`, `Composing with ${model}`), t("生成可能需要几分钟，请勿重复提交。", "This can take a few minutes. Please submit only once."));
  const signal = getBusySignal?.();
  try {
    const result = file ? await importMusic(host, draft, file, signal) : await generateTrack(host, draft, signal);
    if (!result?.audio?.path || !result.project) throw new Error(t("未收到音轨，请检查原工程。", "No track returned. Check the original project."));
    if (state.project?.id !== draft.projectId || (draft.projectId && result.project.id !== draft.projectId) || state.audDraft !== draft)
      return toast(t("音轨已保存，请回原工程查看。", "Track saved. Return to the original project to view it."), "info");
    draft.editTrackId = draft.editPrompt = undefined;
    draft.reference = undefined;
    hydrate(file ? { ...result, audioPreviewFile: file } : result);
    const preview = await ensureAsset(result.audio.path);
    if (state.project?.id !== result.project.id) return;
    if (!preview) toast(t("音轨已保存，暂时无法试听。可稍后重试试听。", "Track saved. Preview is unavailable. Try listening again later."), "info");
    else toast(file ? t("已导入本地音乐。", "Local track imported.") : t("已保存新音轨。", "New track saved."), "accent");
  } catch (err: any) {
    if (!signal?.aborted) toast(err?.message || t("音频处理失败。", "Audio operation failed."), "error");
  } finally {
    clearBusy();
  }
}

function stopMusicChecks(draft: AudioDraft) {
  if (draft.flowCheck?.timer != null) clearTimeout(draft.flowCheck.timer);
  draft.flowCheck = undefined;
}

function musicPanelActive(state: any, draft: AudioDraft) {
  return state.audDraft === draft && state.project?.id === draft.projectId &&
    state.activeModule === "audio" && draft.source === "flow" && state.runtimeHealth?.musicSession === true;
}

// Only a successful send starts this bounded chain. A restored pendingId is
// for manual recovery and never implicitly grants another download attempt.
function scheduleMusicCheck(host: PanelHost, draft: AudioDraft, check: MusicCheck) {
  if (draft.flowCheck !== check) return;
  const pendingId = draft.flowPending;
  const delay = MUSIC_CHECK_DELAYS[check.attempt++];
  if (!pendingId || !musicPanelActive(host.state, draft) || !delay || Date.now() + delay > check.deadline) {
    stopMusicChecks(draft);
    return;
  }
  check.timer = setTimeout(() => {
    if (draft.flowCheck !== check) return;
    check.timer = undefined;
    const active = musicPanelActive(host.state, draft) && draft.flowPending === pendingId &&
      document.getElementById("btn-music-collect");
    if (!active || host.state.busy || Date.now() > check.deadline) {
      stopMusicChecks(draft);
      if (active) host.render();
      return;
    }
    return runMusicSession(host, draft, "collect", check);
  }, delay);
}

function disconnectMusic(draft: AudioDraft) {
  stopMusicChecks(draft);
  draft.flowConnection = draft.flowApproval = draft.flowNote = undefined;
}

async function runMusicSession(host: PanelHost, draft: AudioDraft, action: SessionAction, auto?: MusicCheck) {
  const { state, callTool, toast } = host;
  if (state.busy || state.runtimeHealth?.musicSession !== true || draft.source !== "flow" ||
      state.audDraft !== draft || state.project?.id !== draft.projectId) return;
  const { flowConnection: page, flowApproval: approval, flowPending: pendingId } = draft;
  const prompt = page && page.profile === draft.flowPromptProfile ? draft.flowPrompt?.trim() || "" : "";
  const args: Record<string, unknown> = { action };
  if (action === "collect" || action === "forget") {
    if (!pendingId) return;
    args.pendingId = pendingId;
  } else if (action === "draft" || action === "confirmSend") {
    if (pendingId || !page?.connectionId || !page.model) return;
    if (!prompt) return toast(t("请输入配乐描述。", "Describe the music."), "error");
    args.prompt = prompt;
    if (action === "draft") {
      if (approval) return;
      args.connectionId = page.connectionId;
    } else {
      if (!approval) return;
      if (approval.prompt !== prompt || approval.expiresAt <= Date.now()) {
        disconnectMusic(draft);
        draft.flowNote = t("确认已失效。请检查官网草稿，清空后重新连接。", "Confirmation expired. Review and clear the draft on the site, then reconnect.");
        return host.render();
      }
      args.approvalId = approval.id;
      args.acceptUnpriced = true;
    }
  }
  // Consume the local confirmation before any await, including a cancelled or uncertain send.
  if (!auto) stopMusicChecks(draft);
  if (action === "inspect" || action === "confirmSend") disconnectMusic(draft);
  const check = action === "confirmSend"
    ? (draft.flowCheck = { attempt: 0, deadline: Date.now() + 120_000 })
    : auto;
  const busy = {
    inspect: t("连接音乐对话", "Connecting to music chat"),
    draft: t("准备官网草稿", "Preparing draft"),
    confirmSend: t("发送一次，请勿重复提交", "Sending once. Do not resubmit."),
    collect: t("检查作品及本次下载", "Checking track and download"),
    forget: t("结束本机跟踪", "Stopping local tracking"),
  };
  host.setBusy("Flow Music", busy[action]);
  const signal = host.getBusySignal?.();
  try {
    requireCurrent(state, draft, signal);
    if (!draft.projectId && action === "inspect") {
      const fresh = await callTool("studio_create_project", { mode: "audio", title: t("Flow Music 配乐", "Flow Music soundtrack") });
      requireCurrent(state, draft, signal);
      if (!fresh?.project?.id) throw new Error(t("未能创建本地工程。", "Could not create a local project."));
      draft.projectId = fresh.project.id;
      host.hydrate({ ...fresh, requestedMode: "audio" });
      requireCurrent(state, draft, signal);
    }
    if (!draft.projectId) return;
    const result = await callTool("studio_flow_music", { ...args, projectId: draft.projectId });
    requireCurrent(state, draft, signal);
    if (draft.source !== "flow" || state.runtimeHealth?.musicSession !== true) {
      stopMusicChecks(draft);
      return;
    }
    const invalid = t("无法核对音乐任务，请重新连接。", "Could not verify this music request. Reconnect to check.");
    if (result?.pending && (result.pending !== true || typeof result.pendingId !== "string" || !result.pendingId))
      throw new Error(invalid);
    if (action === "inspect" || action === "draft") {
      if (!result?.connectionId || !result.profile || (action === "draft" &&
          (page?.profile !== result.profile || page?.model !== result.model || prompt !== draft.flowPrompt?.trim()))) throw new Error(invalid);
      const { connectionId, profile, model, credits, plan, grantPending } = result;
      if (draft.flowPromptProfile !== profile) {
        draft.flowPrompt = draft.flowPromptProfile = draft.flowApproval = undefined;
      }
      draft.flowConnection = { connectionId, profile, model, credits, plan, grantPending };
      draft.flowPending = result.pending ? result.pendingId : undefined;
      draft.flowNote = undefined;
      if (action === "draft" && !draft.flowPending) {
        if (result.approvalId && Number.isSafeInteger(result.expiresAt) && result.expiresAt > Date.now() &&
            Number.isSafeInteger(credits) && credits > 0) {
          draft.flowApproval = { id: result.approvalId, expiresAt: result.expiresAt, prompt };
        } else {
          disconnectMusic(draft);
          draft.flowNote = t("草稿已写入，尚未发送。当前只能在官网核对并发送，再手动导入作品。", "Draft prepared, not sent. Review and send on the site, then import the track manually.");
        }
      }
    } else if (action === "forget") {
      if (!result?.forgotten) throw new Error(invalid);
      disconnectMusic(draft);
      draft.flowPending = undefined;
      draft.flowNote = t("已结束本机跟踪，官网创作不受影响。", "Local tracking stopped. Creation on the site is unaffected.");
    } else if (result?.pending) {
      if (pendingId && result.pendingId !== pendingId) throw new Error(invalid);
      draft.flowPending = result.pendingId;
      const retryable = result.retryable === true && !result.downloadAttempted;
      if (check && (action === "confirmSend" || retryable)) scheduleMusicCheck(host, draft, check);
      else stopMusicChecks(draft);
      draft.flowNote = action === "confirmSend"
        ? t("已发送一次，请勿重复发送。", "Sent once. Do not send again.")
        : draft.flowCheck ? t("尚未匹配到作品，请勿重复发送。", "No matching track yet. Do not resend.")
        : t(result.message || "未能取回配乐。请先核对原对话和下载，避免重复操作。",
            retryable ? "No unique match yet. Check later or import manually. Do not resend."
                      : "Check the original chat and your downloads before trying again.");
    } else {
      if (action !== "collect" || !result?.audio?.path || result.project?.id !== draft.projectId) throw new Error(invalid);
      disconnectMusic(draft);
      draft.flowPending = draft.flowPrompt = draft.flowPromptProfile = undefined;
      const bgm = result.project.timeline?.bgmPath;
      draft.flowNote = bgm && bgm !== result.audio.path
        ? t("配乐已保存，时间线保留原配乐。可在工程音轨中切换。", "Track saved. Your existing timeline music was kept. Switch it in Project tracks.")
        : bgm ? t("配乐已保存并加入时间线。", "Track saved and added to the timeline.")
        : t("配乐已保存，可从工程音轨加入时间线。", "Track saved. Add it to the timeline from Project tracks.");
      host.hydrate(result);
      const preview = await host.ensureAsset(result.audio.path).catch(() => null);
      requireCurrent(state, draft, signal);
      if (!preview) toast(t("配乐已保存，暂时无法试听。", "Track saved. Preview unavailable."), "info");
    }
  } catch (err: any) {
    stopMusicChecks(draft);
    if (state.audDraft !== draft || state.project?.id !== draft.projectId) return;
    if (auto && draft.flowPending) {
      draft.flowNote = t("自动查收已停止。请先核对原对话和下载，避免重复操作。", "Automatic checks stopped. Check the original chat and your downloads before trying again.");
    }
    if (action === "confirmSend" || action === "draft") {
      disconnectMusic(draft);
      draft.flowNote = action === "confirmSend"
        ? t("发送状态未确认。请重新连接并核对原对话，避免重复发送。", "Send status uncertain. Reconnect and check the original chat before sending again.")
        : t("请检查官网输入框，确认草稿后重新连接。", "Check the draft on the site, then reconnect.");
    }
    if (!signal?.aborted) toast(err?.message || t("音乐操作失败。", "Music operation failed."), "error");
  } finally {
    host.clearBusy();
  }
}

export function bindAudioEvents(host: PanelHost) {
  const { state, render, callTool, ensureAsset, scheduleSave, toast } = host;
  const draft = draftFor(state);
  const el = (id: string) => document.getElementById(id);
  const current = () => !state.busy && state.project?.id === draft.projectId && state.audDraft === draft;
  // Busy indicators and asset previews also rerender the whole panel. Keep
  // the outstanding timer across those renders, but never across navigation.
  if (host.renderSignal) {
    host.renderSignal.addEventListener("abort", () => {
      if (!musicPanelActive(state, draft)) stopMusicChecks(draft);
    }, { once: true });
    window.addEventListener("pagehide", () => stopMusicChecks(draft), { once: true, signal: host.renderSignal });
  }
  function select(source: AudioSource, editTrackId?: string) {
    if (!current() || (source === draft.source && !editTrackId)) return;
    state.audioTab = source === "tts" ? "tts" : "music";
    disconnectMusic(draft);
    draft.source = source;
    draft.reference = draft.editPrompt = undefined;
    draft.editTrackId = editTrackId;
    if (editTrackId) draft.model = "lyria-4";
    render();
    if (editTrackId) el("inp-aud-prompt")?.focus();
  }
  for (const source of ["flow", "music", "tts"] as const) {
    el(`btn-aud-${source}`)?.addEventListener("click", () => select(source));
  }
  el("btn-aud-settings")?.addEventListener("click", () => host.openSettingsModal?.());
  const { flowApproval, flowPending, flowConnection } = draft;
  for (const [name, action] of [["connect", "inspect"], ["draft", "draft"], ["send", "confirmSend"],
    ["collect", "collect"], ["forget", "forget"]] as const) {
    el(`btn-music-${name}`)?.addEventListener("click", (event) => {
      if (event.detail > 1 || draft.flowApproval !== flowApproval || draft.flowPending !== flowPending) return;
      return runMusicSession(host, draft, action);
    });
  }
  el("inp-music-prompt")?.addEventListener("input", (event) => {
    if (!current() || draft.source !== "flow" || !flowConnection || draft.flowConnection !== flowConnection) return;
    const input = event.target as HTMLTextAreaElement;
    draft.flowPromptProfile = flowConnection.profile;
    draft.flowPrompt = input.value;
    if (draft.flowApproval) {
      draft.flowApproval = undefined;
      draft.flowNote = t("描述已改动。请清空官网旧草稿后重新准备。", "Description changed. Clear the previous draft on the site before preparing again.");
      render();
      const next = el("inp-music-prompt") as HTMLTextAreaElement | null;
      next?.focus();
      next?.setSelectionRange?.(input.selectionStart, input.selectionEnd);
    }
  });
  el("btn-aud-open")?.addEventListener("click", async () => {
    if (!current()) return;
    if (draft.flowConnection || draft.flowCheck) {
      disconnectMusic(draft);
      render();
    }
    try { await callTool("studio_flow_music", { action: "open" }); }
    catch (err: any) { toast(err?.message || t("无法打开 Flow Music。", "Could not open Flow Music."), "error"); }
  });
  el("btn-aud-import")?.addEventListener("click", () => {
    if (!current()) return;
    if (draft.flowCheck) {
      stopMusicChecks(draft);
      render();
    }
    el("inp-aud-import")?.click();
  });
  el("inp-aud-import")?.addEventListener("change", (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    (event.target as HTMLInputElement).value = "";
    if (file && current()) {
      stopMusicChecks(draft);
      if (draft.flowApproval) {
        disconnectMusic(draft);
        render();
      }
      return runAudio(host, draft, file);
    }
  });
  el("sel-aud-model")?.addEventListener("change", (event) => {
    if (!current() || draft.editTrackId) return;
    draft.model = (event.target as HTMLSelectElement).value === "lyria-3.5" ? "lyria-3.5" : "lyria-4";
    draft.reference = undefined;
    render();
  });
  el("btn-aud-ref")?.addEventListener("click", () => el("inp-aud-ref")?.click());
  el("inp-aud-ref")?.addEventListener("change", (event) => {
    const file = (event.target as HTMLInputElement).files?.[0];
    (event.target as HTMLInputElement).value = "";
    if (!file || !current() || draft.source !== "music" || draft.model !== "lyria-4" || draft.editTrackId) return;
    try {
      validateAudio(file, 6);
      draft.reference = file;
      render();
    } catch (err: any) { toast(err.message, "error"); }
  });
  el("btn-aud-remove-ref")?.addEventListener("click", () => {
    draft.reference = undefined;
    render();
  });
  el("btn-aud-cancel-edit")?.addEventListener("click", () => {
    draft.editTrackId = draft.editPrompt = undefined;
    render();
  });
  el("inp-aud-prompt")?.addEventListener("input", (event) => {
    const value = (event.target as HTMLTextAreaElement).value;
    if (draft.editTrackId) draft.editPrompt = value;
    else state.audMusicPrompt = value;
  });
  el("inp-aud-mood")?.addEventListener("input", (event) => { state.audMood = (event.target as HTMLInputElement).value; });
  el("inp-aud-bpm")?.addEventListener("input", (event) => { state.audBpm = Number((event.target as HTMLInputElement).value) || ""; });
  el("inp-aud-instrumental")?.addEventListener("change", (event) => { draft.instrumental = (event.target as HTMLInputElement).checked; });
  el("inp-aud-tts")?.addEventListener("input", (event) => { state.audTtsText = (event.target as HTMLTextAreaElement).value; });
  el("sel-aud-voice")?.addEventListener("change", (event) => { state.audVoice = (event.target as HTMLSelectElement).value; });
  el("btn-aud-run")?.addEventListener("click", () => runAudio(host, draft));

  document.querySelectorAll<HTMLElement>("[data-aud-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      if (!current()) return;
      const text = button.dataset.audPreset || "";
      if (draft.source === "flow" && draft.flowConnection) {
        draft.flowPromptProfile = draft.flowConnection.profile;
        draft.flowPrompt = text;
        draft.flowApproval = undefined;
        render();
        (el("inp-music-prompt") as HTMLTextAreaElement | null)?.focus();
      } else if (draft.source === "music") {
        if (draft.editTrackId) draft.editPrompt = text;
        else state.audMusicPrompt = text;
        render();
        (el("inp-aud-prompt") as HTMLTextAreaElement | null)?.focus();
      }
    });
  });

  document.querySelectorAll<HTMLElement>("[data-aud-load]").forEach((button) => {
    button.addEventListener("click", async () => {
      if (!current()) return;
      const path = button.dataset.audLoad!;
      state.failedAssets?.delete(path);
      const preview = await ensureAsset(path);
      if (!current()) return;
      if (!preview) toast(state.assetErrors?.get(path) || t("暂时无法试听，请稍后重试。", "Preview is unavailable. Please try again later."), "error");
      render();
    });
  });
  document.querySelectorAll<HTMLElement>("[data-aud-edit]").forEach((button) => {
    button.addEventListener("click", () => select("music", button.dataset.audEdit));
  });
  document.querySelectorAll<HTMLElement>("[data-aud-assign]").forEach((button) => {
    button.addEventListener("click", () => {
      const track = state.project?.audioTracks?.find((tr: any) => tr.id === button.dataset.audAssign);
      if (!current() || !track) return;
      const timeline = state.project.timeline ||= { clips: [] };
      if (track.kind === "music") {
        if (timeline.bgmPath !== track.path) timeline.bgmStartSec = 0;
        timeline.bgmPath = track.path;
      } else timeline.voicePath = track.path;
      scheduleSave(false);
      render();
      toast(t("已挂入时间线。", "Added to timeline."), "accent");
    });
  });
}
