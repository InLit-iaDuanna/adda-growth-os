/** Conversation shell in the manner of the Claude desktop app: a quiet sidebar (new chat, pages, recent
 * conversations with rename/delete), a centred message column, Agent work shown as one live status line that
 * expands into its step history, confirmation cards for store changes, and a rounded composer. Two workspace
 * modes: Agent (conversation first, dashboards beside it) and Classic (pages first, the Agent in a right panel). */
export const chatCss = `
.shell{display:grid;grid-template-columns:264px minmax(0,1fr);height:100vh;height:100dvh;background:var(--paper)}
.rail{background:var(--canvas);border-right:1px solid var(--line);display:flex;flex-direction:column;min-height:0}
.brand{padding:18px 18px 14px;display:flex;align-items:center;gap:10px}
.brand .mark{width:26px;height:26px;border-radius:8px;background:var(--green);position:relative;flex-shrink:0}
.brand .mark::after{content:"";position:absolute;inset:8px;border-radius:50%;background:var(--yellow-b)}
.brand b{font-family:var(--serif);font-size:19px;font-weight:600;letter-spacing:-.2px;color:var(--ink)}
.brand small{font-size:11px;color:var(--ink-4);margin-left:auto}
.new-chat{margin:0 12px 10px;display:flex;align-items:center;gap:10px;font-size:13.5px;font-weight:600;padding:9px 12px;border:0;border-radius:var(--r);background:none;color:var(--ink);cursor:pointer;transition:background .12s}
.new-chat:hover{background:rgba(31,30,27,.06)}
.new-chat .plus{width:24px;height:24px;border-radius:50%;background:var(--clay);color:var(--white);display:inline-flex;align-items:center;justify-content:center;font-size:16px;line-height:1;font-weight:500}
.ws{display:flex;flex-direction:column;gap:1px;padding:0 12px 10px}
.ws a{display:flex;align-items:center;gap:10px;padding:7px 12px;font-size:13.5px;color:var(--ink-2);border-radius:var(--r);transition:background .12s,color .12s}
.ws a:hover{background:rgba(31,30,27,.05);color:var(--ink)}
.ws a[aria-current]{background:rgba(31,30,27,.08);color:var(--ink);font-weight:600}
.ws a .ic{width:16px;text-align:center;color:var(--ink-4);font-size:13px}
.ws .n{margin-left:auto;background:var(--clay);color:var(--white);border-radius:10px;font-size:10px;font-weight:700;padding:0 6px;line-height:16px}
.rail-h{font-size:11.5px;color:var(--ink-4);font-weight:600;padding:12px 24px 4px;letter-spacing:.2px}
.threads{flex:1;overflow:auto;padding:0 12px 12px}
.threads h6{font-size:11px;color:var(--ink-4);font-weight:500;padding:10px 12px 4px}
.th{display:flex;align-items:center;border-radius:var(--r);position:relative}
.th:hover{background:rgba(31,30,27,.05)}
.th.is-current{background:rgba(31,30,27,.08)}
.th a{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:7px 4px 7px 12px;font-size:13px;color:var(--ink-2)}
.th.is-current a{color:var(--ink);font-weight:600}
.th .ttl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.th .more{opacity:0;border:0;background:none;color:var(--ink-3);width:28px;height:28px;border-radius:6px;cursor:pointer;font-size:15px;line-height:1;flex-shrink:0}
.th:hover .more,.th.is-current .more,.th .more:focus-visible,.th .more[aria-expanded=true]{opacity:1}
.th .more:hover{background:rgba(31,30,27,.08);color:var(--ink)}
.th input{flex:1;min-width:0;margin:3px 6px;padding:5px 8px;font-size:13px;border:1px solid var(--green-m);border-radius:6px;background:var(--white);outline:none}
.threads .faint{padding:8px 12px;font-size:12px}
.dot{width:6px;height:6px;border-radius:50%;flex-shrink:0;background:transparent}
.dot.is-running{background:var(--clay);animation:adda-pulse 1.4s ease-in-out infinite}.dot.is-waiting{background:var(--yellow-b)}.dot.is-failed{background:var(--red)}
.rail-foot{border-top:1px solid var(--line);padding:12px 16px 14px;font-size:12px;color:var(--ink-3);display:grid;grid-template-columns:32px 1fr auto;gap:2px 10px;align-items:center}
.rail-foot .avatar{grid-row:span 2;width:32px;height:32px;border-radius:50%;background:var(--ink);color:var(--white);display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700}
.rail-foot b{font-size:13px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rail-foot small{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rail-foot #signout{grid-row:1/span 2;grid-column:3}
.rail-foot select{grid-column:1/-1;margin-top:8px;border:1px solid var(--line);border-radius:var(--r);background:var(--white);font-size:12px;color:var(--ink-2);padding:6px 8px;cursor:pointer}

/* popover menu (thread actions) */
.menu{position:fixed;z-index:60;min-width:160px;background:var(--white);border:1px solid var(--line);border-radius:12px;box-shadow:var(--shadow-2);padding:5px;animation:adda-in .12s ease-out}
.menu button{display:flex;width:100%;align-items:center;gap:10px;border:0;background:none;padding:8px 10px;font-size:13px;border-radius:8px;cursor:pointer;color:var(--ink-2);text-align:left}
.menu button:hover{background:var(--canvas);color:var(--ink)}
.menu button.danger{color:var(--red)}.menu button.danger:hover{background:var(--red-l)}

.main{display:flex;flex-direction:column;min-width:0;min-height:0}
.top{display:flex;align-items:center;gap:12px;padding:10px 20px 10px 28px;min-height:56px}
.top h1{flex:1;min-width:0;font-size:14.5px;font-weight:600;color:var(--ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.top .more{border:0;background:none;color:var(--ink-3);width:30px;height:30px;border-radius:8px;cursor:pointer;font-size:16px}
.top .more:hover{background:rgba(31,30,27,.06);color:var(--ink)}
.top-r{display:flex;align-items:center;gap:10px;flex-shrink:0}
.rail-toggle{display:none;border:0;background:none;border-radius:var(--r);width:34px;height:34px;font-size:16px;cursor:pointer;color:var(--ink-2)}
.rail-toggle:hover{background:rgba(31,30,27,.06)}
.mode-switch{display:inline-flex;background:var(--canvas);border:1px solid var(--line);border-radius:20px;padding:2px}
.mode-switch button{border:0;background:none;font-size:12px;font-weight:600;color:var(--ink-3);padding:5px 12px;border-radius:16px;cursor:pointer;white-space:nowrap}
.mode-switch button:hover{color:var(--ink)}
.mode-switch button[aria-pressed=true]{background:var(--white);color:var(--ink);box-shadow:var(--shadow-1)}
.mode-switch button[data-mode=agent][aria-pressed=true]::before{content:"";display:inline-block;width:6px;height:6px;border-radius:50%;background:var(--clay);margin-right:6px;vertical-align:1px}

/* stage: agent mode = the conversation (or a dashboard page); classic = page + Agent panel on the right */
.stage{flex:1;min-height:0;display:flex}
.convo{flex:1;min-width:0;display:flex;flex-direction:column;min-height:0}
.convo-h{display:none}
body.mode-page:not(.ws-classic) .convo{display:none}
body.ws-classic .convo{flex:0 0 400px;border-left:1px solid var(--line);background:var(--paper)}
body.ws-classic.side-closed .convo{display:none}
body.ws-classic .convo-h{display:flex;align-items:center;gap:6px;padding:10px 12px 8px 16px;border-bottom:1px solid var(--line)}
.convo-h .who-mark{width:20px;height:20px;border-radius:6px;background:var(--clay);flex-shrink:0;position:relative}
.convo-h .who-mark::after{content:"";position:absolute;inset:6px;border-radius:50%;background:var(--white)}
.convo-h b{flex:1;min-width:0;font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.convo-h select{max-width:120px;border:1px solid var(--line);border-radius:8px;background:var(--white);font-size:12px;padding:4px 6px;color:var(--ink-2)}
.icon-btn{border:0;background:none;color:var(--ink-3);min-width:28px;height:28px;border-radius:8px;cursor:pointer;font-size:14px;padding:0 6px}
.icon-btn:hover{background:rgba(31,30,27,.06);color:var(--ink)}
body.ws-classic .rail .rail-h,body.ws-classic .rail .threads{display:none}
body.ws-classic .rail .ws{flex:1}
.side-open{display:none}
body.ws-classic.side-closed .side-open{display:inline-flex}

.thread{flex:1;overflow:auto;padding:24px 28px 18px;scroll-behavior:smooth}
.col{max-width:760px;margin:0 auto}
body.ws-classic .thread{padding:16px 16px 10px}
.msg{margin-bottom:30px;animation:adda-in .2s ease-out both}
.msg.user{display:flex;justify-content:flex-end}
.msg.user p{max-width:min(560px,85%);background:var(--canvas);border:1px solid var(--line);color:var(--ink);font-size:14.5px;padding:10px 15px;border-radius:18px 18px 4px 18px;line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
.who{display:none}
.msg.agent{position:relative;padding-left:40px}
.msg.agent::before{content:"";position:absolute;left:0;top:1px;width:26px;height:26px;border-radius:8px;background:var(--green)}
.msg.agent::after{content:"";position:absolute;left:8px;top:9px;width:10px;height:10px;border-radius:50%;background:var(--yellow-b)}
.msg.agent.is-thinking::before{background:var(--clay)}
.msg.agent.is-thinking::after{background:var(--white);animation:adda-pulse 1.2s ease-in-out infinite}
body.ws-classic .msg.agent{padding-left:0}body.ws-classic .msg.agent::before,body.ws-classic .msg.agent::after{display:none}
.say{font-size:15px;line-height:1.75;color:var(--ink)}
.say .btn-text{font-size:13px;color:var(--green);font-weight:600;margin-left:6px}
.reply p{margin-bottom:10px}.reply p:last-child{margin-bottom:0}
.reply strong{font-weight:700;color:var(--ink)}
.welcome{padding:12vh 0 24px;text-align:center}
.welcome .mark{width:44px;height:44px;border-radius:13px;background:var(--green);position:relative;margin:0 auto 18px}
.welcome .mark::after{content:"";position:absolute;inset:14px;border-radius:50%;background:var(--yellow-b)}
.welcome h2{font-family:var(--serif);font-size:34px;font-weight:500;letter-spacing:-.4px;line-height:1.2;margin:0 auto 10px;max-width:620px;color:var(--ink)}
.welcome p{font-size:15px;color:var(--ink-3);max-width:520px;line-height:1.7;margin:0 auto}
body.ws-classic .welcome{padding:6vh 0 12px}body.ws-classic .welcome h2{font-size:24px}
.unverified{margin-top:10px;font-size:12px;color:#7a5c00;background:var(--yellow-l);padding:6px 10px;border-radius:var(--r)}
@keyframes adda-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@keyframes adda-pulse{50%{opacity:.35}}
@keyframes adda-spin{to{transform:rotate(360deg)}}
@keyframes adda-shimmer{from{background-position:100% 0}to{background-position:-100% 0}}

/* Agent work: one status line; click to see the steps it took */
.steps{margin:0 0 10px;font-size:13px;color:var(--ink-3)}
.steps>summary{display:inline-flex;align-items:center;gap:8px;cursor:pointer;list-style:none;padding:4px 10px 4px 8px;margin-left:-8px;border-radius:8px;max-width:100%;user-select:none}
.steps>summary::-webkit-details-marker{display:none}
.steps>summary::before{content:none}
.steps>summary:hover{background:rgba(31,30,27,.05);color:var(--ink-2)}
.steps .now{white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0}
.steps.is-running .now,.steps.is-queued .now{background:linear-gradient(90deg,var(--ink-3) 0%,var(--ink-3) 40%,var(--ink-4) 50%,var(--ink-3) 60%,var(--ink-3) 100%);background-size:200% 100%;-webkit-background-clip:text;background-clip:text;color:transparent;animation:adda-shimmer 2.2s linear infinite}
.steps .time{font-variant-numeric:tabular-nums;color:var(--ink-4);flex-shrink:0}
.steps .chev{width:7px;height:7px;border-right:1.5px solid var(--ink-4);border-bottom:1.5px solid var(--ink-4);transform:rotate(-45deg);flex-shrink:0;transition:transform .15s;margin-left:2px}
.steps[open] .chev{transform:rotate(45deg)}
.steps .spin{width:12px;height:12px;border-radius:50%;border:1.5px solid var(--clay-l);border-top-color:var(--clay);animation:adda-spin .8s linear infinite;flex-shrink:0}
.steps .ok{width:14px;height:14px;border-radius:50%;background:var(--green-l);position:relative;flex-shrink:0}
.steps .ok::after{content:"";position:absolute;left:4.5px;top:3px;width:3.5px;height:6px;border-right:1.5px solid var(--green);border-bottom:1.5px solid var(--green);transform:rotate(45deg)}
.steps .bad{width:14px;height:14px;border-radius:50%;background:var(--red-l);flex-shrink:0;position:relative}
.steps .bad::after{content:"!";position:absolute;inset:0;text-align:center;font-size:10px;line-height:14px;font-weight:800;color:var(--red)}
.steps.is-failed>summary{color:var(--red)}
.steps ol{list-style:none;margin:6px 0 4px 2px;padding:2px 0 2px 14px;border-left:1.5px solid var(--line)}
.st{display:grid;grid-template-columns:auto minmax(0,1fr) auto;gap:2px 10px;align-items:baseline;padding:4px 0;animation:adda-in .2s ease-out both}
.st i{width:7px;height:7px;border-radius:50%;background:var(--ink-4);margin-left:-18.5px;align-self:center;box-shadow:0 0 0 3px var(--paper)}
.st.is-done i{background:var(--green-m)}.st.is-running i{background:var(--clay);animation:adda-pulse 1.2s infinite}
.st.is-need i,.st.is-you i{background:var(--yellow-b)}.st.is-fail i{background:var(--red)}.st.is-skip i{background:var(--line-2)}
.st b{font-weight:500;color:var(--ink-2);font-size:13px}
.st b small{font-weight:400;color:var(--ink-3);margin-left:8px;font-size:12.5px;overflow-wrap:anywhere}
.st.is-fail b,.st.is-fail small{color:var(--red)}
.st em{font-style:normal;font-size:11.5px;color:var(--ink-4);font-variant-numeric:tabular-nums}
.steps .foot{font-size:11.5px;color:var(--ink-4);margin:4px 0 0 2px}

/* confirmation card for store changes the Agent proposes */
.confirm{margin-top:14px;background:var(--white);border:1px solid var(--line);border-radius:var(--r-lg);box-shadow:var(--shadow-1);overflow:hidden}
.confirm.is-pending{border-color:#e9cf86;box-shadow:0 0 0 3px var(--yellow-l),var(--shadow-1)}
.confirm-h{display:flex;align-items:center;gap:8px;padding:12px 16px;border-bottom:1px solid var(--line);font-size:13px}
.confirm-h b{font-weight:700}
.confirm-h .ttl{margin-left:auto;font-size:11.5px;color:var(--ink-4)}
.confirm-h .tag{background:var(--yellow-l);color:#7a5c00;border-radius:20px;padding:1px 8px;font-size:11px;font-weight:700}
.confirm ul{list-style:none;padding:4px 16px}
.confirm li{display:flex;gap:12px;align-items:flex-start;padding:10px 0;border-bottom:1px solid var(--line)}
.confirm li:last-child{border-bottom:0}
.confirm .op-ic{width:30px;height:30px;border-radius:9px;background:var(--canvas);display:flex;align-items:center;justify-content:center;font-size:14px;flex-shrink:0}
.confirm li b{display:block;font-size:14px;font-weight:600}
.confirm li small{display:block;font-size:12.5px;color:var(--ink-3);margin-top:1px}
.confirm li small del{color:var(--ink-4)}
.confirm-a{display:flex;align-items:center;gap:10px;padding:12px 16px;background:var(--paper);border-top:1px solid var(--line);flex-wrap:wrap}
.confirm-a .note{font-size:11.5px;color:var(--ink-4);margin-right:auto}
.confirm-r{padding:10px 16px;font-size:12.5px;border-top:1px solid var(--line);background:var(--paper);color:var(--ink-3)}
.confirm-r.ok{color:var(--green)}.confirm-r.bad{color:var(--red)}
.rejected{margin-top:10px;font-size:12.5px;color:var(--red)}

/* draft */
.draft{margin-top:16px;background:var(--white);border:1px solid var(--line);border-radius:var(--r-lg);padding:18px 22px 20px;box-shadow:var(--shadow-1)}
.draft.old{opacity:.75}
.seg{display:flex;align-items:flex-end;gap:22px;border-bottom:1px solid var(--line);margin-bottom:18px;flex-wrap:wrap}
.seg button{font-size:12px;font-weight:600;color:var(--ink-3);padding:0 0 9px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:none;cursor:pointer}
.seg button[aria-selected=true]{color:var(--ink);border-bottom-color:var(--ink)}
.seg .bn{margin-left:auto;font-size:11px;color:#8a6c00;font-weight:600;padding-bottom:9px}
.var h3{font-family:var(--serif);font-size:22px;font-weight:600;letter-spacing:-.3px;line-height:1.3;margin-bottom:12px;overflow-wrap:anywhere}
.var p{font-size:15px;line-height:1.85;color:var(--ink-2);margin-bottom:10px;overflow-wrap:anywhere}
.var[lang=bn] p{line-height:2}
.ph{background:var(--yellow-l);color:#6a5200;padding:0 4px;border-radius:2px;font-weight:600}
.cta{display:inline-block;margin-top:4px;font-size:13px;font-weight:700;color:var(--green);border-bottom:2px solid var(--yellow-b);padding-bottom:1px}
.missing{display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-top:16px;font-size:12px;color:var(--ink-3)}
.missing span{background:var(--yellow-l);color:#6a5200;padding:3px 9px;border-radius:2px;font-weight:600;font-size:11px}
.notes{margin-top:12px;font-size:12px;color:var(--ink-3)}.notes summary{font-weight:600}.notes p{margin-top:6px;line-height:1.7;white-space:pre-wrap}
.acts{display:flex;gap:10px;margin-top:18px;flex-wrap:wrap;align-items:center}
.inline-form{display:flex;gap:8px;margin-top:12px;flex-wrap:wrap}
.inline-form input{flex:1 1 220px;padding:8px 11px;border:1px solid var(--line);border-radius:var(--r);background:var(--canvas);font-size:13px;outline:none}
.inline-form input:focus{border-color:var(--ink);background:var(--white)}
.ver{font-size:11px;color:var(--ink-4);margin-top:14px}
.draft .fld textarea{min-height:140px}

/* brief */
.brief{margin-top:16px;background:var(--white);border:1px solid var(--line);border-radius:var(--r-lg);padding:20px 22px;box-shadow:var(--shadow-1)}
.brief .date{font-family:var(--serif);font-size:28px;font-weight:600;letter-spacing:-.4px;line-height:1.1;margin-bottom:18px}
.brief .date span{font-size:14px;font-weight:500;color:var(--ink-3);letter-spacing:0;margin-left:10px}
.nums{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;padding-bottom:16px;border-bottom:1px solid var(--line);margin-bottom:16px}
.nums small{display:block;font-size:11px;color:var(--ink-4)}
.nums b{display:block;font-size:22px;font-weight:800;letter-spacing:-.6px}
.nums b.na{font-size:17px;color:var(--ink-4);font-weight:700;letter-spacing:0}
.nums em{display:block;font-style:normal;font-size:11px;color:var(--yellow)}
.hyp{list-style:none;margin-bottom:16px}.hyp li{font-size:14px;color:var(--ink-2);padding:6px 0 6px 14px;border-left:2px solid var(--line);margin-bottom:6px}
.bt{list-style:none}
.bt li{display:flex;gap:14px;align-items:flex-start;padding:13px 0;border-bottom:1px solid var(--line);font-size:14px}
.bt li:last-child{border-bottom:0}
.bt li>div{flex:1;min-width:0}.bt small{display:block;font-size:12px;color:var(--ink-3)}.bt small.ok{color:var(--green);font-weight:600}
.prio{font-size:10px;font-weight:800;padding:2px 8px;border-radius:2px;background:var(--canvas);color:var(--ink-2);flex-shrink:0;margin-top:3px}
.prio.p1{background:var(--ink);color:var(--yellow-b)}

/* in-thread tool card */
.tool{margin:0 0 30px 40px;scroll-margin-top:12px;background:var(--white);border:1px solid var(--line);border-radius:var(--r-lg);box-shadow:var(--shadow-1);overflow:hidden}
body.ws-classic .tool{margin-left:0}
.tool-h{display:flex;align-items:center;gap:12px;padding:12px 18px;border-bottom:1px solid var(--line);background:var(--paper)}
.tool-h h2{flex:1;font-size:14px;font-weight:700}
.tool-body{padding:18px}
.tool-body .card{box-shadow:none}

/* composer */
.dock{padding:0 28px 16px}
body.ws-classic .dock{padding:0 12px 12px}
.quick{max-width:760px;margin:0 auto 10px;display:flex;gap:8px;flex-wrap:wrap;justify-content:center}
.quick:empty{display:none}
.quick button{font-size:12.5px;color:var(--ink-2);border:1px solid var(--line);border-radius:20px;padding:6px 13px;background:var(--white);cursor:pointer;transition:border-color .12s,background .12s}
.quick button:hover{border-color:var(--line-2);background:var(--canvas)}
.quick .n{background:var(--clay);color:var(--white);border-radius:10px;font-size:10px;font-weight:700;padding:0 6px;margin-left:5px}
body.ws-classic .quick{justify-content:flex-start}
.box{max-width:760px;margin:0 auto;border:1px solid var(--line-2);border-radius:var(--r-xl);background:var(--white);box-shadow:var(--shadow-2);transition:border-color .12s,box-shadow .12s}
.box:focus-within{border-color:#c9c3b4;box-shadow:0 6px 24px rgba(31,30,27,.1),0 1px 3px rgba(31,30,27,.06)}
.box textarea{display:block;width:100%;border:0;resize:none;font-size:15px;padding:16px 18px 6px;outline:none;line-height:1.6;min-height:56px;max-height:220px;background:none}
.box textarea::placeholder{color:var(--ink-4)}
.bar{display:flex;align-items:center;gap:10px;padding:6px 10px 10px 14px}
.out{display:flex;gap:4px;align-items:center}
.out::before{content:attr(data-label);font-size:11.5px;color:var(--ink-4);margin-right:4px}
.out button{font-size:11.5px;font-weight:600;padding:3px 9px;border-radius:20px;color:var(--ink-3);border:1px solid var(--line);background:var(--white);cursor:pointer}
.out button[aria-pressed=true]{background:var(--green-l);color:var(--green);border-color:#cfe2d4}
.send{margin-left:auto;width:34px;height:34px;border-radius:10px;background:var(--clay);color:var(--white);font-size:16px;font-weight:700;border:0;cursor:pointer;transition:background .12s}
.send:hover{background:#ad5534}
.send:disabled{opacity:.45}
.hint{max-width:760px;margin:8px auto 0;font-size:11.5px;color:var(--ink-4);text-align:center}
body.ws-classic .hint{display:none}

@media(max-width:1100px){body.ws-classic .convo{flex-basis:340px}}
@media(max-width:860px){
  .shell{grid-template-columns:1fr}
  .rail{position:fixed;inset:0 auto 0 0;width:min(86vw,300px);z-index:40;transform:translateX(-102%);transition:transform .2s ease;box-shadow:0 0 0 100vmax rgba(31,30,27,0)}
  body.rail-open .rail{transform:none;box-shadow:0 0 0 100vmax rgba(31,30,27,.28)}
  .rail-toggle{display:block}
  .top{padding:8px 12px;gap:8px}.top h1{font-size:14px}
  .thread{padding:18px 16px}.dock{padding:0 10px 10px}
  .hint{display:none}
  .msg.agent{padding-left:0}.msg.agent::before,.msg.agent::after{display:none}
  .tool{margin-left:0}
  .welcome{padding:6vh 0 16px}.welcome h2{font-size:27px}
  .nums{grid-template-columns:1fr 1fr}
  .brief .date{font-size:24px}.var h3{font-size:20px}
  .tool-body{padding:12px}
  body.ws-classic .stage{flex-direction:column}
  body.ws-classic .convo{flex:1 1 auto;border-left:0;border-top:1px solid var(--line)}
  body.ws-classic:has(.workspace:not([hidden])) .convo{display:none}
  body.ws-classic .workspace:not([hidden]){display:block}
}
`;
