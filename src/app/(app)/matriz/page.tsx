import { requireRole } from '@/lib/session';
import { adminClient, serverClient } from '@/lib/supabase';
import { todayLocal } from '@/lib/dates';
import PanicPanel from './PanicPanel';

export default async function Matriz({ searchParams }: { searchParams: Promise<{ a?: string }> }) {
  await requireRole(['master']);
  const sp = await searchParams;
  const sb = await serverClient();
  const admin = adminClient();
  const since = new Date(Date.now() - 24 * 3600e3).toISOString();
  const today = todayLocal();
  let q = admin.from('audit_log').select('*').order('at', { ascending: false }).limit(200);
  if (sp.a && /^[a-zA-Z_]{2,40}$/.test(sp.a)) q = q.eq('action', sp.a);

  const [st, log, fails, users, rep, devs, last] = await Promise.all([
    sb.from('system_state').select('*').single(),
    q,
    admin.from('audit_log').select('id', { count: 'exact', head: true }).eq('action', 'login_fail').gte('at', since),
    sb.from('profiles').select('id', { count: 'exact', head: true }).eq('active', true),
    sb.from('reports').select('status').eq('report_date', today).limit(1000),
    sb.from('devices').select('id', { count: 'exact', head: true }).eq('active', true),
    sb.from('reports').select('updated_at,entered_by_name').order('updated_at', { ascending: false }).limit(1),
  ]);
  const locked = !!st.data?.locked;
  const rs = rep.data ?? [];
  return (
    <>
      <h1>MATRIZ</h1>
      <div className="card" style={{ marginBottom: 12, borderColor: locked ? 'var(--bad)' : undefined }}>
        <h2>Estado del sistema: {locked ? <span className="err">BLOQUEADO desde {new Date(st.data!.locked_at).toLocaleString()} — {st.data!.reason}</span> : <span style={{ color: 'var(--ok)' }}>Operando normal</span>}</h2>
        <PanicPanel locked={locked} />
      </div>
      <div className="grid g4" style={{ marginBottom: 12 }}>
        <div className="card kpi"><b>{users.count ?? 0}</b><span>Cuentas activas</span></div>
        <div className="card kpi"><b style={{ color: (fails.count ?? 0) > 5 ? 'var(--bad)' : undefined }}>{fails.count ?? 0}</b><span>Logins fallidos (24 h)</span></div>
        <div className="card kpi"><b>{rs.length}/{devs.count ?? 0}</b><span>Equipos capturados hoy</span></div>
        <div className="card kpi"><b style={{ fontSize: 15 }}>{last.data?.[0] ? new Date(last.data[0].updated_at).toLocaleString() : 'nunca'}</b><span>Última captura{last.data?.[0]?.entered_by_name ? ` · ${last.data[0].entered_by_name}` : ''}</span></div>
      </div>
      <div className="card tbl"><h2>Movimientos (últimos 200) {sp.a && <a href="/matriz">· quitar filtro</a>}</h2>
        {log.error && <div className="err" style={{ marginBottom: 8 }}>Error al leer bitácora: {log.error.message}</div>}
        <table><thead><tr><th>Fecha</th><th>Actor</th><th>Acción</th><th>Entidad</th><th>IP</th><th>Detalle</th></tr></thead><tbody>
          {(log.data ?? []).map((l) => (<tr key={l.id}><td>{new Date(l.at).toLocaleString()}</td><td>{l.actor_email ?? '—'}</td>
            <td><a href={`/matriz?a=${l.action}`}><span className={`badge ${/fail|PANIC|delete/.test(l.action) ? 'b-bad' : ''}`}>{l.action}</span></a></td>
            <td>{l.entity}</td><td>{l.ip}</td><td><small className="mut">{l.details ? JSON.stringify(l.details).slice(0, 160) : ''}</small></td></tr>))}
        </tbody></table></div>
    </>
  );
}
