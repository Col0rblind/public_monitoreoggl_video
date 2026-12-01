'use client';
import { useActionState } from 'react';
import { saveDevice } from './actions';
import { TYPE_LABEL } from '@/lib/types';

type Dev = { id?: string; plaza?: string; device_type?: string; label?: string; host?: string; vpn_id?: string | null; temp_op_c?: number | null; username?: string; active?: boolean; notes?: string | null };

export default function DeviceForm({ vpns, dev }: { vpns: { id: string; name: string }[]; dev?: Dev }) {
  const [st, action, pending] = useActionState<{ error?: string } | null, FormData>(saveDevice, null);
  return (
    <form action={action} className="row" autoComplete="off">
      <input type="hidden" name="id" value={dev?.id ?? ''} />
      <label>Plaza<input name="plaza" defaultValue={dev?.plaza} required maxLength={60} /></label>
      <label>Tipo<select name="device_type" defaultValue={dev?.device_type ?? 'IP_QAM'}>{Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
      <label>IP / URL<input name="host" defaultValue={dev?.host} required maxLength={200} /></label>
      <label>VPN<select name="vpn_id" defaultValue={dev?.vpn_id ?? ''}><option value="">Directo (sin VPN)</option>{vpns.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}</select></label>
      <label>Temp. operación (°C)<input name="temp_op_c" type="number" step="0.1" min={-30} max={150} defaultValue={dev?.temp_op_c ?? ''} placeholder="Ej. 50" style={{ width: 110 }} /></label>
      <label>Usuario del equipo<input name="username" defaultValue={dev?.username} maxLength={64} autoComplete="off" /></label>
      <label>Nota<input name="label" defaultValue={dev?.label} maxLength={80} /></label>
      <label style={{ flexDirection: 'row', display: 'flex', alignItems: 'center', gap: 4 }}><input type="checkbox" name="active" defaultChecked={dev?.active ?? true} />Activo</label>
      <button disabled={pending}>{dev?.id ? 'Guardar' : 'Agregar equipo'}</button>
      {st?.error && <span className="err">{st.error}</span>}
    </form>
  );
}
