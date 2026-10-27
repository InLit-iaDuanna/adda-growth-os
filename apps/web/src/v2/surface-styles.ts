/** Single-column surfaces from the v4 draft: cashier desk, language review, consumer H5. */

const surfaceTop = `
.surface-top{display:flex;justify-content:space-between;align-items:center;gap:16px;padding:18px 24px;border-bottom:1px solid var(--line);background:var(--white)}
.surface-top a.brand{font-size:18px;font-weight:800;letter-spacing:-.8px;color:var(--green)}
.surface-top .r{display:flex;align-items:center;gap:14px;flex-wrap:wrap;justify-content:flex-end;font-size:12px;color:var(--ink-3)}
.surface-top select{border:0;background:none;font-size:12px;color:var(--ink-3);cursor:pointer;max-width:200px}
.page-title{font-size:26px;font-weight:700;letter-spacing:-1px;margin-bottom:4px}
.page-sub{font-size:12px;color:var(--ink-4);letter-spacing:.3px;margin-bottom:32px}
`;

export const staffCss = surfaceTop + `
body{background:var(--canvas)}
.till-top{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px}
.till-top>div{background:var(--white);border:1px solid var(--line);border-radius:var(--r-lg);padding:12px 16px}
.till-top small{display:block;font-size:11.5px;color:var(--ink-3)}.till-top b{font-family:var(--serif);font-size:26px;font-weight:600}
.menu-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:10px;margin:0 0 14px}
.menu-grid .item{position:relative;text-align:left;border:1px solid var(--line);background:var(--white);border-radius:var(--r-lg);padding:14px 14px 12px;min-height:88px;cursor:pointer;display:flex;flex-direction:column;justify-content:space-between;gap:6px;transition:border-color .1s,transform .1s,box-shadow .1s;box-shadow:var(--shadow-1)}
.menu-grid .item:hover{border-color:var(--line-2);box-shadow:var(--shadow-2)}.menu-grid .item:active{transform:scale(.98)}
.menu-grid .item span{font-size:14.5px;font-weight:600;line-height:1.35}.menu-grid .item b{font-size:13px;color:var(--green)}
.menu-grid .item i{position:absolute;top:8px;right:8px;font-style:normal;background:var(--clay);color:var(--white);font-size:11px;font-weight:800;border-radius:10px;padding:1px 7px}
.side-h{display:flex;align-items:center;gap:8px;font-size:12px;font-weight:700;color:var(--ink-3);margin:0 0 8px;letter-spacing:.3px}
.side-h span{background:var(--clay);color:var(--white);border-radius:10px;font-size:10.5px;padding:0 7px}.side-h span:empty{display:none}
.current,.queue{margin-bottom:16px}
.cart{background:var(--white);border:1px solid var(--line-2);border-radius:var(--r-lg);padding:14px;box-shadow:var(--shadow-1)}
.cart ul{list-style:none;margin:0 0 10px;padding:0}
.cart li{display:grid;grid-template-columns:1fr auto auto;gap:12px;align-items:center;padding:7px 0;border-bottom:1px solid var(--line);font-size:14px}
.cart .qty{display:flex;align-items:center;gap:8px}.cart .qty button{width:30px;height:30px;border:1px solid var(--line);background:var(--white);border-radius:50%;font-size:16px;cursor:pointer}
.pay{display:grid;grid-template-columns:1fr auto;gap:12px;align-items:end}
.pay .fld{margin:0}
.pay-btn{display:flex;gap:14px;align-items:center;font-size:15px;padding:13px 18px;border-radius:12px}.pay-btn b{font-size:17px}
.queue ol{list-style:none;padding:0;display:flex;flex-direction:column;gap:8px}
.q{background:var(--white);border:1px solid var(--line);border-radius:var(--r-lg);padding:12px 14px}
.q.is-pending{border-color:#e9cf86;box-shadow:0 0 0 2px var(--yellow-l)}
.q-h{display:flex;align-items:center;gap:8px}.q-code{font-family:var(--serif);font-size:20px;font-weight:600}.q-t{margin-left:auto;font-size:12px;color:var(--ink-4)}
.q-items{font-size:13.5px;margin:4px 0 2px}.q-meta{font-size:12px;color:var(--ink-3)}
.q-a{display:flex;align-items:center;gap:8px;margin-top:8px}.q-a b{margin-right:auto}
.pos{display:flex;flex-direction:column}.pos-main,.pos-side{display:contents}
.pos .till-top{order:1}.pos .menu-grid,.pos>.pos-main>.notice{order:2}.pos .current{order:3}.pos .queue{order:4}.pos .recent{order:5}
.q-empty{font-size:12.5px;background:var(--white);border:1px dashed var(--line-2);border-radius:var(--r-lg);padding:12px 14px}
@media(max-width:640px){.pay{grid-template-columns:1fr}.pay-btn{justify-content:space-between}.menu-grid{grid-template-columns:1fr 1fr}}
/* Counter terminal: a wide screen in landscape becomes a two-pane POS. */
@media(min-width:1000px){
  .desk{max-width:1440px!important;padding:20px 28px 40px!important}
  .desk .page-title,.desk .page-sub{display:none}
  .pos{display:grid;grid-template-columns:minmax(0,1fr) 400px;gap:24px;align-items:start}
  .pos-main{display:block}
  .pos-side{display:flex;position:sticky;top:16px;max-height:calc(100dvh - 32px);overflow:auto;display:flex;flex-direction:column}
  .pos-side .current{order:-1}.pos-side .queue{order:0}
  .menu-grid{grid-template-columns:repeat(auto-fill,minmax(170px,1fr));gap:12px}
  .menu-grid .item{min-height:110px;padding:16px}
  .menu-grid .item span{font-size:16px}
  .pay{grid-template-columns:1fr}.pay-btn{justify-content:space-between;padding:16px 20px;font-size:16px}
}
.desk{max-width:560px;margin:0 auto;padding:40px 20px 64px}
.upload{display:block;border:1px dashed var(--line);border-radius:var(--r);padding:22px;text-align:center;cursor:pointer;color:var(--ink-4);font-size:13px;background:var(--white);transition:border-color .1s,color .1s}
.upload:hover{border-color:var(--ink);color:var(--ink)}
.upload input{display:block;margin:10px auto 0;font-size:12px}
.result{margin-top:14px}
`;

export const reviewCss = surfaceTop + `
body{background:var(--canvas)}
.review{max-width:760px;margin:0 auto;padding:40px 20px 64px}
.ri{background:var(--white);border:1px solid var(--line);border-radius:var(--r);margin-bottom:12px;overflow:hidden}
.ri-h{padding:16px 20px;border-bottom:1px solid var(--line);display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.ri-h b{display:block;font-size:14px;font-weight:600}
.ri-h small{display:block;font-size:11px;color:var(--ink-4);margin-top:3px}
`;

export const consumerCss = `
body{background:var(--canvas)}
.cons{max-width:440px;margin:0 auto;background:var(--white);min-height:100vh}
.hero{background:var(--green);padding:40px 28px 36px;position:relative;overflow:hidden;color:var(--white)}
.hero::before{content:'';position:absolute;right:-40px;top:-40px;width:200px;height:200px;border-radius:50%;background:rgba(255,255,255,.05)}
.hero::after{content:'';position:absolute;right:24px;bottom:-60px;width:140px;height:140px;border-radius:50%;background:rgba(232,192,0,.1)}
.hero-top{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;position:relative;z-index:1}
.hero-brand b{display:block;font-size:44px;font-weight:900;letter-spacing:-2px;line-height:1}
.hero-brand small{display:block;font-size:10px;color:rgba(255,255,255,.5);letter-spacing:2.5px;text-transform:uppercase;margin-top:8px}
.hero .lang-switch{position:relative;z-index:1;background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.22)}
.hero .lang-switch button{color:rgba(255,255,255,.78)}
.hero .lang-switch button[aria-pressed=true]{background:var(--white);color:var(--green)}
.hero h1{font-size:24px;font-weight:700;line-height:1.3;letter-spacing:-.5px;margin-top:26px;position:relative;z-index:1;overflow-wrap:anywhere}
.hero h1 em{font-style:normal;color:var(--yellow-b)}
.hero p{font-size:13px;color:rgba(255,255,255,.72);margin-top:10px;line-height:1.7;position:relative;z-index:1}
.source{display:inline-flex;align-items:center;gap:6px;margin-top:18px;background:rgba(255,255,255,.1);color:rgba(255,255,255,.75);font-size:11px;letter-spacing:.4px;padding:5px 12px;border-radius:20px;position:relative;z-index:1}
.endorse{font-size:10px;color:rgba(255,255,255,.4);margin-top:14px;letter-spacing:.4px;position:relative;z-index:1}
.cons-b{padding:26px 24px 48px}
.offer{background:var(--green-l);border-radius:var(--r);padding:22px;margin-bottom:24px}
.offer .label{color:var(--green-m);margin-bottom:8px}
.offer h2{font-size:20px;font-weight:800;letter-spacing:-.5px;color:var(--green);margin-bottom:6px}
.offer p{font-size:13px;color:var(--ink-2);line-height:1.55}
.offer .btn{margin-top:16px}
.copy{border-top:1px solid var(--line);padding:18px 0}
.copy h3{font-size:15px;font-weight:700;margin-bottom:6px}
.cons-b h2.sect{font-size:16px;font-weight:700;letter-spacing:-.4px;margin:6px 0 18px}
.consent{background:var(--canvas);border-radius:var(--r);padding:12px 14px;font-size:12px;color:var(--ink-3);line-height:1.6;margin-bottom:12px}
.coupon{border:1px dashed var(--green-m);border-radius:var(--r);padding:20px;text-align:center;margin:18px 0}
.coupon b{display:block;font-family:var(--mono);font-size:17px;letter-spacing:1px;line-height:1.5;color:var(--green);margin:8px 0;overflow-wrap:anywhere;word-break:break-all}
.foot{font-size:11px;color:var(--ink-4);padding:24px 0 0;border-top:1px solid var(--line);margin-top:28px;line-height:1.7}
.foot button{font-size:11px}
`;
