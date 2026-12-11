/* Socratic onboarding: 6 scenario multiple-choice questions -> first interest profile
   -> a first brief picked from TODAY's public items (public sources only).
   Never uses todos / schedules / private content: sections of kind todo/schedule are skipped,
   which is exactly what the share view shows. Profile is stored locally only. */
(function (global) {
  "use strict";

  var PROFILE_KEY = "brief_onboard_profile_v1";
  var REPO_URL = "https://github.com/AdgaiWalker/wechat-daily-brief";

  /* Column key -> label + keywords used to score today's items against the profile. */
  var COLUMNS = {
    world: { label: "全球重大", keys: ["美联储", "加息", "股市", "通胀", "全球", "市场", "美国", "欧洲", "中国"] },
    ai_compute: { label: "AI 算力", keys: ["英伟达", "芯片", "算力", "GPU", "云服务", "黄仁勋", "neocloud"] },
    ai_model: { label: "模型与发布", keys: ["模型", "AlphaFold", "Gemini", "GPT", "发布", "Midjourney", "Transcribe", "MAI", "编码", "Cryo"] },
    ai_data: { label: "AI 数据", keys: ["数据", "数据集", "版权", "授权", "合成数据", "合规", "审计"] },
    ai_education: { label: "AI 教育", keys: ["教育", "学校", "教师", "素养", "学生", "生成式AI"] },
    web3: { label: "Web3", keys: ["SEC", "证监会", "比特币", "加密", "ETF", "代币", "分叉", "托管", "卢米斯"] },
    growth_ads: { label: "自媒体广告", keys: ["商单", "AIGC", "视频", "品牌", "广告", "自媒体", "抖音", "生财"] },
    growth_product: { label: "小产品", keys: ["微型SaaS", "小产品", "开发者工具", "月收入", "独立开发", "TrustMRR"] },
    growth_fde: { label: "FDE", keys: ["FDE", "工厂", "驻厂", "工程师", "制造", "Devoteam", "OpsMate"] },
    deals_ai: { label: "AI 会员优惠", keys: ["会员", "订阅", "ChatGPT", "Claude", "Token", "优惠", "折扣", "七折"] },
    deals_infra: { label: "基建优惠", keys: ["阿里云", "服务器", "云", "GPU额度", "免费", "双十二"] }
  };

  /* 6 scenario questions. Each option adds weights to columns. */
  var QUESTIONS = [
    { q: "早上 8 点，你打开手机，最想先看到什么？",
      options: [
        { t: "全球大事和市场动向", w: { world: 3 } },
        { t: "AI 大模型的新发布", w: { ai_model: 3 } },
        { t: "能赚钱的机会和小产品", w: { growth_product: 2, growth_ads: 1 } }
      ] },
    { q: "你平时花时间最多在？",
      options: [
        { t: "写代码、做产品", w: { ai_model: 2, growth_product: 2 } },
        { t: "做自媒体、接商单", w: { growth_ads: 3 } },
        { t: "看行业、看投资机会", w: { world: 2, web3: 1 } }
      ] },
    { q: "看到一篇讲 AI 训练数据版权的文章，你会？",
      options: [
        { t: "仔细读，想清楚合规风险", w: { ai_data: 3 } },
        { t: "转给做数据的朋友参考", w: { ai_data: 1, growth_product: 1 } },
        { t: "只关心会不会影响我用的工具", w: { ai_model: 2 } }
      ] },
    { q: "你最想省钱的地方？",
      options: [
        { t: "AI 会员订阅", w: { deals_ai: 3 } },
        { t: "云服务器和 GPU", w: { deals_infra: 3, ai_compute: 1 } },
        { t: "不在乎价格，能用就行", w: { ai_compute: 2 } }
      ] },
    { q: "你对 Web3 的态度？",
      options: [
        { t: "每天都看，和持仓相关", w: { web3: 3 } },
        { t: "偶尔看看，不深入", w: { web3: 1, world: 1 } },
        { t: "完全不关心", w: { growth_product: 2 } }
      ] },
    { q: "如果系统每天只能推 3 条给你，你希望是？",
      options: [
        { t: "最重要的全球和 AI 大事", w: { world: 2, ai_model: 2 } },
        { t: "能直接动手做的机会", w: { growth_product: 2, growth_fde: 1 } },
        { t: "省钱的优惠信息", w: { deals_ai: 2, deals_infra: 1 } }
      ] }
  ];

  function $(id) { return document.getElementById(id); }

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function logEpisode(ev, det) {
    try {
      var key = "wechat_brief_episodes_v1";
      var list = JSON.parse(localStorage.getItem(key) || "[]");
      var date = document.documentElement.getAttribute("data-brief-date") || "";
      list.push({ ts: new Date().toISOString(), date: date, event: ev, detail: det || "" });
      if (list.length > 200) list = list.slice(list.length - 200);
      localStorage.setItem(key, JSON.stringify(list));
    } catch (_) {}
  }

  function readProfile() {
    try { return JSON.parse(localStorage.getItem(PROFILE_KEY) || "null"); } catch (_) { return null; }
  }

  function buildProfile(answers) {
    var weights = {};
    answers.forEach(function (a) {
      var opt = QUESTIONS[a.q] && QUESTIONS[a.q].options[a.o];
      if (!opt) return;
      Object.keys(opt.w || {}).forEach(function (k) { weights[k] = (weights[k] || 0) + opt.w[k]; });
    });
    var ranked = Object.keys(weights).sort(function (a, b) { return weights[b] - weights[a]; });
    return { version: 1, createdAt: new Date().toISOString(), weights: weights, top: ranked.slice(0, 3) };
  }

  function sectionColumnKey(sec) {
    var t = sec.title || "";
    var map = [
      ["全球重大", "world"], ["AI 算力", "ai_compute"], ["模型与发布", "ai_model"],
      ["AI 数据", "ai_data"], ["AI 教育", "ai_education"], ["Web3", "web3"],
      ["自媒体广告", "growth_ads"], ["小产品", "growth_product"], ["FDE", "growth_fde"],
      ["AI 会员", "deals_ai"], ["基建", "deals_infra"]
    ];
    for (var i = 0; i < map.length; i++) {
      if (t.indexOf(map[i][0]) >= 0) return map[i][1];
    }
    return null;
  }

  function scoreItem(item, secKey, profile) {
    var score = 0;
    var w = profile.weights || {};
    if (secKey && w[secKey]) score += w[secKey] * 3;
    var hay = (item.title || "") + " " + (item.takeaway || "") + " " + ((item.tags || []).join(" "));
    Object.keys(w).forEach(function (col) {
      if (!COLUMNS[col]) return;
      COLUMNS[col].keys.forEach(function (kw) {
        if (kw && hay.indexOf(kw) >= 0) score += w[col];
      });
    });
    return score;
  }

  function buildFirstBrief(profile) {
    var P = global.BriefMdParser;
    var src = $("brief-md-source");
    if (!P || !src) return [];
    var doc = P.parse(src.textContent || "");
    var picked = [];
    doc.sections.forEach(function (sec) {
      if (sec.kind === "todo" || sec.kind === "schedule") return; // public sources only
      var colKey = sectionColumnKey(sec);
      (sec.items || []).forEach(function (it) {
        var score = scoreItem(it, colKey, profile);
        picked.push({
          title: it.title, takeaway: it.takeaway || "",
          section: sec.title, colKey: colKey,
          url: (it.links && it.links[0] && it.links[0].url) || "",
          score: score
        });
      });
    });
    picked.sort(function (a, b) { return b.score - a.score; });
    return picked.slice(0, 8);
  }

  function renderFirstBrief(panel, profile) {
    var picks = buildFirstBrief(profile);
    panel.textContent = "";
    var card = el("div", "onboard-card");
    card.appendChild(el("h3", "", "你的首份日报"));
    var profLine = "画像：" + profile.top.map(function (k) { return COLUMNS[k] ? COLUMNS[k].label : k; }).join("、");
    card.appendChild(el("p", "drawer-status", profLine + "（根据你的回答生成，只存在你的浏览器里）"));
    if (!picks.length) {
      card.appendChild(el("p", "", "今日公开资讯里暂时没有匹配你画像的条目，明天 08:40 会出新的一份。"));
    } else {
      card.appendChild(el("p", "drawer-status", "根据你的画像，从今日公开资讯中为你挑选 " + picks.length + " 条："));
      var ul = el("ul", "item-list");
      picks.forEach(function (p, i) {
        var li = el("li", "item-row");
        var head = el("div", "item-head");
        head.appendChild(el("span", "item-index", String(i + 1).padStart(2, "0")));
        var title = el("span", "item-title-text", p.title);
        head.appendChild(title);
        li.appendChild(head);
        var meta = el("div", "item-meta", p.section + (p.takeaway ? " · " + p.takeaway : ""));
        li.appendChild(meta);
        if (p.url) {
          var a = el("a", "", "打开原文");
          a.href = p.url;
          a.target = "_blank";
          a.rel = "noopener";
          li.appendChild(a);
        }
        ul.appendChild(li);
      });
      card.appendChild(ul);
    }
    var row = el("div", "controls-row");
    var dl = el("button", "inline-btn ux-btn-squish", "下载我的画像 (JSON)");
    dl.type = "button";
    dl.addEventListener("click", function () {
      var blob = new Blob([JSON.stringify(profile, null, 2)], { type: "application/json;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var a = document.createElement("a");
      a.href = url;
      a.download = "my-brief-profile.json";
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 500);
      logEpisode("ui.onboard_profile_download", "");
    });
    row.appendChild(dl);
    var repo = el("a", "inline-btn ux-btn-squish", "搭自己的日报（GitHub 模板）");
    repo.href = REPO_URL;
    repo.target = "_blank";
    repo.rel = "noopener";
    row.appendChild(repo);
    card.appendChild(row);
    card.appendChild(el("p", "drawer-status", "每天 08:40 出新日报；你的画像只存在你的浏览器里，不会上传。"));
    panel.appendChild(card);
    logEpisode("ui.onboard_first_brief", picks.length + " items");
  }

  function renderQuestion(panel, idx, answers) {
    panel.textContent = "";
    var card = el("div", "onboard-card");
    card.appendChild(el("p", "drawer-status", "搭你自己的日报 · 第 " + (idx + 1) + " / " + QUESTIONS.length + " 题"));
    card.appendChild(el("h3", "", QUESTIONS[idx].q));
    QUESTIONS[idx].options.forEach(function (opt, oi) {
      var b = el("button", "inline-btn ux-btn-squish onboard-opt", opt.t);
      b.type = "button";
      b.addEventListener("click", function () {
        answers.push({ q: idx, o: oi });
        logEpisode("ui.onboard_answer", "q" + (idx + 1) + ":o" + (oi + 1));
        if (idx + 1 < QUESTIONS.length) {
          renderQuestion(panel, idx + 1, answers);
        } else {
          var profile = buildProfile(answers);
          try { localStorage.setItem(PROFILE_KEY, JSON.stringify(profile)); } catch (_) {}
          logEpisode("ui.onboard_profile_done", profile.top.join(","));
          renderFirstBrief(panel, profile);
        }
      });
      card.appendChild(b);
    });
    var back = el("button", "inline-btn ux-btn-squish", "返回日报");
    back.type = "button";
    back.addEventListener("click", function () { panel.hidden = true; });
    card.appendChild(back);
    panel.appendChild(card);
  }

  function open() {
    var panel = $("onboard-panel");
    if (!panel) return;
    // On phones the tools/controls drawer is a bottom sheet with an overlay:
    // dismiss it first, or the panel underneath stays untappable.
    if (global.BriefSheet) global.BriefSheet.closeCurrent();
    panel.hidden = false;
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
    var existing = readProfile();
    if (existing && existing.top && existing.top.length) {
      renderFirstBrief(panel, existing);
    } else {
      renderQuestion(panel, 0, []);
    }
    logEpisode("ui.onboard_open", "");
  }

  /* Refresh restore (acceptance item 9): on page load, if a profile already
     exists in localStorage, render the profile + first brief in place inside
     the existing #onboard-panel — no re-answer, no popup, no scrolling, no
     new block; same card and style as the entry-point flow. */
  function restoreOnLoad() {
    var panel = $("onboard-panel");
    if (!panel) return;
    var existing = readProfile();
    if (!existing || !existing.top || !existing.top.length) return;
    if (!global.BriefMdParser || !$("brief-md-source")) return;
    panel.hidden = false;
    renderFirstBrief(panel, existing);
  }

  var btn = $("btn-onboard");
  if (btn) btn.addEventListener("click", open);
  restoreOnLoad();
  global.BriefOnboard = { open: open, QUESTIONS: QUESTIONS, buildProfile: buildProfile, buildFirstBrief: buildFirstBrief, PROFILE_KEY: PROFILE_KEY };
})(window);
