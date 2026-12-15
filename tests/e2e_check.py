# Runs the end-to-end tests and fails on any problem. The newer tests (e2e11+) check themselves and
# exit 1 on a failure; the first ten only print what happened, so their output is checked here
# against what it must (and must not) say.
#   python3 tests/e2e_check.py            → all of them
#   python3 tests/e2e_check.py e2e4 e2e18 → just those
import os, re, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__))
# test → (lines that must appear, lines that must not, (pattern, at least how many times)…)
EXPECT = {
    'e2e':   ([r'"kind": "hls"'], [], []),
    'e2e2':  ([r'dl hls True', r'dl direct\(browser\) True', r'job native complete .*AUDIO', r'Unsupported URL'], [], []),
    'e2e3':  ([r'badge 2', r'job complete None .*story1\.mp4', r'job complete None .*story0\.mp4'], [r'job interrupted'], []),
    'e2e4':  ([r'opfs left: \[\]'], [r'job interrupted'], [(r'job complete hls', 4), (r'ffprobe: h264 aac', 4)]),
    'e2e5':  ([r'menus: ok', r'ctx ok ok ok', r'Fake Page Title \(2\)\.mp4'], [], []),
    'e2e6':  ([r'opfs left: \[\]'], [r'DIFFERENT', r'MISSING', r'\binterrupted\b'], [(r'video=IDENTICAL', 11)]),
    'e2e7':  ([r'story-fb\.mp4 +complete', r'story-me\.mp4 +complete', r'story-vp\.mp4 +complete', r'opfs left: \[\]'], [r'DIFFERENT'], []),
    'e2e8':  ([r'probe ok: True', r'after SPA nav: \[\(.ZZZshort999', r'download: True', r'free-space check: False', r'stuck downloads cleared: .*ghost-1:interrupted', r'FRAME'], [], []),
    'e2e9':  ([r'download: True', r'job complete', r"reveal: \{'ok': True\}", r'Connected · helper', r'nativeDir editable: True'], [], []),
    'e2e10': ([r'button: Update now', r'leftovers: \[\]', r'banner: Hudhud updated to'], [], []),
}

def check(name, out):
    must, mustnot, counts = EXPECT.get(name, ([], [], []))
    bad = [f'missing: {p}' for p in must if not re.search(p, out)]
    bad += [f'should not appear: {p}' for p in mustnot if re.search(p, out)]
    bad += [f'{p} only {len(re.findall(p, out))}× (want {n})' for p, n in counts if len(re.findall(p, out)) < n]
    if name == 'e2e10':  # the extension and its files ended on the new version
        a, b = re.search(r'version after: (\S+)', out), re.search(r'files: (\S+) True', out)
        if not (a and b and a.group(1) == b.group(1) and a.group(1) != re.search(r'version before: (\S+)', out).group(1)):
            bad.append('the update did not change the version')
    return bad

names = sys.argv[1:] or sorted((f[:-3] for f in os.listdir(HERE) if re.fullmatch(r'e2e\d*\.py', f)), key=lambda n: int(n[3:] or 0))
failed = []
for n in names:
    t = time.time()
    p = subprocess.run([sys.executable, os.path.join(HERE, n + '.py')], capture_output=True, text=True, timeout=600, cwd=os.path.dirname(HERE))
    out = p.stdout + p.stderr
    bad = check(n, out) + ([f'exit code {p.returncode}'] if p.returncode else [])
    print(f"{'PASS' if not bad else 'FAIL'} {n} ({time.time() - t:.0f}s)" + ''.join('\n    ' + b for b in bad))
    if bad:
        failed.append(n)
        print('\n'.join('    | ' + l for l in out.strip().splitlines()[-15:]))
print('FAILED: ' + ', '.join(failed) if failed else 'all end-to-end tests passed')
sys.exit(1 if failed else 0)
