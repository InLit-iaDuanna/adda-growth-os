"""Build the integrated source archive without local databases, credentials or caches."""
import hashlib, json, re, zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUTPUT = ROOT / 'exports/adda-assistant-integrated-2026-10-18.zip'
PREFIX = 'adda-assistant-integrated'
DIRECTORIES = ['apps', 'packages', 'scripts', 'tests', 'fixtures', 'contracts', 'spec', 'goals', 'docs', 'deploy', 'reports', 'references', 'templates', '.agent', 'dist']
ROOT_FILES = ['AGENTS.md', 'GOAL.md', 'TASKS.json', 'README.md', 'DELIVERY.zh-CN.md', 'CODEX_START.md', 'Dockerfile', 'docker-compose.yml', '.env.example', '.gitignore', 'package.json', 'package-lock.json', 'tsconfig.json', 'requirements-browser.txt', 'START-DEMO.cmd', 'START-DEMO.command', 'start-local.cmd']
FILES = [ROOT / name for name in ROOT_FILES if (ROOT / name).is_file()]
for directory in DIRECTORIES:
    if (ROOT / directory).exists():
        FILES.extend(p for p in (ROOT / directory).rglob('*') if p.is_file() and not p.is_symlink() and not any(s in ['node_modules', '__pycache__', '.DS_Store'] or s.startswith('.tmp-') for s in p.relative_to(ROOT).parts))
for directory in ['artifacts/G08/task-assistant-2026-10-18', 'artifacts/G08/llm-connection-2026-10-18', 'artifacts/audit-b01-b05']:
    FILES.extend(p for p in (ROOT / directory).rglob('*') if p.is_file() and p.name not in ['package.json', 'failure.png'] and (p.suffix != '.log' or directory.endswith('audit-b01-b05')))
FILES = sorted(set(FILES))
manifest = {'format': 1, 'runtime': 'Node.js 22+', 'entry': 'npm run demo -> /assistant', 'source': 'current working tree; existing uncommitted changes preserved', 'files': []}
for file in FILES:
    relative = file.relative_to(ROOT).as_posix()
    if file.is_symlink() or relative.startswith('data/') or file.name == '.env' or file.suffix in ['.pem', '.key'] or 'node_modules' in file.parts:
        raise RuntimeError('forbidden_archive_entry: ' + relative)
    data = file.read_bytes()
    if re.search(rb'-----BEGIN (?:RSA |EC )?PRIVATE KEY-----[\r\n]+[A-Za-z0-9+/=\r\n]{32,}-----END (?:RSA |EC )?PRIVATE KEY-----', data):
        raise RuntimeError('private_key_in_archive: ' + relative)
    manifest['files'].append({'path': relative, 'bytes': len(data), 'sha256': hashlib.sha256(data).hexdigest()})
OUTPUT.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(OUTPUT, 'w', zipfile.ZIP_DEFLATED) as archive:
    for file in FILES:
        archive.write(file, PREFIX + '/' + file.relative_to(ROOT).as_posix())
    archive.writestr(PREFIX + '/PACKAGE-CONTENTS.json', json.dumps(manifest, ensure_ascii=False, indent=2) + '\n')
with zipfile.ZipFile(OUTPUT) as archive:
    assert archive.testzip() is None
record = {'archive': str(OUTPUT.relative_to(ROOT)), 'file_count': len(FILES), 'bytes': OUTPUT.stat().st_size, 'sha256': hashlib.sha256(OUTPUT.read_bytes()).hexdigest(), 'crc': 'passed', 'excluded': ['local data and credentials', 'node_modules', '.git', 'browser caches', 'historical raw logs'], 'production_ready': False}
(ROOT / 'artifacts/G08/task-assistant-2026-10-18/package.json').write_text(json.dumps(record, ensure_ascii=False, indent=2) + '\n')
print(json.dumps(record, ensure_ascii=False))
