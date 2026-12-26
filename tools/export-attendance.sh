#!/usr/bin/env bash
# Step 1 of the attendance sync (workspace box).
# Writes one values.json per class tab to /tmp/qz-sync/, using dd/mm/yyyy date headers.
set -eu
export PGPASSWORD="$(cat "$HOME/.vault/supabase-postgres-bezalel-center-554977/password")"
export PGSSLMODE=require PGCONNECT_TIMEOUT=10
export PGHOST=aws-0-eu-central-1.pooler.supabase.com
export PGUSER=postgres.idjblrocatzszeviszsh PGDATABASE=postgres
mkdir -p /tmp/qz-sync
psql -X -At <<'SQL' > /tmp/qz-sync/matrix.json
select jsonb_object_agg(c.name, jsonb_build_object(
  'sessions', (select coalesce(jsonb_agg(jsonb_build_object('code', s.code, 'date', to_char(s.created_at, 'DD/MM/YYYY')) order by s.created_at),'[]'::jsonb)
                 from public.qz_sessions s where s.class_id = c.id and s.status = 'ended' and s.attendance_closed),
  'rows', (select coalesce(jsonb_agg(jsonb_build_object(
        'name', st.name,
        'total', st.total,
        'marks', (select coalesce(jsonb_agg(coalesce((select a.present from public.qz_attendance a
                    where a.session_id = s2.id and a.student_id = st.id), false) order by s2.created_at),'[]'::jsonb)
                  from public.qz_sessions s2 where s2.class_id = c.id and s2.status = 'ended' and s2.attendance_closed)
      ) order by st.name),'[]'::jsonb)
    from public.qz_students st where st.class_id = c.id)
))::text
from public.qz_classes c;
SQL
psql -X -Atc "select coalesce(jsonb_agg(distinct c.name),'[]'::jsonb)::text from public.qz_sessions s join public.qz_classes c on c.id = s.class_id where s.attendance_closed and s.status = 'ended' and s.synced_at is null" > /tmp/qz-sync/pending.json
python3 - <<'PY'
import json, re
from pathlib import Path
data = json.loads(Path('/tmp/qz-sync/matrix.json').read_text() or '{}')
for name, info in data.items():
    dates = [s['date'] for s in info['sessions']]
    head = ['Student'] + dates + ['Present', 'Sessions', 'Total points']
    values = [head]
    for row in info['rows']:
        marks = ['P' if m else 'A' for m in row['marks']]
        values.append([row['name']] + marks + [sum(1 for m in row['marks'] if m), len(dates), row['total']])
    safe = re.sub(r'[^A-Za-z0-9_-]', '_', name)
    Path('/tmp/qz-sync/%s.json' % safe).write_text(json.dumps(values, ensure_ascii=False))
    print(name, len(values), 'rows,', len(dates), 'dates ->', safe + '.json')
import json as _j
pend = _j.loads(Path('/tmp/qz-sync/pending.json').read_text() or '[]') if Path('/tmp/qz-sync/pending.json').exists() else []
Path('/tmp/qz-sync/tabs.json').write_text(_j.dumps(sorted({re.sub(r'[^A-Za-z0-9_-]', '_', n) for n in data}), ensure_ascii=False))
PY
