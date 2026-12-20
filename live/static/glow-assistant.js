/*
 * GLOW Ops Assistant — shared knowledge base + chat widget.
 * Used by the partner console (/partner) and the customer console (/app).
 * Answers are deterministic and built from the product docs, so no data leaves
 * the page. Dynamic portfolio values come from the host page via getContext().
 */
(() => {
  const esc = (value) =>
    String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const fmtNumber = (n) => {
    const num = Number(n);
    if (!Number.isFinite(num)) return "—";
    return Math.round(num).toLocaleString();
  };

  const QUICK_TOPICS = [
    { k: "Accounts", t: "Add a client business", q: "How do I add a new account or client business?", chip: true },
    { k: "Deploy", t: "Mint a join key & deploy", q: "How do I deploy the agent to a business?", chip: true },
    { k: "Offboard", t: "Offboard & remove the agent", q: "How do I offboard and remove the agent from devices?", chip: true },
    { k: "Intune", t: "Push via Microsoft Intune", q: "How do I deploy with Microsoft Intune?", chip: true },
    { k: "RMM", t: "Run the RMM PowerShell script", q: "How does the RMM script deployment work?", chip: true },
    { k: "SCCM", t: "SCCM / ConfigMgr package", q: "How do I deploy with SCCM or ConfigMgr?", chip: true },
    { k: "Windows", t: "Native Windows install (MSI/EXE)", q: "How do I install the agent manually on Windows?", chip: true },
    { k: "Keys", t: "Minted keys, expiry & revoke", q: "How do minted join keys, expiry, and revoke work?", chip: true },
    { k: "Docs", t: "Documentation & screenshots", q: "Where is the deployment documentation and screenshots?", chip: true },
    { k: "Risk", t: "Devices needing attention", q: "Which accounts or devices are at risk right now?", chip: true },
    { k: "Impact", t: "Carbon & water avoided", q: "How much GLOW OP carbon and water have we saved?", chip: true },
    { k: "Scoring", t: "Explain GLOW Score", q: "How is the GLOW Score calculated for my devices?", chip: false },
    { k: "Overview", t: "Portfolio health summary", q: "Give me a summary of my accounts, devices, and average GLOW Score.", chip: false },
    { k: "Reports", t: "Portfolio reports & QBR", q: "How do I create and send GLOW Ops reports?", chip: false },
    { k: "Analytics", t: "Compare accounts and scorecards", q: "How does Global Analytics work?", chip: false },
    { k: "Alerts", t: "Alert rules & ticket systems", q: "How do alerts and ticket integrations work?", chip: false },
    { k: "Billing", t: "Pricing, trial, and billing", q: "How does billing and the free trial work?", chip: false },
    { k: "People", t: "Invite people and roles", q: "How do I invite people and manage roles?", chip: false },
    { k: "MCP", t: "Connect an AI client via MCP", q: "How do I connect an AI agent with MCP?", chip: false },
    { k: "Agent", t: "Agent settings & collectors", q: "How do global agent settings and collectors work?", chip: false },
    { k: "Help", t: "Contact support", q: "How do I contact support or request a feature?", chip: false },
  ];

  function partnerStats(ctx) {
    const p = (ctx && ctx.portfolio) || {};
    const businesses = (ctx && (ctx.businesses || ctx.bizRows)) || [];
    const accounts = Number(
      p.businessCount != null ? p.businessCount : (businesses.length || (ctx && ctx.accountsCount) || 0)
    );
    const devices = Number(p.deviceCount || 0);
    const risk = Number(p.atRiskCount != null ? p.atRiskCount : ((p.atRisk || []).length || 0));
    const healthy = p.healthyCount != null ? Number(p.healthyCount) : Math.max(0, devices - risk);
    const glow = p.avgGlowScore == null || p.avgGlowScore === "" ? "—" : p.avgGlowScore;
    const empty = businesses.filter((r) => !r.loading && Number(r.deviceCount || 0) === 0);
    return {
      mode: "partner",
      accounts,
      devices,
      risk,
      healthy,
      glow,
      empty,
      byCall: p.byCall || {},
      ghosts: Number(p.ghostCount || 0),
      repairs: Number(p.repairCount || 0),
      opKg: Number(p.glowOpKg != null ? p.glowOpKg : p.glowNextKg || 0),
      water: Number(p.glowOpGallons || 0),
      mfgKg: Number(p.manufacturingKgOnBooks || 0),
      atRisk: Array.isArray(p.atRisk) ? p.atRisk : [],
    };
  }

  function customerStats(ctx) {
    const s = (ctx && ctx.summary) || {};
    const devices = Number(s.deviceCount || (ctx && ctx.devices ? ctx.devices.length : 0));
    const byCall = s.byCall || {};
    const risk = Number(s.riskCount != null ? s.riskCount : (byCall.repair || 0) + (byCall.redeploy || 0) + (byCall.refresh || 0) + (byCall.recycle || 0) + (byCall.ghost || 0));
    const healthy = Number(s.healthyCount != null ? s.healthyCount : (byCall.keep || 0));
    return {
      mode: "customer",
      businessName: (ctx && ctx.businessName) || s.businessName || "this business",
      accounts: 1,
      devices,
      risk,
      healthy,
      glow: s.avgGlowScore == null || s.avgGlowScore === "" ? "—" : s.avgGlowScore,
      empty: [],
      byCall,
      ghosts: Number(s.ghostCount || 0),
      repairs: Number(s.repairBeforeReplaceCount || 0),
      opKg: Number(s.glowOpKg != null ? s.glowOpKg : s.glowNextKg || 0),
      water: Number(s.glowOpGallons || 0),
      mfgKg: Number(s.manufacturingKgOnBooks || 0),
      atRisk: [],
    };
  }

  function statsFor(ctx) {
    return ctx && ctx.mode === "customer" ? customerStats(ctx) : partnerStats(ctx);
  }

  function callWord(call) {
    const c = String(call || "").toLowerCase();
    return c ? c.charAt(0).toUpperCase() + c.slice(1) : "Keep";
  }

  const TOPICS = [
    {
      id: "add-account",
      patterns: [
        /\b(add|create|new|onboard|set\s?up|register)\b.{0,40}\b(account|business|client|customer|tenant)\b/,
        /\badd (a )?(new )?(account|business|client)\b/,
        /\bclient business\b/,
      ],
      weight: 4,
      answer(ctx) {
        const isCustomer = ctx && ctx.mode === "customer";
        const links = isCustomer
          ? [{ label: "Open partner Accounts", href: "/partner/?view=accounts" }]
          : [
              { label: "Open Accounts", view: "accounts" },
              { label: "Open Documentation", view: "resources", doc: "intune" },
            ];
        return {
          html:
            `<p><strong>Add a client business in four steps</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open <strong>Accounts</strong> in the left navigation.</li>` +
            `<li>Click <strong>+ Add business</strong> at the top right of Accounts.</li>` +
            `<li>Enter the client business name and create it. The account appears on the Accounts list.</li>` +
            `<li>On step 2 choose <strong>Deploy this business</strong> to open the Deploy dialog, or <strong>Skip for now</strong>. In Deploy, pick Join key, Intune, RMM, or Installer &mdash; each keyed pack includes a join key minted for that business automatically.</li>` +
            `</ol>` +
            `<p><strong>Good to know:</strong> a Free-use license covers 1 business; paid plans allow unlimited client businesses under the $59/month platform fee. A business with no devices is marked <em>Not deployed</em>. After the first check-in it shows <em>Collecting &middot; day N of 30</em>, then <em>Report ready</em> after 30 days. Nothing for 7 days marks it <em>Stale</em>.</p>` +
            `<p>If the Add business button is blocked, open <strong>Billing</strong> and finish checkout or switch off the free-use license.</p>`,
          links,
        };
      },
    },
    {
      id: "deploy-overview",
      patterns: [
        /\b(deploy|deployment|deployments|roll\s?out|push|install|agent)\b/,
        /\bjoin key\b/,
        /\bmint\b/,
      ],
      weight: 3,
      answer(ctx) {
        const links = [
          { label: "Open Deploy", view: "deploy" },
          { label: "Open Documentation", view: "resources", doc: "intune" },
        ];
        return {
          html:
            `<p><strong>Deploying the GLOW Ops agent</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open <strong>Accounts</strong> and click <strong>Deploy</strong> on the client row, or open <strong>Deployments &rarr; Deploy agents</strong> and pick a business.</li>` +
            `<li>In the Deploy dialog choose a channel: <strong>Join key</strong> (shown once for manual or re-joining a device), <strong>Intune</strong> (push Win32 app or download .intunewin), <strong>RMM</strong> (one keyed PowerShell script), or <strong>Installer</strong> (Windows MSI wizard plus sidecar key).</li>` +
            `<li>Set the <strong>join key policy</strong>: Multi-device or One-time use; expiry 1 hour / 24 hours / 7 days / 30 days (Installer defaults to 7 days); and a maximum device count (Unlimited or 1&ndash;100).</li>` +
            `<li>Download the pack or push it. Every download mints a fresh join key for that one business. The password lives only inside the package; the server stores a hash.</li>` +
            `</ol>` +
            `<p>Packages download the agent from <code>&lt;dashboard&gt;/download/GlowOpsAgent.exe</code> when needed. Devices check in on a schedule and land on that business. <strong>Deployments &rarr; Minted Keys</strong> shows status, expiry, uses, and lets you revoke keys.</p>` +
            `<p>For method-specific steps and screenshots, open <strong>Documentation</strong> in the left navigation or ask about Intune, RMM, SCCM, or the native Windows installer. To reverse a deployment, ask about offboarding or open <strong>Deployments &rarr; Active devices</strong> and <strong>Offboarding</strong>.</p>`,
          links,
        };
      },
    },
    {
      id: "offboarding",
      patterns: [
        /\boffboard(ing)?\b/,
        /\buninstall(ing)?\b/,
        /\bremove (the )?agent\b/,
        /\bdecommission\b/,
        /\bretire\b.{0,30}\bdevice/,
        /\bremove\b.{0,30}\b(device|app|agent|report|business)\b/,
        /\bdelete\b.{0,30}\bdevice\b/,
        /\bexclude\b.{0,30}\bdevice\b/,
      ],
      weight: 8,
      answer(ctx) {
        const isCustomer = ctx && ctx.mode === "customer";
        const links = isCustomer
          ? [
              { label: "Open Offboarding", view: "resources", deploy: "offboard" },
              { label: "Open Active devices", view: "resources", deploy: "onboarded" },
            ]
          : [
              { label: "Open Offboarding guide", view: "resources", doc: "offboard" },
              { label: "Open Deploy", view: "deploy" },
            ];
        const scope = isCustomer
          ? "<strong>Deployments &rarr; Offboarding</strong>"
          : "the business <strong>Deploy</strong> dialog &rarr; <strong>Offboard</strong> tab (or the customer console's Deployments tabs)";
        return {
          html:
            `<p><strong>Offboarding &mdash; the reverse of deployment</strong></p>` +
            `<p>There are two halves: remove the agent from the device, and retire the device record in GLOW Ops.</p>` +
            `<p><strong>1. Remove the agent from devices</strong> from ${scope}:</p>` +
            `<ul class="sky-reply-list">` +
            `<li><strong>Microsoft Intune:</strong> switch the existing GLOW Ops Agent Win32 app assignment from Required to <strong>Uninstall</strong>. Intune runs <code>GlowOpsAgent.exe uninstall --no-elevate</code>; <code>Detect.ps1</code> returns exit 1 once the agent is gone.</li>` +
            `<li><strong>RMM / SCCM:</strong> download and push <code>Uninstall.ps1</code> as a SYSTEM script to the same endpoints, then remove the install policy or application.</li>` +
            `<li><strong>Windows manual / MSI:</strong> run <code>powershell -ExecutionPolicy Bypass -File Uninstall.ps1</code> elevated, or <strong>Settings &rarr; Apps &rarr; GLOW Ops Agent &rarr; Uninstall</strong>. </li>` +
            `<li><strong>macOS / Linux:</strong> <code>bash Offboard-macOS.sh</code>, or <code>sudo bash Offboard-Linux.sh</code> for a system install.</li>` +
            `</ul>` +
            `<p><strong>2. Retire the records:</strong> open <strong>Deployments &rarr; Active devices</strong>. Each row shows the device, its user, model/serial, OS, and <strong>how it was onboarded</strong> (Intune sync, Intune push, RMM script, Windows Installer, agent, and the join key label/prefix). Select devices and click <strong>Offboard selected</strong>; optionally tick <strong>Revoke join keys used by these devices</strong> to stop them re-joining. Offboarded devices leave reports, scores, alerts, and billing counts.</p>` +
            `<p><strong>Note:</strong> devices synced from Intune return on the next sync unless they are also removed or retired in Intune. Join keys can also be revoked from <strong>Minted Keys</strong>.</p>`,
          links,
        };
      },
    },
    {
      id: "intune",
      patterns: [
        /\bintune\b/,
        /\bintunewin\b/,
        /\bwin32\b/,
        /\bgraph\b/,
        /\bentra\b/,
        /\bendpoint analytics\b/,
      ],
      weight: 6,
      answer() {
        return {
          html:
            `<p><strong>Deploy with Microsoft Intune</strong> &mdash; there are two paths.</p>` +
            `<p><strong>1. Push from GLOW Ops (recommended).</strong> Open a business &rarr; <strong>Deploy</strong> &rarr; <strong>Intune</strong>. A Global Administrator or Privileged Role Administrator of the customer tenant approves Microsoft sign-in once. Then choose <strong>Required &middot; all Intune devices</strong> or <strong>Required &middot; one Entra security group</strong> and click <strong>Build &amp; push to Intune</strong>. GLOW Ops uploads or refreshes the Win32 app, assigns it Required, and mints a fresh join key. Pushing again keeps the same Intune app and swaps its content, so already-joined devices are left alone.</p>` +
            `<p><strong>2. Manual .intunewin package.</strong> In the Intune tab open <strong>Advanced &middot; manual package</strong> and click <strong>Download .intunewin</strong>. The zip contains <code>GlowOpsAgent.intunewin</code>, <code>Detect.ps1</code>, and <code>INTUNE-SETTINGS.txt</code>. In the Intune admin center:</p>` +
            `<ol class="sky-reply-list">` +
            `<li><strong>Apps &rarr; Windows &rarr; Add &rarr; Windows app (Win32)</strong> and upload <code>GlowOpsAgent.intunewin</code>.</li>` +
            `<li>Name it GLOW Ops Agent and publish.</li>` +
            `<li>Install command: <code>GlowOpsAgent.exe install --no-elevate</code></li>` +
            `<li>Uninstall command: <code>GlowOpsAgent.exe uninstall --no-elevate</code></li>` +
            `<li>Install behavior: <strong>System</strong>; Restart: <strong>No specific action</strong>.</li>` +
            `<li>Requirements: Windows 10 1607+, 64-bit and 32-bit.</li>` +
            `<li>Detection rules: <strong>Use a custom detection script</strong> and upload <code>Detect.ps1</code>.</li>` +
            `<li>Assign <strong>Required</strong> to the device group you want reporting.</li>` +
            `</ol>` +
            `<p>The join key inside the package expires on the policy date (30 days by default for Intune). Download a fresh package and replace the app content after it expires.</p>` +
            `<p><strong>Inventory sync:</strong> Intune sync reads MDM-managed devices, including iPhones, iPads, and Android. Entra Registered / workplace-joined alone is not enough for phones &mdash; they must be MDM enrolled. Battery health and endpoint analytics need Advanced Analytics (Intune Plan 2 / Suite, or Microsoft 365 E3/E5 from July 2026).</p>`,
          links: [
            { label: "Open Intune guide & screenshots", view: "resources", doc: "intune" },
            { label: "Open Deploy", view: "deploy" },
          ],
        };
      },
    },
    {
      id: "rmm",
      patterns: [
        /\brmm\b/,
        /\bninja\s?one\b/,
        /\bdatto\b/,
        /\bconnectwise\b/,
        /\bn-?able\b/,
        /\bpowershell script\b/,
        /\brun as system\b/,
      ],
      weight: 6,
      answer() {
        return {
          html:
            `<p><strong>Deploy with the RMM script</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open the business &rarr; <strong>Deploy</strong> &rarr; <strong>RMM</strong> tab.</li>` +
            `<li>Click <strong>Download RMM script</strong>. You get one <code>.ps1</code> file with this business's URL, join key, and join password already inside. The key expires on the policy date (30 days by default).</li>` +
            `<li>In ConnectWise, NinjaOne, Datto, N-able, or any RMM that runs PowerShell, add the script and set it to run as <strong>SYSTEM</strong>.</li>` +
            `<li>The script downloads <code>GlowOpsAgent.exe</code> from your GLOW Ops host, unblocks it, runs <code>GlowOpsAgent.exe install --url ... --join-key ... --password ... --no-elevate</code>, removes its temp folder, and the device joins the business.</li>` +
            `</ol>` +
            `<p>Use the join key policy controls above the RMM tab to change expiry, make the key one-time use, or cap how many devices it can enroll. When a key expires or is revoked, devices that joined with it stop reporting.</p>`,
          links: [
            { label: "Open RMM guide & screenshot", view: "resources", doc: "rmm" },
            { label: "Open Deploy", view: "deploy" },
          ],
        };
      },
    },
    {
      id: "sccm",
      patterns: [
        /\bsccm\b/,
        /\bconfigmgr\b/,
        /\bconfiguration manager\b/,
        /\bmecm\b/,
        /\bsoftware center\b/,
      ],
      weight: 7,
      answer() {
        return {
          html:
            `<p><strong>Deploy with SCCM / Microsoft Configuration Manager</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open the business &rarr; <strong>Deploy</strong> &rarr; <strong>Installer</strong> tab and download the keyed Windows installer pack. It contains the agent, <code>glowops.join.json</code>, and a README. (The Intune tab's manual package also uses the same EXE plus sidecar layout.)</li>` +
            `<li>In the Configuration Manager console, go to <strong>Software Library &rarr; Application Management &rarr; Applications</strong> and choose <strong>Create Application</strong>.</li>` +
            `<li>Select <strong>Manually specify the application information</strong>, then add a Deployment Type:<br>` +
            `&bull; <strong>Script Installer</strong> (recommended): put <code>GlowOpsAgent.exe</code> and <code>glowops.join.json</code> in the content folder. Install command: <code>GlowOpsAgent.exe install --no-elevate --sidecar "glowops.join.json"</code>. Uninstall command: <code>GlowOpsAgent.exe uninstall --no-elevate</code>.<br>` +
            `&bull; <strong>Windows Installer (*.msi)</strong>: point to <code>GlowOpsAgent.msi</code> and keep <code>glowops.join.json</code> beside it in the source folder. The MSI custom action passes that sidecar to the agent.</li>` +
            `<li>Run the deployment type as <strong>SYSTEM</strong>, hidden, with no user interaction required.</li>` +
            `<li>Detection method: check for <code>C:\ProgramData\GlowOps\GlowOpsAgent.exe</code> and <code>C:\ProgramData\GlowOps\config.json</code>, or paste <code>Detect.ps1</code> from the Intune package as a PowerShell detection script.</li>` +
            `<li>Distribute the content and deploy the application to a device collection.</li>` +
            `</ol>` +
            `<p><strong>Key expiry:</strong> Installer packs default to a 7-day join key; choose 30 days in the key policy above before downloading if the rollout window is longer. Each package carries a join key, so treat it as a secret, don't email it, and revoke it from <strong>Minted Keys</strong> when the rollout is done.</p>`,
          links: [
            { label: "Open SCCM guide & screenshot", view: "resources", doc: "sccm" },
            { label: "Open Deploy", view: "deploy" },
          ],
        };
      },
    },
    {
      id: "windows-native",
      patterns: [
        /\bnative windows\b/,
        /\bwindows (install|installer|build|msi|exe|agent|desktop)\b/,
        /\binstall\b.{0,40}\bwindows\b/,
        /\bwindows\b.{0,40}\binstall\b/,
        /\b(msi|exe|installer pack|manual install|install manually|double.?click|uninstall)\b/,
        /\bglowopsagent\.(msi|exe)\b/,
        /\bcommand line\b/,
        /\bstandalone\b/,
      ],
      weight: 5,
      answer() {
        return {
          html:
            `<p><strong>Native Windows install (MSI / EXE)</strong></p>` +
            `<p><strong>Click-through wizard:</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open the business &rarr; <strong>Deploy</strong> &rarr; <strong>Installer</strong> tab and click <strong>Download installer</strong>.</li>` +
            `<li>Unzip <code>GlowOps-&lt;business&gt;</code>. It contains <code>GlowOpsAgent.msi</code> (or <code>GlowOpsAgent.exe</code> if the MSI isn't published on that host), <code>glowops.join.json</code>, and <code>README.txt</code>.</li>` +
            `<li>Double-click <code>GlowOpsAgent.msi</code> and click through the Windows Installer wizard (Welcome &rarr; Terms &rarr; Install &rarr; Finish).</li>` +
            `<li>The MSI installs per-machine to <code>C:\\ProgramData\\GlowOps</code> and runs <code>GlowOpsAgent.exe install --no-elevate --sidecar "glowops.join.json"</code>. It joins the business from the sidecar beside the MSI and registers the hidden <code>GlowOpsHeartbeat</code> (every 15 minutes) and <code>GlowOpsInventory</code> (every 6 hours) scheduled tasks.</li>` +
            `</ol>` +
            `<p><strong>CLI / silent install:</strong> <code>GlowOpsAgent.exe install --url https://getglowop.com --join-key sk_... --no-elevate</code> (add <code>--password ...</code> if your key has one, or <code>--sidecar path\\glowops.join.json</code>). Double-clicking an EXE that has <code>glowops.join.json</code> beside it shows a confirmation and terms dialog; without a key it tells you to download a keyed pack.</p>` +
            `<p><strong>Uninstall:</strong> <code>GlowOpsAgent.exe uninstall --no-elevate</code> or run <code>Uninstall.ps1</code> (add <code>-KeepData</code> to keep the install folder). If Windows blocks the EXE, use <code>Open-GlowOpsAgent.cmd</code> or unblock the file in Properties.</p>` +
            `<p>The pack works until the key expiry date (7 days by default for Installer). Download a fresh pack after that.</p>`,
          links: [
            { label: "Open Windows install guide & screenshot", view: "resources", doc: "windows" },
            { label: "Open Deploy", view: "deploy" },
          ],
        };
      },
    },
    {
      id: "mac-linux",
      patterns: [
        /\bmac\s?os\b/,
        /\bmacbook\b/,
        /\blinux\b/,
        /\bshell script\b/,
        /\bsystemd\b/,
      ],
      weight: 5,
      answer() {
        return {
          html:
            `<p><strong>macOS and Linux agents</strong></p>` +
            `<p><strong>macOS:</strong> download <code>GlowOps-Mac.sh</code> from Deployments or Documentation, then run <code>bash GlowOps-Mac.sh install --key &lt;JOIN_KEY&gt; --url https://getglowop.com</code> (add <code>--password ...</code> if needed). The <code>once</code> mode sends one report. iPhone and iPad cannot run this agent; they come from Intune.</p>` +
            `<p><strong>Linux:</strong> download <code>GlowOps-Linux.sh</code>, then run <code>bash GlowOps-Linux.sh install --key &lt;JOIN_KEY&gt; --url https://getglowop.com</code>. Root installs a systemd timer for the whole machine; a normal user installs it for that login only. <code>once</code> sends a single report.</p>` +
            `<p>Mint a join key first from the business's <strong>Deploy</strong> dialog (Join key tab). Keys are shown once and can be revoked from <strong>Minted Keys</strong>.</p>`,
          links: [
            { label: "Open macOS & Linux guide", view: "resources", doc: "maclinux" },
          ],
        };
      },
    },
    {
      id: "minted-keys",
      patterns: [
        /\bminted key/,
        /\bjoin key/,
        /\benrollment key/,
        /\brevoke\b/,
        /\bkey (expir|status|policy|limit|uses?)\b/,
        /\bone.?time\b/,
      ],
      weight: 4,
      answer() {
        return {
          html:
            `<p><strong>Join keys and Minted Keys</strong></p>` +
            `<ul class="sky-reply-list">` +
            `<li>Every download from <strong>Deploy</strong> mints a new join key scoped to that one business. The password is inside the package only; the server keeps a hash.</li>` +
            `<li><strong>Minted Keys</strong> (Deployments &rarr; Minted Keys) is the ledger: label, business, key prefix, status (Active, Exhausted, Expired, Revoked), device limit, expiry, last used, and join count. Filter, sort, bulk revoke, or remove keys there.</li>` +
            `<li>Revoking a key stops new joins and also stops devices that joined with it from reporting. Let keys expire unless one leaked.</li>` +
            `<li>Change the key policy (one-time vs multi-device, expiry 1 hour&ndash;30 days, max devices) above the tabs in the Deploy dialog before downloading.</li>` +
            `<li>Keys are shown once in the console. Copy the URL and key immediately; if lost, mint a new key.</li>` +
            `</ul>`,
          links: [{ label: "Open Minted Keys", view: "mintkeys" }],
        };
      },
    },
    {
      id: "docs",
      patterns: [
        /\bdocumentation\b/,
        /\bdocs?\b/,
        /\bguides?\b/,
        /\bscreenshots?\b/,
        /\bmanual\b/,
        /\bhow.?to\b/,
      ],
      weight: 4,
      answer() {
        return {
          html:
            `<p><strong>Documentation &amp; screenshots</strong></p>` +
            `<p>Open <strong>Documentation</strong> in the left navigation (partner console and customer console both have a Documentation page). The deployment guides include step-by-step instructions and screenshot cards for:</p>` +
            `<ul class="sky-reply-list">` +
            `<li><strong>Microsoft Intune</strong> &mdash; add a Windows app (Win32), install/uninstall commands, Detection script, assignments.</li>` +
            `<li><strong>RMM</strong> &mdash; run the keyed PowerShell script as SYSTEM in ConnectWise, NinjaOne, Datto, or N-able.</li>` +
            `<li><strong>SCCM / ConfigMgr</strong> &mdash; create an application and deployment type for the keyed pack.</li>` +
            `<li><strong>Native Windows install</strong> &mdash; MSI wizard, sidecar key, CLI install and uninstall.</li>` +
            `<li><strong>macOS &amp; Linux</strong> &mdash; keyed shell install and systemd timer.</li>` +
            `<li><strong>Offboarding</strong> &mdash; remove the agent from Intune, RMM, SCCM, Windows, macOS, or Linux, and retire device records.</li>` +
            `</ul>` +
            `<p>The Documentation page also has the agent downloads table, Intune role/license notes, and links to the in-app Deploy dialog.</p>`,
          links: [
            { label: "Open Intune guide & screenshots", view: "resources", doc: "intune" },
            { label: "Open RMM guide", view: "resources", doc: "rmm" },
            { label: "Open SCCM guide", view: "resources", doc: "sccm" },
            { label: "Open Windows install guide", view: "resources", doc: "windows" },
          ],
        };
      },
    },
    {
      id: "glow-score",
      patterns: [
        /\bglow score\b/,
        /\bhow is (the )?glow\b/,
        /\bscore (calculated|meaning|bands?|range)\b/,
        /\bwhat is (a |the )?glow\b/,
      ],
      weight: 5,
      answer() {
        return {
          html:
            `<p><strong>GLOW Score</strong> runs from 0 to 100 for one device. It uses only facts the device reported: age against its keep window, battery health when a reading exists, check-in recency, warranty when an end date is on record, and compliance when that state is known. A missing fact is left out &mdash; a desktop with no battery is not treated as a weak battery.</p>` +
            `<ul class="sky-reply-list">` +
            `<li><strong>60&ndash;100:</strong> in good shape.</li>` +
            `<li><strong>40&ndash;59:</strong> needs attention.</li>` +
            `<li><strong>0&ndash;39:</strong> act on it. A device quiet for 90 days stays in this band.</li>` +
            `</ul>` +
            `<p>The call beside the score is the action: <strong>Keep, Repair, Redeploy, Refresh, Recycle, or Ghost</strong>. Read the call for what to do and the score for how fit the machine is. A Repair call can sit next to a high score when one part is worn and the rest is sound. Avg GLOW Score is the average of devices in view.</p>`,
          links: [],
        };
      },
    },
    {
      id: "glow-op",
      patterns: [
        /\bglow op\b/,
        /\bcarbon\b/,
        /\bwater\b/,
        /\bco2\b/,
        /\bavoided\b/,
        /\bfootprint\b/,
        /\bimpact\b/,
      ],
      weight: 4,
      answer(ctx) {
        const s = statsFor(ctx);
        const lines =
          s.mode === "customer"
            ? `<p><strong>${esc(s.businessName)}</strong> has <strong>${fmtNumber(s.opKg)} kg CO&#8322;e</strong> and <strong>${fmtNumber(s.water)} gallons</strong> of GLOW OP, with ${fmtNumber(s.mfgKg)} kg manufacturing CO&#8322;e on the books.</p>`
            : `<p>Across your portfolio: <strong>${fmtNumber(s.opKg)} kg CO&#8322;e</strong> and <strong>${fmtNumber(s.water)} gallons</strong> of GLOW OP, with ${fmtNumber(s.mfgKg)} kg manufacturing CO&#8322;e on the books.</p>`;
        return {
          html:
            lines +
            `<p><strong>GLOW OP</strong> is the carbon and water a lifecycle call avoids. Keeping a laptop avoids about 300 kg CO&#8322;e and 50,000 gallons. Keeping a desktop with a monitor avoids 320 kg and 80,000 gallons. A repair still buys one part &mdash; a laptop battery is 8 kg and 500 gallons, memory 18 kg and 6,000 gallons, storage 16 kg and 4,000 gallons, a laptop display 36 kg and 18,000 gallons, a desktop monitor 90 kg and 30,000 gallons. A new device avoids nothing, and a missing device avoids nothing until it is found.</p>` +
            `<p>That 300 kg is the new laptop you do not buy; the ~219 kg manufacturing total is the laptop already made (laptop factor 219 kg CO&#8322;e, desktop factor 320 kg).</p>`,
          links: [{ label: "Open Reports", view: "reports" }],
        };
      },
    },
    {
      id: "risk",
      patterns: [
        /\bat risk\b/,
        /\bneeding attention\b/,
        /\bghost/,
        /\brisk\b/,
        /\brepair\b/,
        /\bwhich (accounts|devices|businesses)\b/,
      ],
      weight: 3,
      answer(ctx) {
        const s = statsFor(ctx);
        if (!s.devices) {
          return {
            html:
              `<p>No devices are enrolled yet${s.mode === "partner" ? ` across ${s.accounts} account${s.accounts === 1 ? "" : "s"}` : ` for ${esc(s.businessName)}`}. Open <strong>Accounts &rarr; Deploy</strong> and install the agent to start collecting.</p>`,
            links: [{ label: "Open Accounts", view: "accounts" }],
          };
        }
        const top =
          s.atRisk.slice(0, 3).map((row) =>
            `<li><strong>${esc(row.deviceName || "Device")}</strong> &middot; ${esc(row.businessName || "")} &middot; ${esc(callWord(row.call))}${row.glowScore != null ? ` &middot; GLOW ${esc(row.glowScore)}` : ""}</li>`
          ).join("");
        const list = top ? `<p>Top items to check:</p><ul class="sky-reply-list">${top}</ul>` : "";
        return {
          html:
            `<p><strong>${fmtNumber(s.risk)}</strong> enrolled device${s.risk === 1 ? " is" : "s are"} flagged at risk${s.mode === "partner" ? ` across ${s.accounts} account${s.accounts === 1 ? "" : "s"}` : ` in ${esc(s.businessName)}`}. <strong>${fmtNumber(s.healthy)}</strong> look healthy and <strong>${fmtNumber(s.ghosts)}</strong> are ghosts${s.repairs ? `; ${fmtNumber(s.repairs)} have a repair call` : ""}.</p>` +
            list +
            `<p>Open <strong>Overview</strong> and read the At risk panel, or use <strong>Analytics</strong> for a scorecard per business.</p>`,
          links: [
            { label: "Open Overview", view: "overview" },
            { label: "Open Analytics", view: "analyze" },
          ],
        };
      },
    },
    {
      id: "overview",
      patterns: [
        /\bsummary\b/,
        /\boverview\b/,
        /\bportfolio\b/,
        /\bhow many (accounts|businesses|devices)\b/,
        /\bcompare (my )?(businesses|accounts)\b/,
        /\baccounts? (and|or) devices?\b/,
      ],
      weight: 3,
      answer(ctx) {
        const s = statsFor(ctx);
        if (s.mode === "customer") {
          return {
            html:
              `<p><strong>${esc(s.businessName)}</strong> has <strong>${fmtNumber(s.devices)}</strong> enrolled device${s.devices === 1 ? "" : "s"} with an average GLOW of <strong>${esc(s.glow)}</strong>. <strong>${fmtNumber(s.healthy)}</strong> are healthy and <strong>${fmtNumber(s.risk)}</strong> are at risk.</p>` +
              `<p>GLOW OP impact: <strong>${fmtNumber(s.opKg)} kg CO&#8322;e</strong> and <strong>${fmtNumber(s.water)} gallons</strong> avoided.</p>`,
            links: [
              { label: "Open Devices", view: "fleet" },
              { label: "Open Reporting", view: "reporting" },
            ],
          };
        }
        const per =
          (ctx && ctx.businesses ? ctx.businesses : [])
            .filter((r) => !r.loading)
            .slice(0, 6)
            .map(
              (r) =>
                `<li><strong>${esc(r.businessName || "Business")}</strong> &mdash; ${fmtNumber(r.deviceCount || 0)} device${Number(r.deviceCount) === 1 ? "" : "s"}, GLOW ${esc(r.avgGlowScore == null ? "—" : r.avgGlowScore)}</li>`
            )
            .join("");
        return {
          html:
            `<p>This portfolio has <strong>${fmtNumber(s.accounts)} account${s.accounts === 1 ? "" : "s"}</strong> and <strong>${fmtNumber(s.devices)} enrolled device${s.devices === 1 ? "" : "s"}</strong>. Average GLOW is <strong>${esc(s.glow)}</strong>: ${fmtNumber(s.healthy)} healthy and ${fmtNumber(s.risk)} at risk.</p>` +
            (per ? `<p>Accounts at a glance:</p><ul class="sky-reply-list">${per}</ul>` : "") +
            `<p>GLOW OP impact: <strong>${fmtNumber(s.opKg)} kg CO&#8322;e</strong> and <strong>${fmtNumber(s.water)} gallons</strong> avoided.</p>`,
          links: [
            { label: "Open Overview", view: "overview" },
            { label: "Open Accounts", view: "accounts" },
          ],
        };
      },
    },
    {
      id: "deploy-next",
      patterns: [
        /\bwhat should i deploy next\b/,
        /\bdeploy next\b/,
        /\bwhich business (has no devices|should i deploy|to deploy)\b/,
        /\bnot deployed\b/,
        /\bundeployed\b/,
      ],
      weight: 5,
      answer(ctx) {
        const s = statsFor(ctx);
        if (s.mode === "customer") {
          return {
            html:
              s.devices
                ? `<p><strong>${esc(s.businessName)}</strong> already has ${fmtNumber(s.devices)} device${s.devices === 1 ? "" : "s"} reporting. Open <strong>Deployments</strong> to add another channel (Intune, RMM, SCCM, or Windows installer) or sync Intune.</p>`
                : `<p><strong>${esc(s.businessName)}</strong> has no devices yet. Open <strong>Deployments</strong> to connect Intune or install the Windows agent with a join key from the partner console.</p>`,
            links: [{ label: "Open Deployments", view: "resources" }],
          };
        }
        if (!s.empty.length) {
          return {
            html:
              `<p>Every account already has at least one device reporting. Use <strong>Deployments &rarr; Deploy agents</strong> to mint a fresh key or push the agent to more devices, and <strong>Analytics</strong> to find accounts with the lowest average GLOW.</p>`,
            links: [
              { label: "Open Deploy", view: "deploy" },
              { label: "Open Analytics", view: "analyze" },
            ],
          };
        }
        const names = s.empty
          .slice(0, 4)
          .map((r) => `<li><strong>${esc(r.businessName || "Business")}</strong></li>`)
          .join("");
        return {
          html:
            `<p><strong>${s.empty.length} account${s.empty.length === 1 ? "" : "s"}</strong> still have no devices. Start with <strong>${esc(s.empty[0].businessName || "Business")}</strong>:</p>` +
            `<ul class="sky-reply-list">${names}</ul>` +
            `<p>Click <strong>Deploy</strong> on the account row (or open <strong>Deployments &rarr; Deploy agents</strong>) and choose Join key, Intune, RMM, or Installer. Each pack mints a join key for that business automatically.</p>`,
          links: [
            { label: "Open Deploy", view: "deploy" },
            { label: "Open Accounts", view: "accounts" },
          ],
        };
      },
    },
    {
      id: "reports",
      patterns: [
        /\breports?\b/,
        /\bqbr\b/,
        /\bboard pack\b/,
        /\bpdf\b/,
        /\bsaved report\b/,
      ],
      weight: 3,
      answer() {
        return {
          html:
            `<p><strong>Reports</strong></p>` +
            `<ul class="sky-reply-list">` +
            `<li><strong>Global Reports</strong> builds one branded portfolio packet covering every account &mdash; GLOW Score, lifecycle calls, carbon and water impact, and next steps. Use <strong>Print portfolio PDF</strong>, <strong>Send</strong>, or <strong>Copy QBR summary</strong>.</li>` +
            `<li>Saved reports live in the report library. A report saved on one account stays on that account; portfolio reports are portfolio-only.</li>` +
            `<li>Inside a business (customer console), <strong>Reporting</strong> filters devices by call and prints a GLOW Op Report for the selected call or the whole business.</li>` +
            `</ul>`,
          links: [{ label: "Open Reports", view: "reports" }],
        };
      },
    },
    {
      id: "analytics",
      patterns: [
        /\banalytics?\b/,
        /\bscorecard\b/,
        /\bglobal analytics\b/,
        /\bcompare accounts\b/,
      ],
      weight: 3,
      answer() {
        return {
          html:
            `<p><strong>Global Analytics</strong> shows portfolio totals up top (accounts, devices, average GLOW, ghosts), then a scorecard per business. Search or filter businesses, click a card to drill into its lifecycle, or print a per-business PDF. Use it to spot the accounts with the lowest average GLOW or the most ghosts and repair calls.</p>`,
          links: [{ label: "Open Analytics", view: "analyze" }],
        };
      },
    },
    {
      id: "repairmap",
      patterns: [
        /\brepair map\b/,
        /\brepair shop\b/,
        /\bwhere (can|to) (i )?repair\b/,
        /\blocal repair\b/,
      ],
      weight: 4,
      answer() {
        return {
          html:
            `<p><strong>Local Repair Map</strong> finds repair shops near a device or location so repair-before-replace calls have somewhere to go. Open <strong>Repair Map</strong> in the left navigation, search by ZIP or city, and use the map results to pick a shop. It is backed by <code>/api/maps-config</code> and <code>/api/repair-shops</code>.</p>`,
          links: [{ label: "Open Repair Map", view: "repairmap" }],
        };
      },
    },
    {
      id: "alerts",
      patterns: [
        /\balerts?\b/,
        /\bnotifications?\b/,
        /\bslack\b/,
        /\bteams\b/,
        /\bwebhook\b/,
        /\bticket\b/,
        /\bconnectwise\b/,
        /\bhalo\b/,
        /\bautotask\b/,
      ],
      weight: 4,
      answer() {
        return {
          html:
            `<p><strong>Global Alerts</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open <strong>Alerts</strong> and create a condition: name it, choose a business or All accounts, pick the metric, operator, and threshold, and decide whether to send the alert and/or attach the device report.</li>` +
            `<li>Email individual addresses or the people on the business, and connect ticket systems: ConnectWise, Halo, Autotask, Slack, Microsoft Teams, or any webhook.</li>` +
            `<li>Save the condition and check delivery history on the same page. Email delivery depends on the partner mail settings in Settings.</li>` +
            `</ol>`,
          links: [{ label: "Open Alerts", view: "alerts" }],
        };
      },
    },
    {
      id: "billing",
      patterns: [
        /\bbilling\b/,
        /\bprice|pricing|cost|invoice|subscription\b/,
        /\btrial\b/,
        /\bfree use\b/,
        /\bstripe\b/,
        /\bpaywall\b/,
        /\bseat/,
      ],
      weight: 3,
      answer() {
        return {
          html:
            `<p><strong>Billing, trial, and pricing</strong></p>` +
            `<ul class="sky-reply-list">` +
            `<li><strong>Trial:</strong> 14 days, up to 5 devices. Add a card to start; you are not charged until the trial ends. When a trial ends, enrolled devices drop out of your organization and stop reporting until you pay.</li>` +
            `<li><strong>Platform fee:</strong> $59/month includes unlimited client businesses and the first 5 enrolled devices.</li>` +
            `<li><strong>Device overage:</strong> $0.30/device for 1&ndash;100 billable devices, $0.18 for 101&ndash;1,000, and $0.12 for 1,001+.</li>` +
            `<li><strong>Manage billing:</strong> open <strong>Billing</strong> for cards, invoices, cancel, checkout, and the Stripe customer portal. Free-use licenses cover 1 business and 5 devices; request free use from the paywall if eligible.</li>` +
            `</ul>`,
          links: [{ label: "Open Billing", view: "billing" }],
        };
      },
    },
    {
      id: "people",
      patterns: [
        /\bpeople\b/,
        /\binvite|invitation|member|team|role|permission\b/,
        /\bviewer\b/,
        /\boperator\b/,
        /\bwho can\b/,
      ],
      weight: 4,
      answer() {
        return {
          html:
            `<p><strong>People, invites, and roles</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open <strong>People</strong> from an account's Actions menu or the sidebar.</li>` +
            `<li>Pick the business, enter the person's email, choose a role &mdash; <strong>Viewer</strong>, <strong>Operator</strong>, or <strong>Admin</strong> &mdash; and send the invite.</li>` +
            `<li>They sign in with that email and accept the invitation, which joins them to the business with that role.</li>` +
            `<li>Use the permission matrix to review what each role can do; owners/admins can change roles or revoke access.</li>` +
            `</ol>`,
          links: [{ label: "Open People", view: "people" }],
        };
      },
    },
    {
      id: "mcp",
      patterns: [
        /\bmcp\b/,
        /\bclaude\b/,
        /\bapi key\b/,
        /\bmodel context protocol\b/,
        /\bai agent\b/,
      ],
      weight: 5,
      answer() {
        return {
          html:
            `<p><strong>Connect an AI client with MCP</strong></p>` +
            `<ol class="sky-reply-list">` +
            `<li>Open <strong>Settings &rarr; Connect to MCP</strong>. The endpoint is <code>/mcp</code> (streamable HTTP), and you send the key as <code>Authorization: Bearer gow_mcp_...</code>.</li>` +
            `<li>Generate an MCP key: give it a label, choose <strong>Read only</strong> or <strong>Full access</strong>, and scope it to all accounts or selected accounts. The full key is shown once.</li>` +
            `<li>Copy the ready-made JSON config into Claude Desktop, Cursor, or any client that supports streamable HTTP.</li>` +
            `<li>Tools: <code>glowops_list_businesses</code>, <code>glowops_fleet_summary</code>, <code>glowops_list_groups</code>, <code>glowops_list_devices</code>, <code>glowops_get_device</code>, <code>glowops_score_device</code>, plus read-only executive tools <code>glowops_executive_brief</code>, <code>glowops_trends</code>, <code>glowops_search_devices</code>, <code>glowops_alert_history</code>, and <code>glowops_ask</code>.</li>` +
            `<li>Revoke keys from the same Settings section.</li>` +
            `</ol>`,
          links: [{ label: "Open Settings", view: "settings" }],
        };
      },
    },
    {
      id: "agent-settings",
      patterns: [
        /\bagent settings\b/,
        /\bcollectors?\b/,
        /\bauto.?update\b/,
        /\bglobal agent\b/,
        /\bagent policy\b/,
      ],
      weight: 4,
      answer() {
        return {
          html:
            `<p><strong>Agent settings</strong></p>` +
            `<ul class="sky-reply-list">` +
            `<li><strong>Global Agent Settings</strong> in Settings apply to every business: choose automatic or manual agent auto-update, and toggle collectors sent by agents. Turning a collector off stops agents sending that data type everywhere; scripts stay disabled.</li>` +
            `<li>Per-business overrides live under each account's <strong>Agent Settings</strong> in the customer console, including policy and script queue.</li>` +
            `<li>The agent installs to <code>C:\\ProgramData\\GlowOps</code> and registers hidden scheduled tasks. Join keys expire and can be revoked; traffic uses HTTPS and GLOW Ops never asks for end-user passwords.</li>` +
            `</ul>`,
          links: [{ label: "Open Settings", view: "settings" }],
        };
      },
    },
    {
      id: "customer-app",
      patterns: [
        /\bdevice groups?\b/,
        /\bdevice record\b/,
        /\bswitch account\b/,
        /\bfind account\b/,
        /\bcsv\b/,
        /\bcustomer console\b/,
        /\bdevices page\b/,
      ],
      weight: 3,
      answer() {
        return {
          html:
            `<p><strong>Working in the customer console</strong></p>` +
            `<ul class="sky-reply-list">` +
            `<li><strong>Devices</strong> shows fleet KPIs, filters, the device ledger, and device records with hardware, battery, compliance, disk, and agent inventory details.</li>` +
            `<li><strong>Device groups</strong> create logical groups; add or remove devices from a device's peek dialog.</li>` +
            `<li><strong>Reporting</strong> filters by call and prints GLOW Op Reports; <strong>Repair Map</strong> finds local repair shops.</li>` +
            `<li><strong>Deployments</strong> covers <strong>Active devices</strong> (onboarding sources and retirement), Windows, macOS, Linux, Intune, RMM, and <strong>Offboarding</strong>; <strong>Agent Settings</strong> manages that business's agent policy.</li>` +
            `<li>Use <strong>Switch account</strong> / the sidebar search to jump between businesses, and <strong>Settings</strong> to rename the business, change time zone, export CSV, or download the agent.</li>` +
            `</ul>`,
          links: [
            { label: "Open Devices", view: "fleet" },
            { label: "Open Deployments", view: "resources" },
          ],
        };
      },
    },
    {
      id: "support",
      patterns: [
        /\bsupport\b/,
        /\bhelp\b/,
        /\bcontact\b/,
        /\bfeature request\b/,
        /\brequest a feature\b/,
        /\broadmap\b/,
        /\bbug\b/,
      ],
      weight: 2,
      answer() {
        return {
          html:
            `<p><strong>Help &amp; support</strong></p>` +
            `<p>Open <strong>Help &amp; support</strong> (left sidebar) to browse guides or send a message to <a href="mailto:support@getglowop.com">support@getglowop.com</a>. Use <strong>Submit a feature request</strong> for ideas, and <strong>Feature Roadmap</strong> to see what is planned. When contacting support, share your <strong>Support ID</strong> from Settings &rarr; Support ID so we can find the account quickly.</p>`,
          links: [{ label: "Open Settings", view: "settings" }],
        };
      },
    },
    {
      id: "security",
      patterns: [
        /\bsecurity\b/,
        /\bis the agent safe\b/,
        /\bdata (safe|privacy)\b/,
        /\bprivacy\b/,
        /\btenant isolation\b/,
      ],
      weight: 3,
      answer() {
        return {
          html:
            `<p><strong>Security &amp; data handling</strong></p>` +
            `<ul class="sky-reply-list">` +
            `<li>Join keys are scoped to one business, expire, and can be revoked; revoking a key stops its devices from reporting. Passwords live in the package only and the server stores a hash.</li>` +
            `<li>The agent reports inventory and health signals needed for GLOW Ops over HTTPS. It does not ask for end-user passwords. Scoring uses facts the device already reported.</li>` +
            `<li>Partner data is isolated per partner account and per business; RBAC roles control who can view or manage each business.</li>` +
            `</ul>`,
          links: [{ label: "Open Documentation", view: "resources", doc: "intune" }],
        };
      },
    },
  ];

  function scoreTopic(topic, q) {
    let score = 0;
    for (const rx of topic.patterns || []) {
      if (rx.test(q)) score += topic.weight || 3;
    }
    return score;
  }

  function answer(question, ctx = {}) {
    const q = String(question || "")
      .toLowerCase()
      .replace(/[’']/g, "'")
      .replace(/\s+/g, " ")
      .trim();
    if (!q) {
      return { html: "<p>Ask me how to add an account, deploy with Intune/RMM/SCCM/Windows, or anything about GLOW Score and reports.</p>", links: [] };
    }
    let best = null;
    let bestScore = 0;
    for (const topic of TOPICS) {
      const score = scoreTopic(topic, q);
      // Specific deployment methods outrank the general deploy answer.
      if (score > bestScore) {
        best = topic;
        bestScore = score;
      }
    }
    if (best && bestScore > 0) {
      try {
        const out = best.answer(ctx);
        return { html: out.html || "", links: out.links || [] };
      } catch (_) {
        /* fall through */
      }
    }
    const s = statsFor(ctx);
    const base =
      s.mode === "customer"
        ? `<p><strong>${esc(s.businessName)}</strong> has ${fmtNumber(s.devices)} device${s.devices === 1 ? "" : "s"}, average GLOW <strong>${esc(s.glow)}</strong>, and ${fmtNumber(s.risk)} at risk.</p>`
        : `<p>You have <strong>${fmtNumber(s.accounts)} account${s.accounts === 1 ? "" : "s"}</strong>, <strong>${fmtNumber(s.devices)} device${s.devices === 1 ? "" : "s"}</strong>, average GLOW <strong>${esc(s.glow)}</strong>, and <strong>${fmtNumber(s.risk)}</strong> at risk.</p>`;
    return {
      html:
        base +
        `<p>I can help with onboarding and the whole app. Try: adding an account, deploying with Intune / RMM / SCCM / the native Windows installer, minted keys, GLOW Score, GLOW OP, reports, alerts, billing, people, MCP, documentation, or support.</p>`,
      links: [
        { label: "Add account help", q: "How do I add a new account or client business?" },
        { label: "Offboarding help", q: "How do I offboard and remove the agent from devices?" },
        { label: "Intune guide", view: "resources", doc: "intune" },
        { label: "Open Documentation", view: "resources", doc: "intune" },
      ],
    };
  }

  function createChat(config = {}) {
    const $ = (id) => document.getElementById(id);
    const ids = {
      form: config.formId || "assistantForm",
      input: config.inputId || "assistantInput",
      log: config.logId || "assistantLog",
      history: config.historyId || "assistantHistory",
      newBtn: config.newId || "assistantNew",
    };
    let messages = [];
    let thinking = false;
    let nextId = 1;
    const topics = config.quickTopics || QUICK_TOPICS;

    function renderLinks(links) {
      if (!links || !links.length) return "";
      return (
        `<div class="sky-reply-actions">` +
        links
          .map((link, i) => {
            const attrs = [];
            if (link.q) attrs.push(`data-a-q="${esc(link.q)}"`);
            if (link.view) attrs.push(`data-a-view="${esc(link.view)}"`);
            if (link.doc) attrs.push(`data-a-doc="${esc(link.doc)}"`);
            if (link.deploy) attrs.push(`data-a-deploy="${esc(link.deploy)}"`);
            if (link.href) attrs.push(`data-a-href="${esc(link.href)}"`);
            if (link.anchor) attrs.push(`data-a-anchor="${esc(link.anchor)}"`);
            return `<button type="button" class="sky-quick-chip" data-a-link="${i}" ${attrs.join(" ")}>${esc(link.label || "Open")}</button>`;
          })
          .join("") +
        `</div>`
      );
    }

    function renderLog() {
      const log = $(ids.log);
      if (!log) return;
      if (!messages.length && !thinking) {
        log.innerHTML =
          `<div class="sky-ai-welcome">` +
          `<div class="sky-ai-badge"><span class="sky-ai-dot"></span>${esc(config.badge || "GLOW Ops Assistant")}</div>` +
          `<h3>${esc(config.welcomeTitle || "How can I help with your fleet and accounts?")}</h3>` +
          `<p>${esc(
            config.welcomeText ||
              "Ask how to add an account, deploy with Intune / RMM / SCCM / Windows, mint keys, read GLOW Score, or find documentation and screenshots."
          )}</p>` +
          `<div class="sky-prompt-grid">` +
          topics
            .map(
              (p) =>
                `<button type="button" class="sky-prompt-card" data-q="${esc(p.q)}">` +
                `<span>${esc(p.k)}</span><strong>${esc(p.t)}</strong>` +
                `</button>`
            )
            .join("") +
          `</div>` +
          `</div>`;
        return;
      }
      let html = messages
        .map((m) => {
          if (m.role === "user") return `<div class="sky-bubble">${esc(m.text)}</div>`;
          const body = m.html || `<p>${esc(m.text || "")}</p>`;
          return `<div class="sky-reply">${body}${renderLinks(m.links)}</div>`;
        })
        .join("");
      if (thinking) {
        html += `<div class="sky-reply sky-reply-typing" aria-label="Thinking"><i></i><i></i><i></i></div>`;
      } else {
        const last = messages[messages.length - 1];
        if (last && last.role === "assistant") {
          const chips = topics.filter((p) => p.chip !== false).slice(0, 10);
          html +=
            `<div class="sky-quick-actions" role="group" aria-label="Quick topics">` +
            `<span class="sky-quick-label">Quick topics</span>` +
            chips
              .map(
                (p) =>
                  `<button type="button" class="sky-quick-chip" data-q="${esc(p.q)}" title="${esc(p.t)}">${esc(p.k)}</button>`
              )
              .join("") +
            `</div>`;
        }
      }
      log.innerHTML = html;
      log.scrollTop = log.scrollHeight;
    }

    function renderHistory() {
      const box = $(ids.history);
      if (!box) return;
      const titles = messages.filter((m) => m.role === "user").slice(-8).reverse();
      box.innerHTML = titles.length
        ? `<p class="sky-assist-label">Today</p>` +
          titles
            .map(
              (m, idx) =>
                `<button type="button" class="sky-assist-item" data-history="${esc(m.id)}" title="${esc(m.text)}">${esc(
                  m.text.length > 30 ? m.text.slice(0, 30) + "…" : m.text
                )}</button>`
            )
            .join("")
        : "";
    }

    function render() {
      renderLog();
      renderHistory();
      const input = $(ids.input);
      if (input && config.focusOnRender !== false) {
        try {
          input.focus();
        } catch (_) {}
      }
    }

    function submit(raw) {
      const text = String(raw || "").trim();
      if (!text || thinking) return;
      messages.push({ id: nextId++, role: "user", text });
      thinking = true;
      render();
      const delay = config.typingDelay != null ? config.typingDelay : 320;
      setTimeout(() => {
        let out;
        try {
          const ctx = typeof config.getContext === "function" ? config.getContext() : {};
          out = answer(text, ctx || {});
        } catch (_) {
          out = { html: "<p>I could not read that right now. Try opening Documentation for the deployment guides.</p>", links: [] };
        }
        thinking = false;
        messages.push({
          id: nextId++,
          role: "assistant",
          html: out.html,
          text: String(out.html || "").replace(/<[^>]+>/g, " "),
          links: out.links || [],
        });
        render();
      }, delay);
    }

    function reset() {
      thinking = false;
      messages = [];
      render();
    }

    const form = $(ids.form);
    if (form) {
      form.addEventListener("submit", (e) => {
        e.preventDefault();
        const input = $(ids.input);
        const text = String(input?.value || "").trim();
        if (!text) return;
        if (input) input.value = "";
        submit(text);
      });
    }
    const log = $(ids.log);
    if (log) {
      log.addEventListener("click", (e) => {
        const qBtn = e.target.closest(".sky-prompt-card, [data-q]");
        if (qBtn) {
          submit(qBtn.getAttribute("data-q") || "");
          return;
        }
        const link = e.target.closest("[data-a-link]");
        if (!link) return;
        const raw = link.getAttribute("data-a-link");
        const actions = [];
        const q = link.getAttribute("data-a-q");
        if (q) {
          submit(q);
          return;
        }
        if (link.getAttribute("data-a-view")) actions.push({ view: link.getAttribute("data-a-view") });
        if (link.getAttribute("data-a-doc")) actions.push({ doc: link.getAttribute("data-a-doc") });
        if (link.getAttribute("data-a-deploy")) actions.push({ deploy: link.getAttribute("data-a-deploy") });
        if (link.getAttribute("data-a-href")) actions.push({ href: link.getAttribute("data-a-href") });
        if (link.getAttribute("data-a-anchor")) actions.push({ anchor: link.getAttribute("data-a-anchor") });
        if (typeof config.onAction === "function") config.onAction(actions);
        else {
          const href = link.getAttribute("data-a-href");
          if (href) window.location.href = href;
        }
      });
    }
    const newBtn = $(ids.newBtn);
    if (newBtn) newBtn.addEventListener("click", reset);

    const historyBox = $(ids.history);
    if (historyBox) {
      historyBox.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-history]");
        if (!btn) return;
        const id = Number(btn.getAttribute("data-history"));
        const msg = messages.find((m) => m.id === id);
        if (msg && msg.role === "user") submit(msg.text);
      });
    }

    return { render, reset, submit, getMessages: () => messages.slice() };
  }

  window.GlowAssistant = { QUICK_TOPICS, TOPICS, answer, createChat };
})();
