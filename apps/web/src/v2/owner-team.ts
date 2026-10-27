/** Store management (owner): staff accounts and their roles, password resets, enable/disable, the owner's own
 * password, and the till / external registers. Each role is a fixed set of permissions shown next to it.
 * Serialized with Function#toString — self-contained, no imports. */
export function ownerTeam(K: any): void {
  const { esc, t, api, scoped, toast, state } = K;
  const O = K.o;
  /** What each role can do, in plain words (mirrors packages/domain/src/auth.ts). */
  const ROLE_CAN: Record<string, string[]> = {
    OWNER: ['chat', 'dashboard', 'approve', 'till', 'team', 'settings'],
    STORE_MANAGER: ['chat', 'dashboard', 'drafts', 'till', 'menu'],
    GROWTH_MANAGER: ['chat', 'dashboard', 'drafts', 'approve', 'members', 'till', 'menu'],
    CASHIER: ['till'],
    LOCAL_REVIEWER: ['review'],
    ANALYST: ['chat', 'dashboard']
  };
  const can = (role: string) => (ROLE_CAN[role] || []).map(c => `<span class="tag">${esc(t('team.can.' + c))}</span>`).join('');
  const roleName = (r: string) => t('role.' + r);

  function staffRow(x: any, roles: string[]) {
    const locked = x.is_self || x.role === 'OWNER';
    return `<div class="row staff${x.status === 'disabled' ? ' is-off' : ''}" data-user="${esc(x.user_id)}"><div class="who-col"><p class="row-title">${esc(x.display_name)}${x.is_self ? ` <span class="tag">${esc(t('team.you'))}</span>` : ''}</p><p class="row-meta"><span>${esc(x.email)}</span><span>${esc(x.last_sign_in ? t('team.lastIn', { ago: K.ago(x.last_sign_in) }) : t('team.neverIn'))}</span></p><p class="caps">${can(x.role)}</p></div>
<div class="staff-acts">${locked ? `<span class="pill pill-ok">${esc(roleName(x.role))}</span>` : `<label class="sr" for="role-${esc(x.user_id)}">${esc(t('team.role'))}</label><select id="role-${esc(x.user_id)}" data-role-of="${esc(x.user_id)}">${roles.map(r => `<option value="${r}" ${r === x.role ? 'selected' : ''}>${esc(roleName(r))}</option>`).join('')}</select>`}
${locked ? '' : `<button class="btn btn-ghost btn-sm" type="button" data-action="team-reset" data-id="${esc(x.user_id)}">${esc(t('team.reset'))}</button><button class="btn btn-text btn-sm" type="button" data-action="team-status" data-id="${esc(x.user_id)}" data-to="${x.status === 'active' ? 'disabled' : 'active'}">${esc(t(x.status === 'active' ? 'team.disable' : 'team.enable'))}</button>`}
${x.status === 'disabled' ? `<span class="pill pill-idle">${esc(t('team.disabled'))}</span>` : ''}</div></div>`;
  }

  O.pages.team = async (token: number) => {
    O.title(t('nav.ws.team'));
    const [team, data, audit] = await Promise.all([api('/api/team'), api(scoped('/api/pos/connections')).catch(() => null), api(scoped('/api/audit' + (O.auditFilter === 'agent' ? '?filter=agent' : ''))).catch(() => null)]);
    if (token !== O.epoch) return;
    const roles: string[] = team.roles;
    O.view(`<section class="card"><div class="card-head"><p class="card-title">${esc(t('team.staff', { n: team.items.length }))}</p></div><p class="muted">${esc(t('team.hint'))}</p>
${team.items.map((x: any) => staffRow(x, roles)).join('')}</section>
<section class="card"><p class="card-title">${esc(t('team.add'))}</p><form id="team-add"><div class="fld-row"><label class="fld"><span>${esc(t('team.name'))}</span><input name="display_name" required maxlength="60"></label><label class="fld"><span>${esc(t('team.email'))}</span><input name="email" type="email" required maxlength="254" autocomplete="off"></label></div>
<div class="fld-row"><label class="fld"><span>${esc(t('team.role'))}</span><select name="role">${roles.map(r => `<option value="${r}" ${r === 'CASHIER' ? 'selected' : ''}>${esc(roleName(r))}</option>`).join('')}</select></label><label class="fld"><span>${esc(t('team.initialPassword'))}</span><input name="password" type="text" required minlength="10" maxlength="200" autocomplete="new-password" value="${esc(suggest())}"></label></div>
<p class="muted">${esc(t('team.passwordRule'))}</p><button class="btn btn-primary">${esc(t('team.addBtn'))}</button></form></section>
<details class="card"><summary class="card-title">${esc(t('team.roles'))}</summary>${['OWNER', ...roles].map(r => `<div class="row"><div><p class="row-title">${esc(roleName(r))}</p><p class="caps">${can(r)}</p></div></div>`).join('')}</details>
<section class="card"><p class="card-title">${esc(t('team.myPassword'))}</p><form id="team-me" class="fld-row"><label class="fld"><span>${esc(t('team.current'))}</span><input name="current_password" type="password" required autocomplete="current-password"></label><label class="fld"><span>${esc(t('team.new'))}</span><input name="new_password" type="password" required minlength="10" autocomplete="new-password"></label><div class="fld"><span>&nbsp;</span><button class="btn btn-ghost">${esc(t('team.change'))}</button></div></form></section>
${audit ? O.auditHtml(audit.items, O.auditFilter || 'all') : ''}
<h3 class="sub">${esc(t('team.tills'))}</h3>${data ? O.tillHtml(data) : ''}`);
  };

  /** A readable random starting password; the owner hands it over and the person changes it. */
  function suggest() {
    const words = 'tea mint lime milk mango honey jade amber cloud river'.split(' ');
    const b = crypto.getRandomValues(new Uint8Array(6));
    return `${words[b[0] % 10]}-${words[b[1] % 10]}-${1000 + ((b[2] << 8 | b[3]) % 9000)}-${words[b[4] % 10]}`;
  }

  O.submit['team-add'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/team', 'POST', { display_name: val('display_name'), email: val('email'), role: val('role'), password: val('password') });
    state.dirty = false; await O.route(); toast(t('team.added'));
  };
  O.submit['team-me'] = async (form: HTMLFormElement) => {
    const { val } = K.form(form);
    await api('/api/team/me/password', 'POST', { current_password: val('current_password'), new_password: val('new_password') });
    state.dirty = false; form.reset(); toast(t('team.changed'));
  };
  O.click['team-reset'] = async (b: HTMLElement) => {
    const password = prompt(t('team.resetPrompt'), suggest());
    if (!password) return;
    await api('/api/team/' + encodeURIComponent(b.dataset.id!) + '/password', 'POST', { password });
    toast(t('team.resetDone'));
  };
  O.click['team-status'] = async (b: HTMLElement) => {
    if (b.dataset.to === 'disabled' && !confirm(t('team.disableConfirm'))) return;
    await api('/api/team/' + encodeURIComponent(b.dataset.id!) + '/status', 'POST', { status: b.dataset.to });
    await O.route();
  };
  O.change.teamRole = async (select: HTMLSelectElement) => {
    await K.run(async () => {
      await api('/api/team/' + encodeURIComponent(select.dataset.roleOf!) + '/role', 'POST', { role: select.value });
      await O.route(); toast(t('team.roleDone'));
    });
  };
}
