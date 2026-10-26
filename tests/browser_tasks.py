"""Native browser acceptance for the integrated assistant; isolated synthetic DB only."""
from __future__ import annotations
import datetime, json, os, shutil, subprocess, tempfile, threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from playwright.sync_api import sync_playwright, expect

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'artifacts/G08/task-assistant-2026-10-18'
OUT.mkdir(parents=True, exist_ok=True)
SHOTS = OUT / 'screenshots'
SHOTS.mkdir(exist_ok=True)
DATA = Path(tempfile.mkdtemp(prefix='.tmp-task-browser-', dir=ROOT))
checks, page_errors = [], []
fixture = None
base = ''

def record(name, detail=None):
    checks.append({'name': name, 'passed': True, 'detail': detail})
    print('PASS', name, flush=True)

def start():
    global fixture, base
    env = {**os.environ, 'ADDA_UI_TEST_DATA_FILE': str(DATA / 'db.json'), 'ADDA_UI_TEST_KEEP_DATA': 'true'}
    fixture = subprocess.Popen(['node', 'dist/tests/unified-fixture.js'], cwd=ROOT, env=env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    line = fixture.stdout.readline()
    if not line:
        raise RuntimeError(fixture.stderr.read())
    base = json.loads(line)['baseUrl']

def stop():
    global fixture
    if fixture:
        fixture.terminate()
        try: fixture.wait(timeout=8)
        except subprocess.TimeoutExpired:
            fixture.kill(); fixture.wait(timeout=5)
        fixture = None

class FailedModel(BaseHTTPRequestHandler):
    def do_POST(self):
        self.rfile.read(int(self.headers.get('Content-Length', 0)))
        self.send_response(401); self.end_headers(); self.wfile.write(b'synthetic-secret-do-not-show')
    def log_message(self, *_): pass

failed_model = ThreadingHTTPServer(('127.0.0.1', 0), FailedModel)
threading.Thread(target=failed_model.serve_forever, daemon=True).start()
report = {'started_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'mode': 'native', 'synthetic': True, 'real_model_tested': False}
try:
    start()
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        context = browser.new_context(viewport={'width': 1440, 'height': 1000}, accept_downloads=True, permissions=['clipboard-read', 'clipboard-write'])
        page = context.new_page(); page.set_default_timeout(12000)
        page.on('pageerror', lambda e: page_errors.append(str(e)))
        page.goto(base + '/assistant'); page.get_by_role('button', name='进入演示空间').click()
        expect(page.get_by_role('heading', name='今天，想完成什么？')).to_be_visible()
        expect(page.locator('.main-nav a[data-nav]')).to_have_count(4)
        record('login and four primary entries')
        page.screenshot(path=str(SHOTS / 'assistant-home.png'), full_page=True)

        page.get_by_role('link', name='经营数据', exact=True).click()
        expect(page.get_by_text('尚未导入可用订单。没有数据不代表营收为零。')).to_be_visible()
        record('unavailable orders stay missing, not zero')
        page.get_by_role('link', name='今天', exact=True).click()
        page.get_by_label('任务目标', exact=True).fill('合成验收 A：学生下午茶，轻松的英文文案')
        page.locator('#new-task summary').click()
        page.locator('#new-task input[name=product_ids]').first.check()
        page.get_by_role('button', name='保存并生成草稿').click()
        expect(page.get_by_role('heading', name='草稿成果')).to_be_visible()
        task_a = page.url.split('#task/')[1]
        expect(page.locator('.draft-column')).to_contain_text('BDT 100.00')
        record('create persistent task A, approved product and English text without assets')
        page.reload(); expect(page.get_by_role('heading', name='草稿成果')).to_be_visible()
        expect(page).to_have_url(base + '/assistant#task/' + task_a)
        record('refresh restores same task and editable result')
        page.get_by_role('button', name='确认当前版本', exact=True).click()
        expect(page.get_by_role('button', name='下载发布材料')).to_be_visible()
        source_a = page.locator('.source-link').get_attribute('href')
        public = context.request.get(base + source_a)
        assert public.status == 200 and 'BDT 100.00' in public.text()
        record('confirmation exposes only approved public text')
        page.get_by_role('button', name='编辑正文').click()
        page.locator('[name="caption:en"]').fill('Synthetic test copy. Synthetic test product · BDT 100.00. Bring a friend.')
        page.once('dialog', lambda d: d.dismiss())
        page.get_by_role('link', name='工作任务', exact=True).click()
        expect(page.locator('[name="caption:en"]')).to_have_value('Synthetic test copy. Synthetic test product · BDT 100.00. Bring a friend.')
        expect(page).to_have_url(base + '/assistant#task/' + task_a)
        record('unsaved navigation cancellation preserves the edit')
        page.get_by_role('button', name='保存改稿', exact=True).click()
        expect(page.get_by_role('button', name='确认当前版本', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='下载发布材料')).to_have_count(0)
        assert context.request.get(base + source_a).status == 409
        record('editing invalidates approval, export and public rendering')
        page.get_by_role('button', name='确认当前版本', exact=True).click()
        with page.expect_download() as download_info:
            page.get_by_role('button', name='下载发布材料', exact=True).click()
        download = download_info.value
        downloaded = Path(download.path()).read_text()
        assert 'Synthetic test copy' in downloaded and source_a in downloaded
        expect(page.locator('#publish')).to_be_visible()
        record('actual Markdown file download includes body and customer entry')
        page.locator('#publish input').fill('https://example.test/synthetic-browser-post')
        page.locator('#publish button').click()
        expect(page.get_by_text('人工回填', exact=True)).to_be_visible()
        record('manual publication receipt saved and labeled')
        page.screenshot(path=str(SHOTS / 'assistant-task.png'), full_page=True)

        page.get_by_role('link', name='门店资料', exact=True).click()
        page.locator('summary', has_text='添加商品').click()
        page.locator('#add-product input[name=name]').fill('Synthetic Second Tea')
        page.locator('#add-product input[name=price]').fill('250.50')
        page.get_by_role('button', name='添加并确认', exact=True).click()
        expect(page.locator('.product-row input[name=name]')).to_have_count(2)
        record('ordinary menu form creates approved integer-unit price')
        page.get_by_role('link', name='今天', exact=True).click()
        page.get_by_label('任务目标', exact=True).fill('合成验收 B：考试周复习休息文案')
        page.locator('#new-task summary').click()
        page.locator('#new-task input[name=product_ids]').last.check()
        page.get_by_role('button', name='保存并生成草稿').click()
        expect(page.get_by_role('heading', name='草稿成果')).to_be_visible()
        task_b = page.url.split('#task/')[1]
        assert task_b != task_a
        expect(page.locator('.draft-column')).to_contain_text('Synthetic Second Tea')
        expect(page.locator('.draft-column')).to_contain_text('BDT 250.50')
        expect(page.locator('.draft-column')).to_contain_text('A study break')
        page.get_by_role('button', name='确认当前版本', exact=True).click()
        expect(page.locator('.source-link')).to_be_visible()
        source_b = page.locator('.source-link').get_attribute('href')
        assert source_a != source_b
        record('task B retains its own product, goal, campaign and link')

        page.get_by_role('link', name='门店资料', exact=True).click()
        row = page.locator('.product-row').last
        row.locator('input[name=price]').fill('275.75'); row.get_by_role('button').click()
        expect(page.locator('.product-row').last.get_by_role('button')).to_be_enabled()
        expect(page.locator('.product-row').last.locator('input[name=price]')).to_have_value('275.75')
        page.goto(base + '/assistant#task/' + task_b)
        expect(page.get_by_text('资料已变化', exact=True)).to_be_visible()
        expect(page.get_by_role('button', name='下载发布材料')).to_have_count(0)
        assert context.request.get(base + source_b).status == 409
        page.get_by_role('button', name='重新生成', exact=True).click()
        expect(page.get_by_role('heading', name='草稿成果')).to_be_visible()
        expect(page.locator('.draft-column')).to_contain_text('BDT 275.75')
        page.get_by_role('button', name='确认当前版本', exact=True).click()
        expect(page.locator('.source-link')).to_be_visible()
        assert page.locator('.source-link').get_attribute('href') == source_b
        record('price change blocks stale delivery and regeneration retains source identity')
        for width in [375, 390]:
            page.set_viewport_size({'width': width, 'height': 844})
            assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
            assert page.locator('.next-step').bounding_box()['y'] < page.locator('.draft-column').bounding_box()['y']
            page.screenshot(path=str(SHOTS / ('assistant-mobile-%s.png' % width)), full_page=True)
            record('mobile %s: no overflow and next action before content' % width)
        page.set_viewport_size({'width': 1440, 'height': 1000})

        page.get_by_role('link', name='经营数据', exact=True).click()
        csv = 'order_id,paid_at,amount\nsynthetic-browser-a,2026-10-01T08:00:00+06:00,180.25\nsynthetic-browser-b,2026-10-01T09:00:00+06:00,250.50'
        page.locator('#csv-content').fill(csv); page.get_by_role('button', name='预览并核对', exact=True).click()
        expect(page.locator('#csv-preview')).to_contain_text('430.75')
        expect(page.locator('.metric-grid')).to_contain_text('尚无数据')
        page.get_by_role('button', name='确认导入', exact=True).click()
        expect(page.get_by_role('button', name='确认导入', exact=True)).to_have_count(0)
        expect(page.locator('.metric-grid')).to_contain_text('430.75')
        expect(page.locator('.metric-grid')).to_contain_text('215.38')
        record('CSV preview precedes commit and uses original POS metric service')
        page.locator('#csv-content').fill(csv); page.get_by_role('button', name='预览并核对', exact=True).click()
        page.get_by_role('button', name='确认导入', exact=True).click()
        expect(page.get_by_role('button', name='确认导入', exact=True)).to_have_count(0)
        expect(page.locator('.metric-grid')).to_contain_text('430.75')
        expect(page.locator('.metric-grid .card').nth(1).locator('strong')).to_have_text('2')
        record('duplicate CSV does not increase order count or revenue')

        page.get_by_role('link', name='门店资料', exact=True).click()
        page.locator('#model-form select[name=mode]').select_option('compatible')
        page.locator('#model-form input[name=baseUrl]').fill('http://127.0.0.1:%s/v1' % failed_model.server_port)
        page.locator('#model-form input[name=model]').fill('synthetic-failing-model')
        page.locator('#model-form input[name=apiKey]').fill('synthetic-secret-do-not-show')
        page.get_by_role('button', name='保存模型设置', exact=True).click()
        expect(page.locator('#model-form input[name=apiKey]')).to_have_value('')
        page.get_by_role('button', name='测试已保存连接', exact=True).click()
        expect(page.locator('#flash')).to_contain_text('模型服务拒绝了密钥')
        assert 'synthetic-secret-do-not-show' not in page.locator('body').inner_text()
        record('model configuration never echoes key and failed connection is visible')
        page.goto(base + '/assistant#task/' + task_b)
        page.get_by_role('button', name='重新生成', exact=True).click()
        expect(page.get_by_text('修正问题后重试', exact=True)).to_be_visible()
        expect(page.locator('.next-step')).to_contain_text('模型服务拒绝了密钥')
        page.reload(); expect(page.get_by_text('修正问题后重试', exact=True)).to_be_visible()
        assert page.url.endswith('#task/' + task_b)
        record('model failure and refresh preserve original task without template fallback')

        page.route('**/api/work-tasks?*', lambda route: route.abort())
        page.get_by_role('link', name='工作任务', exact=True).click()
        expect(page.locator('#route-error')).to_be_visible()
        page.unroute('**/api/work-tasks?*')
        page.get_by_role('button', name='重试读取', exact=True).click()
        expect(page.locator('.task-card')).to_have_count(2)
        record('read failures are visible and recover through retry')
        stop(); start()
        page.goto(base + '/assistant#task/' + task_b)
        expect(page.get_by_text('修正问题后重试', exact=True)).to_be_visible()
        me_response = context.request.get(base + '/api/me').json()
        t = context.request.get(base + '/api/work-tasks/' + task_b).json()['item']
        assert t['sourceUrl'] == source_b and t['id'] == task_b
        record('actual server restart preserves task, source URL and failed status')

        page.get_by_role('link', name='门店资料', exact=True).click()
        page.locator('#model-form select[name=mode]').select_option('template')
        page.get_by_role('button', name='保存模型设置', exact=True).click()
        expect(page.locator('#model-form input[name=baseUrl]')).to_have_value('')
        page.goto(base + '/assistant#task/' + task_b)
        page.get_by_role('button', name='重新生成', exact=True).click()
        expect(page.get_by_role('heading', name='草稿成果')).to_be_visible()
        record('explicitly selecting template enables retry of the same saved task')
        assert not page_errors, page_errors
        record('no JavaScript runtime exceptions')
        browser.close()
except Exception as e:
    report['failure'] = str(e)
    if 'page' in locals():
        try: page.screenshot(path=str(SHOTS / 'failure.png'), full_page=True)
        except Exception: pass
    raise
finally:
    stop(); failed_model.shutdown(); failed_model.server_close(); shutil.rmtree(DATA, ignore_errors=True)
    report.update({'completed_at': datetime.datetime.now(datetime.timezone.utc).isoformat(), 'checks': checks, 'passed': len(checks), 'pageErrors': page_errors, 'success': 'failure' not in report})
    (OUT / 'task-browser.json').write_text(json.dumps(report, ensure_ascii=False, indent=2))
