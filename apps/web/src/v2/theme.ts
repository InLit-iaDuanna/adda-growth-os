/** ADDA v2 design system, in the manner of the Claude desktop app: warm paper surfaces, a quiet sidebar, soft
 * rounded cards and composer, a serif for display type, and colour reserved for meaning — forest green for the
 * store's own actions, clay for the Agent at work, amber for "needs your attention", red for failure. */
export const v2Tokens = `
:root{
  --ink:#1f1e1b;--ink-2:#3d3a33;--ink-3:#6f6b62;--ink-4:#a19c91;
  --line:#e6e2d8;--line-2:#d8d3c6;--canvas:#f3f1ea;--paper:#faf9f5;--white:#fff;
  --green:#1d5a3a;--green-m:#2f7a50;--green-l:#e5efe7;
  --clay:#c2643f;--clay-l:#f6e6dc;
  --yellow:#b88a00;--yellow-b:#e3b100;--yellow-l:#fbf1d2;
  --red:#a3341f;--red-l:#f9e7e1;
  --r:8px;--r-lg:14px;--r-xl:20px;
  --shadow-1:0 1px 2px rgba(31,30,27,.05),0 0 0 1px rgba(31,30,27,.04);
  --shadow-2:0 4px 18px rgba(31,30,27,.08),0 1px 3px rgba(31,30,27,.06);
  --font:-apple-system,BlinkMacSystemFont,"Inter","Segoe UI","PingFang SC","Hiragino Sans GB","Noto Sans SC","Microsoft YaHei","Noto Sans Bengali","Bangla Sangam MN","Kohinoor Bangla","Nirmala UI","Vrinda",sans-serif;
  --serif:"Iowan Old Style","Palatino Linotype",Palatino,"Songti SC","Noto Serif SC","Source Han Serif SC",Georgia,serif;
  --mono:"SF Mono","Cascadia Mono",ui-monospace,monospace;
}`;

export const v2Base = `
*,*::before,*::after{box-sizing:border-box;margin:0;padding:0}
html{font-size:14px;-webkit-font-smoothing:antialiased}
body{font-family:var(--font);background:var(--paper);color:var(--ink);line-height:1.6}
[hidden]{display:none!important}
a{color:inherit;text-decoration:none}
button,input,select,textarea{font:inherit;color:inherit}
:focus-visible{outline:2px solid var(--green-m);outline-offset:2px}
.sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:6px;font-size:13px;font-weight:600;line-height:1;
  padding:9px 18px;border-radius:var(--r);border:1px solid transparent;cursor:pointer;transition:opacity .12s,border-color .12s;white-space:nowrap}
.btn:hover{opacity:.85}.btn:disabled{opacity:.45;cursor:not-allowed}
.btn-primary{background:var(--ink);color:var(--white)}.btn-primary:hover{opacity:1;background:#000}
.btn-green{background:var(--green);color:var(--white)}
.btn-ghost{background:var(--white);color:var(--ink-2);border-color:var(--line)}.btn-ghost:hover{opacity:1;border-color:var(--ink)}
.btn-text{background:none;border:0;padding:4px 0;color:var(--ink-3);font-weight:500}.btn-text:hover{color:var(--ink);opacity:1}
.btn-sm{font-size:12px;padding:6px 12px}
.btn-block{width:100%;padding:12px}

/* form fields */
.fld{margin-bottom:14px}
.fld>span{display:block;font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:var(--ink-4);margin-bottom:5px;font-weight:600}
.fld input,.fld select,.fld textarea{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:var(--r);
  background:var(--canvas);font-size:14px;outline:none;transition:border-color .1s,background .1s}
.fld input:focus,.fld select:focus,.fld textarea:focus{border-color:var(--ink);background:var(--white)}
.fld input::placeholder,.fld textarea::placeholder{color:var(--ink-4)}
.fld textarea{resize:vertical;min-height:96px;line-height:1.6}
.fld-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 16px}
.check{display:flex;gap:8px;align-items:flex-start;font-size:13px;color:var(--ink-2);cursor:pointer;margin-bottom:10px}
.check input{margin-top:3px;accent-color:var(--green);flex-shrink:0}

/* surfaces */
.card{background:var(--white);border:1px solid var(--line);border-radius:var(--r-lg);padding:22px 24px;margin-bottom:16px;box-shadow:var(--shadow-1)}
.card-title{font-size:13px;font-weight:700;margin-bottom:16px;letter-spacing:-.1px}
.card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;margin-bottom:16px}
.label{font-size:10px;letter-spacing:1.8px;text-transform:uppercase;color:var(--ink-4);font-weight:600;margin-bottom:12px}
.muted{color:var(--ink-3)}.faint{color:var(--ink-4)}
.mono{font-family:var(--mono);font-size:12px}

/* status pills & badges */
.pill{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;padding:3px 9px;border-radius:20px;white-space:nowrap;flex-shrink:0;align-self:flex-start}
.pill-ok{background:var(--green-l);color:var(--green)}
.pill-run{background:var(--yellow-l);color:#7a6000}
.pill-fail{background:var(--red-l);color:var(--red)}
.pill-idle{background:var(--canvas);color:var(--ink-3)}
.prio{font-size:10px;font-weight:800;letter-spacing:.5px;padding:3px 9px;border-radius:2px;flex-shrink:0;align-self:flex-start}
.prio-1{background:var(--ink);color:var(--yellow-b)}.prio-2{background:var(--canvas);color:var(--ink-2)}.prio-3{background:var(--canvas);color:var(--ink-3)}
.count{margin-left:8px;font-size:10px;font-weight:600;color:var(--white);background:var(--ink);padding:1px 6px;border-radius:10px;min-width:18px;text-align:center}
.key{font-family:var(--mono);font-size:10px;font-weight:700;color:var(--green);background:var(--green-l);padding:2px 8px;border-radius:2px;white-space:nowrap;flex-shrink:0;align-self:flex-start;margin-top:3px}

/* notices */
.notice{background:var(--yellow-l);border:1px solid #efdca0;padding:10px 14px;font-size:12.5px;color:#6a5200;border-radius:var(--r);margin-bottom:18px;line-height:1.6}
.notice-ok{background:var(--green-l);border-color:#cfe2d4;color:var(--green)}
.notice-err{background:var(--red-l);border-color:#f0cfc5;color:var(--red)}
.notice:empty{display:none}
.empty{padding:28px 0;font-size:13px;color:var(--ink-4)}
.loading{padding:40px 0;font-size:13px;color:var(--ink-4)}

/* tabs */
.tabs{display:flex;border-bottom:1px solid var(--line)}
.tab{font-size:12px;font-weight:600;padding:10px 18px;color:var(--ink-3);border:0;border-bottom:2px solid transparent;background:none;cursor:pointer;margin-bottom:-1px}
.tab:hover{color:var(--ink)}.tab[aria-selected=true]{color:var(--ink);border-bottom-color:var(--ink)}

/* chips */
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{font-size:11px;padding:4px 11px;border-radius:20px;border:1px solid var(--line);color:var(--ink-3);background:var(--white);cursor:pointer;transition:all .1s}
.chip:hover,.chip[aria-pressed=true]{border-color:var(--ink);color:var(--ink)}

/* rows */
.row{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:12px 0;border-bottom:1px solid var(--line)}
.row:last-child{border-bottom:0;padding-bottom:0}
.row-title{font-size:13px;font-weight:600;margin-bottom:4px}
.row-meta{font-size:11px;color:var(--ink-4);display:flex;flex-wrap:wrap;gap:4px 14px}
.text{font-size:14px;line-height:1.8;white-space:pre-wrap;overflow-wrap:anywhere}

/* shared detail pieces */
.back{display:inline-block;font-size:12px;color:var(--ink-3);margin-bottom:16px}.back:hover{color:var(--ink)}
.variant{border-top:1px solid var(--line);padding-top:18px;margin-top:18px}
.variant-h{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:10px}
.variant h4{font-size:15px;font-weight:700;margin-bottom:8px;letter-spacing:-.2px}
details>summary{cursor:pointer;list-style:none}details>summary::-webkit-details-marker{display:none}
details>summary::before{content:'+ ';color:var(--ink-4)}details[open]>summary::before{content:'– '}
.ri-b{padding:20px 0 4px}.ri-b .text[lang=bn]{font-size:15px;line-height:2}
.ri-a{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px;align-items:flex-start}.ri-a .fld{flex:1 1 100%;margin:8px 0 0}.ri-a .fld .btn{margin-top:8px}

/* three-language switcher — identical on every surface */
.lang-switch{display:inline-flex;border:1px solid var(--line);border-radius:20px;padding:2px;background:var(--white);gap:2px}
.lang-switch button{white-space:nowrap;font-size:11px;font-weight:600;padding:4px 10px;border:0;border-radius:16px;background:none;color:var(--ink-3);cursor:pointer;line-height:1.4}
.lang-switch button:hover{color:var(--ink)}
.lang-switch button[aria-pressed=true]{background:var(--ink);color:var(--white)}

/* per-language typography: one layout, tuned glyph spacing */
:lang(zh-CN) .label,:lang(zh-CN) .nav-group,:lang(zh-CN) .fld>span,:lang(zh-CN) th,:lang(zh-CN) .pill,:lang(zh-CN) .stat-l{letter-spacing:.6px;text-transform:none}
:lang(bn) body,body:lang(bn){line-height:1.75}
:lang(bn) .label,:lang(bn) .nav-group,:lang(bn) .fld>span,:lang(bn) th,:lang(bn) .pill,:lang(bn) .stat-l{letter-spacing:.2px;text-transform:none}
:lang(bn) .btn{line-height:1.3}
:lang(bn) h1,:lang(bn) h2,:lang(bn) h3,:lang(bn) .stat-v{letter-spacing:0}

/* toast */
.toast{position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:50;padding:11px 20px;border-radius:var(--r);box-shadow:var(--shadow-2);background:var(--ink);color:var(--white);font-size:13px;max-width:calc(100% - 32px)}
.toast.err{background:var(--red)}

/* demo / mode banner */
.mode-bar{background:var(--yellow-l);border-bottom:1px solid #eedc84;padding:7px 32px;font-size:12px;color:#6a5200}

table{width:100%;border-collapse:collapse;font-size:13px}
th,td{text-align:left;padding:10px 12px 10px 0;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
th{font-size:10px;letter-spacing:.8px;text-transform:uppercase;color:var(--ink-4);font-weight:600}

@media(max-width:640px){.fld-row{grid-template-columns:1fr}.fld input,.fld select,.fld textarea{font-size:16px}.mode-bar{padding:7px 18px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important;animation:none!important}}
`;
