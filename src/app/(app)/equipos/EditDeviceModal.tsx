'use client';
import { useEffect, useState } from 'react';
import DeviceForm from './DeviceForm';
import DeleteButton from './DeleteButton';

type Dev = {
  id: string;
  plaza: string;
  device_type: string;
  label: string;
  host: string;
  vpn_id: string | null;
  temp_op_c?: number | null;
  username?: string;
  active: boolean;
  notes: string | null;
};

export default function EditDeviceModal({ vpns, dev }: { vpns: { id: string; name: string }[]; dev: Dev }) {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  return (
    <>
      <button type="button" className="sec" onClick={() => setOpen(true)}>Editar</button>
      {open && (
        <div className="modal-backdrop" onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-label={`Editar ${dev.host}`}>
            <div className="modal-head">
              <h2>Editar equipo · {dev.host}</h2>
              <button type="button" className="sec" onClick={() => setOpen(false)}>Cerrar</button>
            </div>
            <DeviceForm vpns={vpns} dev={dev} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: '1px solid var(--line)', paddingTop: 10 }}>
              <DeleteButton id={dev.id} />
              <button type="button" className="sec" onClick={() => setOpen(false)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
