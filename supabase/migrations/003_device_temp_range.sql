-- Agrega temperatura de operación por equipo para evaluar tolerancias (+5 OKAY, +10 advertencia, +15 alerta).
alter table public.devices
  add column if not exists temp_op_c numeric(5,1) check (temp_op_c between -30 and 150);
