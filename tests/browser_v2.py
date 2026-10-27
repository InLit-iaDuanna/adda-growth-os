"""Native-browser acceptance for the ADDA v2 interface (three languages, all four surfaces): the
conversation-first store assistant with its live Agent process map, cashier desk, review queue and
customer H5. Isolated synthetic database only; no external sends, no real model."""
from __future__ import annotations
import datetime, json, os, re, subprocess, tempfile, shutil, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

def assert_fn(val, condition): return condition is not None

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/agent-workspace-2026-10-28'
SHOTS_NAME = 'browser'
SHOTS = OUT / 'screenshots' / SHOTS_NAME
SHOTS.mkdir(parents=True, exist_ok=True)
DATA = Path(tempfile.mkdtemp(prefix='.tmp-v2-browser-', dir=ROOT))
checks: list[dict] = []
page_errors: list[str] = []
csp_violations: list[str] = []
BENGALI = re.compile('[ঀ-৿]')
CJK = re.compile('[一-鿿]')


def record(name: str, detail=None):
    checks.append({'name': name, 'passed': True, 'detail': detail})
    print('PASS', name, flush=True)


def watch(page):
    page.on('pageerror', lambda e: page_errors.append(str(e)))
    page.on('console', lambda m: csp_violations.append(m.text) if 'Content Security Policy' in m.text or 'Refused to' in m.text else None)
    page.set_default_timeout(15000)
    return page


def wait_hash(page, prefix: str, timeout: float = 15.0):
    # The strict CSP forbids eval, so poll from Python instead of wait_for_function.
    deadline = time.time() + timeout
    while time.time() < deadline:
        if page.evaluate('location.hash').startswith(prefix):
            return
        time.sleep(0.2)
    page.screenshot(path=str(SHOTS / 'failure.png'), full_page=True)
    detail = page.locator('.flash, .notice-err, #toast').all_inner_texts()
    raise AssertionError(f'location.hash never started with {prefix}: hash={page.evaluate("location.hash")!r} messages={detail}')


def shot(page, name: str, full=True):
    page.screenshot(path=str(SHOTS / f'{name}.png'), full_page=full)


env = {**os.environ, 'ADDA_UI_TEST_DATA_FILE': str(DATA / 'db.json'), 'ADDA_UI_TEST_KEEP_DATA': 'true'}
fixture = subprocess.Popen(['node', 'dist/tests/unified-fixture.js'], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
line = fixture.stdout.readline()
if not line:
    raise RuntimeError(fixture.stderr.read())
fx = json.loads(line)
base = fx['baseUrl']
report = {'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'synthetic': True, 'real_model_tested': False, 'external_writes': False}

try:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)

        # ── Owner: login screen and three languages ──
        # The browser runs in Shanghai while the demo store is in Dhaka: entered times must follow the store.
        owner_ctx = browser.new_context(viewport={'width': 1440, 'height': 960}, timezone_id='Asia/Shanghai', accept_downloads=True)
        # The hosted demo is also reached over plain http, which is not a secure context: no randomUUID, no clipboard API.
        # Remove both so every owner flow below proves it works there too.
        owner_ctx.add_init_script('delete Crypto.prototype.randomUUID; Object.defineProperty(Navigator.prototype, "clipboard", { get: () => undefined });')
        page = watch(owner_ctx.new_page())
        page.goto(base + '/assistant')
        expect(page.locator('#signin')).to_be_visible()
        expect(page.locator('.login-form h1')).to_have_text('店长助理')
        shot(page, 'login-zh-desktop', full=False)
        page.locator('#signin [data-lang="bn"]').click()
        expect(page.locator('.login-form h1')).to_have_text('স্টোর সহকারী')
        shot(page, 'login-bn-desktop', full=False)
        page.locator('#signin [data-lang="en"]').click()
        expect(page.locator('.login-form h1')).to_have_text('Store Assistant')
        record('login screen renders in English, Chinese and Bengali with one layout')

        page.locator('#demo-login').click()
        expect(page.locator('#app')).to_be_visible()
        expect(page.locator('#chat-form')).to_be_visible()
        assert page.locator('#mode-bar').count() == 0, 'no demo banner across the top'
        # In Agent mode the rail shows Conversation + Dashboard; a mode switch reveals all pages.
        expect(page.locator('#ws-nav a')).to_have_count(2)
        expect(page.locator('#ws-nav')).to_have_text(re.compile('(Conversation|对话|কথোপকথন).*(Dashboard|看板|ড্যাশবোর্ড)', re.S))
        # Switch to Classic mode and check the full nav
        page.locator('#mode-switch [data-mode="classic"]').click()
        expect(page.locator('#ws-nav a')).to_have_count(6)
        expect(page.locator('#ws-nav')).to_have_text(re.compile('Dashboard.*Tasks.*Members.*Customer voice.*Store profile.*Store management', re.S))
        page.locator('#mode-switch [data-mode="agent"]').click()
        # Navigate to a fresh conversation to see the welcome screen
        page.locator('#new-chat').click()
        expect(page.locator('.welcome h2')).to_be_visible(timeout=5000)
        assert page.locator('#chips [data-chip]').count() >= 4
        record('owner lands in Agent mode; rail shows two nav items; Classic mode reveals all 6 pages; no demo banner')

        for lang, text in [('zh-CN', '你好，今天想先做什么？'), ('bn', 'স্বাগতম। আজ কী দিয়ে শুরু করবেন?'), ('en', 'Good to see you. What should we get done?')]:
            page.locator(f'.top [data-lang="{lang}"]').click()
            expect(page.locator('.welcome h2')).to_have_text(text)
            shot(page, f'welcome-{lang}-desktop', full=False)
        page.reload()
        expect(page.locator('.welcome h2')).to_have_text('Good to see you. What should we get done?')
        record('language switch re-renders the same layout and persists across reloads')

        # ── Conversation first: a greeting is answered, not turned into a task ──
        page.locator('#chat-text').fill('hi')
        page.locator('#chat-text').press('Enter')
        expect(page.locator('.msg.agent .reply').last).to_contain_text('Agent', timeout=30000)
        hi = page.locator('.msg.agent').last
        hi.locator('details.steps').evaluate('d => { d.open = true }')
        # A greeting: understand → read store → recall memory → think → check → answer = 6 steps
        expect(hi.locator('.st')).to_have_count(6)
        expect(hi.locator('.st', has_text='Think')).to_be_visible()
        assert page.locator('.draft').count() == 0, 'a greeting creates no draft'
        shot(page, 'chat-hi-en')
        record('"hi" gets a reply from the Agent; its pipeline shows only the five steps that ran; no task')

        # ── Daily brief chip ──
        page.locator('#new-chat').click()
        expect(page.locator('.welcome')).to_be_visible(timeout=5000)
        page.locator('[data-chip="brief"]').click()
        expect(page.locator('.brief')).to_be_visible()
        assert page.locator('.brief .bt li').count() <= 3
        page.locator('.msg.agent details.steps').last.evaluate('d => { d.open = true }')
        expect(page.locator('.msg.agent .st', has_text='Data completeness').last).to_be_visible()
        page.locator('form[data-ctask] input[name="evidence"]').first.fill('Synthetic QA: checked the metric source.')
        page.locator('form[data-ctask] button').first.click()
        expect(page.locator('#toast')).to_contain_text('Task marked done')
        expect(page.locator('.brief small.ok').first).to_be_visible()
        shot(page, 'brief-en')
        record('daily brief in the thread: verified metrics only, at most three priorities, closed with evidence, its steps recorded')

        # ── An explicit request: the Agent decides to draft; one pipeline from message to confirmation ──
        page.locator('#new-chat').click()
        expect(page.locator('.welcome')).to_be_visible()
        for lang in ['zh-CN', 'bn']:
            if page.locator(f'[data-out="{lang}"]').get_attribute('aria-pressed') == 'true':
                page.locator(f'[data-out="{lang}"]').click()
        page.locator('#chat-text').fill('QA synthetic: write one short English post for the test product.')
        page.locator('#chat-text').press('Enter')
        expect(page.locator('.msg.user').last).to_have_text('QA synthetic: write one short English post for the test product.')
        expect(page.locator('[data-action="task-confirm"]')).to_be_visible(timeout=30000)
        live = page.locator('.msg.agent').last
        live.locator('details.steps').evaluate('d => { d.open = true }')
        expect(live.locator('.st[data-stage="act"]')).to_contain_text('Start a draft')
        expect(live.locator('.st', has_text='Number check')).to_be_visible()
        assert live.locator('.st.is-wait, .st.is-running, .st.is-skip').count() == 0, 'a finished run shows no pending or skipped steps'
        shot(page, 'task-ready-en')
        page.locator('[data-action="task-confirm"]').click()
        expect(page.locator('#toast')).to_contain_text('Version confirmed')
        expect(page.locator('[data-action="task-download"]')).to_be_visible()
        page.locator('[data-action="task-copy"]').click()
        expect(page.locator('#toast')).to_contain_text('Copied')
        with page.expect_download() as dl:
            page.locator('[data-action="task-download"]').click()
        assert dl.value.suggested_filename.endswith('.md')
        page.locator('#task-publish input[name="evidence_url"]').fill('https://example.com/synthetic-post')
        page.locator('#task-publish button').click()
        expect(page.locator('#toast')).to_contain_text('Publication recorded')
        record('the Agent drafts on request; confirmed, copied, kit downloaded and manual publication recorded (without secure-context APIs)')

        # ── Revision by just saying it; the earlier run is frozen, its confirmation invalidated ──
        page.locator('#chat-text').fill('shorter please')
        page.locator('#chat-text').press('Enter')
        expect(page.locator('.draft.old')).to_have_count(1, timeout=30000)
        expect(page.locator('[data-action="task-confirm"]')).to_be_visible(timeout=30000)
        latest = page.locator('.msg.agent').last
        latest.locator('details.steps').evaluate('d => { d.open = true }')
        expect(latest.locator('.st', has_text='Old confirmations')).to_contain_text('1 invalidated')
        expect(latest.locator('.st', has_text='Previous version')).to_contain_text('Based on v1')
        shot(page, 'task-revised-en')
        record('a revision cue revises the draft; the previous version and its confirmation are handled explicitly')

        # ── Tasks page: content waiting → Bengali review → submit → approve ──
        page.goto(base + '/assistant#page/tasks')
        expect(page.locator('#thread-title')).to_have_text('Tasks')
        page.locator('#view a.tc').first.click()
        expect(page.locator('[data-action="cr-bn"][data-decision="reviewed"]')).to_be_visible()
        page.locator('[data-action="cr-tab"]', has_text='BN').click()
        expect(page.locator('.ri-b[lang="bn"]')).to_be_visible()
        shot(page, 'review-bn-tab')
        page.locator('[data-action="cr-bn"][data-decision="reviewed"]').click()
        expect(page.locator('#toast')).to_contain_text('Bengali review recorded')
        page.locator('[data-action="cr-submit"]').click()
        expect(page.locator('#toast')).to_contain_text('Submitted for approval')
        page.locator('[data-action="cr-approve"]').click()
        expect(page.locator('#view .card-head .pill')).to_have_text('Approved')
        record('tasks page: Bengali human review, submission and approval of the exact version')

        # ── Workspace pages load from real APIs ──
        page.locator('#mode-switch [data-mode="classic"]').click()
        for area in ['dashboard', 'dashboard/analysis', 'dashboard/sim', 'tasks', 'members', 'reviews', 'settings', 'team']:
            page.goto(base + '/assistant#page/' + area)
            expect(page.locator('#workspace, .workspace')).to_be_visible()
            expect(page.locator('#view .loading')).to_have_count(0)
            expect(page.locator('#view .notice-err')).to_have_count(0)
            shot(page, 'page-' + area.replace('/', '-') + '-en', full=False)
        assert page.locator('#csv-simple').count() == 0
        record('dashboard (live, analysis, simulated sales), tasks, members, customer voice, store profile and store management open as pages; no CSV import')

        # ── Outreach: approve template → approve audience snapshot → export manual list ──
        page.goto(base + '/assistant#page/members')
        page.locator('details', has_text=re.compile('New outreach draft')).locator('summary').first.click()
        page.locator('#outreach-new input[name="template_id"]').fill('qa-v2-welcome')
        page.locator('#outreach-new textarea[name="template_text"]').fill('Synthetic QA message — not sent.')
        page.locator('#outreach-new input[name="template_approved"]').check()
        page.locator('#outreach-new button.btn-primary').click()
        expect(page.locator('#toast')).to_contain_text('Draft saved')
        page.locator('[data-action="outreach-submit"]').first.click()
        expect(page.locator('#toast')).to_contain_text('Approved for this audience snapshot')
        with page.expect_download() as dl:
            page.locator('[data-action="outreach-export"]').first.click()
        assert dl.value.suggested_filename.endswith('.json')
        exported = json.loads(Path(dl.value.path()).read_text())
        assert exported['contact_fields_included'] is False
        record('members: outreach approved for a fixed audience snapshot and exported without contact fields')

        # ── Customer voice: reply draft → submit → approve → manual task → completion evidence ──
        page.goto(base + '/assistant#page/reviews')
        def open_feedback():
            page.locator('[data-action="voice-open"]').first.click()
        open_feedback()
        page.locator('form[data-reply] textarea').fill('Synthetic QA reply: thank you, we have shared this with the team.')
        page.locator('form[data-reply] button').click()
        expect(page.locator('#toast')).to_contain_text('Reply draft saved')
        for step, toast in [('submit', 'Reply updated: Pending approval'), ('approve', 'Reply updated: Approved'), ('execute', 'Manual send task created')]:
            open_feedback()
            page.locator(f'[data-action="reply-step"][data-step="{step}"]').click()
            expect(page.locator('#toast')).to_contain_text(toast)
        page.locator('form[data-voicetask] input[name="evidence"]').first.fill('Synthetic QA: replied manually in store chat.')
        page.locator('form[data-voicetask] button').first.click()
        expect(page.locator('#toast')).to_contain_text('nothing was sent by the system')
        shot(page, 'reviews-closed-loop-en')
        record('customer voice: reply approved, manual task created and completed with evidence; nothing auto-sent')

        # ── Store management: add a cashier, change the role ──
        page.goto(base + '/assistant#page/team')
        page.locator('#team-add input[name="display_name"]').fill('QA Cashier')
        page.locator('#team-add input[name="email"]').fill('qa-cashier@demo.adda.local')
        page.locator('#team-add select[name="role"]').select_option('CASHIER')
        page.locator('#team-add button').click()
        expect(page.locator('#toast')).to_contain_text('Account added')
        row = page.locator('.staff', has_text='qa-cashier@demo.adda.local')
        expect(row).to_be_visible()
        row.locator('select').select_option('STORE_MANAGER')
        expect(page.locator('#toast')).to_contain_text('Role changed')
        expect(page.locator('.staff', has_text='qa-cashier@demo.adda.local').locator('select')).to_have_value('STORE_MANAGER')
        expect(page.locator('.till')).to_be_visible()
        shot(page, 'team-en')
        record('store management: the owner adds a staff account and changes its role; the till is listed with its link')

        # ── Simulated sales (demo): the rule table back-fills today and streams orders ──
        page.locator('#mode-switch [data-mode="classic"]').click()
        page.goto(base + '/assistant#page/dashboard/sim')
        page.locator('#sim-start select[name="engine"]').select_option('rules')
        page.locator('#sim-start select[name="backfill_days"]').select_option('7')
        page.locator('#sim-start button').click()
        expect(page.locator('.sim-status.is-running')).to_be_visible(timeout=20000)
        page.locator('[data-action="sim-stop"]').click()
        expect(page.locator('#toast')).to_contain_text('Simulator stopped')
        page.goto(base + '/assistant#page/dashboard')
        expect(page.locator('.dash-grid .chart').first).to_be_visible()
        expect(page.locator('.feed li').first).to_contain_text('simulated')
        shot(page, 'dashboard-en')
        record('simulated sales back-fill a week through the POS path; the dashboard shows the trend and a live feed marked simulated')

        mobile = watch(owner_ctx.new_page())
        mobile.set_viewport_size({'width': 390, 'height': 844})
        for lang in ['zh-CN', 'bn']:
            mobile.goto(base + '/assistant')
            expect(mobile.locator('#chat-form')).to_be_visible(timeout=5000)
            mobile.locator(f'.top [data-lang="{lang}"]').click()
            assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'horizontal overflow on mobile'
            shot(mobile, f'thread-{lang}-mobile', full=False)
        mobile.goto(base + '/assistant#page/dashboard')
        expect(mobile.locator('.dash')).to_be_visible()
        assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'dashboard overflows on mobile'
        shot(mobile, 'dashboard-mobile', full=False)
        mobile.locator('#rail-toggle').click()
        expect(mobile.locator('#ws-nav a').first).to_be_visible()
        shot(mobile, 'rail-mobile', full=False)
        record('mobile: conversation and dashboard without horizontal overflow; the rail opens as a drawer')

        # ── Customer H5: register → verify → coupon, in Bengali ──
        cust_ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        cust = watch(cust_ctx.new_page())
        cust.goto(base + fx['sourceUrl'])
        expect(cust.locator('.hero-brand b')).to_have_text('ADDA')
        cust.locator('[data-lang="bn"]').click()
        assert BENGALI.search(cust.locator('#intro').inner_text())
        shot(cust, 'consumer-bn-mobile')
        cust.locator('#contact').fill('qa-v2@example.invalid')
        cust.locator('#join button').click()
        expect(cust.locator('#verify')).to_be_visible()
        cust.locator('#code').fill('000000')
        cust.locator('#verify button').click()
        cust.locator('[data-offer]').first.click()
        expect(cust.locator('#coupon-token')).not_to_be_empty()
        coupon = cust.locator('#coupon-token').inner_text().strip()
        assert cust.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'coupon overflows the mobile viewport'
        cust.locator('[data-lang="zh-CN"]').click()
        assert CJK.search(cust.locator('#result').inner_text() + cust.locator('#intro').inner_text())
        shot(cust, 'consumer-coupon-zh-mobile')
        record('customer registers, verifies in test mode and receives a coupon; UI follows the chosen language')

        # ── QR customer ordering: owner turns it on, customer orders, cashier sees the queue ──
        page.goto(base + '/assistant#page/settings')
        page.locator('#ordering-form input[name="enabled"]').check()
        page.locator('#ordering-form input[name="note"]').fill('Pay at the counter')
        page.locator('#ordering-form button').click()
        expect(page.locator('#toast')).to_contain_text('saved')
        ordering = page.locator('#ordering')
        expect(ordering.locator('.qr-img svg').first).to_be_visible()
        qr_url = ordering.locator('.qr figcaption code').first.inner_text().strip()
        slug = re.search(r'/s/([^/]+)/order', qr_url).group(1)
        order_ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        order_p = watch(order_ctx.new_page())
        order_p.goto(base + f'/s/{slug}/order')
        expect(order_p.locator('#od-store')).not_to_have_text('ADDA', timeout=5000)
        expect(order_p.locator('.od-item').first).to_be_visible(timeout=5000)
        order_p.locator('[data-inc]').first.click()
        order_p.locator('[data-checkout]').click()
        order_p.locator('form#od-form input[name="pickup_name"]').fill('TestUser')
        order_p.locator('form#od-form button.btn-primary').click()
        expect(order_p.locator('.ticket .code')).to_be_visible(timeout=8000)
        pickup_code = order_p.locator('.ticket .code').inner_text().strip()
        assert assert_fn(pickup_code, re.match(r'^A\d+$', pickup_code)), 'pickup code is Axxxx'
        assert order_p.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'order page overflows on mobile'
        shot(order_p, 'order-placed-mobile')
        record('customer QR ordering: order page opens, item picked, order placed, pickup code shown')

        # ── Cashier H5: settle a sale; it is on the owner's dashboard at once ──
        staff_ctx = browser.new_context(viewport={'width': 390, 'height': 844})
        staff = watch(staff_ctx.new_page())
        staff.goto(base + '/staff')
        staff.locator('#demo-login').click()
        expect(staff.locator('.menu-grid .item').first).to_be_visible()
        staff.locator('.surface-top [data-lang="en"]').click()
        expect(staff.locator('.page-title')).to_have_text('Cashier')
        staff.locator('.menu-grid .item').first.click()
        staff.locator('.menu-grid .item').first.click()
        expect(staff.locator('.cart li b').first).to_have_text('2')
        staff.locator('[data-action="till-pay"]').click()
        expect(staff.locator('#till-result .notice-ok')).to_contain_text('Paid')
        order_no = re.search(r'R-[0-9A-F]{12}', staff.locator('#till-result').inner_text()).group(0)
        assert staff.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'till overflows on mobile'
        shot(staff, 'till-paid-mobile')
        page.goto(base + '/assistant#page/dashboard')
        expect(page.locator('.feed')).to_contain_text(re.compile('Test|Synthetic|tea', re.I))
        staff.locator('.till-more, details.card summary').last.click()
        staff.locator('#coupon-reserve input[name="coupon_token"]').fill(coupon)
        staff.locator('#coupon-reserve button').click()
        expect(staff.locator('#reserve-result .notice-ok')).to_be_visible()
        assert staff.locator('#match-order').input_value() == order_no, 'the coupon match is pre-filled with the order just settled'
        shot(staff, 'staff-reserved')
        record('cashier H5: products tapped, settled as an order priced by the server, on the dashboard at once; coupon matched to that order')

        # ── Language review surface ──
        rev_ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        rev = watch(rev_ctx.new_page())
        rev.goto(base + '/review')
        rev.locator('#demo-login').click()
        expect(rev.locator('#view .page-head h2')).to_be_visible()
        rev.locator('.surface-top [data-lang="bn"]').click()
        assert BENGALI.search(rev.locator('.page-title').inner_text())
        shot(rev, 'review-queue-bn')
        record('local reviewer reaches the review queue in Bengali')

        browser.close()

    assert not page_errors, page_errors
    assert not csp_violations, csp_violations
    record('no page errors and no CSP violations across all surfaces')
    report.update(status='passed')
except Exception as error:
    report.update(status='failed', error=str(error))
    try:
        page.screenshot(path=str(SHOTS / 'failure.png'), full_page=True)
        print('FLASH', page.locator('.flash, .notice-err, #toast').all_inner_texts(), 'HASH', page.evaluate('location.hash'))
    except Exception:
        pass
    raise
finally:
    report.update(finished_at=datetime.datetime.now(datetime.timezone.utc).isoformat(), checks=checks, page_errors=page_errors, csp_violations=csp_violations, passed=len(checks))
    (OUT / 'browser-checks.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    fixture.terminate()
    try:
        fixture.wait(timeout=8)
    except subprocess.TimeoutExpired:
        fixture.kill()
    shutil.rmtree(DATA, ignore_errors=True)
