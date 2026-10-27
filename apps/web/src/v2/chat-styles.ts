/** Conversation shell: history rail, one message stream, in-thread tool cards, docked composer; the Agent
 * process map is a pipeline of the steps that ran (wraps on desktop, a vertical line on phones). */
export const chatCss = `
.shell{display:grid;grid-template-columns:248px minmax(0,1fr);height:100vh;height:100dvh}
.rail{border-right:1px solid var(--line);display:flex;flex-direction:column;min-height:0;background:var(--white)}
.brand{padding:26px 24px 22px;display:block}
.brand b{display:block;font-size:20px;font-weight:800;letter-spacing:-.6px;color:var(--green)}
.brand small{display:block;font-size:11px;color:var(--ink-4);letter-spacing:.3px}
.new-chat{margin:0 20px 18px;display:flex;align-items:center;gap:8px;font-size:13px;font-weight:600;padding:10px 14px;border:1px solid var(--line);border-radius:var(--r);background:var(--white);cursor:pointer;transition:border-color .12s}
.new-chat:hover{border-color:var(--ink)}
.threads{flex:1;overflow:auto;padding-bottom:12px}
.threads h6{font-size:10px;letter-spacing:1.6px;text-transform:uppercase;color:var(--ink-4);font-weight:600;padding:0 24px;margin:14px 0 4px}
.threads a{display:flex;align-items:center;gap:10px;padding:8px 24px;font-size:13px;color:var(--ink-2)}
.threads a:hover{color:var(--ink)}
.threads a[aria-current]{background:var(--canvas);color:var(--ink);font-weight:600;box-shadow:inset 2px 0 var(--green)}
.threads .ttl{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.threads .faint{padding:8px 24px;font-size:12px}
.dot{width:6px;height:6px;border-radius:50%;flex-shrink:0;background:var(--line)}
.dot.is-running{background:var(--yellow-b)}.dot.is-waiting{background:var(--ink)}.dot.is-failed{background:var(--red)}
.rail-foot{border-top:1px solid var(--line);padding:14px 24px 18px;font-size:12px;color:var(--ink-3)}
.rail-foot b{display:block;font-size:13px;color:var(--ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rail-foot select{border:0;background:none;font-size:12px;color:var(--ink-3);max-width:100%;margin:2px 0 8px;padding:0;cursor:pointer}

.main{display:flex;flex-direction:column;min-width:0;min-height:0;background:var(--white)}
.top{display:flex;align-items:center;gap:16px;padding:14px 40px;border-bottom:1px solid var(--line)}
.top h1{flex:1;font-size:15px;font-weight:700;letter-spacing:-.2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.rail-toggle{display:none;border:1px solid var(--line);background:var(--white);border-radius:var(--r);width:34px;height:34px;font-size:15px;cursor:pointer}

.thread{flex:1;overflow:auto;padding:34px 40px 24px;scroll-behavior:smooth}
.col{max-width:800px;margin:0 auto}
.msg{margin-bottom:38px}
.msg.user{display:flex;justify-content:flex-end}
.msg.user p{max-width:560px;background:var(--ink);color:var(--white);font-size:14px;padding:12px 16px;border-radius:var(--r) var(--r) 0 var(--r);line-height:1.65;white-space:pre-wrap;overflow-wrap:anywhere}
.who{font-size:10px;letter-spacing:1.6px;color:var(--ink-4);font-weight:700;margin-bottom:10px;display:flex;align-items:center;gap:8px;text-transform:uppercase}
.who i{width:16px;height:16px;border-radius:50%;background:var(--green);position:relative;flex-shrink:0}
.who i::after{content:"";position:absolute;inset:5px;border-radius:50%;background:var(--yellow-b)}
.say{font-size:15px;line-height:1.75}
.say .btn-text{font-size:13px;color:var(--green);font-weight:600;margin-left:6px}
.welcome{padding:8vh 0 0}
.welcome h2{font-size:34px;font-weight:800;letter-spacing:-1px;line-height:1.15;margin:6px 0 14px;max-width:620px}
.welcome p:last-child{font-size:15px;color:var(--ink-3);max-width:560px;line-height:1.75}

/* Agent process map — a pipeline of the steps that actually ran */
.pipe{margin:12px 0 14px;background:var(--canvas);border-radius:var(--r);padding:10px 16px}
.pipe>summary.pipe-h{display:flex;align-items:center;gap:12px;cursor:pointer;list-style:none;min-height:24px}
.pipe>summary.pipe-h::-webkit-details-marker{display:none}
.pipe>summary.pipe-h::before{content:none}
.pipe-h .t{font-size:10px;letter-spacing:1.6px;font-weight:700;color:var(--ink-3);flex-shrink:0}
.pipe-h .t::after{content:" +";color:var(--ink-4)}.pipe[open] .pipe-h .t::after{content:" –"}
.pipe-h .chain{flex:1;min-width:0;font-size:12px;color:var(--ink-2);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pipe[open] .pipe-h .chain{visibility:hidden}
.pipe-h .s{font-size:12px;color:var(--ink-3);display:flex;align-items:center;gap:8px;flex-shrink:0;text-align:right}
.pipe-h .s.live{color:#7a6000}
.pipe-h .s.live::before{content:"";width:7px;height:7px;border-radius:50%;background:var(--yellow-b);flex-shrink:0;animation:adda-pulse 1.4s ease-in-out infinite}
.pipe-h .s.bad{color:var(--red)}
.pipe-steps{list-style:none;display:flex;flex-wrap:wrap;gap:12px 0;margin:12px 0 4px;padding:0}
.ps{position:relative;display:flex;gap:8px;align-items:flex-start;padding-right:30px;min-width:118px;max-width:220px;flex:0 1 auto;animation:adda-in .25s ease-out both}
.ps::after{content:"";position:absolute;right:8px;top:8px;width:14px;height:1px;background:var(--green-m)}
.ps::before{content:"";position:absolute;right:7px;top:5.5px;width:5px;height:5px;border-top:1px solid var(--green-m);border-right:1px solid var(--green-m);transform:rotate(45deg)}
.ps.last::after,.ps.last::before{display:none}
.ps i{flex-shrink:0;width:9px;height:9px;border-radius:50%;background:var(--green);margin-top:4px}
.ps b{display:block;font-size:12px;font-weight:700;line-height:1.45;color:var(--ink)}
.ps small{display:block;font-size:11px;color:var(--ink-3);line-height:1.4;overflow-wrap:anywhere}
.ps[data-stage=you] i{background:var(--ink);box-shadow:inset 0 0 0 2px var(--yellow-b)}
.ps.is-need i{background:var(--yellow-l);border:1.5px solid var(--yellow)}.ps.is-need small{color:#8a6c00}
.ps.is-running i{background:var(--yellow-b);animation:adda-ring 1.6s ease-out infinite}.ps.is-running small{color:#7a6000}
.ps.is-running::after{background:repeating-linear-gradient(90deg,var(--yellow-b) 0 3px,transparent 3px 6px);animation:adda-flow 1s linear infinite;background-size:200% 100%}
.ps.is-fail i{background:var(--red)}.ps.is-fail b,.ps.is-fail small{color:var(--red)}
.ps.is-skip i,.ps.is-wait i{background:var(--white);border:1px solid var(--ink-4)}.ps.is-skip b,.ps.is-wait b{color:var(--ink-4)}
.run-foot{display:flex;gap:6px 18px;flex-wrap:wrap;font-size:11px;color:var(--ink-4);margin-top:8px;border-top:1px solid var(--line);padding-top:8px}
.run-foot b{color:var(--ink-3);font-weight:600}
.reply p{margin-bottom:10px}.reply p:last-child{margin-bottom:0}
.thinking{display:flex;align-items:center;gap:5px;color:var(--ink-3)}
.thinking span{width:6px;height:6px;border-radius:50%;background:var(--green-m);animation:adda-pulse 1.2s ease-in-out infinite}
.thinking span:nth-child(2){animation-delay:.2s}.thinking span:nth-child(3){animation-delay:.4s}
.thinking em{font-style:normal;font-size:13px;margin-left:6px}
.unverified{margin-top:10px;font-size:12px;color:#8a6c00;background:var(--yellow-l);padding:6px 10px;border-radius:var(--r)}
@keyframes adda-in{from{opacity:0;transform:translateY(3px)}to{opacity:1;transform:none}}
@keyframes adda-pulse{50%{opacity:.35}}
@keyframes adda-ring{0%{box-shadow:0 0 0 0 rgba(232,192,0,.55)}100%{box-shadow:0 0 0 7px rgba(232,192,0,0)}}
@keyframes adda-flow{from{background-position:0 0}to{background-position:-200% 0}}

/* draft */
.draft{margin-top:20px}
.draft.old{opacity:.75}
.seg{display:flex;align-items:flex-end;gap:22px;border-bottom:1px solid var(--line);margin-bottom:18px;flex-wrap:wrap}
.seg button{font-size:12px;font-weight:600;color:var(--ink-3);padding:0 0 9px;border:0;border-bottom:2px solid transparent;margin-bottom:-1px;background:none;cursor:pointer}
.seg button[aria-selected=true]{color:var(--ink);border-bottom-color:var(--ink)}
.seg .bn{margin-left:auto;font-size:11px;color:#8a6c00;font-weight:600;padding-bottom:9px}
.var h3{font-size:22px;font-weight:800;letter-spacing:-.5px;line-height:1.3;margin-bottom:12px;overflow-wrap:anywhere}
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
.brief{margin-top:16px;border-top:2px solid var(--ink);padding-top:18px}
.brief .date{font-size:30px;font-weight:800;letter-spacing:-.8px;line-height:1.1;margin-bottom:18px}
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
.tool{border-top:2px solid var(--ink);padding-top:16px;margin:0 0 38px;scroll-margin-top:12px}
.tool-h{display:flex;align-items:baseline;gap:12px;margin-bottom:16px;flex-wrap:wrap}
.tool-h .label{margin:0}.tool-h h2{flex:1;font-size:20px;font-weight:800;letter-spacing:-.4px}
.tool-body .card{background:var(--white)}
.tool-body{background:var(--canvas);border-radius:var(--r);padding:20px}

/* composer */
.dock{padding:0 40px 18px;background:var(--white)}
.quick{max-width:800px;margin:0 auto 10px;display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;padding-top:10px}
.quick::-webkit-scrollbar{display:none}
.quick button{flex-shrink:0;font-size:12px;color:var(--ink-2);border:1px solid var(--line);border-radius:20px;padding:5px 13px;background:var(--white);cursor:pointer;transition:border-color .12s}
.quick button:hover{border-color:var(--ink)}
.quick .n{background:var(--ink);color:var(--yellow-b);border-radius:10px;font-size:10px;font-weight:700;padding:0 6px;margin-left:5px}
.box{max-width:800px;margin:0 auto;border:1px solid var(--ink);border-radius:var(--r);background:var(--white)}
.box textarea{display:block;width:100%;border:0;resize:none;font-size:15px;padding:14px 16px 4px;outline:none;line-height:1.6;min-height:52px;max-height:200px;background:none}
.box textarea::placeholder{color:var(--ink-4)}
.bar{display:flex;align-items:center;gap:12px;padding:6px 10px 10px 16px}
.bar #attach{font-size:12px;color:var(--ink-3);background:none;border:0;cursor:pointer;padding:0}.bar #attach:hover{color:var(--ink)}
.out{display:flex;gap:4px;margin-left:auto}
.out button{font-size:11px;font-weight:600;padding:3px 9px;border-radius:2px;color:var(--ink-3);border:1px solid var(--line);background:var(--white);cursor:pointer}
.out button[aria-pressed=true]{background:var(--green-l);color:var(--green);border-color:var(--green-l)}
.send{width:34px;height:34px;border-radius:var(--r);background:var(--ink);color:var(--yellow-b);font-size:16px;font-weight:800;border:0;cursor:pointer}
.send:disabled{opacity:.45}
.hint{max-width:800px;margin:8px auto 0;font-size:11px;color:var(--ink-4)}

@media(max-width:860px){
  .shell{grid-template-columns:1fr}
  .rail{position:fixed;inset:0 auto 0 0;width:min(86vw,300px);z-index:40;transform:translateX(-102%);transition:transform .2s ease;box-shadow:0 0 0 100vmax rgba(26,51,32,0)}
  body.rail-open .rail{transform:none;box-shadow:0 0 0 100vmax rgba(26,51,32,.28)}
  .rail-toggle{display:block}
  .top{padding:10px 16px;gap:10px}.top h1{font-size:14px}
  .thread{padding:22px 18px}.dock{padding:0 12px 12px}
  .quick{margin-left:-12px;margin-right:-12px;padding-left:12px;padding-right:12px}
  .hint{display:none}
  .msg.user p{max-width:86%}
  .welcome h2{font-size:28px}
  .pipe-steps{flex-direction:column;gap:0}
  .ps{max-width:none;padding:0 0 12px 0}
  .ps::after{right:auto;left:4px;top:15px;bottom:2px;width:1px;height:auto}
  .ps::before{display:none}
  .pipe-h .chain{display:none}
  .nums{grid-template-columns:1fr 1fr}
  .brief .date{font-size:26px}.var h3{font-size:20px}
  .tool-body{padding:14px}
}
`;
