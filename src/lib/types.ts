export type Device = { id: string; plaza: string; device_type: string; label: string; host: string; vpn_id: string | null; temp_op_c?: number | null; active: boolean; notes?: string | null };
export type Report = {
  device_id: string; report_date: string; status: string; temperature_c: number | null;
  temperatures: Record<string, number> | null; uptime_days: number | null;
  note?: string | null; entered_by_name?: string | null;
};
export type CalEvent = { id: string; kind: string; title: string; description: string | null; starts_on: string; ends_on: string; plaza: string | null; device_id: string | null };
export const TYPE_LABEL: Record<string, string> = { MODULADOR: 'Modulador', IP_QAM: 'IP QAM', SEP48: 'SEP 48', FLUSSONIC: 'Flussonic' };
export const STATUS_LABEL: Record<string, string> = { ok: 'OK', unreachable: 'Sin conexión', error: 'Con falla' };
