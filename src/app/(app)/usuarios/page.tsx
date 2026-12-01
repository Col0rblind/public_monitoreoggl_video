import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { CreateUser, RowActions } from './UserTools';

export default async function Usuarios() {
  const s = await requireRole(['admin', 'master']);
  const sb = await serverClient();
  const { data } = await sb.from('profiles').select('id,email,full_name,role,active,created_at').order('created_at').limit(500);
  const isMaster = s.role === 'master';
  return (
    <>
      <h1>Usuarios</h1>
      <div className="card" style={{ marginBottom: 12 }}><h2>Nuevo usuario</h2><CreateUser isMaster={isMaster} /></div>
      <div className="card tbl"><table><thead><tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Activo</th><th></th></tr></thead><tbody>
        {(data ?? []).map((u) => {
          const protectedRow = u.role === 'master' || u.id === s.userId || (!isMaster && u.role !== 'usuario');
          return (<tr key={u.id}><td>{u.full_name}</td><td>{u.email}</td><td><span className="badge">{u.role}</span></td><td>{u.active ? 'Sí' : 'No'}</td>
            <td>{protectedRow ? <span className="mut">{u.role === 'master' ? 'Protegido' : '—'}</span> : <RowActions user={u} isMaster={isMaster} />}</td></tr>);
        })}</tbody></table></div>
    </>
  );
}
