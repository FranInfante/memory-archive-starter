# Memory Archive Starter

Starter para montar una app privada de recuerdos con Angular + Supabase + Vercel. La base está pensada para móvil, funciona bien como PWA y deja preparado el flujo de autenticación, archivo temporal y subida de fotos y vídeos a un bucket privado.

## Qué incluye

- Angular 21 con standalone components, lazy routing y signals.
- Supabase Auth con email y password.
- Postgres + RLS para controlar el acceso por email permitido.
- Bucket privado `memory-photos` con signed URLs.
- Conversión de imágenes a WEBP y vídeos a WEBM en navegador antes de subir.
- PWA con manifest, iconos e instalación en pantalla de inicio.
- Vistas de archivo por año y mes, detalle, fullscreen, CRUD y estados vacíos.
- Configuración runtime mediante `public/app-config.js` generado desde variables de entorno.

## Arquitectura de acceso

La app usa dos capas:

1. `public.allowed_users` en Supabase es la fuente real de verdad.
2. El frontend recibe una lista de emails permitidos para mejorar UX y detectar accesos no autorizados antes.

La seguridad no depende del frontend. Aunque alguien consiga autenticarse en Supabase Auth, RLS bloqueará lectura y escritura si su email no está en `allowed_users`.

## Estructura

```text
src/
  app/
    core/
    features/
    shared/
public/
supabase/
  schema.sql
  repair-existing-schema.sql
  seed-allowed-users.sql
scripts/
  write-app-config.mjs
  sync-ffmpeg-assets.mjs
  generate-icons.ps1
```

## Requisitos

- Node.js 20 o superior.
- Una cuenta de Supabase.
- Una cuenta de Vercel si quieres desplegar en producción.

## Configuración local

1. Clona el repo o úsalo como template.
2. Instala dependencias:

```bash
npm install
```

3. Crea tu archivo local de variables:

```bash
cp .env.example .env.local
```

4. Rellena `.env.local`:

```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
ALLOWED_EMAILS=owner@example.com,editor@example.com
```

`ALLOWED_EMAILS` acepta una lista separada por comas. También se mantiene compatibilidad con `ALLOWED_EMAIL_1`, `ALLOWED_EMAIL_2`, `ALLOWED_EMAIL_3`, etc.

## Preparar Supabase

1. Abre tu proyecto en Supabase.
2. En `SQL Editor`, ejecuta primero el contenido completo de `supabase/schema.sql`.
3. Edita `supabase/seed-allowed-users.sql` con tus correos reales y ejecútalo.
4. En `Authentication > Users`, crea manualmente esos mismos usuarios con contraseña.
5. En `Authentication > Providers > Email`, deja activo email/password.
6. Si quieres que nadie pueda registrarse libremente, desactiva el signup público.

Si partes de un proyecto antiguo o te falta la columna `bytes` en `memory_photos`, ejecuta también `supabase/repair-existing-schema.sql`.

## Arrancar la app

Los scripts de npm hacen dos cosas antes de levantar o compilar la app:

- Generan `public/app-config.js` a partir de `.env.local`.
- Sincronizan los assets necesarios de `ffmpeg.wasm` en `public/ffmpeg/`.

Arranque local:

```bash
npm start
```

La app quedará en `http://localhost:4200`.

## Despliegue en Vercel

1. Importa el repositorio en Vercel.
2. Configura estas variables en `Project Settings > Environment Variables`:

```env
SUPABASE_URL=https://your-project-ref.supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
ALLOWED_EMAILS=owner@example.com,editor@example.com
```

3. Usa este comando de build:

```bash
npm run build
```

4. Usa este directorio de salida:

```text
dist/memory-archive-starter
```

5. Despliega.

El proyecto ya incluye `vercel.json` con rewrite SPA y cabeceras para `index.html`, `app-config.js`, `manifest.webmanifest` y los archivos del service worker.

## Publicar tus propios usuarios permitidos

Flujo recomendado:

1. Crea las cuentas en Supabase Auth.
2. Inserta esos mismos emails en `public.allowed_users`.
3. Mantén `.env.local` y Vercel alineados con esa misma lista.

Si un email existe en Auth pero no en `allowed_users`, podrá autenticarse contra Auth, pero la app cerrará la sesión y RLS bloqueará cualquier acceso a datos y storage.

## Branding e iconos

- El logo visible vive en `src/app/shared/ui/app-logo.component.ts`.
- El arte base del icono vive en `public/app-icon-source.svg`.
- El script `scripts/generate-icons.ps1` permite regenerar los PNG del manifest a partir de `public/app-icon-source.png`.

## Scripts útiles

```bash
npm start
npm run build
npm run watch
npm test
```

## Archivos que no deben versionarse

El repo ignora:

- `.env.local`
- `public/app-config.js`
- `public/ffmpeg/`
- `.codex`

Esto permite publicar el starter sin credenciales, configuración local ni artefactos generados.

## Verificación

Validación recomendada antes de desplegar:

```bash
npm run build
```
