/** Workspace pages beside the conversation: rail navigation, the page frame, the live dashboard (editorial hero,
 * SVG charts, order feed) and the data-connections page. Tokens come from theme.ts. */
export const workspaceCss = `
.ws{display:flex;flex-direction:column;padding:0 12px 6px;border-bottom:1px solid var(--line);margin-bottom:6px}
.ws a{display:flex;align-items:center;gap:8px;padding:7px 12px;font-size:13px;color:var(--ink-2);border-radius:var(--r);transition:background .12s,color .12s}
.ws a:hover{color:var(--ink);background:var(--canvas)}
.ws a[aria-current]{color:var(--green);font-weight:700;background:var(--green-l)}
.ws a[data-nav=chat]{font-weight:600}
.ws .n{margin-left:auto;background:var(--ink);color:var(--yellow-b);border-radius:10px;font-size:10px;font-weight:700;padding:0 6px}
.rail-h{font-size:10px;letter-spacing:1.6px;text-transform:uppercase;color:var(--ink-4);font-weight:600;padding:8px 24px 0}
.rail .threads h6{margin-top:8px}

body.mode-page .thread,body.mode-page .dock{display:none}
.workspace{flex:1;overflow:auto;padding:30px 40px 60px;background:var(--white)}
.wsc{max-width:1080px;margin:0 auto}
.page-body .card{margin-bottom:16px}
.page-body h3.sub{font-size:13px;letter-spacing:1.4px;text-transform:uppercase;color:var(--ink-3);margin:30px 0 12px}
.tag{display:inline-block;font-size:10px;font-weight:700;letter-spacing:.3px;padding:1px 7px;border-radius:2px;background:var(--canvas);color:var(--ink-3);vertical-align:middle}
.tag.sim{background:var(--yellow-l);color:#6a5200}
.live-dot{display:inline-block;width:7px;height:7px;border-radius:50%;background:var(--green-m);margin-right:8px;vertical-align:middle;animation:adda-pulse 1.8s ease-in-out infinite}

/* dashboard */
.dash-hero{border-top:3px solid var(--ink);padding:18px 0 22px;margin-bottom:22px}
.eyebrow{font-size:12px;color:var(--ink-3);display:flex;align-items:center;flex-wrap:wrap;gap:4px}
.sim-tag{margin-left:10px;font-size:11px;font-weight:700;color:#6a5200;background:var(--yellow-l);padding:2px 8px;border-radius:2px}
.hero-row{display:grid;grid-template-columns:minmax(0,1.6fr) repeat(3,minmax(0,1fr));gap:28px;align-items:end;margin-top:14px}
.hero-row small{display:block;font-size:11px;letter-spacing:.4px;color:var(--ink-4);margin-bottom:4px}
.big b{display:block;font-size:56px;font-weight:800;letter-spacing:-2.4px;line-height:1;color:var(--green)}
.big b span{font-size:16px;font-weight:600;letter-spacing:0;color:var(--ink-3);margin-left:8px}
.kpi b{display:block;font-size:28px;font-weight:800;letter-spacing:-1px;line-height:1.1}
.delta{display:inline-block;font-style:normal;font-size:12px;font-weight:700;margin-top:8px;padding:1px 7px;border-radius:2px}
.delta.up{color:var(--green);background:var(--green-l)}.delta.down{color:var(--red);background:var(--red-l)}
.ask{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-top:20px}
.ask span{font-size:12px;color:var(--ink-3);margin-right:2px}
.ask button{font-size:12px;border:1px solid var(--line);background:var(--white);border-radius:20px;padding:5px 13px;cursor:pointer;color:var(--ink-2);transition:border-color .12s,color .12s}
.ask button:hover{border-color:var(--green);color:var(--green)}
.dash-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px}
.dash-grid .card{margin:0}
.dash-grid .span2{grid-column:span 2}
.card-head{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:8px}
.card-head .card-title{margin:0}
.chart{display:block;width:100%;height:160px;overflow:visible}
.chart.rank{height:auto}
.chart.mini{height:74px;max-width:480px}
.chart .bar{fill:#cfe2d3}.chart .bar.is-mark{fill:var(--green)}.chart .bar.is-zero{fill:var(--line)}
.chart g:hover .bar{fill:var(--green-m)}
.chart text{font-size:10px;fill:var(--ink-4);font-family:var(--font)}
.chart text.is-mark,.chart text.val{fill:var(--ink);font-weight:700}
.chart .rk-name{font-size:12px;fill:var(--ink)}.chart .rk-val{font-size:11px;fill:var(--ink-3)}
.feed ol{list-style:none;margin:0;padding:0;max-height:330px;overflow:auto}
.feed li{display:flex;gap:10px;align-items:baseline;padding:8px 0;border-bottom:1px solid var(--line);font-size:13px;animation:adda-in .3s ease-out both}
.feed li:last-child{border-bottom:0}
.feed time{font-family:var(--mono);font-size:12px;color:var(--ink-4);flex-shrink:0}
.feed .it{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:var(--ink-2)}
.feed b{flex-shrink:0;font-weight:700}
.dash-empty{border-top:3px solid var(--ink);padding:26px 0}
.dash-empty h2{font-size:30px;font-weight:800;letter-spacing:-.8px;margin:6px 0 10px}
.dash-empty>p{color:var(--ink-3);max-width:560px;line-height:1.7}
.ways{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:22px}
.way{display:block;border:1px solid var(--line);border-radius:var(--r);padding:16px;transition:border-color .12s,transform .12s}
.way:hover{border-color:var(--ink);transform:translateY(-1px)}
.way b{display:block;font-size:15px;margin-bottom:4px}.way span{font-size:12px;color:var(--ink-3);line-height:1.6}
.way.is-sim{background:var(--yellow-l);border-color:var(--yellow-l)}

/* store management */
.sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.staff{gap:14px;align-items:flex-start}.staff.is-off{opacity:.55}
.staff .who-col{flex:1;min-width:0}
.staff-acts{display:flex;align-items:center;gap:8px;flex-wrap:wrap;justify-content:flex-end}
.staff-acts select{border:1px solid var(--line);border-radius:var(--r);padding:5px 8px;font-size:13px;background:var(--white)}
.caps{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.till-link{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin:10px 0}
.till-link code{font-family:var(--mono);font-size:12px;background:var(--canvas);padding:5px 8px;border-radius:var(--r)}
.card.ext>summary{cursor:pointer}
.dash-tabs{display:flex;gap:4px;margin:-6px 0 22px;border-bottom:1px solid var(--line)}
.dash-tabs a{padding:8px 14px;font-size:13px;font-weight:600;color:var(--ink-3);border-bottom:2px solid transparent;margin-bottom:-1px}
.dash-tabs a:hover{color:var(--ink)}
.dash-tabs a[aria-current]{color:var(--green);border-bottom-color:var(--green)}

/* data connections */
.conn{gap:12px;align-items:center}
.conn code,.spec code{font-family:var(--mono);font-size:11px;background:var(--canvas);padding:1px 5px;border-radius:2px}
.token-once{margin:14px 0;padding:14px;border:1px dashed var(--yellow);background:var(--yellow-l);border-radius:var(--r)}
.token-once .tok{display:block;font-family:var(--mono);font-size:13px;word-break:break-all;margin:6px 0 10px;color:var(--ink)}
.token-once pre{font-family:var(--mono);font-size:11px;white-space:pre-wrap;word-break:break-all;background:var(--white);padding:10px;border-radius:var(--r);margin-top:6px}
.spec{margin-top:14px;font-size:12px;color:var(--ink-3)}.spec summary{font-weight:600;cursor:pointer}.spec ul{margin:8px 0 6px 18px;line-height:1.9}
.sim-status{border-left:3px solid var(--line);padding:4px 0 4px 14px;margin:14px 0}
.sim-status.is-running{border-left-color:var(--green)}.sim-status.is-planning{border-left-color:var(--yellow-b)}.sim-status.is-failed{border-left-color:var(--red)}
.sim-status.is-stopped .live-dot,.sim-status.is-failed .live-dot{animation:none;background:var(--ink-4)}
.sim-nums{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:12px 0}
.sim-nums small{display:block;font-size:11px;color:var(--ink-4)}.sim-nums b{font-size:20px;font-weight:800;letter-spacing:-.5px}

@media(max-width:860px){
  .workspace{padding:20px 16px 48px}
  .hero-row{grid-template-columns:1fr 1fr;gap:16px}
  .big{grid-column:span 2}.big b{font-size:44px}
  .dash-grid{grid-template-columns:1fr}.dash-grid .span2{grid-column:auto}
  .ways{grid-template-columns:1fr}
  .sim-nums{grid-template-columns:1fr 1fr}
  .chart{height:130px}
}
`;
