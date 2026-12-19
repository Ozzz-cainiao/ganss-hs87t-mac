"""Produce a standalone, offline HTML file with a hash-based script policy."""
from pathlib import Path
from base64 import b64encode
import hashlib
import re

root = Path(__file__).resolve().parent
html = (root/'index.html').read_text()
hashes = []
def bundle(m):
    data = (root/m[1]).read_text()
    if '</script' in data.lower():
        raise ValueError('Unexpected script end tag')
    digest = b64encode(hashlib.sha256(data.encode()).digest()).decode()
    hashes.append("'sha256-"+digest+"'")
    return '<script>'+data+'</script>'
html = re.sub(r'<script src="([^"]+)"></script>', bundle, html)
html = re.sub(r'<link rel="stylesheet" href="([^"]+)">',
              lambda m:'<style>'+(root/m[1]).read_text()+'</style>',html)
html = html.replace("script-src 'self'", "script-src "+' '.join(hashes))
license_text = (root.parent/'GM108-LICENSE.txt').read_text()
notice = root.parent/'NOTICE.md'
if notice.exists():
    license_text = notice.read_text()+'\n'+license_text
html += '\n<!--\n'+license_text.replace('--','–')+'\n-->\n'
out = root.parent/'build'/'HS87T-Studio.html'
out.parent.mkdir(exist_ok=True)
out.write_text(html)
print(out)
