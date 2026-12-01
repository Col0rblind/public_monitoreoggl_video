'use client';
import { deleteDevice } from './actions';
export default function DeleteButton({ id }: { id: string }) {
  return <button className="danger" onClick={async () => { if (confirm('¿Eliminar equipo y su historial?')) await deleteDevice(id); }}>Eliminar</button>;
}
