#!/usr/bin/env python3
"""What has to go to the page:  tools/lead/diff.py <old dist> <new dist>  prints the changed files as the list publish_files wants (paths in <old dist>,
which is replaced by <new dist> before sending) and the files that are gone. Looks for local addresses in the code as well."""
import hashlib, json, os, re, sys
def rd(d): return {os.path.relpath(os.path.join(b, f), d): hashlib.sha256(open(os.path.join(b, f), 'rb').read()).hexdigest() for b, _, fs in os.walk(d) for f in fs}
o, n = rd(sys.argv[1]), rd(sys.argv[2]); send = sorted(k for k in n if o.get(k) != n[k]); gone = sorted(k for k in o if k not in n); mb = lambda ks: round(sum(os.path.getsize(f'{sys.argv[2]}/{k}') for k in ks) / 1e6, 1)
print(len(n), 'files', mb(n), 'MB,', len(send), 'to send', mb(send), 'MB'); print(json.dumps([{'as': k, 'path': os.path.abspath(f'{sys.argv[1]}/{k}')} for k in send])); print('REMOVE', json.dumps(gone))
for k in n:
    if k.endswith(('.js', '.html', '.css')) and re.search(r'localhost|127\.0\.0\.1', open(f'{sys.argv[2]}/{k}').read()): print('LOCAL ADDRESS in', k)
