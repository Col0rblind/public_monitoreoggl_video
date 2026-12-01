# Monitor de equipos (captura manual)

```
 Operador (admin/master)  ──VPN──▶ revisa el equipo ──▶ captura en la web ──▶ Supabase (Postgres + Auth + MFA)
                                                           (Vercel / Next.js)       ▲
 Usuarios: solo ven dashboard, calendario, reportes ───────────────────────────────┘
```
Sin conexiones automáticas: no hay llaves de VPN ni contraseñas de equipos guardadas en ningún servicio.

## Despliegue paso a paso (todo gratis)

### 1. Supabase
1. Crea un proyecto en supabase.com (plan Free).
2. **SQL Editor** → ejecuta `supabase/migrations/001_schema.sql` completo.
3. (Opcional) ejecuta `supabase/seed_equipos.sql` → importa los equipos de tu Excel (asigna VPN después, desde la web).
4. **Authentication → Sign In / Providers**: desactiva *Allow new users to sign up*.
5. **Authentication → Sessions**: JWT expiry = **900** s; activa *time-box* de sesión (p. ej. 8 h).
6. **Authentication → Attack Protection**: activa CAPTCHA (Cloudflare Turnstile, gratis). Confirma que MFA TOTP esté habilitado.
7. **Authentication → Users → Add user** (marca *Auto Confirm*): crea el usuario master con contraseña larga y única.
8. En **SQL Editor** registra su perfil (UUID de Authentication → Users):
   ```sql
   insert into public.profiles (id, email, full_name, role)
   values ('UUID_DEL_MASTER', 'master@tuempresa.com', 'Master', 'master');
   ```
9. **Project Settings → API**: copia `URL`, `anon key` y `service_role key`.

### 2. Vercel
1. Sube este proyecto a un repo **privado** de GitHub.
2. vercel.com → *Add New Project* → importa el repo.
3. Variables de entorno: `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` (ver `.env.example`).
4. Deploy.

### 3. Primer ingreso
1. Abre la URL → inicia sesión con el master → escanea el QR con tu app autenticadora.
2. **Usuarios**: crea administradores y usuarios (la contraseña temporal se muestra una sola vez).
3. **Equipos**: revisa la lista, asigna la VPN a usar y el usuario de cada equipo.

### 4. Uso diario
**Captura** → elige el día → por cada equipo: estado, temperatura y uptime (o **Pegar texto** del equipo y
**Leer temperatura y uptime**) → **Guardar**. SEP48 captura Slot A/B/D. La columna *Anterior* y el aviso
"↓ menor al anterior" ayudan a detectar errores de captura y reinicios.

## Probar en local
```bash
npm install
npm test            # 7 pruebas: lector de texto y protección del CSV
# crea .env.local con las 3 variables y:
npm run dev         # http://localhost:3000   (en local las cookies "secure" requieren https: prueba mejor en Vercel preview)
```

## Lista de pruebas después de desplegar
1. Sin sesión, `/dashboard` y `/captura` te mandan a `/login`.
2. Con la anon key y sin sesión, `GET {SUPABASE_URL}/rest/v1/devices` debe devolver vacío/401.
3. Un usuario con rol *usuario*: no ve **Captura**, **Usuarios** ni **MATRIZ**, y `/captura` lo regresa al dashboard.
4. Captura 2–3 equipos de hoy → aparecen en Dashboard, Reportes y Calendario.
5. Reportes → descarga el CSV del día y del mes (ábrelo en Excel).
6. Corrige una captura y revisa en MATRIZ que quedó el valor anterior en la bitácora.
7. **Pánico**: con otro navegador inicia sesión como usuario normal, dispara el botón en MATRIZ y confirma que sale. Luego "Levantar bloqueo".
8. Intenta 6 contraseñas malas seguidas: debe bloquear 15 minutos.

## Seguridad implementada
| Amenaza | Defensa |
|---|---|
| Llaves de Supabase en el navegador | El navegador no recibe ninguna llave; todo va por servidor, cookies HttpOnly/Secure |
| Acceso directo a la API | RLS en todas las tablas; `anon` sin permisos; EXECUTE revocado a PUBLIC |
| Robo de contraseña de usuario | MFA TOTP obligatorio **a nivel de base de datos**, límite de intentos, mensajes genéricos |
| Escalada de privilegios | Master único e inmutable (trigger); admin solo gestiona `usuario`; solo master cambia roles |
| Sesión robada | JWT de 15 min; el pánico exige re-verificar TOTP |
| Datos manipulados | Quién capturó lo fija la base (no falsificable); cambios y borrados guardan el valor anterior en bitácora |
| Borrado de huellas | `audit_log` solo-anexar (trigger bloquea UPDATE/DELETE/TRUNCATE) |
| XSS / clickjacking | CSP con nonce, `frame-ancestors none`, HSTS, nosniff; texto pegado se escapa al mostrarse |
| Inyección CSV | Se neutralizan `= + - @` al exportar |
| Secretos de la red | No existen en el sistema: sin llaves VPN, sin contraseñas de equipos |

⚠️ Quien administre Supabase, Vercel o GitHub está por encima de cualquier control de la app: pocas personas, con 2FA.
