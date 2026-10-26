"""Exercise the ZIP itself with no node_modules, then check a clean source build."""
import hashlib, json, os, shutil, signal, socket, subprocess, tempfile, time, urllib.request, urllib.error, http.cookiejar, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ARCHIVE = ROOT / 'exports/adda-assistant-integrated-2026-10-18.zip'
WORK = Path(tempfile.mkdtemp(prefix='.tmp-package-smoke-', dir=ROOT))
REPORT = ROOT / 'artifacts/G08/task-assistant-2026-10-18/package-smoke.json'
checks = []
process = None

def check(name): checks.append({'name': name, 'passed': True}); print('PASS', name, flush=True)
def stop():
    global process
    if process:
        try: os.killpg(process.pid, signal.SIGTERM)
        except ProcessLookupError: pass
        try: process.wait(timeout=8)
        except subprocess.TimeoutExpired:
            os.killpg(process.pid, signal.SIGKILL); process.wait(timeout=5)
        process = None

def launch(script, directory, local=False):
    global process
    with socket.socket() as sock: sock.bind(('127.0.0.1', 0)); port = sock.getsockname()[1]
    env = {**os.environ, 'PORT': str(port), 'AI_PROVIDER': 'deterministic_offline', 'ADDA_LOCAL_DATA_DIR': str(WORK / 'blank-local-data')}
    log = (WORK / (script.replace(':', '-') + '.log')).open('w')
    process = subprocess.Popen(['npm', 'run', script], cwd=directory, env=env, stdout=log, stderr=log, start_new_session=True)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar()))
    base = 'http://127.0.0.1:%s' % port
    def api(path, body=None):
        headers = {'content-type': 'application/json'}
        if api.csrf: headers['x-csrf-token'] = api.csrf
        request = urllib.request.Request(base + path, data=None if body is None else json.dumps(body).encode(), headers=headers)
        with opener.open(request, timeout=4) as response:
            content = response.read().decode()
            return json.loads(content) if 'application/json' in response.headers.get('content-type', '') else content
    api.csrf = ''
    for _ in range(100):
        if process.poll() is not None: raise RuntimeError('launcher_exited: ' + script)
        try:
            health = api('/api/healthz')
            if health.get('worker_heartbeat_at'): break
        except (OSError, urllib.error.URLError): pass
        time.sleep(.1)
    else: raise RuntimeError('launcher_timeout: ' + script)
    assert health['demo'] is not local
    assert '店长助理' in api('/assistant')
    return api, health

report = {'archive': str(ARCHIVE.relative_to(ROOT)), 'node_modules_absent_at_runtime_test': True, 'synthetic_only': True}
try:
    with zipfile.ZipFile(ARCHIVE) as archive:
        assert archive.testzip() is None
        manifest = json.loads(archive.read('adda-assistant-integrated/PACKAGE-CONTENTS.json'))
        for entry in manifest['files']:
            data = archive.read('adda-assistant-integrated/' + entry['path'])
            assert hashlib.sha256(data).hexdigest() == entry['sha256']
        archive.extractall(WORK)
    directory = WORK / 'adda-assistant-integrated'
    assert not (directory / 'node_modules').exists() and not (directory / 'data').exists()
    check('ZIP CRC, all manifest SHA-256 hashes and private-data exclusions')
    api, _ = launch('demo', directory)
    login = api('/api/auth/login', {'email': 'owner@demo.adda.local', 'password': 'demo-only-password'}); api.csrf = login['csrf_token']
    me = api('/api/me'); store = me['store_ids'][0]
    api('/api/assistant/store', {'store_id': store, 'name': 'SYNTHETIC package smoke store', 'description': 'Synthetic approved facts only.', 'currency': 'BDT', 'timezone': 'Asia/Dhaka'})
    p = api('/api/assistant/products', {'store_id': store, 'name': 'Synthetic package tea', 'price': '18.90'})
    task = api('/api/work-tasks', {'store_id': store, 'goal': '学生下午茶英文文案', 'kind': 'auto', 'product_ids': [p['id']], 'languages': ['en'], 'request_key': 'package-smoke-task'})['item']
    api('/api/work-tasks/' + task['id'] + '/generate', {'request_key': 'package-smoke-generate', 'version': task['version']})
    for _ in range(80):
        task = api('/api/work-tasks/' + task['id'])['item']
        if task['status'] == 'ready': break
        assert task['status'] != 'failed', task.get('error')
        time.sleep(.1)
    assert task['status'] == 'ready'
    api('/api/work-tasks/' + task['id'] + '/confirm', {'expected_hash': task['revision']['contentHash']})
    assert 'BDT 18.90' in api('/api/work-tasks/' + task['id'] + '/export', {})
    assert 'BDT 18.90' in api(task['sourceUrl'])
    source = task['sourceUrl']; task_id = task['id']
    check('npm run demo without installation: web + worker, login, generation, approval, export and public page')
    stop()
    api, _ = launch('demo', directory)
    login = api('/api/auth/login', {'email': 'owner@demo.adda.local', 'password': 'demo-only-password'}); api.csrf = login['csrf_token']
    task = api('/api/work-tasks/' + task_id)['item']
    assert task['sourceUrl'] == source and task['approvalValid']
    check('packaged demo restart retains task, approval and source identity')
    stop()
    api, health = launch('start:local', directory, local=True)
    assert not health['has_business_data']
    credentials_file = WORK / 'blank-local-data/local-workspace.json.owner.txt'
    credentials = json.loads(credentials_file.read_text())
    login = api('/api/auth/login', credentials); api.csrf = login['csrf_token']
    me = api('/api/me'); profile = api('/api/assistant/store?store_id=' + me['store_ids'][0])
    assert not profile['products'] and profile['brand'] is None
    assert api('/api/metrics?store_id=' + me['store_ids'][0])['quality'] == 'missing'
    credential_hash = hashlib.sha256(credentials_file.read_bytes()).hexdigest()
    secret_hash = hashlib.sha256((WORK / 'blank-local-data/local-session.secret').read_bytes()).hexdigest()
    check('npm run start:local without installation: random owner, empty store, no invented menu or revenue')
    stop()
    api, _ = launch('start:local', directory, local=True)
    assert hashlib.sha256(credentials_file.read_bytes()).hexdigest() == credential_hash
    assert hashlib.sha256((WORK / 'blank-local-data/local-session.secret').read_bytes()).hexdigest() == secret_hash
    check('blank local restart preserves account and encryption/session secret')
    stop()
    for command in [['npm', 'ci', '--ignore-scripts'], ['npm', 'run', 'typecheck'], ['npm', 'run', 'build']]:
        result = subprocess.run(command, cwd=directory, text=True, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=120)
        if result.returncode: raise RuntimeError('clean_source_check_failed: ' + ' '.join(command) + '\n' + result.stdout[-2000:])
        check('clean extracted source: ' + ' '.join(command) + ' exit 0')
    report['success'] = True
except Exception as e:
    report['success'] = False; report['failure'] = str(e); raise
finally:
    stop(); shutil.rmtree(WORK, ignore_errors=True)
    report['checks'] = checks; report['passed'] = len(checks)
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
