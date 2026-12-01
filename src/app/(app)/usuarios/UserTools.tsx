'use client';
import { useActionState, useEffect, useState } from 'react';
import { createUser, deleteUser, editUser, resetPassword, setRole, toggleActive } from './actions';

export type EditableUser = {
  id: string;
  full_name: string;
  email: string;
  role: 'usuario' | 'admin' | 'master';
  active: boolean;
};

export function CreateUser({ isMaster }: { isMaster: boolean }) {
  const [st, action, pending] = useActionState<{ error?: string; created?: { email: string; temp: string } } | null, FormData>(createUser, null);
  return (
    <form action={action} className="row">
      <label>Nombre<input name="full_name" required maxLength={100} /></label>
      <label>Usuario o correo<input name="email" type="text" placeholder="usuario (se agrega @monitoreo.app)" required maxLength={200} /></label>
      <label>Rol<select name="role"><option value="usuario">Usuario (solo ver)</option>{isMaster && <option value="admin">Administrador</option>}</select></label>
      <button disabled={pending}>Crear</button>
      {st?.error && <span className="err">{st.error}</span>}
      {st?.created && <div className="card" style={{ flexBasis: '100%' }}>Contraseña temporal de <b>{st.created.email}</b> (se muestra una sola vez): <code>{st.created.temp}</code></div>}
    </form>
  );
}

function EditUserModal({ user, onClose }: { user: EditableUser; onClose: () => void }) {
  const [st, action, pending] = useActionState<{ error?: string; ok?: boolean } | null, FormData>(editUser, null);

  useEffect(() => {
    if (st?.ok) onClose();
  }, [st?.ok, onClose]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-label={`Editar ${user.email}`}>
        <div className="modal-head">
          <h2>Editar usuario</h2>
          <button type="button" className="sec" onClick={onClose}>Cerrar</button>
        </div>
        <form action={action} className="grid" autoComplete="off">
          <input type="hidden" name="id" value={user.id} />
          <label>Nombre<input name="full_name" defaultValue={user.full_name} required maxLength={100} /></label>
          <label>Usuario o correo<input name="email" type="text" defaultValue={user.email} required maxLength={200} /></label>
          <label>Rol
            <select name="role" defaultValue={user.role}>
              <option value="usuario">Usuario (solo ver)</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <label>Nueva contraseña (opcional)<input name="password" type="password" placeholder="Dejar vacío para no cambiar" maxLength={200} autoComplete="new-password" /></label>
          <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <input type="checkbox" name="active" defaultChecked={user.active} />
            Usuario activo
          </label>
          {st?.error && <div className="err">{st.error}</div>}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <button type="button" className="sec" onClick={onClose}>Cancelar</button>
            <button disabled={pending}>{pending ? 'Guardando…' : 'Guardar cambios'}</button>
          </div>
        </form>
      </div>
    </div>
  );
}

export function RowActions({ user, isMaster }: { user: EditableUser; isMaster: boolean }) {
  const [tmp, setTmp] = useState('');
  const [editing, setEditing] = useState(false);
  return (
    <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
      {isMaster && <button type="button" className="sec" onClick={() => setEditing(true)}>Editar</button>}
      <button type="button" className="sec" onClick={() => toggleActive(user.id)}>{user.active ? 'Desactivar' : 'Activar'}</button>
      <button type="button" className="sec" onClick={async () => { const r = await resetPassword(user.id); setTmp(r?.created?.temp ?? r?.error ?? ''); }}>Reset clave</button>
      {isMaster && <button type="button" className="sec" onClick={() => setRole(user.id, user.role === 'admin' ? 'usuario' : 'admin')}>{user.role === 'admin' ? 'Bajar a usuario' : 'Subir a admin'}</button>}
      <button type="button" className="danger" onClick={() => confirm('¿Eliminar usuario?') && deleteUser(user.id)}>Eliminar</button>
      {tmp && <code>{tmp}</code>}
      {editing && <EditUserModal user={user} onClose={() => setEditing(false)} />}
    </div>
  );
}
