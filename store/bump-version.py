import pathlib, re, sys

if len(sys.argv) != 2 or not re.fullmatch(r'\d+\.\d+\.\d+', sys.argv[1]):
    sys.exit('usage: python store/bump-version.py X.Y.Z')
new = sys.argv[1]
root = pathlib.Path(__file__).resolve().parent.parent

def edit(path, pattern, count):
    p = root / path
    text, n = re.subn(pattern, lambda m: m.group(1) + new, p.read_text(), count=count)
    if n != count:
        sys.exit(f'{path}: expected {count} version entries, found {n}')
    p.write_bytes(text.encode())

edit('package.json', r'("version": ")[\d.]+', 1)
edit('package-lock.json', r'("name": "titanic-escape-simulator",\s+"version": ")[\d.]+', 2)
edit('src-tauri/tauri.conf.json', r'("version": ")[\d.]+', 1)
edit('src-tauri/Cargo.toml', r'(?m)^(version = ")[\d.]+', 1)
edit('src-tauri/Cargo.lock', r'(name = "titanic-escape"\nversion = ")[\d.]+', 1)
print('Version set to', new)
