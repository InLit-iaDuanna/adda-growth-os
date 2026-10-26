"""Native-browser acceptance for the ADDA v2 interface (three languages, all four surfaces).
Isolated synthetic database only; no external sends, no real model."""
from __future__ import annotations
import datetime, json, os, re, subprocess, tempfile, shutil, time
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/v2-ui-2026-10-27'
SHOTS = OUT / 'screenshots'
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
        owner_ctx = browser.new_context(viewport={'width': 1440, 'height': 960}, timezone_id='Asia/Shanghai', accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'])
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
        for nav in ['today', 'tasks', 'metrics', 'approvals', 'content', 'campus', 'members', 'reviews', 'settings']:
            expect(page.locator(f'.nl[data-nav="{nav}"]')).to_be_visible()
        expect(page.locator('.nl[data-nav="today"]')).to_have_text(re.compile('Overview'))
        expect(page.locator('#mode-bar')).to_be_visible()
        record('owner sees all nine permitted areas and the demo banner')

        for lang, label in [('zh-CN', '概览'), ('bn', 'সারসংক্ষেপ'), ('en', 'Overview')]:
            page.locator(f'.topbar [data-lang="{lang}"]').click()
            expect(page.locator('.nl[data-nav="today"] span').first).to_have_text(label)
            expect(page.locator('.stats .stat')).to_have_count(4)
            shot(page, f'overview-{lang}-desktop')
        page.reload()
        expect(page.locator('.nl[data-nav="today"] span').first).to_have_text('Overview')
        record('language switch re-renders the same layout and persists across reloads')

        # ── Daily report with ≤3 tasks ──
        page.locator('[data-action="report-generate"]').click()
        expect(page.locator('#toast')).to_contain_text('Daily report updated')
        expect(page.locator('.report-h .pill')).to_be_visible()
        assert page.locator('.todo').count() <= 3
        expect(page.locator('form[data-ctask]').first).to_be_visible()
        page.locator('form[data-ctask] input[name="evidence"]').first.fill('Synthetic QA: checked the metric source.')
        page.locator('form[data-ctask] button').first.click()
        expect(page.locator('#toast')).to_contain_text('Task marked done')
        expect(page.locator('.todo .pill-ok').first).to_be_visible()
        record('daily report generated from verified metrics; owner closes a task with evidence')

        # ── Work task: create → generate → confirm → download → publish receipt ──
        page.locator('#task-create textarea[name="goal"]').fill('QA synthetic: one short English post for the test product.')
        page.locator('#task-create [data-kind="copy"]').click()
        page.locator('#task-create details summary').click()
        page.locator('#task-create label.check', has_text='Synthetic test product').locator('input').check()
        page.locator('#task-create .btn-primary').click()
        wait_hash(page, '#task/')
        expect(page.locator('[data-action="task-confirm"]')).to_be_visible(timeout=30000)
        shot(page, 'task-ready-en')
        page.locator('[data-action="task-confirm"]').click()
        expect(page.locator('[data-action="task-download"]')).to_be_visible()
        with page.expect_download() as dl:
            page.locator('[data-action="task-download"]').click()
        assert dl.value.suggested_filename.endswith('.md')
        page.locator('#task-publish input[name="evidence_url"]').fill('https://example.com/synthetic-post')
        page.locator('#task-publish button').click()
        expect(page.locator('a.row-meta', has_text='https://example.com/synthetic-post')).to_be_visible()
        record('task drafted, confirmed, kit downloaded and manual publication recorded')

        # ── Approvals: Bengali review → submit → approve ──
        page.goto(base + '/assistant#approvals')
        expect(page.locator('#page-title')).to_have_text('Approvals')
        page.locator('a.tc').first.click()
        expect(page.locator('[data-action="cr-bn"][data-decision="reviewed"]')).to_be_visible()
        page.locator('[data-action="cr-tab"]', has_text='BN').click()
        expect(page.locator('.ri-b[lang="bn"]')).to_be_visible()
        shot(page, 'review-bn-tab')
        page.locator('[data-action="cr-bn"][data-decision="reviewed"]').click()
        expect(page.locator('#toast')).to_contain_text('Bengali review recorded')
        page.locator('[data-action="cr-submit"]').click()
        expect(page.locator('#toast')).to_contain_text('Submitted for approval')
        expect(page.locator('[data-action="cr-approve"]')).to_be_visible()
        page.locator('[data-action="cr-approve"]').click()
        expect(page.locator('.card-head .pill')).to_have_text('Approved')
        record('content: Bengali human review, submission and approval of the exact version')

        # ── Metrics: CSV preview then commit ──
        page.goto(base + '/assistant#metrics')
        paid = (datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=6))) - datetime.timedelta(hours=2)).replace(microsecond=0).isoformat()
        page.locator('#csv-simple-content').fill(f'order_id,paid_at,amount\nQA-V2-0001,{paid},12.50')
        page.locator('#csv-simple .btn-primary').click()
        expect(page.locator('[data-action="csv-commit"]')).to_be_visible()
        page.locator('[data-action="csv-commit"]').click()
        expect(page.locator('#toast')).to_contain_text('Imported')
        record('POS CSV previewed before commit; import reconciled')

        # ── Remaining operations areas render without errors ──
        for area in ['content', 'campus', 'members', 'reviews', 'settings', 'tasks']:
            page.goto(base + '/assistant#' + area)
            expect(page.locator('#view .notice-err')).to_have_count(0)
            expect(page.locator('#view .loading')).to_have_count(0)
            shot(page, f'{area}-en-desktop')
        record('content, campus, members, reviews, settings and tasks load from real APIs')

        # ── Store-timezone conversion: 10:00 in Dhaka is 04:00Z regardless of the browser zone ──
        page.goto(base + '/assistant#campus')
        page.locator('details', has_text=re.compile('New campaign')).locator('summary').first.click()
        page.locator('#campaign-new input[name="name"]').fill('QA v2 timezone check')
        page.locator('#campaign-new input[name="start_at"]').fill('2026-11-01T10:00')
        page.locator('#campaign-new input[name="end_at"]').fill('2026-11-30T22:00')
        page.locator('#campaign-new button.btn-primary').click()
        expect(page.locator('#toast')).to_contain_text('Campaign draft created')
        stored = page.evaluate("fetch('/api/campaigns?store_id=sto_demo_01').then(r => r.json()).then(d => d.items.find(c => c.name === 'QA v2 timezone check'))")
        tz = page.evaluate("fetch('/api/assistant/store?store_id=sto_demo_01').then(r => r.json()).then(d => d.store.timezone)")
        assert tz == 'Asia/Dhaka', tz
        assert stored['start_at'].startswith('2026-11-01T04:00:00'), stored['start_at']
        assert stored['end_at'].startswith('2026-11-30T16:00:00'), stored['end_at']
        record('campaign times are converted with the store timezone (Dhaka), not the browser timezone (Shanghai)')

        # ── Outreach: approve template → approve audience snapshot → export manual list ──
        page.goto(base + '/assistant#members')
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
        record('outreach approved for a fixed audience snapshot and exported without contact fields')

        # ── Customer voice: reply draft → submit → approve → manual task → completion evidence ──
        page.goto(base + '/assistant#reviews')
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
        expect(page.locator('form[data-voicetask]').first).to_be_visible()
        page.locator('form[data-voicetask] input[name="evidence"]').first.fill('Synthetic QA: replied manually in store chat.')
        page.locator('form[data-voicetask] button').first.click()
        expect(page.locator('#toast')).to_contain_text('nothing was sent by the system')
        shot(page, 'reviews-closed-loop-en')
        record('customer voice: reply approved, manual task created and completed with evidence; nothing auto-sent')

        page.goto(base + '/assistant#settings')
        page.locator('details', has_text='Register media').locator('summary').click()
        page.locator('#asset-add input[name="storage_key"]').fill('synthetic/qa-v2-cup.jpg')
        page.locator('#asset-add input[name="checksum"]').fill('synthetic-qa-v2')
        page.locator('#asset-add input[value="organic_social"]').check()
        page.locator('#asset-add button').click()
        expect(page.locator('#toast')).to_contain_text('Media registered')
        expect(page.locator('.row-title', has_text='synthetic/qa-v2-cup.jpg')).to_be_visible()
        record('licensed media registered with rights and allowed uses')

        mobile = watch(owner_ctx.new_page())
        mobile.set_viewport_size({'width': 390, 'height': 844})
        for lang in ['zh-CN', 'bn']:
            mobile.goto(base + '/assistant#today')
            mobile.locator(f'.topbar [data-lang="{lang}"]').click()
            expect(mobile.locator('.stats')).to_be_visible()
            assert mobile.evaluate('document.documentElement.scrollWidth <= innerWidth + 1'), 'horizontal overflow on mobile'
            shot(mobile, f'overview-{lang}-mobile')
        record('mobile overview has no horizontal overflow in Chinese and Bengali')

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

        # ── Cashier desk ──
        staff_ctx = browser.new_context(viewport={'width': 1280, 'height': 900})
        staff = watch(staff_ctx.new_page())
        staff.goto(base + '/staff')
        staff.locator('#demo-login').click()
        expect(staff.locator('#coupon-reserve')).to_be_visible()
        staff.locator('#coupon-reserve input[name="coupon_token"]').fill(coupon)
        staff.locator('#coupon-reserve button').click()
        expect(staff.locator('#reserve-result .notice-ok')).to_be_visible()
        assert staff.locator('#match-coupon').input_value()
        shot(staff, 'staff-reserved')
        record('cashier reserves the coupon; revenue waits for the POS match')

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
