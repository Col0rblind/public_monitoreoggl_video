import { requireRole } from '@/lib/session';
import { serverClient } from '@/lib/supabase';
import { TYPE_LABEL } from '@/lib/types';
import DeviceForm from './DeviceForm';
import EditDeviceModal from './EditDeviceModal';

export default async function Equipos() {
  const s = await requireRole(['usuario', 'admin', 'master']);
  const admin = s.role !== 'usuario';
  const sb = await serverClient();
  const [{ data: devices }, { data: vpns }, creds] = await Promise.all([
    sb.from('devices').select('*').order('plaza').order('host').limit(1000),
    sb.from('vpns').select('id,name'),
    admin ? sb.from('device_credentials').select('device_id,username').limit(1000) : Promise.resolve({ data: [] as { device_id: string; username: string }[] }),
  ]);
  const vpn = new Map((vpns ?? []).map((v) => [v.id, v.name]));
  const cr = new Map((creds.data ?? []).map((c) => [c.device_id, c.username]));
  return (
    <>
      <h1>Equipos</h1>
      {admin && <div className="card" style={{ marginBottom: 12 }}><h2>Agregar equipo</h2><DeviceForm vpns={vpns ?? []} /></div>}
      <div className="card tbl"><table>
        <thead><tr><th>Plaza</th><th>Tipo</th><th>IP / URL</th><th>VPN a usar</th><th>Temp. operación</th>{admin && <th>Usuario</th>}<th>Activo</th>{admin && <th></th>}</tr></thead>
        <tbody>{(devices ?? []).map((d) => (
          <tr key={d.id}><td>{d.plaza}</td><td>{TYPE_LABEL[d.device_type]}</td><td>{d.host}</td>
            <td>{d.vpn_id ? vpn.get(d.vpn_id) : <span className="mut">Sin asignar</span>}</td>
            <td>{d.temp_op_c != null ? `${d.temp_op_c} °C` : <span className="mut">Sin rango</span>}</td>
            {admin && <td>{cr.get(d.id)}</td>}<td>{d.active ? 'Sí' : 'No'}</td>
            {admin && <td><EditDeviceModal vpns={vpns ?? []} dev={{ ...d, username: cr.get(d.id) }} /></td>}</tr>))}
        </tbody></table></div>
      <p className="mut">Por seguridad, las contraseñas de los equipos NO se guardan en este sistema.</p>
    </>
  );
}
