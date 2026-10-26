/** Owner (store manager) workspace layout — v4 draft: white sidebar, canvas main, sticky topbar. */
export const ownerCss = `
.shell{display:grid;grid-template-columns:220px minmax(0,1fr);min-height:100vh}
.nav{border-right:1px solid var(--line);display:flex;flex-direction:column;background:var(--white);position:sticky;top:0;height:100vh;overflow:auto}
.nav-logo{padding:28px 24px 24px;border-bottom:1px solid var(--line);display:block}
.nav-logo b{display:block;font-size:20px;font-weight:800;letter-spacing:-1px;color:var(--green)}
.nav-logo small{display:block;font-size:11px;color:var(--ink-4);margin-top:3px;letter-spacing:.3px}
.nav-links{padding:20px 0;flex:1}
.nav-group{font-size:10px;letter-spacing:1.5px;text-transform:uppercase;color:var(--ink-4);padding:0 24px;margin:18px 0 2px;display:block}
.nav-group:first-child{margin-top:0}
.nl{display:flex;align-items:center;justify-content:space-between;padding:8px 24px;font-size:13px;color:var(--ink-2);border-left:2px solid transparent;transition:color .1s}
.nl:hover{color:var(--ink)}
.nl[aria-current=page]{color:var(--ink);font-weight:600;border-left-color:var(--ink);background:var(--canvas)}
.nav-foot{padding:18px 24px 22px;border-top:1px solid var(--line)}
.nav-foot b{display:block;font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.nav-foot small{display:block;font-size:11px;color:var(--ink-4);margin:2px 0 10px}

.main{background:var(--canvas);min-width:0}
.topbar{position:sticky;top:0;z-index:10;background:var(--white);border-bottom:1px solid var(--line);height:52px;padding:0 32px;display:flex;align-items:center;justify-content:space-between;gap:16px}
.topbar h1{font-size:15px;font-weight:600;letter-spacing:-.3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.topbar-r{display:flex;align-items:center;gap:12px}
.topbar select{border:0;background:none;font-size:12px;color:var(--ink-3);cursor:pointer;max-width:220px}
.content{padding:28px 32px 64px;max-width:980px}
.page-head{display:flex;justify-content:space-between;align-items:baseline;gap:16px;margin-bottom:14px}
.page-head h2{font-size:14px;font-weight:600}

/* stats */
.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin-bottom:24px}
.stat{background:var(--white);border:1px solid var(--line);border-radius:var(--r);padding:20px 22px;min-width:0}
.stat-l{font-size:11px;color:var(--ink-4);letter-spacing:.3px;margin-bottom:10px}
.stat-v{font-size:28px;font-weight:700;letter-spacing:-1.5px;line-height:1;overflow-wrap:anywhere}
.stat-v small{font-size:13px;font-weight:400;color:var(--ink-4);letter-spacing:0;margin-left:3px}
.stat-v.na{font-size:16px;font-weight:500;color:var(--ink-4);letter-spacing:0;line-height:1.3}
.stat-d{font-size:11px;margin-top:8px;color:var(--ink-4)}
.stat-d.warn{color:#8a7000}

/* daily report */
.report{background:var(--white);border:1px solid var(--line);border-radius:var(--r);margin-bottom:20px}
.report-h{padding:22px 28px 18px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:flex-start;gap:16px}
.report-h h3{font-size:16px;font-weight:700;letter-spacing:-.4px}
.report-h p{font-size:12px;color:var(--ink-4);margin-top:4px}
.report-s{padding:18px 28px;border-bottom:1px solid var(--line)}
.report-s:last-child{border-bottom:0}
.obs{display:flex;gap:14px;padding:9px 0;border-bottom:1px solid var(--line);font-size:13px;line-height:1.6}
.obs:last-child{border-bottom:0;padding-bottom:0}
.obs .n{font-size:10px;font-weight:700;color:var(--ink-4);width:22px;flex-shrink:0;margin-top:4px}
.todo{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;padding:13px 0;border-bottom:1px solid var(--line)}
.todo:last-child{border-bottom:0;padding-bottom:0}
.todo-b{flex:1;min-width:0}
.todo-t{font-size:13px;font-weight:600;margin-bottom:5px}
.todo .btn{margin-top:8px}

/* compose */
.compose{background:var(--white);border:1px solid var(--line);border-radius:var(--r);padding:22px 26px;margin-bottom:20px}
.compose textarea{width:100%;border:1px solid var(--line);border-radius:var(--r);padding:12px 14px;font-size:14px;background:var(--canvas);resize:vertical;outline:none;line-height:1.6;min-height:84px}
.compose textarea:focus{border-color:var(--ink);background:var(--white)}
.compose-opts{display:flex;flex-wrap:wrap;gap:18px 28px;margin-top:14px;align-items:flex-start}
.compose-opts .label{margin-bottom:8px}
.compose-row{display:flex;align-items:center;gap:10px;margin-top:16px;flex-wrap:wrap}
.compose-row .hint{font-size:11px;color:var(--ink-4);margin-left:auto}

/* task cards */
.tc{background:var(--white);border:1px solid var(--line);border-radius:var(--r);padding:16px 22px;margin-bottom:8px;display:flex;justify-content:space-between;align-items:flex-start;gap:16px;transition:border-color .1s}
.tc:hover{border-color:var(--ink)}
.tc-b{flex:1;min-width:0}
.tc-t{font-size:13px;font-weight:600;margin-bottom:3px;letter-spacing:-.2px;overflow-wrap:anywhere}
.tc-g{font-size:12px;color:var(--ink-3);margin-bottom:8px;line-height:1.5;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}

/* detail layout */
.detail{display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:20px;align-items:start}
.side{position:sticky;top:72px}

@media(max-width:1000px){.stats{grid-template-columns:repeat(2,minmax(0,1fr))}.detail{grid-template-columns:1fr}.side{position:static}}
@media(max-width:760px){
  .shell{display:block}
  .nav{position:static;height:auto;border-right:0;border-bottom:1px solid var(--line)}
  .nav-logo{padding:16px 18px;border-bottom:0;display:flex;align-items:baseline;gap:10px}.nav-logo small{margin:0}
  .nav-links{display:flex;overflow-x:auto;padding:0 8px 6px;gap:0;scrollbar-width:none}.nav-links::-webkit-scrollbar{display:none}
  .nav-group{display:none}
  .nav-foot{display:flex;align-items:center;gap:10px;padding:8px 18px;border-top:1px solid var(--line)}.nav-foot b{font-size:12px}.nav-foot small{margin:0}.nav-foot button{margin-left:auto}
  .nl{border-left:0;border-bottom:2px solid transparent;padding:8px 12px;white-space:nowrap}
  .nl[aria-current=page]{border-bottom-color:var(--ink);background:none}
  .topbar{position:static;height:auto;padding:12px 18px;flex-wrap:wrap;gap:10px}.topbar h1{width:100%;font-size:17px}
  .topbar-r{flex-wrap:wrap;gap:8px;width:100%}.topbar select{max-width:150px}.topbar-r .btn{margin-left:auto}
  .content{padding:18px 18px 56px}
  .report-h,.report-s{padding-left:18px;padding-right:18px}.compose{padding:18px}
  .compose-row .hint{margin-left:0;width:100%}
}
@media(max-width:420px){.stats{grid-template-columns:1fr}}
`;
