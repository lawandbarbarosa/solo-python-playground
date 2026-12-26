"""Batlis valley local Python companion. Run only code you trust: NOT an OS sandbox."""
import argparse
import hmac
import io
import json
import os
from pathlib import Path, PurePosixPath
import secrets
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import traceback
import uuid
import venv
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

MAX_BODY = 20 * 1024 * 1024


def safe_path(root, name, allow_root=False):
    if not isinstance(name, str) or '\\' in name or ':' in name:
        raise ValueError('Invalid workspace path')
    if not name and allow_root:
        return root
    parts = name.split('/')
    if not name or name.startswith('/') or any(p in ('', '.', '..') for p in parts):
        raise ValueError('Invalid workspace path')
    path = (root / PurePosixPath(name)).resolve()
    if not path.is_relative_to(root.resolve()):
        raise ValueError('Workspace path escapes its directory')
    return path


def validate_request(data):
    if not isinstance(data, dict) or data.get('mode') not in ('file', 'cell', 'install'):
        raise ValueError('Invalid execution mode')
    if not isinstance(data.get('files'), list) or not isinstance(data.get('input'), str):
        raise ValueError('Invalid files or input')
    if data['mode'] == 'install':
        packages = data.get('packages')
        if not isinstance(packages, list) or not packages or any(not isinstance(p, str) or not p.strip() or p.startswith('-') or '\n' in p or '\r' in p for p in packages):
            raise ValueError('Enter package names, not pip options')
    return data


def kernel():
    """Separate persistent Python process; all user output goes to job files."""
    namespace = {'__name__': '__main__'}
    protocol = sys.stdout
    for line in sys.stdin:
        request = json.loads(line)
        result = 'success'
        try:
            os.chdir(request['directory'])
            sys.path = [request['root'], request['directory']] + [p for p in sys.path if p not in (request['root'], request['directory'])]
            with open(request['stdout'], 'w', encoding='utf-8', buffering=1) as out, open(request['stderr'], 'w', encoding='utf-8', buffering=1) as err:
                old = sys.stdin, sys.stdout, sys.stderr
                sys.stdin, sys.stdout, sys.stderr = io.StringIO(request['input']), out, err
                try:
                    if request['mode'] == 'install':
                        completed = subprocess.run([sys.executable, '-m', 'pip', 'install', '--disable-pip-version-check', *request['packages']], stdin=subprocess.DEVNULL, stdout=out, stderr=err)
                        if completed.returncode:
                            result = 'error'
                        import importlib
                        importlib.invalidate_caches()
                    elif request['mode'] == 'file':
                        import runpy
                        sys.argv = [request['entry_path']]
                        runpy.run_path(request['entry_path'], run_name='__main__')
                    else:
                        if request.get('reset'):
                            namespace = {'__name__': '__main__'}
                        exec(compile(request['code'], '<notebook cell>', 'exec'), namespace)
                except BaseException as exc:
                    if not isinstance(exc, SystemExit) or exc.code not in (None, 0):
                        traceback.print_exc(file=err)
                        result = 'error'
                finally:
                    sys.stdin, sys.stdout, sys.stderr = old
        except BaseException:
            result = 'error'
        protocol.write(json.dumps({'result': result}) + '\n')
        protocol.flush()


class Runtime:
    def __init__(self, python, package_manifest):
        self.python = python
        self.package_manifest = package_manifest
        self.root = Path(tempfile.mkdtemp(prefix='batlis-workspace-')).resolve()
        self.outputs = Path(tempfile.mkdtemp(prefix='batlis-output-')).resolve()
        self.process = None
        self.jobs = {}
        self.synced = set()
        self.lock = threading.Lock()
        self.active = None

    def stop(self):
        with self.lock:
            process = self.process
            if process and process.poll() is None:
                if os.name == 'nt':
                    subprocess.run(['taskkill', '/F', '/T', '/PID', str(process.pid)], capture_output=True)
                else:
                    os.killpg(process.pid, signal.SIGKILL)
            self.process = None
            if self.active:
                self.jobs[self.active]['result'] = 'stopped'

    def start(self, data):
        validate_request(data)
        with self.lock:
            if self.active:
                raise ValueError('Python is already running')
            paths = set()
            for file in data['files']:
                if not isinstance(file, dict) or not isinstance(file.get('content'), str):
                    raise ValueError('Invalid file')
                path = safe_path(self.root, file.get('name'))
                paths.add(path)
            directory = safe_path(self.root, data.get('cwd'), allow_root=True)
            entry = safe_path(self.root, data.get('entry')) if data['mode'] == 'file' else None
            if entry and entry not in paths:
                raise ValueError('Entry file is missing')
            if data['mode'] == 'cell' and not isinstance(data.get('code'), str):
                raise ValueError('Invalid notebook cell')
            for old in self.synced - paths:
                if old.is_file() and old.resolve().is_relative_to(self.root):
                    old.unlink()
            for file in data['files']:
                path = safe_path(self.root, file['name'])
                path.parent.mkdir(parents=True, exist_ok=True)
                path.write_text(file['content'], encoding='utf-8')
            self.synced = paths
            directory.mkdir(parents=True, exist_ok=True)
            job_id = uuid.uuid4().hex
            if len(self.jobs) >= 50:
                oldest = next(iter(self.jobs))
                for stream in ('stdout', 'stderr'):
                    self.jobs[oldest][stream].unlink(missing_ok=True)
                del self.jobs[oldest]
            job = {'result': None, 'stdout': self.outputs / (job_id + '.out'), 'stderr': self.outputs / (job_id + '.err')}
            self.jobs[job_id] = job
            self.active = job_id
            if self.process is None or self.process.poll() is not None:
                options = {'creationflags': subprocess.CREATE_NEW_PROCESS_GROUP} if os.name == 'nt' else {'start_new_session': True}
                self.process = subprocess.Popen([self.python, '-u', str(Path(__file__).resolve()), '--kernel'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True, encoding='utf-8', **options)
            process = self.process
            payload = dict(data, directory=str(directory), root=str(self.root), stdout=str(job['stdout']), stderr=str(job['stderr']), entry_path=str(entry) if entry else '')
            threading.Thread(target=self.execute, args=(job_id, process, payload), daemon=True).start()
            return job_id

    def execute(self, job_id, process, payload):
        try:
            process.stdin.write(json.dumps(payload) + '\n')
            process.stdin.flush()
            response = process.stdout.readline()
            result = json.loads(response)['result'] if response else 'error'
        except Exception:
            result = 'error'
        with self.lock:
            if self.jobs[job_id]['result'] is None:
                self.jobs[job_id]['result'] = result
            self.active = None
        # Keep successful installs on disk so a recreated virtual environment can
        # restore the exact requested package specifications after a future reboot.
        if result == 'success' and payload.get('mode') == 'install':
            try:
                existing = self.package_manifest.read_text(encoding='utf-8').splitlines() if self.package_manifest.exists() else []
                known = {line.strip().lower() for line in existing if line.strip() and not line.lstrip().startswith('#')}
                for package in payload.get('packages', []):
                    if package.strip().lower() not in known:
                        existing.append(package.strip())
                        known.add(package.strip().lower())
                self.package_manifest.parent.mkdir(parents=True, exist_ok=True)
                temporary = self.package_manifest.with_suffix('.tmp')
                temporary.write_text('\n'.join(existing).rstrip() + '\n', encoding='utf-8')
                temporary.replace(self.package_manifest)
            except OSError:
                # The package is installed in the active venv; report is still successful.
                pass

    def snapshot(self, job_id):
        with self.lock:
            job = self.jobs.get(job_id)
            if not job:
                raise ValueError('Unknown execution')
            # Bound each response; output beyond the cap is explicitly marked.
            output = []
            for stream in ('stdout', 'stderr'):
                path = job[stream]
                if path.exists():
                    with path.open('r', encoding='utf-8', errors='replace') as file:
                        text = file.read(1024 * 1024)
                        if file.read(1):
                            text += '\n[Output truncated at 1 MB]'
                    output.append({'stream': stream, 'text': text})
            return {'result': job['result'], 'output': output}


def make_handler(runtime, token, origins):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass  # Never log pairing tokens or workspace content.

        def send(self, status, body):
            encoded = json.dumps(body).encode()
            self.send_response(status)
            if self.headers.get('Origin') in origins:
                self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
                self.send_header('Vary', 'Origin')
            self.send_header('Content-Type', 'application/json')
            self.send_header('Cache-Control', 'no-store')
            self.send_header('Content-Length', str(len(encoded)))
            self.end_headers()
            self.wfile.write(encoded)

        def allowed(self, auth=True):
            return self.headers.get('Host') == '127.0.0.1:8765' and self.headers.get('Origin') in origins and (not auth or hmac.compare_digest(self.headers.get('Authorization', ''), 'Bearer ' + token))

        def do_OPTIONS(self):
            if not self.allowed(False):
                return self.send(403, {'error': 'Origin not allowed'})
            self.send_response(204)
            self.send_header('Access-Control-Allow-Origin', self.headers['Origin'])
            self.send_header('Vary', 'Origin')
            self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
            self.send_header('Access-Control-Allow-Headers', 'Authorization, Content-Type')
            self.send_header('Access-Control-Allow-Private-Network', 'true')
            self.end_headers()

        def do_GET(self):
            if not self.allowed():
                return self.send(403, {'error': 'Pairing or origin rejected'})
            try:
                if self.path == '/health':
                    return self.send(200, {'ready': True, 'runtime': 'local-python'})
                if self.path.startswith('/jobs/'):
                    return self.send(200, runtime.snapshot(self.path[6:]))
                self.send(404, {'error': 'Not found'})
            except ValueError as error:
                self.send(400, {'error': str(error)})

        def do_POST(self):
            if not self.allowed():
                return self.send(403, {'error': 'Pairing or origin rejected'})
            try:
                length = int(self.headers.get('Content-Length', '0'))
                if length < 0 or length > MAX_BODY:
                    return self.send(413, {'error': 'Workspace is too large (20 MB maximum)'})
                data = json.loads(self.rfile.read(length) or b'{}')
                if self.path == '/run':
                    return self.send(200, {'id': runtime.start(data)})
                if self.path == '/stop':
                    runtime.stop()
                    return self.send(200, {'stopped': True})
                self.send(404, {'error': 'Not found'})
            except (ValueError, TypeError, OSError) as error:
                self.send(400, {'error': str(error)})
    return Handler


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--origin', action='append', default=[])
    args = parser.parse_args()
    origins = set(args.origin or ['https://solo-python-playground.lovable.app'])
    from urllib.parse import urlsplit
    for origin in origins:
        parsed = urlsplit(origin)
        if parsed.scheme not in ('https', 'http') or not parsed.netloc or parsed.path or parsed.query or parsed.fragment or parsed.username:
            parser.error('Use an exact website origin, without a path or wildcard')
    data_dir = Path.home() / '.batlis-valley'
    data_dir.mkdir(parents=True, exist_ok=True)
    env = data_dir / 'python-env'
    python = env / ('Scripts/python.exe' if os.name == 'nt' else 'bin/python')
    package_manifest = data_dir / 'requirements.txt'
    # On the first upgraded launch, snapshot packages already installed by older
    # companion versions so they are recoverable even if this venv is later rebuilt.
    if python.exists() and not package_manifest.exists():
        frozen = subprocess.run([str(python), '-m', 'pip', 'freeze'], capture_output=True, text=True)
        if frozen.returncode == 0 and frozen.stdout.strip():
            package_manifest.write_text(frozen.stdout.rstrip() + '\\n', encoding='utf-8')
    if not python.exists():
        print('Creating a separate Python environment. Your other Python packages are not changed.')
        if env.exists():
            shutil.rmtree(env, ignore_errors=True)
        venv.EnvBuilder(with_pip=True).create(env)
        if package_manifest.exists() and package_manifest.read_text(encoding='utf-8').strip():
            print('Restoring packages saved from previous sessions...')
            restored = subprocess.run([str(python), '-m', 'pip', 'install', '--disable-pip-version-check', '-r', str(package_manifest)])
            if restored.returncode:
                print('Some saved packages could not be restored. Check the pip output above.')
    elif package_manifest.exists() and package_manifest.read_text(encoding='utf-8').strip():
        print('Checking saved Python packages...')
        restored = subprocess.run([str(python), '-m', 'pip', 'install', '--disable-pip-version-check', '-r', str(package_manifest)])
        if restored.returncode:
            print('Some saved packages could not be checked. Check the pip output above.')
    runtime = Runtime(str(python), package_manifest)
    token_file = data_dir / 'pairing-token'
    try:
        token = token_file.read_text(encoding='utf-8').strip()
        if len(token) < 32:
            raise ValueError('Invalid saved pairing token')
    except (OSError, ValueError):
        token = secrets.token_urlsafe(32)
        token_file.write_text(token, encoding='utf-8')
        try:
            token_file.chmod(0o600)
        except OSError:
            pass
    server = ThreadingHTTPServer(('127.0.0.1', 8765), make_handler(runtime, token, origins))
    print('\nBatlis valley companion is ready. Keep this window open.')
    print('Allowed website(s): ' + ', '.join(sorted(origins)))
    print('Pairing code (enter only in your Batlis valley connection dialog):\n' + token)
    print('Warning: code runs with your Windows account permissions. Run only code you trust.')
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        runtime.stop()
        server.server_close()
        shutil.rmtree(runtime.root, ignore_errors=True)
        shutil.rmtree(runtime.outputs, ignore_errors=True)


if __name__ == '__main__':
    if '--kernel' in sys.argv:
        kernel()
    else:
        main()
