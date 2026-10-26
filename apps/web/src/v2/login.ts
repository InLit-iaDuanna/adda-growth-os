/** Shared sign-in screen for the owner, cashier and review surfaces: brand panel + form. */
export const loginCss = `
.login{display:grid;grid-template-columns:minmax(0,1.05fr) minmax(0,1fr);min-height:100vh;background:var(--white)}
.login-brand{position:relative;overflow:hidden;background:var(--green);color:var(--white);padding:56px 64px;display:flex;flex-direction:column;justify-content:space-between}
.login-brand::before,.login-brand::after,.login-leaf{content:'';position:absolute;border-radius:0 100% 0 100%;pointer-events:none}
.login-brand::before{width:420px;height:420px;right:-140px;top:-120px;background:rgba(232,192,0,.16);transform:rotate(8deg)}
.login-brand::after{width:300px;height:300px;right:90px;bottom:-150px;background:rgba(90,181,42,.22);transform:rotate(-20deg)}
.login-leaf{width:120px;height:120px;left:-36px;bottom:140px;background:rgba(232,192,0,.22);transform:rotate(40deg)}
.login-mark{position:relative;z-index:1;font-size:15px;font-weight:800;letter-spacing:-.4px}
.login-mark small{display:block;font-size:10px;font-weight:500;letter-spacing:2.5px;text-transform:uppercase;color:rgba(255,255,255,.5);margin-top:4px}
.login-hero{position:relative;z-index:1}
.login-hero b{display:block;font-size:clamp(64px,8vw,104px);font-weight:900;letter-spacing:-4px;line-height:.95}
.login-hero p{font-size:clamp(22px,2.2vw,30px);font-weight:700;letter-spacing:-.6px;line-height:1.25;margin-top:22px}
.login-hero em{font-style:normal;color:var(--yellow-b)}
.login-foot{position:relative;z-index:1;font-size:11px;color:rgba(255,255,255,.45);letter-spacing:.4px}
.login-side{display:flex;flex-direction:column;padding:28px 40px}
.login-side .lang-switch{align-self:flex-end}
.login-form{width:100%;max-width:360px;margin:auto}
.login-form h1{font-size:26px;font-weight:700;letter-spacing:-.8px;margin-bottom:6px}
.login-form>p{font-size:13px;color:var(--ink-3);margin-bottom:32px}
.login-form .btn-block{margin-top:6px}
.login-form .btn-ghost{margin-top:10px}
.login-form .notice{margin-top:18px}
@media(max-width:860px){
  .login{grid-template-columns:1fr;min-height:100vh}
  .login-brand{padding:28px 24px 30px;min-height:0}
  .login-hero b{font-size:56px;letter-spacing:-2.5px}.login-hero p{font-size:20px;margin-top:12px}
  .login-foot,.login-leaf{display:none}.login-mark{margin-bottom:22px}
  .login-side{padding:18px 24px 40px}.login-form{margin:24px auto 0}
}
`;

/** `surfaceKey` names the dictionary entry used as the form heading (e.g. owner.title). */
export function loginHtml(surfaceKey: string, langSwitchHtml: string): string {
  return `<section id="signin" class="login" hidden>
<div class="login-brand"><span class="login-leaf"></span><p class="login-mark">ADDA<small data-i18n="shell.tagline"></small></p>
<div class="login-hero"><b>ADDA</b><p>Good Drinks,<br><em>Better Adda</em> ♡</p></div><p class="login-foot">SUIWU 随物旗下品牌</p></div>
<div class="login-side">${langSwitchHtml}<form id="signin-form" class="login-form"><h1 data-i18n="${surfaceKey}"></h1><p data-i18n="login.hint"></p>
<p id="onboarding" class="notice" data-i18n="shell.emptyProd" hidden></p>
<label class="fld"><span data-i18n="login.email"></span><input name="email" type="email" autocomplete="username" required></label>
<label class="fld"><span data-i18n="login.password"></span><input name="password" type="password" autocomplete="current-password" required></label>
<button class="btn btn-primary btn-block" data-i18n="login.submit"></button><button id="demo-login" type="button" class="btn btn-ghost btn-block" data-i18n="login.demo" hidden></button>
<p id="signin-error" class="notice notice-err" role="alert"></p></form></div></section>`;
}
