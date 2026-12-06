function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function renderGuideGateHtml(options: {
  errorMessage?: string;
  locked?: boolean;
}): string {
  const errorBanner = options.errorMessage
    ? `<div class="err" role="alert">${escapeHtml(options.errorMessage)}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>访问验证 · 小红书无水印存图</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f5f5f7;
      --card: #ffffff;
      --fg: #1d1d1f;
      --muted: #6e6e73;
      --border: #e5e5ea;
      --accent: #ff2442;
      --err-bg: #fff1f2;
      --err-fg: #be123c;
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #111215;
        --card: #1c1d22;
        --fg: #f5f5f7;
        --muted: #a1a1aa;
        --border: #2c2d35;
        --err-bg: #3b1219;
        --err-fg: #fda4af;
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 20px;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
    }
    .card {
      width: 100%;
      max-width: 400px;
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 22px;
      padding: 28px 24px;
      box-shadow: 0 12px 32px rgba(0, 0, 0, 0.08);
    }
    .badge {
      display: inline-block;
      padding: 4px 10px;
      border-radius: 999px;
      background: rgba(255, 36, 66, 0.12);
      color: var(--accent);
      font-size: 12px;
      font-weight: 700;
    }
    h1 {
      margin: 12px 0 6px;
      font-size: 21px;
      font-weight: 700;
    }
    p {
      margin: 0 0 20px;
      font-size: 13px;
      line-height: 1.5;
      color: var(--muted);
    }
    label {
      display: block;
      font-size: 12px;
      font-weight: 600;
      color: var(--muted);
      margin-bottom: 8px;
    }
    input[type="text"] {
      width: 100%;
      padding: 13px 14px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      font-size: 17px;
      letter-spacing: 0.08em;
      text-align: center;
      outline: none;
    }
    input[type="text"]:focus {
      border-color: var(--accent);
    }
    button {
      margin-top: 14px;
      width: 100%;
      padding: 13px;
      border: none;
      border-radius: 12px;
      background: var(--accent);
      color: #ffffff;
      font-size: 15px;
      font-weight: 700;
      cursor: pointer;
    }
    button:disabled {
      opacity: 0.55;
      cursor: not-allowed;
    }
    .err {
      margin-top: 14px;
      padding: 10px 12px;
      border-radius: 10px;
      background: var(--err-bg);
      color: var(--err-fg);
      font-size: 13px;
      line-height: 1.4;
    }
    .foot {
      margin-top: 18px;
      text-align: center;
      font-size: 12px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <main class="card">
    <span class="badge">私密教程访问控制</span>
    <h1>输入验证码查看教程</h1>
    <p>为保护服务密钥安全，请输入管理员提供的一次性 6 位数字验证码或访问口令。</p>
    <form method="POST" action="/guide/verify">
      <label for="code">访问验证码</label>
      <input
        id="code"
        name="code"
        type="text"
        inputmode="numeric"
        autocomplete="one-time-code"
        placeholder="输入 6 位验证码"
        required
        ${options.locked ? 'disabled' : 'autofocus'}
      />
      <button type="submit" ${options.locked ? 'disabled' : ''}>解锁配置教程</button>
    </form>
    ${errorBanner}
    <div class="foot">连续输错 5 次将自动锁定 15 分钟</div>
  </main>
</body>
</html>`;
}

export function renderGuideContentHtml(options: {
  shortcutGetUrl: string;
  publicBaseUrl: string;
  sessionTtlMinutes: number;
}): string {
  const safeShortcutUrl = escapeHtml(options.shortcutGetUrl);
  const safeBaseUrl = escapeHtml(options.publicBaseUrl);
  const maskedPreviewUrl = escapeHtml(
    `${options.publicBaseUrl}/api/v1/shortcut/parse?key=***&input=`
  );

  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta name="robots" content="noindex, nofollow" />
  <title>iOS 快捷指令极简配置指南 · 小红书无水印存图</title>
  <style>
    :root {
      color-scheme: light dark;
      --bg: #f5f5f7;
      --card: #ffffff;
      --fg: #1d1d1f;
      --muted: #6e6e73;
      --border: #e5e5ea;
      --accent: #ff2442;
      --blue: #007aff;
      --pill-bg: rgba(0, 122, 255, 0.14);
      --pill-gray: rgba(142, 142, 147, 0.16);
    }
    @media (prefers-color-scheme: dark) {
      :root {
        --bg: #111215;
        --card: #1c1d22;
        --fg: #f5f5f7;
        --muted: #a1a1aa;
        --border: #2c2d35;
        --pill-bg: rgba(10, 132, 255, 0.24);
        --pill-gray: rgba(142, 142, 147, 0.24);
      }
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      padding: 16px;
      background: var(--bg);
      color: var(--fg);
      font-family: -apple-system, BlinkMacSystemFont, "SF Pro Text", "PingFang SC", "Helvetica Neue", sans-serif;
      line-height: 1.5;
    }
    .wrap { max-width: 1040px; margin: 0 auto; }
    .topbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding-bottom: 14px;
      border-bottom: 1px solid var(--border);
      margin-bottom: 18px;
    }
    .tag {
      display: inline-block;
      padding: 3px 9px;
      border-radius: 999px;
      background: var(--accent);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      margin-right: 6px;
    }
    h1 { margin: 0; font-size: 20px; display: inline; vertical-align: middle; }
    .sub { margin: 4px 0 0; font-size: 13px; color: var(--muted); }
    .logout-btn {
      padding: 7px 14px;
      border-radius: 10px;
      border: 1px solid var(--border);
      background: var(--card);
      color: var(--fg);
      font-size: 12px;
      font-weight: 600;
      cursor: pointer;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr;
      gap: 20px;
      align-items: start;
    }
    @media (min-width: 900px) {
      .grid { grid-template-columns: 1.1fr 0.9fr; }
    }
    .panel {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 18px;
      padding: 16px;
      margin-bottom: 14px;
    }
    .copy-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 10px;
    }
    .copy-btn {
      padding: 8px 14px;
      border: none;
      border-radius: 10px;
      background: var(--blue);
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      cursor: pointer;
      white-space: nowrap;
    }
    .url-box {
      padding: 10px 12px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--bg);
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 12px;
      word-break: break-all;
      user-select: all;
    }
    .step-btn {
      width: 100%;
      text-align: left;
      padding: 12px;
      margin-top: 8px;
      border-radius: 12px;
      border: 1px solid var(--border);
      background: var(--bg);
      color: var(--fg);
      cursor: pointer;
      font-size: 13px;
    }
    .step-btn.active { border-color: var(--accent); }
    .step-title {
      display: flex;
      justify-content: space-between;
      gap: 8px;
      font-weight: 700;
      font-size: 14px;
    }
    .step-desc { margin-top: 4px; font-size: 12px; color: var(--muted); }
    .warn { color: var(--accent); font-size: 12px; font-weight: 700; }
    .pill {
      display: inline-block;
      padding: 1px 7px;
      border-radius: 6px;
      background: var(--pill-bg);
      color: var(--blue);
      font-weight: 600;
      font-size: 12px;
    }
    .pill-gray {
      display: inline-block;
      padding: 1px 7px;
      border-radius: 6px;
      background: var(--pill-gray);
      color: var(--fg);
      font-weight: 500;
      font-size: 12px;
    }
    .phone {
      max-width: 390px;
      margin: 0 auto;
      border: 5px solid var(--border);
      border-radius: 36px;
      background: var(--card);
      overflow: hidden;
      box-shadow: 0 14px 36px rgba(0, 0, 0, 0.12);
    }
    .phone-top {
      padding: 12px 18px 10px;
      border-bottom: 1px solid var(--border);
    }
    .island {
      width: 90px;
      height: 18px;
      border-radius: 999px;
      background: var(--fg);
      opacity: 0.82;
      margin: 0 auto 10px;
    }
    .phone-title-row {
      display: flex;
      align-items: center;
      justify-content: space-between;
    }
    .app-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 28px;
      height: 28px;
      border-radius: 8px;
      background: var(--accent);
      color: #fff;
      font-size: 13px;
      font-weight: 700;
      margin-right: 8px;
    }
    .done-pill {
      padding: 4px 12px;
      border-radius: 999px;
      background: var(--blue);
      color: #fff;
      font-size: 12px;
      font-weight: 600;
    }
    .phone-body {
      padding: 12px;
      background: var(--bg);
      display: flex;
      flex-direction: column;
      gap: 9px;
    }
    .block {
      background: var(--card);
      border: 1px solid var(--border);
      border-radius: 14px;
      padding: 10px 12px;
      font-size: 12px;
      transition: transform 0.15s ease;
    }
    .block.highlight {
      outline: 2.5px solid var(--accent);
      outline-offset: 2px;
      transform: translateY(-1px);
    }
    .block-row {
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .ico {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      width: 22px;
      height: 22px;
      border-radius: 6px;
      color: #fff;
      font-size: 12px;
      font-weight: 700;
      flex-shrink: 0;
    }
    .nested {
      margin: 8px 0 8px 10px;
      padding-left: 10px;
      border-left: 2px solid var(--blue);
      display: flex;
      flex-direction: column;
      gap: 7px;
    }
    .sub-block {
      background: var(--bg);
      border: 1px solid var(--border);
      border-radius: 10px;
      padding: 8px 10px;
      display: flex;
      align-items: center;
      flex-wrap: wrap;
      gap: 6px;
    }
    .phone-foot {
      padding: 10px 20px;
      border-top: 1px solid var(--border);
      display: flex;
      justify-content: space-between;
      font-size: 12px;
      color: var(--muted);
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header class="topbar">
      <div>
        <span class="tag">零参数极简版</span>
        <h1>iPhone「快捷指令」5 步配图教程</h1>
        <p class="sub">当前服务：${safeBaseUrl} · 会话有效期约 ${options.sessionTtlMinutes} 分钟（无需 POST / Header / JSON）</p>
      </div>
      <form method="POST" action="/guide/logout">
        <button type="submit" class="logout-btn">退出并重新锁定</button>
      </form>
    </header>

    <div class="grid">
      <div>
        <section class="panel">
          <div class="copy-head">
            <strong style="font-size:13px;">第 2 步要粘贴的专属地址（已含你的接口密钥）</strong>
            <button type="button" id="copyBtn" class="copy-btn">一键复制地址</button>
          </div>
          <div id="apiPrefix" class="url-box">${safeShortcutUrl}</div>
          <p class="step-desc" style="margin-top:8px;">
            注意末尾带有一个 <strong>input=</strong>，粘贴进动作后，光标停在等号后面点选蓝色变量 <span class="pill">URL 编码后的文本</span>。
          </p>
        </section>

        <section class="panel">
          <strong style="font-size:13px;">点击下方步骤，右侧手机画面会高亮对应积木：</strong>

          <button type="button" data-target="b0" class="step-btn">
            <div class="step-title"><span>准备：开启共享表单与剪贴板兜底</span><span>底部 ⓘ</span></div>
            <div class="step-desc">点底部 <strong>ⓘ</strong> 打开「在共享表单中显示」；顶部出现灰框后，把「继续」点一下改为 <strong>获取剪贴板</strong>。</div>
          </button>

          <button type="button" data-target="b1" class="step-btn">
            <div class="step-title"><span>第 1 步：添加「URL 编码」</span><span>1 个动作</span></div>
            <div class="step-desc">搜索并添加 <strong>URL 编码</strong>，保持默认即可，它会自动接收「快捷指令的输入」。</div>
          </button>

          <button type="button" data-target="b2" class="step-btn">
            <div class="step-title"><span>第 2 步：添加「获取 URL 的内容」</span><span class="warn">千万别点“显示更多”</span></div>
            <div class="step-desc">粘贴上面的专属地址，在末尾接上蓝色变量 <span class="pill">URL 编码后的文本</span>，保持默认 GET 即可。</div>
          </button>

          <button type="button" data-target="b3" class="step-btn">
            <div class="step-title"><span>第 3 步：添加「获取词典值」</span><span>只填 1 个词</span></div>
            <div class="step-desc">在「键」中填入 <strong>imageUrls</strong>（注意大小写 U）。</div>
          </button>

          <button type="button" data-target="b4" class="step-btn">
            <div class="step-title"><span>第 4 步：添加「重复每一项」保存全部原图</span><span>循环内 2 块</span></div>
            <div class="step-desc">往「重复」与「结束重复」中间拖入：① <strong>获取 URL 的内容</strong>（选 <span class="pill">重复项目</span>）→ ② <strong>保存到相簿</strong>（默认「最近项目」）。</div>
          </button>

          <button type="button" data-target="b5" class="step-btn">
            <div class="step-title"><span>第 5 步（可选）：添加「显示通知」</span><span>完成提醒</span></div>
            <div class="step-desc">放在「结束重复」下面，内容填 <strong>已保存无水印原图</strong>。</div>
          </button>
        </section>

        <section class="panel">
          <strong style="font-size:13px;">日常使用方式</strong>
          <p class="step-desc" style="margin-top:6px;">
            1. <strong>小红书内分享</strong>：笔记右上角「分享」→「更多」→ 点「小红书无水印存图」。<br/>
            2. <strong>复制后直接点</strong>：在小红书点「复制链接」，回到桌面或快捷指令直接点一下即可自动取剪贴板保存。<br/>
            3. <strong>首次运行提示权限</strong>：弹出网络访问或保存到照片权限时请选择<strong>「始终允许」</strong>。
          </p>
        </section>
      </div>

      <div>
        <div class="phone">
          <div class="phone-top">
            <div class="island"></div>
            <div class="phone-title-row">
              <div style="display:flex;align-items:center;">
                <span class="app-icon">图</span>
                <div>
                  <div style="font-size:14px;font-weight:700;">小红书无水印存图</div>
                  <div style="font-size:12px;color:var(--muted);">iPhone 快捷指令视图</div>
                </div>
              </div>
              <span class="done-pill">完成</span>
            </div>
          </div>

          <div class="phone-body">
            <div id="b0" class="block">
              <div class="block-row">
                <span class="ico" style="background:#007aff;">↑</span>
                <strong>接收来自共享表单的</strong>
                <span class="pill">文本、URL</span>
              </div>
              <div style="margin-top:6px;padding-left:28px;color:var(--muted);">
                如果无输入：<span class="pill-gray">获取剪贴板</span>
              </div>
            </div>

            <div id="b1" class="block">
              <div class="block-row">
                <span class="ico" style="background:#5856d6;">%</span>
                <strong>URL 编码</strong>
                <span class="pill">快捷指令的输入</span>
              </div>
            </div>

            <div id="b2" class="block">
              <div class="block-row" style="justify-content:space-between;">
                <div class="block-row">
                  <span class="ico" style="background:#007aff;">网</span>
                  <strong>获取 URL 的内容</strong>
                </div>
                <span class="warn">保持折叠不展开</span>
              </div>
              <div style="margin-top:6px;padding-left:28px;word-break:break-all;font-family:ui-monospace,monospace;">
                <span style="color:var(--muted);">${maskedPreviewUrl}</span><span class="pill">URL 编码后的文本</span>
              </div>
            </div>

            <div id="b3" class="block">
              <div class="block-row">
                <span class="ico" style="background:#af52de;">{}</span>
                <strong>在</strong>
                <span class="pill">URL 的内容</span>
                <strong>中获取</strong>
                <span class="pill-gray">值</span>
                <strong>为</strong>
                <span style="padding:1px 6px;border-radius:6px;border:1px solid var(--border);font-family:monospace;font-weight:700;">imageUrls</span>
              </div>
            </div>

            <div id="b4" class="block">
              <div class="block-row">
                <span class="ico" style="background:#8e8e93;">↻</span>
                <strong>重复</strong>
                <span class="pill">词典值</span>
                <strong>中的每一项</strong>
              </div>
              <div class="nested">
                <div class="sub-block">
                  <span class="ico" style="background:#007aff;">网</span>
                  <strong>获取</strong>
                  <span class="pill">重复项目</span>
                  <strong>的内容</strong>
                </div>
                <div class="sub-block">
                  <span class="ico" style="background:#34c759;">图</span>
                  <strong>将</strong>
                  <span class="pill">URL 的内容</span>
                  <strong>保存到</strong>
                  <span class="pill-gray">最近项目</span>
                </div>
              </div>
              <div class="block-row" style="color:var(--muted);">
                <span class="ico" style="background:#8e8e93;">↺</span>
                <strong>结束重复</strong>
              </div>
            </div>

            <div id="b5" class="block">
              <div class="block-row">
                <span class="ico" style="background:#ff3b30;">提</span>
                <strong>显示通知</strong>
                <span style="padding:1px 6px;border-radius:6px;border:1px solid var(--border);">已保存无水印原图</span>
              </div>
            </div>
          </div>

          <div class="phone-foot">
            <span>▶ 运行</span>
            <strong style="color:var(--blue);">ⓘ（点这里开共享）</strong>
            <span>分享</span>
          </div>
        </div>
      </div>
    </div>
  </div>

  <script>
    (function () {
      var copyBtn = document.getElementById('copyBtn');
      var apiBox = document.getElementById('apiPrefix');
      copyBtn.addEventListener('click', function () {
        var text = apiBox.textContent.trim();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(function () {
            copyBtn.textContent = '已复制 ✓';
            setTimeout(function () { copyBtn.textContent = '一键复制地址'; }, 2000);
          }).catch(fallbackCopy);
        } else {
          fallbackCopy();
        }
        function fallbackCopy() {
          var ta = document.createElement('textarea');
          ta.value = text;
          ta.style.position = 'fixed';
          ta.style.opacity = '0';
          document.body.appendChild(ta);
          ta.focus();
          ta.select();
          try {
            document.execCommand('copy');
            copyBtn.textContent = '已复制 ✓';
            setTimeout(function () { copyBtn.textContent = '一键复制地址'; }, 2000);
          } catch (e) {
            copyBtn.textContent = '请长按上方地址复制';
          }
          document.body.removeChild(ta);
        }
      });

      var btns = document.querySelectorAll('.step-btn');
      var blocks = document.querySelectorAll('.block');
      btns.forEach(function (btn) {
        btn.addEventListener('click', function () {
          var id = btn.getAttribute('data-target');
          btns.forEach(function (b) { b.classList.remove('active'); });
          blocks.forEach(function (blk) { blk.classList.remove('highlight'); });
          btn.classList.add('active');
          var target = document.getElementById(id);
          if (target) {
            target.classList.add('highlight');
            target.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
      });
    })();
  </script>
</body>
</html>`;
}
